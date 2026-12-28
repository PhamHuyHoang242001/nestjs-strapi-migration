import { standardizePagination } from '@common/utils';
import { ReportViewer } from '@modules/bi-hub-descriptive-report/bi-hub-descriptive-report.service';
import { parseIds, resolvePage, resolveSort } from '@modules/bi-hub-descriptive-report/descriptive-query.helper';
import { BiHubCenter } from '@modules/databases/bi-hub-center.entity';
import { BiHubDepartment } from '@modules/databases/bi-hub-department.entity';
import { BiHubDivision } from '@modules/databases/bi-hub-division.entity';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { CreateBuUnitDto, SearchBuInfoDto, UpdateBuUnitDto } from './dto';
import { applyDivisionFilters, BuUnit, loadCreator, toUnitRows } from './organization-unit-query.helper';
import { UNIT_SORT_MAP, UNIT_TABLES, UnitLevel } from './organization.constants';

const ENTITIES = { division: BiHubDivision, center: BiHubCenter, department: BiHubDepartment };
const CHILD: Partial<Record<UnitLevel, UnitLevel>> = { division: 'center', center: 'department' };

// Division, center and department, the "BU" part of a report
@Injectable()
export class OrganizationUnitService {
  constructor(private readonly dataSource: DataSource) {}

  async findAll(level: UnitLevel, query: SearchBuInfoDto) {
    const { page, limit, offset } = resolvePage(query);
    const { column, dir } = resolveSort(query, UNIT_SORT_MAP);
    const qb = this.repo(level).createQueryBuilder('unit').where('unit.is_deleted IS NOT TRUE');
    if (level === 'division') {
      applyDivisionFilters(qb, query);
    } else {
      const keyword = query.keyword?.trim();
      if (keyword) {
        qb.andWhere('(unit.name ILIKE :keyword OR unit.description ILIKE :keyword)', { keyword: `%${keyword}%` });
      }
      const filters: Record<string, number[]> = {
        division_id: parseIds(query.divisionIds),
        [level === 'center' ? 'id' : 'center_id']: parseIds(query.centerIds),
        ...(level === 'department' ? { id: parseIds(query.departmentIds) } : {}),
      };
      for (const [key, ids] of Object.entries(filters)) {
        if (ids.length) qb.andWhere(`unit.${key} IN (:...${key})`, { [key]: ids });
      }
    }
    const [units, total] = await qb
      .orderBy(`unit.${column}`, dir)
      .addOrderBy('unit.id', 'DESC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();
    return {
      data: await toUnitRows(this.dataSource, level, units, query),
      meta: standardizePagination(total, units.length, limit, page),
    };
  }

  async findOne(level: UnitLevel, id: number) {
    const unit = await this.getUnit(level, id);
    const [[row], createdBy] = await Promise.all([
      toUnitRows(this.dataSource, level, [unit]),
      loadCreator(this.dataSource, unit.created_by_user_id),
    ]);
    return { ...row, createdBy };
  }

  async create(level: UnitLevel, dto: CreateBuUnitDto, userId: number) {
    const parents = await this.resolveParents(level, dto);
    const name = await this.assertNameFree(level, dto.name, parents);
    const unit = await this.repo(level).save({
      name,
      description: dto.description ?? '',
      ...parents,
      status: 'active',
      is_deleted: false,
      created_by_user_id: userId,
      updated_by_user_id: userId,
    });
    return this.findOne(level, unit.id);
  }

  async update(level: UnitLevel, id: number, dto: UpdateBuUnitDto, viewer: ReportViewer) {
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

  async deleteOne(level: UnitLevel, id: number, viewer: ReportViewer) {
    this.assertOwner(await this.getUnit(level, id), viewer);
    if (!(await this.softDeleteIfUnused(level, id))) throw new BadRequestException('Still used by a report or a lower unit');
    return null;
  }

  // Same rules as `deleteOne`, but answers false instead of throwing
  async deleteIfAllowed(level: UnitLevel, id: number, viewer: ReportViewer): Promise<boolean> {
    const unit = await this.repo(level).findOne({ where: { id } });
    if (!unit || unit.is_deleted || !this.isOwner(unit, viewer)) return false;
    return this.softDeleteIfUnused(level, id);
  }

  private repo(level: UnitLevel): Repository<BuUnit> {
    return this.dataSource.getRepository(ENTITIES[level]) as unknown as Repository<BuUnit>;
  }

  private async getUnit(level: UnitLevel, id: number): Promise<BuUnit> {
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

  private async resolveParents(level: UnitLevel, dto: { divisionId?: number; centerId?: number }) {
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
  private async assertNameFree(level: UnitLevel, name: string, parents: Record<string, number>, exceptId = 0) {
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
  private async softDeleteIfUnused(level: UnitLevel, id: number): Promise<boolean> {
    const child = CHILD[level];
    const noChild = child
      ? `AND NOT EXISTS (SELECT 1 FROM ${UNIT_TABLES[child]} ch
           WHERE ch.${level}_id = u.id AND ch.deleted_at IS NULL AND ch.is_deleted IS NOT TRUE)`
      : '';
    const [, affected] = await this.dataSource.query(
      `UPDATE ${UNIT_TABLES[level]} u SET is_deleted = true, deleted_at = CURRENT_TIMESTAMP
       WHERE u.id = $1
         AND NOT EXISTS (SELECT 1 FROM bi_hub_reports r
           WHERE r.${level}_id = u.id AND r.deleted_at IS NULL AND r.is_deleted IS NOT TRUE)
         ${noChild}`,
      [id],
    );
    return affected > 0;
  }
}
