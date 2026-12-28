import { standardizePagination } from '@common/utils';
import { ReportViewer } from '@modules/bi-hub-descriptive-report/bi-hub-descriptive-report.service';
import {
  parseIds,
  parseTexts,
  resolvePage,
  resolveSort,
} from '@modules/bi-hub-descriptive-report/descriptive-query.helper';
import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DeleteBuInfoDto, SearchBuInfoDto } from './dto';
import { OrganizationUnitService } from './organization-unit.service';
import { UNIT_SORT_MAP, UnitLevel } from './organization.constants';

// Division > center > department paths, one row per path
@Injectable()
export class OrganizationInfoService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly units: OrganizationUnitService,
  ) {}

  // Lowest level first, so a whole branch can go in one request. Failures are counted, not thrown.
  async deleteInfo(query: DeleteBuInfoDto, viewer: ReportViewer) {
    const requested: Array<[UnitLevel, number[]]> = [
      ['department', parseIds(query.departmentIdsReq)],
      ['center', parseIds(query.centerIdsReq)],
      ['division', parseIds(query.divisionIdsReq)],
    ];
    if (requested.every(([, ids]) => !ids.length)) throw new BadRequestException('Missing IDs');
    let failed = 0;
    for (const [level, ids] of requested) {
      for (const id of ids) {
        if (!(await this.units.deleteIfAllowed(level, id, viewer))) failed += 1;
      }
    }
    return { message: 'Deletion process completed.', errors: { delete_error: failed } };
  }

  // One row per division / center / department path
  async findInfo(query: SearchBuInfoDto) {
    const { page, limit, offset } = resolvePage(query);
    const { column, dir } = resolveSort(query, UNIT_SORT_MAP);
    const params: unknown[] = [];
    const conditions = ['d.deleted_at IS NULL', 'd.is_deleted IS NOT TRUE'];
    const whereIn = (field: string, values: unknown[], type: 'int' | 'text') => {
      if (!values.length) return;
      params.push(values);
      conditions.push(`${field} = ANY($${params.length}::${type}[])`);
    };
    whereIn('d.id', parseIds(query.divisionIds), 'int');
    whereIn('c.id', parseIds(query.centerIds), 'int');
    whereIn('dept.id', parseIds(query.departmentIds), 'int');
    whereIn('d.name', parseTexts(query.divisionsName), 'text');
    whereIn('c.name', parseTexts(query.centersName), 'text');
    whereIn('dept.name', parseTexts(query.departmentsName), 'text');
    whereIn('d.description', parseTexts(query.divisionsDescription), 'text');
    whereIn('c.description', parseTexts(query.centersDescription), 'text');
    whereIn('dept.description', parseTexts(query.departmentsDescription), 'text');
    if (query.existingDepartment && !['0', 'false'].includes(query.existingDepartment)) {
      conditions.push('dept.id IS NOT NULL');
    }
    const keyword = query.keyword?.trim();
    if (keyword) {
      params.push(`%${keyword}%`);
      const fields = ['d.name', 'd.description', 'c.name', 'c.description', 'dept.name', 'dept.description'];
      const matches = [...fields, `CONCAT_WS('_', d.name, c.name, dept.name)`].map((f) => `${f} ILIKE $${params.length}`);
      conditions.push(`(${matches.join(' OR ')})`);
    }
    const from = `
      FROM bi_hub_divisions d
      LEFT JOIN bi_hub_centers c ON c.division_id = d.id AND c.deleted_at IS NULL AND c.is_deleted IS NOT TRUE
      LEFT JOIN bi_hub_departments dept
        ON dept.center_id = c.id AND dept.deleted_at IS NULL AND dept.is_deleted IS NOT TRUE
      WHERE ${conditions.join(' AND ')}`;
    const [rows, [{ count }]] = await Promise.all([
      this.dataSource.query(
        `SELECT d.id AS division_id, d.name AS division_name, d.description AS division_description,
                d.created_at AS division_created_at, d.updated_at AS division_updated_at,
                d.created_by_user_id AS division_created_by_id, d.updated_by_user_id AS division_updated_by_id,
                c.id AS center_id, c.name AS center_name, c.description AS center_description,
                dept.id AS department_id, dept.name AS department_name, dept.description AS department_description,
                CONCAT_WS('_', d.name, c.name, dept.name) AS bu_name
         ${from}
         ORDER BY d.${column} ${dir}, d.id DESC, c.id, dept.id
         LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      this.dataSource.query(`SELECT COUNT(*)::int AS count ${from}`, params),
    ]);
    return { data: rows, meta: standardizePagination(count, rows.length, limit, page) };
  }
}
