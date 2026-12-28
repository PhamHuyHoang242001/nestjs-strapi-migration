import { DataScope } from '@common/authorization/types/data-scope.types';
import { DATA_ACCESS_TABLE } from '@common/enums';
import { applyDataScope } from '@modules/data-access/helpers/data-scope-applier';
import { MaToolCstbRptProperty } from '@modules/databases/ma-tool-cstb-rpt-property.entity';
import { DataSource } from 'typeorm';

export const REPORT_CONFIG_TABLE = DATA_ACCESS_TABLE.MA_TOOL_CSTB_RPT_PROPERTIES;
export const REPORT_VIEW = 'perm_report_view';

// Reports the caller may open: the same data_access rules as GET /ma-tool/report
export function reportsInScope(dataSource: DataSource, scope: DataScope | null) {
  const qb = dataSource
    .getRepository(MaToolCstbRptProperty)
    .createQueryBuilder('rpt')
    .select(['rpt.id', 'rpt.rpt_code', 'rpt.frq_code', 'rpt.branch_rpt_ind'])
    .where('rpt.is_deleted IS NOT TRUE');
  applyDataScope(qb, 'rpt', REPORT_CONFIG_TABLE, scope);
  return qb;
}

export async function loadSbvCodes(dataSource: DataSource, rptCodes: string[]): Promise<Map<string, string>> {
  const codes = [...new Set(rptCodes.filter(Boolean))];
  if (!codes.length) return new Map();
  const rows: Array<{ rpt_code: string; rpt_code_sbv: string }> = await dataSource.query(
    `SELECT rpt_code, rpt_code_sbv FROM ma_tool_cstb_rpt_export_mappings
     WHERE rpt_code = ANY($1) AND deleted_at IS NULL ORDER BY id`,
    [codes],
  );
  return new Map(rows.map((row) => [row.rpt_code, row.rpt_code_sbv]));
}
