import { BiHubDescriptiveReport } from '@modules/databases/bi-hub-descriptive-report.entity';
import { SelectQueryBuilder } from 'typeorm';
import { parseDate, parseIds } from './descriptive-query.helper';
import { ReportFilterDto } from './dto';

// Filters shared by the report list and the Excel export, so both return the same reports.
// Aliases expected on the query: report, division, center, department.
// Links are matched by subquery, not by the joined rows, so a matched report keeps ALL its labels and PICs.
export function applyReportFilters(
  qb: SelectQueryBuilder<BiHubDescriptiveReport>,
  query: ReportFilterDto & { biccDepartmentId?: string },
  viewerId: number | null,
): void {
  const keyword = query.keyword?.trim();
  if (keyword) {
    const columns = [
      ...['name', 'code', 'description', 'txt_dim', 'txt_fact', 'requester', 'bu_name'].map((c) => `report.${c}`),
      'division.name',
      'center.name',
      'department.name',
    ];
    qb.andWhere(`(${columns.map((column) => `${column} ILIKE :keyword`).join(' OR ')})`, { keyword: `%${keyword}%` });
  }

  const equals: Record<string, string | undefined> = {
    report_status: query.reportStatus,
    report_type: query.reportType,
    regular_type: query.regularType,
    frequency_order_date: query.frequency,
    progress_status: query.progressStatus,
  };
  for (const [column, value] of Object.entries(equals)) {
    if (value) qb.andWhere(`report.${column} = :${column}`, { [column]: value });
  }

  const ranges: Array<[string, string, string | undefined]> = [
    ['order_date', '>=', query.fromOrderDate],
    ['order_date', '<=', query.toOrderDate],
    ['sending_date', '>=', query.fromSendingDate],
    ['sending_date', '<=', query.toSendingDate],
  ];
  ranges.forEach(([column, operator, value], index) => {
    if (value) qb.andWhere(`report.${column} ${operator} :range${index}`, { [`range${index}`]: parseDate(value) });
  });

  const departmentIds = parseIds(query.biccDepartmentId);
  if (departmentIds.length) qb.andWhere('report.bicc_department_id IN (:...departmentIds)', { departmentIds });

  const updatedByIds = parseIds(query.updatedByIds);
  if (updatedByIds.length) qb.andWhere('report.updated_by_user_id IN (:...updatedByIds)', { updatedByIds });

  whereRelated(qb, 'labels', parseIds(query.labelIds));
  whereRelated(qb, 'tags', parseIds(query.tagIds));
  whereUserLinked(qb, 'bi_hub_report_pics', parseIds(query.picIds));
  whereUserLinked(qb, 'bi_hub_report_supporters', parseIds(query.subAdminIds));

  if (query.isFavourite && !['0', 'false'].includes(query.isFavourite)) {
    qb.andWhere(
      `EXISTS (SELECT 1 FROM bi_hub_favourites fav
               WHERE fav.bi_hub_report_id = report.id AND fav.user_id = :viewerId AND fav.deleted_at IS NULL)`,
      { viewerId },
    );
  }
}

function whereRelated(qb: SelectQueryBuilder<BiHubDescriptiveReport>, relation: 'labels' | 'tags', ids: number[]): void {
  if (!ids.length) return;
  const matched = qb
    .subQuery()
    .select(`by_${relation}.id`)
    .from(BiHubDescriptiveReport, `by_${relation}`)
    .innerJoin(`by_${relation}.${relation}`, `${relation}_item`)
    .where(`${relation}_item.id IN (:...${relation}Ids)`)
    .getQuery();
  qb.andWhere(`report.id IN ${matched}`, { [`${relation}Ids`]: ids });
}

// `table` is an internal constant, never user input
function whereUserLinked(qb: SelectQueryBuilder<BiHubDescriptiveReport>, table: string, ids: number[]): void {
  if (!ids.length) return;
  qb.andWhere(
    `EXISTS (SELECT 1 FROM ${table} l
             WHERE l.bi_hub_report_id = report.id AND l.deleted_at IS NULL AND l.user_id IN (:...${table}Ids))`,
    { [`${table}Ids`]: ids },
  );
}
