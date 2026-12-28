import type { DataScope } from '@common/authorization/types/data-scope.types';
import { standardizePagination } from '@common/utils';
import { parseIds, resolvePage, resolveSort } from '@modules/bi-hub-descriptive-report/descriptive-query.helper';
import { applyDataScope } from '@modules/data-access/helpers/data-scope-applier';
import { BiHubBiccDepartment } from '@modules/databases/bi-hub-bicc-department.entity';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, SelectQueryBuilder } from 'typeorm';
import { SearchBiccDepartmentConfigDto, SearchPortalBiccDepartmentDto } from './dto';
import { loadCreator } from './organization-unit-query.helper';
import { BICC_SORT_MAP, BICC_TABLE } from './organization.constants';

type S3Row = { bicc_department_id: number; id: number; bucket_name: string; description: string | null };

// Reads of BICC departments: the config screen sees all of them, the portal opens only those in the caller's scope.
// A `null` scope means no limit (super admin).
@Injectable()
export class BiccDepartmentConfigReadService {
  constructor(private readonly dataSource: DataSource) {}

  async findAll(query: SearchBiccDepartmentConfigDto, scope: DataScope | null) {
    const qb = this.baseQuery();
    const keyword = query.keyword?.trim();
    if (keyword) qb.andWhere('(dept.name ILIKE :keyword OR dept.code ILIKE :keyword)', { keyword: `%${keyword}%` });
    const s3Ids = parseIds(query.s3Ids);
    if (s3Ids.length) {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM bicc_departments_s3s l WHERE l.bicc_department_id = dept.id AND l.s3_id = ANY(:s3Ids))',
        { s3Ids },
      );
    }
    const { departments, meta } = await this.paginate(qb, query);
    const ids = departments.map((dept) => dept.id);
    const [openIds, buckets] = await Promise.all([this.findOpenIds(ids, scope), this.findBuckets(ids)]);
    return {
      data: departments.map((dept) => ({
        id: dept.id,
        name: dept.name,
        code: dept.code,
        url: dept.image || null,
        s3_buckets: buckets
          .filter((bucket) => bucket.bicc_department_id === dept.id)
          .map(({ id, bucket_name }) => ({ id, bucket_name })),
        createdAt: dept.created_at,
        updatedAt: dept.updated_at,
        is_enable: openIds.has(dept.id),
      })),
      meta,
    };
  }

  async findOne(id: number) {
    const dept = await this.getDepartment(id);
    const [createdBy, updatedBy, buckets] = await Promise.all([
      loadCreator(this.dataSource, dept.created_by_user_id),
      loadCreator(this.dataSource, dept.updated_by_user_id),
      this.findBuckets([id]),
    ]);
    return {
      data: {
        id: dept.id,
        name: dept.name,
        code: dept.code,
        bicc_department_status: dept.status,
        image: dept.image ? { url: dept.image } : null,
        s3_buckets: buckets.map((bucket) => ({
          id: bucket.id,
          bucket_name: bucket.bucket_name,
          description: bucket.description,
        })),
        createdBy,
        updatedBy,
        createdAt: dept.created_at,
        updatedAt: dept.updated_at,
      },
    };
  }

  // Every department is listed and `is_enable` tells which ones the caller can open: the portal shows the others greyed
  async findPortalList(query: SearchPortalBiccDepartmentDto, scope: DataScope | null) {
    const qb = this.baseQuery();
    const keyword = query.keyword?.trim();
    if (keyword) qb.andWhere('dept.name ILIKE :keyword', { keyword: `%${keyword}%` });
    if (query.isEnable === 'true') applyDataScope(qb, 'dept', BICC_TABLE, scope);
    const { departments, meta } = await this.paginate(qb, query);
    const ids = departments.map((dept) => dept.id);
    const openIds = await this.findOpenIds(ids, scope);
    return { data: departments.map((dept) => ({ ...this.toCard(dept), is_enable: openIds.has(dept.id) })), meta };
  }

  async findPortalOne(id: number, scope: DataScope | null) {
    const dept = await this.getDepartment(id);
    if (!(await this.findOpenIds([id], scope)).has(id)) throw new ForbiddenException('No permission');
    return { data: this.toCard(dept) };
  }

  async getDepartment(id: number): Promise<BiHubBiccDepartment> {
    const dept = await this.baseQuery().andWhere('dept.id = :id', { id }).getOne();
    if (!dept) throw new NotFoundException('BICC Department not found');
    return dept;
  }

  private toCard(dept: BiHubBiccDepartment) {
    return { id: dept.id, name: dept.name, code: dept.code, url: dept.image || null };
  }

  private baseQuery(): SelectQueryBuilder<BiHubBiccDepartment> {
    return this.dataSource.createQueryBuilder(BiHubBiccDepartment, 'dept').where('dept.is_deleted IS NOT TRUE');
  }

  private async paginate(qb: SelectQueryBuilder<BiHubBiccDepartment>, query: SearchBiccDepartmentConfigDto) {
    const { page, limit, offset } = resolvePage(query);
    const { column, dir } = resolveSort(query, BICC_SORT_MAP);
    const [departments, total] = await qb
      .orderBy(`dept.${column}`, dir)
      .addOrderBy('dept.id', 'DESC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();
    return { departments, meta: standardizePagination(total, departments.length, limit, page) };
  }

  // Which of `ids` are inside the caller's record scope
  private async findOpenIds(ids: number[], scope: DataScope | null): Promise<Set<number>> {
    if (scope === null || !ids.length) return new Set(ids);
    const qb = this.baseQuery().select('dept.id', 'id').andWhere('dept.id = ANY(:ids)', { ids });
    applyDataScope(qb, 'dept', BICC_TABLE, scope);
    const rows = await qb.getRawMany<{ id: number }>();
    return new Set(rows.map((row) => Number(row.id)));
  }

  // The bucket's own columns belong to the S3 module. `description` is read through JSON so this
  // also works on a database where that column was not added yet.
  private findBuckets(departmentIds: number[]): Promise<S3Row[]> {
    if (!departmentIds.length) return Promise.resolve([]);
    return this.dataSource.query(
      `SELECT l.bicc_department_id, s.id, s.bucket_name, to_jsonb(s)->>'description' AS description
       FROM bicc_departments_s3s l
       INNER JOIN ma_tool_s3 s ON s.id = l.s3_id AND s.deleted_at IS NULL AND s.is_deleted IS NOT TRUE
       WHERE l.bicc_department_id = ANY($1) ORDER BY s.id`,
      [departmentIds],
    );
  }
}
