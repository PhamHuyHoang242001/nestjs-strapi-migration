import { OwnerScopeResolverService } from '@common/authorization/services/owner-scope-resolver.service';
import { PermissionCacheService } from '@common/authorization/services/permission-cache.service';
import type { DataScope } from '@common/authorization/types/data-scope.types';
import { DATA_ACCESS_TABLE } from '@common/enums';
import {
  appendReportCode,
  isExternalTransformFile,
  TransformFileModel,
  TransformFileRequest,
  TransformFileResolver,
  TransformFileResult,
} from '@common/transform-file';
import { RequestInfo } from '@common/types/request-with-info';
import { BiDescriptiveLog } from '@modules/databases/bi-descriptive-log.entity';
import {
  BiDiagnosticLogActionEnum,
  BiDiagnosticLogClientTypeEnum,
  BiDiagnosticLogStatusEnum,
  BiDiagnosticLogTableEnum,
} from '@modules/databases/bi-diagnostic-log.entity';
import { BiHubDescriptiveReport } from '@modules/databases/bi-hub-descriptive-report.entity';
import { BiHubHistoryReport } from '@modules/databases/bi-hub-history-report.entity';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DESCRIPTIVE_VERB, REPORT_TABLE } from './descriptive-report.constants';

const ROOT_TABLE = DATA_ACCESS_TABLE.BI_HUB_BICC_DEPARTMENTS;

// Opens the file of a report or of one history row, with the same access rule as viewing the report
@Injectable()
export class DescriptiveTransformFileResolver implements TransformFileResolver {
  constructor(
    private readonly dataSource: DataSource,
    private readonly permissionCache: PermissionCacheService,
    private readonly ownerScope: OwnerScopeResolverService,
  ) {}

  supports(model: TransformFileModel): boolean {
    return (
      model === TransformFileModel.BI_DESCRIPTIVE_REPORT || model === TransformFileModel.BI_DESCRIPTIVE_HISTORY_REPORT
    );
  }

  // This route has no permission guard, so the verb and the record scope are resolved here
  async authorize(request: TransformFileRequest): Promise<void> {
    const userId = Number(request.info?.user?.id);
    if (!userId) throw new ForbiddenException('User not authenticated');

    const hasVerb = await this.permissionCache.hasPermission(userId, DESCRIPTIVE_VERB.VIEW);
    if (!hasVerb && !(await this.ownerScope.getUserImpliedVerbs(userId)).has(DESCRIPTIVE_VERB.VIEW)) {
      throw new ForbiddenException('No permission');
    }
    // Someone who has the verb only by owning a department must not use single-record grants
    const explicit = hasVerb
      ? await this.permissionCache.getAccessibleRecords(userId, REPORT_TABLE, DESCRIPTIVE_VERB.VIEW)
      : [];
    const rootIds = await this.ownerScope.getOwnedRoots(userId, ROOT_TABLE);
    request.dataScope = { explicit, ownedRoots: rootIds.length ? { rootTable: ROOT_TABLE, rootIds } : null };
  }

  async transform(request: TransformFileRequest): Promise<TransformFileResult> {
    const { id, info } = request;
    // authorize() always sets a scope; without one nothing is accessible
    const scope = request.dataScope ?? { explicit: [], ownedRoots: null };
    return request.model === TransformFileModel.BI_DESCRIPTIVE_REPORT
      ? this.openReport(id, info, scope)
      : this.openHistory(id, info, scope);
  }

  private async openReport(id: number, info: RequestInfo, scope: DataScope): Promise<TransformFileResult> {
    await this.assertCanAccess(id, scope, info);
    const report = await this.dataSource
      .createQueryBuilder(BiHubDescriptiveReport, 'report')
      .leftJoinAndSelect('report.files', 'file', 'file.lastest_version = true')
      .where('report.id = :id', { id })
      .andWhere('report.is_deleted IS NOT TRUE')
      .getOne();
    const file = report?.files?.[0];
    if (!report || !file?.file_url) throw new NotFoundException('Report file not found');

    await this.dataSource.query('UPDATE bi_hub_reports SET total_view = COALESCE(total_view, 0) + 1 WHERE id = $1', [id]);
    await this.writeLog(info, { id, name: report.name, url: file.file_url, type: file.type });
    return this.toResult(file.file_url, file.type, report.code);
  }

  private async openHistory(id: number, info: RequestInfo, scope: DataScope): Promise<TransformFileResult> {
    const history = await this.dataSource
      .createQueryBuilder(BiHubHistoryReport, 'history')
      .innerJoin('history.report', 'report', 'report.is_deleted IS NOT TRUE')
      .where('history.id = :id', { id })
      .getOne();
    if (!history) throw new NotFoundException('History report not found');
    await this.assertCanAccess(history.report_id, scope, info);
    if (!history.report_files_url) throw new NotFoundException('History file not found');

    await this.writeLog(info, {
      id,
      report_id: history.report_id,
      url: history.report_files_url,
      type: history.report_files_type,
    });
    return this.toResult(history.report_files_url, history.report_files_type, history.code);
  }

  private toResult(url: string, type: string, code: string): TransformFileResult {
    return { url: isExternalTransformFile(type) ? appendReportCode(url, code) : url, type };
  }

  private async assertCanAccess(reportId: number, scope: DataScope, info: RequestInfo): Promise<void> {
    if (scope.explicit.includes(reportId)) return;
    const userId = Number(info?.user?.id);
    if (scope.ownedRoots && (await this.ownerScope.isInOwnedScope(userId, REPORT_TABLE, reportId))) return;
    throw new ForbiddenException('No permission');
  }

  private async writeLog(info: RequestInfo, newData: Record<string, unknown>): Promise<void> {
    try {
      await this.dataSource.manager.save(BiDescriptiveLog, {
        action: BiDiagnosticLogActionEnum.DOWNLOAD,
        client_email: info.user?.email as string,
        client_type: BiDiagnosticLogClientTypeEnum.USER,
        ip_address: info.ip,
        uri: info.url,
        log_status: BiDiagnosticLogStatusEnum.SUCCESS,
        old_data: {},
        new_data: newData,
        table: BiDiagnosticLogTableEnum.REPORT,
      });
    } catch {
      // The file must still open when the log table is unavailable
    }
  }
}
