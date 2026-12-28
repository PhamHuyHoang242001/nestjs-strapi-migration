import { DataScope } from '@common/authorization/types/data-scope.types';
import { MaToolCstbRptProperty } from '@modules/databases/ma-tool-cstb-rpt-property.entity';
import { reportsInScope } from '@modules/ma-tool-config/report-config/report-scope.helper';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

// What a caller may download: reports allowed by data_access and the caller's own branches
@Injectable()
export class SbvReportAccessService {
  constructor(private readonly dataSource: DataSource) {}

  // The asked reports by code. Any report outside the caller's scope stops the request
  async requireReports(scope: DataScope | null, rptCodes: string[]): Promise<Map<string, MaToolCstbRptProperty>> {
    const wanted = [...new Set(rptCodes)];
    if (!wanted.length) return new Map();
    const rows = await reportsInScope(this.dataSource, scope)
      .andWhere('rpt.rpt_code = ANY(:wanted)', { wanted })
      .orderBy('rpt.id', 'ASC')
      .getMany();
    const reports = new Map(rows.map((row) => [row.rpt_code, row]));
    if (reports.size !== wanted.length) throw new ForbiddenException('No permission on a report');
    return reports;
  }

  async requireBranches(userId: number, sbvCodes: string[]): Promise<void> {
    const wanted = [...new Set(sbvCodes)];
    if (!wanted.length) return;
    const rows: Array<{ branch_sbv_code: string }> = await this.dataSource.query(
      `SELECT DISTINCT b.branch_sbv_code
       FROM ma_tool_mapping_user_branches m
       JOIN ma_tool_branch_configs b ON b.id = m.branch_id AND b.deleted_at IS NULL
       WHERE m.user_id = $1 AND m.deleted_at IS NULL AND m.is_primary IS NOT TRUE AND b.branch_sbv_code = ANY($2)`,
      [userId, wanted],
    );
    if (rows.length !== wanted.length) throw new ForbiddenException('No permission on a branch');
  }
}
