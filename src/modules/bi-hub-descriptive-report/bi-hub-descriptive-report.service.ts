import { OwnerScopeResolverService } from '@common/authorization/services/owner-scope-resolver.service';
import { PermissionCacheService } from '@common/authorization/services/permission-cache.service';
import type { DataScope } from '@common/authorization/types/data-scope.types';
import { TransformFileAudience } from '@common/transform-file';
import { standardizePagination } from '@common/utils';
import { BiHubDescriptiveReport } from '@modules/databases/bi-hub-descriptive-report.entity';
import { BiHubHistoryReport } from '@modules/databases/bi-hub-history-report.entity';
import { applyDataScope } from '@modules/data-access/helpers/data-scope-applier';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BiHubDescriptiveReportPeopleService } from './bi-hub-descriptive-report-people.service';
import { parseDate, parseIds, resolvePage, resolveSort } from './descriptive-query.helper';
import { applyReportFilters } from './descriptive-report-filter.helper';
import { formatHistory, formatReport } from './descriptive-report-format.helper';
import { DESCRIPTIVE_VERB, HISTORY_SORT_MAP, REPORT_SORT_MAP, REPORT_TABLE } from './descriptive-report.constants';
import { ReportFilterDto, SearchDescriptiveHistoryDto, SearchDescriptiveReportDto } from './dto';

export interface ReportViewer {
  userId: number;
  isSuperAdmin: boolean;
}

// Read side of descriptive reports, shared by the user and admin routes
@Injectable()
export class BiHubDescriptiveReportService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly people: BiHubDescriptiveReportPeopleService,
    private readonly permissionCache: PermissionCacheService,
    private readonly ownerScope: OwnerScopeResolverService,
  ) {}

  async findAll(
    query: SearchDescriptiveReportDto,
    scope: DataScope | null,
    viewerId: number,
    audience: TransformFileAudience,
  ) {
    const { page, limit, offset } = resolvePage(query);
    const [reports, total] = await this.buildListQuery(query, scope, viewerId)
      .skip(offset)
      .take(limit)
      .getManyAndCount();
    const people = await this.people.getPeople(reports);
    return {
      data: reports.map((report) => formatReport(report, people.get(report.id), audience)),
      meta: standardizePagination(total, reports.length, limit, page),
    };
  }

  // Filtered, scoped and sorted reports without paging; the export reads it whole
  buildListQuery(
    query: ReportFilterDto & { biccDepartmentId?: string },
    scope: DataScope | null,
    viewerId: number,
  ) {
    const { column, dir } = resolveSort(query, REPORT_SORT_MAP);
    const qb = this.buildDetailQuery(viewerId);
    applyDataScope(qb, 'report', REPORT_TABLE, scope);
    applyReportFilters(qb, query, viewerId);
    // id breaks ties, so a report never shows on two pages
    return qb.orderBy(`report.${column}`, dir).addOrderBy('report.id', 'DESC');
  }

  async findOne(id: number, scope: DataScope | null, viewer: ReportViewer, audience: TransformFileAudience) {
    await this.assertAccessible(id, scope);
    const report = await this.buildDetailQuery(viewer.userId).andWhere('report.id = :id', { id }).getOne();
    if (!report) throw new NotFoundException('Report not found');
    const [people, isAllowUpdate, isAllowDelete] = await Promise.all([
      this.people.getPeople([report]),
      this.canWrite(id, DESCRIPTIVE_VERB.EDIT, viewer),
      this.canWrite(id, DESCRIPTIVE_VERB.DELETE, viewer),
    ]);
    return {
      ...formatReport(report, people.get(id), audience),
      isAllowUpdate,
      isAllowDelete,
      isAllowUpdateFile: isAllowUpdate,
    };
  }

  async findHistory(query: SearchDescriptiveHistoryDto, scope: DataScope | null, audience: TransformFileAudience) {
    const reportId = +query.reportId;
    await this.assertAccessible(reportId, scope);
    const { page, limit, offset } = resolvePage(query);
    const { column, dir } = resolveSort(query, HISTORY_SORT_MAP);

    const qb = this.dataSource
      .createQueryBuilder(BiHubHistoryReport, 'history')
      .where('history.report_id = :reportId', { reportId })
      .andWhere('history.is_deleted IS NOT TRUE');
    const keyword = query.keyword?.trim();
    if (keyword) {
      qb.andWhere('(history.name ILIKE :keyword OR history.code ILIKE :keyword)', { keyword: `%${keyword}%` });
    }
    if (query.isLinkReportChange === 'true') qb.andWhere('history.is_change_link = true');
    const equals = {
      report_status: query.reportStatus,
      report_type: query.reportType,
      regular_type: query.regularType,
    };
    for (const [key, value] of Object.entries(equals)) {
      if (value) qb.andWhere(`history.${key} = :${key}`, { [key]: value });
    }
    const updatedByIds = parseIds(query.updatedByIds);
    if (updatedByIds.length) qb.andWhere('history.updated_by_user_id IN (:...updatedByIds)', { updatedByIds });
    if (query.fromDueDate) qb.andWhere('history.due_date >= :dueFrom', { dueFrom: parseDate(query.fromDueDate) });
    if (query.toDueDate) qb.andWhere('history.due_date <= :dueTo', { dueTo: parseDate(query.toDueDate) });
    if (query.fromSendingDate) {
      qb.andWhere('history.sending_date >= :sendFrom', { sendFrom: parseDate(query.fromSendingDate) });
    }
    if (query.toSendingDate) qb.andWhere('history.sending_date <= :sendTo', { sendTo: parseDate(query.toSendingDate) });

    const [rows, total] = await qb
      .orderBy(`history.${column}`, dir)
      .addOrderBy('history.id', 'DESC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();
    const users = await this.people.getUsers(rows.map((row) => row.updated_by_user_id));
    return {
      data: rows.map((row) => formatHistory(row, users.get(row.updated_by_user_id) ?? null, audience)),
      meta: standardizePagination(total, rows.length, limit, page),
    };
  }

  async increaseView(reportId: number, scope: DataScope | null) {
    await this.assertAccessible(reportId, scope);
    const total_view = await this.addView(reportId);
    return { id: reportId, total_view };
  }

  // Raw SQL on purpose: a view must not move `updated_at`
  async addView(reportId: number): Promise<number> {
    const [rows] = await this.dataSource.query(
      `UPDATE bi_hub_reports SET total_view = COALESCE(total_view, 0) + 1 WHERE id = $1 RETURNING total_view`,
      [reportId],
    );
    return Number(rows[0]?.total_view ?? 0);
  }

  // 404 = no such live report, 403 = it exists but is outside the caller's data scope
  async assertAccessible(reportId: number, scope: DataScope | null): Promise<void> {
    const live = () =>
      this.dataSource
        .createQueryBuilder(BiHubDescriptiveReport, 'report')
        .where('report.id = :reportId', { reportId })
        .andWhere('report.is_deleted IS NOT TRUE');
    if (!(await live().getExists())) throw new NotFoundException('Report not found');
    if (scope === null) return;
    const scoped = live();
    applyDataScope(scoped, 'report', REPORT_TABLE, scope);
    if (!(await scoped.getExists())) throw new ForbiddenException('No permission');
  }

  private buildDetailQuery(viewerId: number) {
    return this.dataSource
      .createQueryBuilder(BiHubDescriptiveReport, 'report')
      .leftJoinAndSelect('report.bicc_department', 'bicc_department')
      .leftJoinAndSelect('report.division', 'division')
      .leftJoinAndSelect('report.center', 'center')
      .leftJoinAndSelect('report.department', 'department')
      .leftJoinAndSelect('report.labels', 'label')
      .leftJoinAndSelect('report.files', 'file', 'file.lastest_version = true')
      .leftJoinAndSelect('report.tags', 'tag', 'tag.user_id = :viewerId')
      .leftJoinAndSelect('report.ratings', 'rating', 'rating.user_id = :viewerId')
      .leftJoinAndSelect('report.favourites', 'favourite', 'favourite.user_id = :viewerId')
      .where('report.is_deleted IS NOT TRUE')
      .setParameter('viewerId', viewerId);
  }

  // Same outcome as the write routes' guards: verb from a role needs record access or an owned department,
  // verb that comes only from owning a department works inside that department.
  private async canWrite(reportId: number, verb: string, viewer: ReportViewer): Promise<boolean> {
    if (viewer.isSuperAdmin) return true;
    const permissions = await this.permissionCache.getPermissions(viewer.userId);
    if (permissions.has(verb)) {
      const accessible = await this.permissionCache.getAccessibleRecords(viewer.userId, REPORT_TABLE, verb);
      if (accessible.includes(reportId)) return true;
    } else if (!(await this.ownerScope.getUserImpliedVerbs(viewer.userId)).has(verb)) {
      return false;
    }
    return this.ownerScope.isInOwnedScope(viewer.userId, REPORT_TABLE, reportId);
  }
}
