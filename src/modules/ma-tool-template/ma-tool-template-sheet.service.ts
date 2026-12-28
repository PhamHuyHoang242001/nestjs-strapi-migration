import { MaToolSheetColumnType } from '@common/enums/ma-tool.enums';
import { MaToolSheetColumn } from '@modules/databases/ma-tool-sheet-column.entity';
import { MaToolSheetTemplate } from '@modules/databases/ma-tool-sheet-template.entity';
import { MaToolValidationConfig } from '@modules/databases/ma-tool-validation-config.entity';
import { MaToolValidationRule } from '@modules/databases/ma-tool-validation-rule.entity';
import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { MaToolSheetDto } from './dto';

// Sheets, columns and column rules of a template. They are always written as a whole set.
@Injectable()
export class MaToolTemplateSheetService {
  async replace(manager: EntityManager, templateId: number, sheets: MaToolSheetDto[]): Promise<void> {
    await this.assertConfigsExist(manager, sheets);
    await this.remove(manager, templateId);
    for (const { name, order, columns } of sheets) {
      const sheet = await manager.save(
        manager.create(MaToolSheetTemplate, { template_id: templateId, name, order, is_deleted: false }),
      );
      const savedColumns = await manager.save(
        columns.map((column) =>
          manager.create(MaToolSheetColumn, {
            ma_tool_sheet_template_id: sheet.id,
            name: column.name,
            type: column.type as unknown as MaToolSheetColumnType,
            order: column.order,
            is_require: column.isRequire ?? false,
            is_unique: column.isUnique ?? false,
            is_composite_unique: column.isCompositeUnique ?? false,
          }),
        ),
      );
      const rules = columns.flatMap((column, index) =>
        (column.validations ?? []).map((rule) =>
          manager.create(MaToolValidationRule, {
            sheet_column_id: savedColumns[index].id,
            validation_rule_config_id: rule.validationRuleConfigId,
            rule_value: rule.ruleValue,
          }),
        ),
      );
      if (rules.length) await manager.save(rules);
    }
  }

  private async remove(manager: EntityManager, templateId: number): Promise<void> {
    const sheets = await manager.find(MaToolSheetTemplate, { where: { template_id: templateId }, select: { id: true } });
    if (!sheets.length) return;
    const columns = await manager.find(MaToolSheetColumn, {
      where: { ma_tool_sheet_template_id: In(sheets.map((sheet) => sheet.id)) },
      select: { id: true },
    });
    const columnIds = columns.map((column) => column.id);
    if (columnIds.length) {
      await manager.delete(MaToolValidationRule, { sheet_column_id: In(columnIds) });
      await manager.delete(MaToolSheetColumn, { id: In(columnIds) });
    }
    await manager.delete(MaToolSheetTemplate, { template_id: templateId });
  }

  private async assertConfigsExist(manager: EntityManager, sheets: MaToolSheetDto[]): Promise<void> {
    const ids = sheets.flatMap((sheet) =>
      sheet.columns.flatMap((column) => (column.validations ?? []).map((rule) => rule.validationRuleConfigId)),
    );
    const unique = [...new Set(ids)];
    if (!unique.length) return;
    const found = await manager.count(MaToolValidationConfig, { where: { id: In(unique) } });
    if (found !== unique.length) throw new BadRequestException('Validation rule not found');
  }
}
