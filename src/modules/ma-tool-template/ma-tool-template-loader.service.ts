import { MaToolSheetTemplate } from '@modules/databases/ma-tool-sheet-template.entity';
import { MaToolTemplate } from '@modules/databases/ma-tool-template.entity';
import { MaToolDocument } from '@modules/databases/ma-tool-document.entity';
import { MaToolPeopleService, PersonRef } from '@modules/ma-tool-workspace/ma-tool-people.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';

const DRAFT_DOCUMENT = 'draft';

// The web app reads workspace admins as `{ admin: {...} }`
const toAdminLinks = (admins: PersonRef[] = []) => admins.map((admin) => ({ id: admin.id, admin }));

const toSheetView = (sheet: MaToolSheetTemplate) => ({
  id: sheet.id,
  name: sheet.name,
  order: sheet.order,
  sheet_columns: (sheet.sheet_columns ?? []).map((column) => ({
    id: column.id,
    name: column.name,
    type: column.type,
    order: column.order,
    is_require: column.is_require,
    is_unique: column.is_unique,
    is_composite_unique: column.is_composite_unique,
    validation_rules: (column.validation_rules ?? []).map((rule) => ({
      id: rule.id,
      rule_value: rule.rule_value,
      validation_rule_config: rule.validation_rule_config
        ? {
            id: rule.validation_rule_config.id,
            name: rule.validation_rule_config.name,
            key: rule.validation_rule_config.key,
            description: rule.validation_rule_config.description,
            input_type: rule.validation_rule_config.input_type,
            column_types: rule.validation_rule_config.column_types,
          }
        : null,
    })),
  })),
});

export type TemplateView = Awaited<ReturnType<MaToolTemplateLoaderService['load']>>;

// Reads one template with its workspace, people and sheets. It checks no access: callers do that first.
@Injectable()
export class MaToolTemplateLoaderService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly people: MaToolPeopleService,
  ) {}

  async load(id: number, manager: EntityManager = this.dataSource.manager) {
    const template = await manager
      .createQueryBuilder(MaToolTemplate, 'template')
      .innerJoinAndSelect('template.workspace', 'workspace')
      .leftJoin('workspace.s3', 's3')
      .addSelect(['s3.id', 's3.bucket_name'])
      .leftJoin('template.exploit_workspaces', 'exploit')
      .addSelect(['exploit.id', 'exploit.name', 'exploit.storage_type'])
      .where('template.id = :id', { id })
      .andWhere('template.is_deleted IS NOT TRUE')
      .getOne();
    if (!template) throw new NotFoundException('Template not found');

    const { workspace, exploit_workspaces: exploits } = template;
    const [sheets, templatePeople, workspacePeople, users, documentCounts] = await Promise.all([
      this.loadSheets(id, manager),
      this.people.getPeople('template', [id], manager),
      this.people.getPeople('workspace', [workspace.id, ...exploits.map((item) => item.id)], manager),
      this.people.getUsers([template.template_created_by_id, template.template_updated_by_id], manager),
      this.countDocuments([id], manager),
    ]);
    const { admins, approvers, allowed_users } = workspacePeople.get(workspace.id);
    return {
      id: template.id,
      name: template.name,
      description: template.description,
      image_url: template.image_url,
      is_convert: template.is_convert,
      upload_method: template.upload_method,
      upload_date_frequency: template.upload_date_frequency,
      exploit_frequency: template.exploit_frequency,
      exploit_date: template.exploit_date,
      template_status: template.template_status,
      version: template.version,
      request_active_at: template.request_active_at,
      approved_at: template.approved_at,
      activated_at: template.activated_at,
      inactivated_at: template.inactivated_at,
      rejected_at: template.rejected_at,
      sending_date: template.sending_date,
      ending_date: template.ending_date,
      reason: template.reason,
      workspace: {
        id: workspace.id,
        name: workspace.name,
        fullname: workspace.fullname,
        description: workspace.description,
        storage_type: workspace.storage_type,
        s3: workspace.s3 ? { id: workspace.s3.id, bucket_name: workspace.s3.bucket_name } : null,
        createdBy: workspace.created_by_user_id ? { id: workspace.created_by_user_id } : null,
        admins: toAdminLinks(admins),
        approvers,
        allowed_users,
      },
      exploit_workspaces: exploits.map((item) => ({
        id: item.id,
        name: item.name,
        storage_type: item.storage_type,
        admins: toAdminLinks(workspacePeople.get(item.id).admins),
      })),
      ...templatePeople.get(id),
      sheet_templates: sheets.map(toSheetView),
      template_created_by: users.get(template.template_created_by_id) ?? null,
      template_updated_by: users.get(template.template_updated_by_id) ?? null,
      document_count: documentCounts.get(id) ?? 0,
      created_at: template.created_at,
      updated_at: template.updated_at,
    };
  }

  private loadSheets(templateId: number, manager: EntityManager) {
    return manager
      .createQueryBuilder(MaToolSheetTemplate, 'sheet')
      .leftJoinAndSelect('sheet.sheet_columns', 'column')
      .leftJoinAndSelect('column.validation_rules', 'rule')
      .leftJoinAndSelect('rule.validation_rule_config', 'config')
      .where('sheet.template_id = :templateId', { templateId })
      .andWhere('sheet.is_deleted IS NOT TRUE')
      .orderBy('sheet.order', 'ASC')
      .addOrderBy('column.order', 'ASC')
      .addOrderBy('rule.id', 'ASC')
      .getMany();
  }

  // Documents per template; drafts are left out unless asked for
  async countDocuments(
    templateIds: number[],
    manager: EntityManager = this.dataSource.manager,
    { withDrafts = false } = {},
  ): Promise<Map<number, number>> {
    if (!templateIds.length) return new Map();
    const qb = manager
      .createQueryBuilder(MaToolDocument, 'document')
      .select('document.template_id', 'templateId')
      .addSelect('COUNT(*)', 'count')
      .where({ template_id: In(templateIds) })
      .andWhere('document.is_deleted IS NOT TRUE')
      .groupBy('document.template_id');
    if (!withDrafts) qb.andWhere('document.document_status IS DISTINCT FROM :draft', { draft: DRAFT_DOCUMENT });
    const rows = await qb.getRawMany<{ templateId: number; count: string }>();
    return new Map(rows.map((row) => [Number(row.templateId), Number(row.count)]));
  }
}
