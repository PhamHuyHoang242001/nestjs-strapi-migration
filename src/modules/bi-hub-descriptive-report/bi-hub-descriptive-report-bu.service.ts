import { standardizePagination } from '@common/utils';
import { BiHubCenter } from '@modules/databases/bi-hub-center.entity';
import { BiHubDepartment } from '@modules/databases/bi-hub-department.entity';
import { BiHubDivision } from '@modules/databases/bi-hub-division.entity';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { ReportViewer } from './bi-hub-descriptive-report.service';
import { parseIds, parseTexts, resolvePage, resolveSort } from './descriptive-query.helper';
import { CreateBuUnitDto, DeleteBuInfoDto, SearchBuInfoDto, UpdateBuUnitDto } from './dto';

export type BuLevel = 'division' | 'center' | 'department';
type BuUnit = BiHubDivision & { division_id?: number; center_id?: number };

const ENTITIES = { division: BiHubDivision, center: BiHubCenter, department: BiHubDepartment };
const TABLES: Record<BuLevel, string> = {
  division: 'bi_hub_divisions',
  center: 'bi_hub_centers',
  department: 'bi_hub_departments',
};
const CHILD: Partial<Record<BuLevel, BuLevel>> = { division: 'center', center: 'department' };
const SORT_MAP = { createdAt: 'created_at', created_at: 'created_at', updatedAt: 'updated_at', name: 'name' };

// Division > center > department, the "BU" part of a report
@Injectable()
export class BiHubDescriptiveReportBuService {
  constructor(private readonly dataSource: DataSource) {}

  async findAll(level: BuLevel, query: SearchBuInfoDto) {
    const { page, limit, offset } = resolvePage(query);
    const { column, dir } = resolveSort(query, SORT_MAP);
    const qb = this.repo(level).createQueryBuilder('unit').where('unit.is_deleted IS NOT TRUE');
    const keyword = query.keyword?.trim();
    if (keyword) {
      qb.andWhere('(unit.name ILIKE :keyword OR unit.description ILIKE :keyword)', { keyword: `%${keyword}%` });
    }
    const filters: Array<[string, number[]]> = [
      [level === 'division' ? 'id' : 'division_id', parseIds(query.divisionIds)],
      ...(level === 'division'
        ? []
        : ([[level === 'center' ? 'id' : 'center_id', parseIds(query.centerIds)]] as Array<[string, number[]]>)),
      ...(level === 'department' ? ([['id', parseIds(query.departmentIds)]] as Array<[string, number[]]>) : []),
    ];
    filters.forEach(([key, ids], index) => {
      if (ids.length) qb.andWhere(`unit.${key} IN (:...ids${index})`, { [`ids${index}`]: ids });
    });
    const [units, total] = await qb
      .orderBy(`unit.${column}`, dir)
      .addOrderBy('unit.id', 'DESC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();
    return {
      data: await this.withParents(units),
      meta: standardizePagination(total, units.length, limit, page),
    };
  }

  async findOne(level: BuLevel, id: number) {
    const [unit] = await this.withParents([await this.getUnit(level, id)]);
    return unit;
  }

  async create(level: BuLevel, dto: CreateBuUnitDto, userId: number) {
    const parents = await this.resolveParents(level, dto);
    const name = await this.assertNameFree(level, dto.name, parents);
    const unit = await this.repo(level).save({
      name,
      description: dto.description ?? '',
      ...parents,
      is_deleted: false,
      created_by_user_id: userId,
      updated_by_user_id: userId,
    });
    return this.findOne(level, unit.id);
  }

  async update(level: BuLevel, id: number, dto: UpdateBuUnitDto, viewer: ReportViewer) {
    const unit = await this.getUnit(level, id);
    this.assertOwner(unit, viewer);
    const parents = await this.resolveParents(level, {
      divisionId: dto.divisionId ?? unit.division_id,
      centerId: dto.centerId ?? unit.center_id,
    });
    const name = await this.assertNameFree(level, dto.name ?? unit.name, parents, id);
    await this.repo(level).update(id, {
      name,
      ...parents,
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      updated_by_user_id: viewer.userId,
    });
    return this.findOne(level, id);
  }

  async deleteOne(level: BuLevel, id: number, viewer: ReportViewer) {
    this.assertOwner(await this.getUnit(level, id), viewer);
    if (!(await this.softDeleteIfUnused(level, id))) throw new BadRequestException('Still used by a report or a lower unit');
    return null;
  }

  // Lowest level first, so a whole branch can go in one request. Failures are counted, not thrown.
  async deleteInfo(query: DeleteBuInfoDto, viewer: ReportViewer) {
    const requested: Array<[BuLevel, number[]]> = [
      ['department', parseIds(query.departmentIdsReq)],
      ['center', parseIds(query.centerIdsReq)],
      ['division', parseIds(query.divisionIdsReq)],
    ];
    if (requested.every(([, ids]) => !ids.length)) throw new BadRequestException('Missing IDs');
    let failed = 0;
    for (const [level, ids] of requested) {
      for (const id of ids) {
        const unit = await this.repo(level).findOne({ where: { id } });
        const allowed = !!unit && !unit.is_deleted && this.isOwner(unit, viewer);
        if (!allowed || !(await this.softDeleteIfUnused(level, id))) failed += 1;
      }
    }
    return { message: 'Deletion process completed.', errors: { delete_error: failed } };
  }

  // One row per division / center / department path
  async findInfo(query: SearchBuInfoDto) {
    const { page, limit, offset } = resolvePage(query);
    const { column, dir } = resolveSort(query, SORT_MAP);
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

  private repo(level: BuLevel): Repository<BuUnit> {
    return this.dataSource.getRepository(ENTITIES[level]) as unknown as Repository<BuUnit>;
  }

  private async getUnit(level: BuLevel, id: number): Promise<BuUnit> {
    const unit = await this.repo(level).findOne({ where: { id } });
    if (!unit || unit.is_deleted) throw new NotFoundException(`${level} not found`);
    return unit;
  }

  private isOwner(unit: BuUnit, viewer: ReportViewer): boolean {
    return viewer.isSuperAdmin || unit.created_by_user_id === viewer.userId;
  }

  private assertOwner(unit: BuUnit, viewer: ReportViewer): void {
    if (!this.isOwner(unit, viewer)) throw new ForbiddenException('Only the creator can change this record');
  }

  private async resolveParents(level: BuLevel, dto: { divisionId?: number; centerId?: number }) {
    if (level === 'division') return {};
    if (!dto.divisionId) throw new BadRequestException('Missing divisionId');
    await this.getUnit('division', dto.divisionId);
    if (level === 'center') return { division_id: dto.divisionId };
    if (!dto.centerId) throw new BadRequestException('Missing centerId');
    const center = await this.getUnit('center', dto.centerId);
    if (center.division_id !== dto.divisionId) throw new BadRequestException('Center is not in this division');
    return { division_id: dto.divisionId, center_id: dto.centerId };
  }

  // Names are unique among siblings, ignoring case
  private async assertNameFree(level: BuLevel, name: string, parents: Record<string, number>, exceptId = 0) {
    const value = name.trim();
    if (!value) throw new BadRequestException('Invalid name');
    const qb = this.repo(level)
      .createQueryBuilder('unit')
      .where('LOWER(unit.name) = LOWER(:value) AND unit.id <> :exceptId', { value, exceptId })
      .andWhere('unit.is_deleted IS NOT TRUE');
    const [key, parentId] = Object.entries(parents).pop() ?? [];
    if (key) qb.andWhere(`unit.${key} = :parentId`, { parentId });
    if (await qb.getExists()) throw new BadRequestException(`${level} name already exists`);
    return value;
  }

  // One statement, so nothing can start using the unit between the check and the delete
  private async softDeleteIfUnused(level: BuLevel, id: number): Promise<boolean> {
    const child = CHILD[level];
    const noChild = child
      ? `AND NOT EXISTS (SELECT 1 FROM ${TABLES[child]} ch
           WHERE ch.${level}_id = u.id AND ch.deleted_at IS NULL AND ch.is_deleted IS NOT TRUE)`
      : '';
    const [, affected] = await this.dataSource.query(
      `UPDATE ${TABLES[level]} u SET is_deleted = true, deleted_at = CURRENT_TIMESTAMP
       WHERE u.id = $1
         AND NOT EXISTS (SELECT 1 FROM bi_hub_reports r
           WHERE r.${level}_id = u.id AND r.deleted_at IS NULL AND r.is_deleted IS NOT TRUE)
         ${noChild}`,
      [id],
    );
    return affected > 0;
  }

  private async withParents(units: BuUnit[]) {
    const load = async (level: BuLevel, ids: Array<number | undefined>) => {
      const wanted = [...new Set(ids.filter((id): id is number => !!id))];
      if (!wanted.length) return new Map<number, { id: number; name: string }>();
      const rows = await this.dataSource.query(`SELECT id, name FROM ${TABLES[level]} WHERE id = ANY($1)`, [wanted]);
      return new Map<number, { id: number; name: string }>(rows.map((row) => [row.id, row]));
    };
    const [divisions, centers] = await Promise.all([
      load('division', units.map((unit) => unit.division_id)),
      load('center', units.map((unit) => unit.center_id)),
    ]);
    return units.map((unit) => ({
      id: unit.id,
      name: unit.name,
      description: unit.description,
      created_at: unit.created_at,
      updated_at: unit.updated_at,
      ...('division_id' in unit ? { bi_hub_division: divisions.get(unit.division_id) ?? null } : {}),
      ...('center_id' in unit ? { bi_hub_center: centers.get(unit.center_id) ?? null } : {}),
    }));
  }
}
