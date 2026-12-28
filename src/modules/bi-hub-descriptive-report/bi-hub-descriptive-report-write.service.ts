import { OwnerScopeResolverService } from '@common/authorization/services/owner-scope-resolver.service';
import type { DataScope } from '@common/authorization/types/data-scope.types';
import { DATA_ACCESS_TABLE } from '@common/enums';
import { BiHubDescriptiveReport } from '@modules/databases/bi-hub-descriptive-report.entity';
import { BiHubDescriptiveReportPic } from '@modules/databases/bi-hub-descriptive-report-pic.entity';
import { BiHubDescriptiveReportSupporter } from '@modules/databases/bi-hub-descriptive-report-supporter.entity';
import { BiHubHistoryReport } from '@modules/databases/bi-hub-history-report.entity';
import { BiHubReportFile } from '@modules/databases/bi-hub-report-file.entity';
import { applyDataScope } from '@modules/data-access/helpers/data-scope-applier';
import { CreatorAccessGrantService } from '@modules/data-access/services/creator-access-grant.service';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { BiHubDescriptiveReportPeopleService } from './bi-hub-descriptive-report-people.service';
import { BiHubDescriptiveReportService, ReportViewer } from './bi-hub-descriptive-report.service';
import { parseIds } from './descriptive-query.helper';
import { adhocProgress, assertCreateRules, resolveFile } from './descriptive-report-rules.helper';
import { buildChangeLog, buildSnapshot, diffSnapshots, FILE_CHANGE_KEY } from './descriptive-report-snapshot.helper';
import {
  buildBuName,
  getBiccCode,
  loadFullReport,
  setLabels,
  toHistoryRow,
  toReportColumns,
} from './descriptive-report-write.helper';
import { DESCRIPTIVE_VERB, MAX_LABELS, REPORT_TABLE } from './descriptive-report.constants';
import { CreateDescriptiveReportDto, UpdateDescriptiveReportDto } from './dto';

type ReportColumns = Partial<BiHubDescriptiveReport>;

@Injectable()
export class BiHubDescriptiveReportWriteService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly readService: BiHubDescriptiveReportService,
    private readonly people: BiHubDescriptiveReportPeopleService,
    private readonly creatorAccessGrant: CreatorAccessGrantService,
    private readonly ownerScope: OwnerScopeResolverService,
  ) {}

  async create(dto: CreateDescriptiveReportDto, viewer: ReportViewer) {
    if (!viewer.isSuperAdmin) {
      const allowed = await this.ownerScope.canCreateUnderParent(
        viewer.userId,
        DATA_ACCESS_TABLE.BI_HUB_BICC_DEPARTMENTS,
        dto.biccDepartment,
        DESCRIPTIVE_VERB.CREATE,
      );
      if (!allowed) throw new ForbiddenException('Out of create scope for bi_hub_bicc_departments');
    }
    assertCreateRules(dto);
    const file = dto.file ? resolveFile(dto.file) : null;
    const { userId } = viewer;

    const result = await this.dataSource.transaction(async (manager) => {
      const columns = toReportColumns(dto);
      const biccCode = await getBiccCode(manager, dto.biccDepartment);
      const saved = await manager.save(
        manager.create(BiHubDescriptiveReport, {
          ...columns,
          bu_name: await buildBuName(manager, columns as Required<ReportColumns>),
          version: 0,
          is_change_link: !!file,
          ...(dto.reportType === 'adhoc' || file ? { progress_status: adhocProgress(!!file, dto.dueDate ?? null) } : {}),
          is_deleted: false,
          created_by_user_id: userId,
          updated_by_user_id: userId,
        } as ReportColumns),
      );
      if (file) await this.addFile(manager, saved.id, file);
      if (dto.labels?.length) await setLabels(manager, saved.id, dto.labels, []);
      await this.people.replaceLinks(manager, BiHubDescriptiveReportPic, saved.id, dto.pic);
      if (dto.subAdmin) {
        await this.people.replaceLinks(manager, BiHubDescriptiveReportSupporter, saved.id, dto.subAdmin);
      }

      // The code is numbered by the first history row, so that row is reserved before the code exists
      const history = await manager.save(manager.create(BiHubHistoryReport, { report_id: saved.id, action: 'create' }));
      const code = `BICC_${biccCode}_${history.id}`;
      await manager.update(BiHubDescriptiveReport, saved.id, { code, original_report_id: history.id });

      const { report, people } = await this.loadWithPeople(manager, saved.id);
      await manager.save(BiHubHistoryReport, {
        id: history.id,
        ...toHistoryRow(report, people, {
          action: 'create',
          userId,
          changeLog: buildChangeLog(buildSnapshot(report, people)),
          isChangeLink: !!file,
        }),
      });
      const granted = await this.creatorAccessGrant.grantCreatorAccess(manager, {
        tableName: REPORT_TABLE,
        dataId: saved.id,
        userId,
      });
      return { id: saved.id, code, granted };
    });

    // After commit, so no request caches the state from before the grant
    if (result.granted) this.creatorAccessGrant.invalidateUserCache(userId).catch(() => {});
    return { id: result.id, code: result.code };
  }

  async update(id: number, dto: UpdateDescriptiveReportDto, userId: number, scope: DataScope | null) {
    await this.readService.assertAccessible(id, scope);
    if (dto.labels && dto.labels.length > MAX_LABELS) throw new BadRequestException('Too many labels');
    const file = dto.file ? resolveFile(dto.file) : null;

    return this.dataSource.transaction(async (manager) => {
      // Two updates at once would otherwise hand out the same version number
      await manager.findOne(BiHubDescriptiveReport, {
        where: { id },
        select: { id: true },
        lock: { mode: 'pessimistic_write' },
      });
      const { report: existing, people: oldPeople } = await this.loadWithPeople(manager, id);
      const before = buildSnapshot(existing, oldPeople);

      const columns: ReportColumns = { ...toReportColumns(dto), updated_by_user_id: userId, is_change_link: !!dto.file };
      if (dto.division || dto.center || dto.department) {
        columns.bu_name = await buildBuName(manager, { ...existing, ...columns } as BiHubDescriptiveReport);
      }
      const movesDepartment = !!dto.biccDepartment && dto.biccDepartment !== existing.bicc_department_id;
      if (movesDepartment || dto.file) {
        Object.assign(columns, await this.nextCode(manager, existing, dto, movesDepartment));
      }
      if (dto.file && existing.report_type === 'adhoc') {
        columns.progress_status = adhocProgress(!!file, columns.due_date ?? existing.due_date) as any;
      }
      await manager.update(BiHubDescriptiveReport, id, columns);

      if (dto.file) {
        await manager.update(BiHubReportFile, { bi_hub_report_id: id, lastest_version: true }, { lastest_version: false });
        if (file) await this.addFile(manager, id, file);
      }
      if (dto.labels) {
        const current = existing.labels.map((label) => label.id);
        await setLabels(manager, id, dto.labels, current);
      }
      if (dto.pic) await this.people.replaceLinks(manager, BiHubDescriptiveReportPic, id, dto.pic);
      if (dto.subAdmin) await this.people.replaceLinks(manager, BiHubDescriptiveReportSupporter, id, dto.subAdmin);

      const { report, people } = await this.loadWithPeople(manager, id);
      const after = buildSnapshot(report, people);
      const changed = diffSnapshots(before, after);
      if (changed.length) {
        const row = toHistoryRow(report, people, {
          action: 'update',
          userId,
          changeLog: buildChangeLog(after, before, changed),
          isChangeLink: changed.includes(FILE_CHANGE_KEY),
        });
        await manager.save(manager.create(BiHubHistoryReport, row));
      }
      return { id, code: report.code };
    });
  }

  async deleteOne(id: number, scope: DataScope | null) {
    await this.readService.assertAccessible(id, scope);
    await this.softDelete([id]);
    return { message: 'Delete success' };
  }

  // Ids that are missing or out of scope are counted as errors, the rest are deleted
  async deleteMany(ids: string, scope: DataScope | null) {
    const requested = parseIds(ids);
    if (!requested.length) throw new BadRequestException('Invalid IDs');
    const qb = this.dataSource
      .createQueryBuilder(BiHubDescriptiveReport, 'report')
      .select('report.id')
      .where('report.id IN (:...requested)', { requested })
      .andWhere('report.is_deleted IS NOT TRUE');
    applyDataScope(qb, 'report', REPORT_TABLE, scope);
    const deletable = (await qb.getMany()).map((report) => report.id);
    if (deletable.length) await this.softDelete(deletable);
    return { success: deletable.length, error: requested.length - deletable.length };
  }

  // Both columns: some readers check is_deleted, others deleted_at
  private softDelete(ids: number[]) {
    return this.dataSource.manager.update(
      BiHubDescriptiveReport,
      { id: In(ids) },
      { is_deleted: true, deleted_at: new Date() },
    );
  }

  // A new file is a new version of the original report; moving department alone keeps the version
  private async nextCode(
    manager: EntityManager,
    existing: BiHubDescriptiveReport,
    dto: UpdateDescriptiveReportDto,
    movesDepartment: boolean,
  ): Promise<ReportColumns> {
    const biccCode = movesDepartment ? await getBiccCode(manager, dto.biccDepartment) : existing.bicc_department?.code;
    const version = existing.version ?? 0;
    if (dto.file) {
      const next = version + 1;
      return { version: next, code: `BICC_${biccCode}_${existing.original_report_id ?? existing.id}_V${next}` };
    }
    return { code: `BICC_${biccCode}_${existing.id}${version > 0 ? `_V${version}` : ''}` };
  }

  private addFile(manager: EntityManager, reportId: number, file: { file_url: string; file_name: string; type: string }) {
    return manager.save(manager.create(BiHubReportFile, { ...file, lastest_version: true, bi_hub_report_id: reportId }));
  }

  private async loadWithPeople(manager: EntityManager, id: number) {
    const report = await loadFullReport(manager, id);
    if (!report) throw new NotFoundException('Report not found');
    return { report, people: (await this.people.getPeople([report], manager)).get(id) };
  }
}
