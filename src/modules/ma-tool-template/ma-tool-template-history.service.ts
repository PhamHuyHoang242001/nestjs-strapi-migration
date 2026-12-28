import type { DataScope } from '@common/authorization/types/data-scope.types';
import { MaToolTemplateHistory } from '@modules/databases/ma-tool-template-history.entity';
import { MaToolPeopleService } from '@modules/ma-tool-workspace/ma-tool-people.service';
import { pageOf, parseIds, resolvePage, resolveSort } from '@modules/ma-tool-workspace/ma-tool-query.helper';
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { SearchMaToolTemplateHistoryDto } from './dto';
import { formatChangeLog } from './ma-tool-template-history-diff.helper';
import { TemplateView } from './ma-tool-template-loader.service';
import { TEMPLATE_HISTORY_SORT_MAP } from './ma-tool-template.constants';
import { MaToolTemplateService } from './ma-tool-template.service';

// Fields a history row can compare, under the names the history screen reads
const LOGGED_FIELDS = [
  'name',
  'description',
  'image_url',
  'upload_method',
  'upload_date_frequency',
  'exploit_frequency',
  'exploit_date',
  'template_status',
  'request_active_at',
  'approved_at',
  'activated_at',
  'inactivated_at',
  'rejected_at',
  'workspace',
  'owners',
  'uploaders',
  'approvers',
  'sheet_templates',
  'sending_date',
  'ending_date',
  'exploit_workspaces',
  'reason',
  'version',
] as const;
export type LoggedField = (typeof LOGGED_FIELDS)[number];

const pick = (view: TemplateView, fields: readonly LoggedField[]) =>
  Object.fromEntries(fields.map((field) => [field, view[field]]));

export interface HistoryEntry {
  userId: number;
  after: TemplateView;
  before?: TemplateView;
  fields?: LoggedField[];
}

@Injectable()
export class MaToolTemplateHistoryService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly templates: MaToolTemplateService,
    private readonly people: MaToolPeopleService,
  ) {}

  // Without `before` the row records a creation. The other columns keep the template as it was after the change.
  save(manager: EntityManager, { userId, after, before, fields = [] }: HistoryEntry) {
    const changeLog = before
      ? { change_description: fields, new_data: pick(after, fields), old_data: pick(before, fields) }
      : { change_description: [], new_data: { ...pick(after, LOGGED_FIELDS), version: 1 }, old_data: null };
    return manager.save(
      manager.create(MaToolTemplateHistory, {
        ...pick(after, LOGGED_FIELDS),
        template_id: after.id,
        version: before ? after.version : 1,
        change_log: changeLog,
        ma_tool_template_history_created_by_id: userId,
        ma_tool_template_history_updated_by_id: userId,
      } as Partial<MaToolTemplateHistory>),
    );
  }

  // Oldest first
  async findChangeLogs(manager: EntityManager, templateId: number) {
    const rows = await manager.find(MaToolTemplateHistory, {
      where: { template_id: templateId },
      select: { id: true, change_log: true },
      order: { id: 'ASC' },
    });
    return rows.map((row) => row.change_log);
  }

  async findAll(query: SearchMaToolTemplateHistoryDto, scope: DataScope | null) {
    const templateId = +query.templateId;
    await this.templates.assertAccessible(templateId, scope);
    const paging = resolvePage(query);
    const { column, dir } = resolveSort(query, TEMPLATE_HISTORY_SORT_MAP);
    const updatedByIds = parseIds(query.updatedByIds);
    const qb = this.dataSource
      .createQueryBuilder(MaToolTemplateHistory, 'history')
      .select([
        'history.id',
        'history.change_log',
        'history.version',
        'history.created_at',
        'history.updated_at',
        'history.ma_tool_template_history_updated_by_id',
      ])
      .innerJoin('history.template', 'template')
      .addSelect(['template.id', 'template.name'])
      .where('history.template_id = :templateId', { templateId })
      .andWhere('history.is_deleted IS NOT TRUE');
    if (updatedByIds.length) {
      qb.andWhere('history.ma_tool_template_history_updated_by_id IN (:...updatedByIds)', { updatedByIds });
    }
    const [rows, total] = await qb
      .orderBy(`history.${column}`, dir)
      .addOrderBy('history.id', column === 'id' ? dir : 'DESC')
      .skip(paging.offset)
      .take(paging.limit)
      .getManyAndCount();
    const users = await this.people.getUsers(rows.map((row) => row.ma_tool_template_history_updated_by_id));
    const data = rows.map((row) => ({
      id: row.id,
      change_log: formatChangeLog(row.change_log),
      updatedAt: row.updated_at,
      version: row.version,
      ma_tool_template_history_updated_by: users.get(row.ma_tool_template_history_updated_by_id) ?? null,
      template: { id: row.template.id, name: row.template.name },
    }));
    return pageOf(data, total, paging);
  }

  // Everyone who changed one template
  async findUpdaters(query: SearchMaToolTemplateHistoryDto, scope: DataScope | null) {
    const templateId = +query.templateId;
    await this.templates.assertAccessible(templateId, scope);
    const updaters = this.dataSource
      .createQueryBuilder(MaToolTemplateHistory, 'history')
      .select('history.ma_tool_template_history_updated_by_id')
      .where('history.template_id = :templateId', { templateId });
    return this.people.listUsers(updaters, query);
  }
}
