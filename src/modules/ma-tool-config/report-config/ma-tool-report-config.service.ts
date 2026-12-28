import { DataScope } from '@common/authorization/types/data-scope.types';
import { MaToolCstbRptProperty } from '@modules/databases/ma-tool-cstb-rpt-property.entity';
import { MaToolRptHistory } from '@modules/databases/ma-tool-rpt-history.entity';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GROUP_LINK, loadGroups, loadUserRefs, namesGroup, replaceGroups } from '../common/ma-tool-people.helper';
import { listResponse, pageOf, parseIds, sortOf } from '../common/ma-tool-query.helper';
import {
  SearchReportConfigDto,
  SearchReportConfigHistoryDto,
  UpdateReportConfigDto,
} from './ma-tool-report-config.dto';
import { loadSbvCodes, reportsInScope } from './report-scope.helper';

const SORT_MAP = { createdAt: 'created_at', updatedAt: 'updated_at' };
const COLUMNS = ['id', 'rpt_code', 'frq_code', 'rpt_status', 'updated_at', 'updated_by_user_id'].map(
  (column) => `rpt.${column}`,
);

@Injectable()
export class MaToolReportConfigService {
  constructor(private readonly dataSource: DataSource) {}

  private liveQuery() {
    return this.dataSource
      .getRepository(MaToolCstbRptProperty)
      .createQueryBuilder('rpt')
      .select(COLUMNS)
      .where('rpt.is_deleted IS NOT TRUE');
  }

  async findAll(query: SearchReportConfigDto) {
    const page = pageOf(query);
    const { column, dir } = sortOf(query, SORT_MAP, 'updatedAt');
    const qb = this.liveQuery().andWhere('rpt.is_root = true');

    const keyword = query.keyword?.trim();
    if (keyword) {
      qb.andWhere(
        `(rpt.rpt_code ILIKE :kw OR EXISTS (SELECT 1 FROM ma_tool_cstb_rpt_export_mappings em
          WHERE em.rpt_code = rpt.rpt_code AND em.deleted_at IS NULL AND em.rpt_code_sbv ILIKE :kw))`,
        { kw: `%${keyword}%` },
      );
    }
    const frequencies = (query.frqCode || '').split(',').filter(Boolean);
    if (frequencies.length) qb.andWhere('rpt.frq_code = ANY(:frequencies)', { frequencies });
    const updaterIds = parseIds(query.updatedIds);
    if (updaterIds.length) qb.andWhere('rpt.updated_by_user_id = ANY(:updaterIds)', { updaterIds });
    const groupIds = parseIds(query.groupUsers);
    if (groupIds.length) qb.andWhere(namesGroup(GROUP_LINK.REPORT, 'rpt', 'groupIds'), { groupIds });
    if (query.status) qb.andWhere('rpt.rpt_status = :status', { status: query.status === 'true' });

    const [rows, total] = await qb
      .orderBy(`rpt.${column}`, dir)
      .addOrderBy('rpt.id', 'DESC')
      .skip(page.offset)
      .take(page.limit)
      .getManyAndCount();
    const data = (await this.format(rows)).map(({ groups, ...row }) => ({ ...row, groupUsers: groups }));
    return listResponse(data, total, page);
  }

  async findOne(id: number) {
    const row = await this.liveQuery().andWhere('rpt.id = :id', { id }).getOne();
    if (!row) throw new NotFoundException('Report not found');
    return (await this.format([row]))[0];
  }

  async findCodes() {
    const rows = await this.liveQuery().andWhere('rpt.is_root = true').orderBy('rpt.id', 'ASC').getMany();
    return rows.map((row) => ({ id: row.id, rptCode: row.rpt_code }));
  }

  async findOwn(scope: DataScope | null, frqCode?: string) {
    const qb = reportsInScope(this.dataSource, scope).andWhere('rpt.is_root = true');
    if (frqCode) qb.andWhere('rpt.frq_code = :frqCode', { frqCode: frqCode.toUpperCase() });
    const rows = await qb.orderBy('rpt.id', 'ASC').getMany();
    const sbvCodes = await loadSbvCodes(
      this.dataSource,
      rows.map((row) => row.rpt_code),
    );
    return rows.map((row) => ({
      id: row.id,
      rptCode: row.rpt_code,
      rptCodeSbv: sbvCodes.get(row.rpt_code) ?? null,
    }));
  }

  async update(id: number, { groupIds }: UpdateReportConfigDto, userId: number) {
    const before = await this.findOne(id);
    await this.dataSource.transaction(async (manager) => {
      await manager.update(MaToolCstbRptProperty, id, { updated_by_user_id: userId });
      if (!groupIds) return;
      await replaceGroups(manager, GROUP_LINK.REPORT, id, groupIds);
      const after = (await loadGroups(manager, GROUP_LINK.REPORT, [id])).get(id);
      await manager.insert(MaToolRptHistory, {
        report_id: id,
        change_log: {
          change_description: ['group_users'],
          new_data: { group_users: after },
          old_data: { group_users: before.groups },
        },
        created_by_user_id: userId,
        updated_by_user_id: userId,
      });
    });
    return this.findOne(id);
  }

  async findHistory(query: SearchReportConfigHistoryDto) {
    const page = pageOf(query);
    const { column, dir } = sortOf(query, SORT_MAP, 'createdAt');
    const qb = this.dataSource
      .getRepository(MaToolRptHistory)
      .createQueryBuilder('h')
      .leftJoin('h.report', 'rpt')
      .select(['h.id', 'h.change_log', 'h.updated_by_user_id', 'h.created_at', 'h.updated_at'])
      .addSelect(['rpt.id', 'rpt.rpt_code'])
      .where('h.report_id = :reportId', { reportId: +query.reportConfigId });
    const updaterIds = parseIds(query.updatedByIds);
    if (updaterIds.length) qb.andWhere('h.updated_by_user_id = ANY(:updaterIds)', { updaterIds });
    const [rows, total] = await qb
      .orderBy(`h.${column}`, dir)
      .addOrderBy('h.id', 'DESC')
      .skip(page.offset)
      .take(page.limit)
      .getManyAndCount();

    const users = await loadUserRefs(
      this.dataSource,
      rows.map((row) => row.updated_by_user_id),
    );
    const data = rows.map((row) => {
      const updatedBy = users.get(row.updated_by_user_id) ?? null;
      return {
        id: row.id,
        change_log: row.change_log,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        updatedBy,
        report: row.report,
        rptCode: row.report?.rpt_code,
        report_history_created_by: updatedBy,
      };
    });
    return listResponse(data, total, page);
  }

  private async format(rows: MaToolCstbRptProperty[]) {
    const [sbvCodes, users, groups] = await Promise.all([
      loadSbvCodes(
        this.dataSource,
        rows.map((row) => row.rpt_code),
      ),
      loadUserRefs(
        this.dataSource,
        rows.map((row) => row.updated_by_user_id),
      ),
      loadGroups(
        this.dataSource,
        GROUP_LINK.REPORT,
        rows.map((row) => row.id),
      ),
    ]);
    return rows.map((row) => ({
      id: row.id,
      rptCode: row.rpt_code,
      rptCodeSbv: sbvCodes.get(row.rpt_code) ?? null,
      groups: groups.get(row.id),
      frqCode: row.frq_code,
      status: row.rpt_status,
      updatedBy: users.get(row.updated_by_user_id) ?? null,
      updatedAt: row.updated_at,
    }));
  }
}
