import type { DataScope } from '@common/authorization/types/data-scope.types';
import { standardizePagination } from '@common/utils';
import { BiHubDescriptiveReport } from '@modules/databases/bi-hub-descriptive-report.entity';
import { BiHubDescriptiveReportPic } from '@modules/databases/bi-hub-descriptive-report-pic.entity';
import { BiHubDescriptiveReportSupporter } from '@modules/databases/bi-hub-descriptive-report-supporter.entity';
import { BiHubHistoryReport } from '@modules/databases/bi-hub-history-report.entity';
import { Users } from '@modules/databases/user.entity';
import { applyDataScope } from '@modules/data-access/helpers/data-scope-applier';
import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In, SelectQueryBuilder } from 'typeorm';
import { resolvePage } from './descriptive-query.helper';
import { ReportPeople, UserRef } from './descriptive-report-format.helper';
import { REPORT_TABLE } from './descriptive-report.constants';
import { PageQueryDto, SearchDepartmentPicDto, SearchReportUpdaterDto } from './dto';

type LinkEntity = typeof BiHubDescriptiveReportPic | typeof BiHubDescriptiveReportSupporter;

// PIC / supporter links and every "which users ..." list. The links are information only: they grant no access.
@Injectable()
export class BiHubDescriptiveReportPeopleService {
  constructor(private readonly dataSource: DataSource) {}

  async getUsers(ids: Array<number | null | undefined>, manager = this.dataSource.manager): Promise<Map<number, UserRef>> {
    const unique = [...new Set(ids.filter((id): id is number => !!id))];
    if (!unique.length) return new Map();
    const users = await manager.find(Users, { where: { id: In(unique) }, select: { id: true, email: true } });
    return new Map(users.map((user) => [user.id, { id: user.id, email: user.email }]));
  }

  // PIC, supporters, creator and last updater of many reports in three queries
  async getPeople(
    reports: Pick<BiHubDescriptiveReport, 'id' | 'created_by_user_id' | 'updated_by_user_id'>[],
    manager = this.dataSource.manager,
  ): Promise<Map<number, ReportPeople>> {
    if (!reports.length) return new Map();
    const where = { bi_hub_report_id: In(reports.map((report) => report.id)) };
    const [pics, supporters] = await Promise.all([
      manager.find(BiHubDescriptiveReportPic, { where, order: { id: 'ASC' } }),
      manager.find(BiHubDescriptiveReportSupporter, { where, order: { id: 'ASC' } }),
    ]);
    const users = await this.getUsers(
      [
        ...[...pics, ...supporters].map((link) => link.user_id),
        ...reports.flatMap((report) => [report.created_by_user_id, report.updated_by_user_id]),
      ],
      manager,
    );
    const linked = (links: { user_id: number; bi_hub_report_id: number }[], reportId: number) =>
      links
        .filter((link) => link.bi_hub_report_id === reportId)
        .map((link) => users.get(link.user_id))
        .filter((user): user is UserRef => !!user);

    return new Map(
      reports.map((report) => [
        report.id,
        {
          pic: linked(pics, report.id),
          admins: linked(supporters, report.id),
          createdBy: users.get(report.created_by_user_id) ?? null,
          updatedBy: users.get(report.updated_by_user_id) ?? null,
        },
      ]),
    );
  }

  async replaceLinks(manager: EntityManager, entity: LinkEntity, reportId: number, userIds: number[]): Promise<void> {
    const unique = [...new Set(userIds)];
    if ((await this.getUsers(unique, manager)).size !== unique.length) throw new BadRequestException('User not found');
    await manager.delete(entity, { bi_hub_report_id: reportId });
    if (!unique.length) return;
    await manager.insert(
      entity,
      unique.map((user_id) => ({ user_id, bi_hub_report_id: reportId })),
    );
  }

  // PICs of the reports the caller can see in one department
  findDepartmentPics(query: SearchDepartmentPicDto, scope: DataScope | null) {
    const reports = this.visibleReports(scope)
      .innerJoin(BiHubDescriptiveReportPic, 'link', 'link.bi_hub_report_id = report.id')
      .andWhere('report.bicc_department_id = :departmentId', { departmentId: +query.biccDepartmentId })
      .select('link.user_id');
    return this.listUsers(reports, query);
  }

  // Last updaters of the reports the caller can see
  findUpdaters(query: PageQueryDto, scope: DataScope | null) {
    return this.listUsers(this.visibleReports(scope).select('report.updated_by_user_id'), query);
  }

  // Everyone who changed one report; the caller checks access to the report first
  findReportUpdaters(query: SearchReportUpdaterDto) {
    const histories = this.dataSource
      .createQueryBuilder(BiHubHistoryReport, 'history')
      .select('history.updated_by_user_id')
      .where('history.report_id = :reportId', { reportId: +query.reportId });
    return this.listUsers(histories, query);
  }

  private visibleReports(scope: DataScope | null) {
    const qb = this.dataSource
      .createQueryBuilder(BiHubDescriptiveReport, 'report')
      .where('report.is_deleted IS NOT TRUE');
    applyDataScope(qb, 'report', REPORT_TABLE, scope);
    return qb;
  }

  private async listUsers(userIds: SelectQueryBuilder<any>, query: PageQueryDto) {
    const { page, limit, offset } = resolvePage(query);
    const qb = this.dataSource
      .createQueryBuilder(Users, 'u')
      .select(['u.id', 'u.email'])
      .where(`u.id IN (${userIds.getQuery()})`)
      .setParameters(userIds.getParameters());
    const keyword = query.keyword?.trim();
    if (keyword) qb.andWhere('u.email ILIKE :keyword', { keyword: `%${keyword}%` });
    const [users, total] = await qb.orderBy('u.email', 'ASC').skip(offset).take(limit).getManyAndCount();
    return {
      data: users.map((user) => ({ id: user.id, email: user.email })),
      meta: standardizePagination(total, users.length, limit, page),
    };
  }
}
