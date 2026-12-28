import { parseIds, parseTexts } from '@modules/bi-hub-descriptive-report/descriptive-query.helper';
import { BiHubDivision } from '@modules/databases/bi-hub-division.entity';
import { DataSource, SelectQueryBuilder } from 'typeorm';
import { SearchBuInfoDto } from './dto';
import { UNIT_TABLES, UnitLevel } from './organization.constants';

export type BuUnit = BiHubDivision & { division_id?: number; center_id?: number };
type NamedRow = { id: number; name: string; description?: string; parent_id?: number };

const alive = (alias: string) => `${alias}.deleted_at IS NULL AND ${alias}.is_deleted IS NOT TRUE`;
const CENTERS_OF_UNIT = `SELECT 1 FROM bi_hub_centers c WHERE c.division_id = unit.id AND ${alive('c')}`;
const DEPARTMENTS_OF_UNIT = `SELECT 1 FROM bi_hub_departments dept
  INNER JOIN bi_hub_centers c ON c.id = dept.center_id AND ${alive('c')}
  WHERE c.division_id = unit.id AND ${alive('dept')}`;

// A division also matches through its centers and departments
export function applyDivisionFilters(qb: SelectQueryBuilder<BuUnit>, query: SearchBuInfoDto): void {
  const keyword = query.keyword?.trim();
  if (keyword) {
    qb.andWhere(
      `(unit.name ILIKE :keyword OR unit.description ILIKE :keyword
        OR EXISTS (${CENTERS_OF_UNIT} AND (c.name ILIKE :keyword OR c.description ILIKE :keyword))
        OR EXISTS (${DEPARTMENTS_OF_UNIT} AND (dept.name ILIKE :keyword OR dept.description ILIKE :keyword)))`,
      { keyword: `%${keyword}%` },
    );
  }
  const filters: Array<[string, string, Array<number | string>]> = [
    ['divisionIds', 'unit.id = ANY(:divisionIds)', parseIds(query.divisionIds)],
    ['centerIds', `EXISTS (${CENTERS_OF_UNIT} AND c.id = ANY(:centerIds))`, parseIds(query.centerIds)],
    ['departmentIds', `EXISTS (${DEPARTMENTS_OF_UNIT} AND dept.id = ANY(:departmentIds))`, parseIds(query.departmentIds)],
    ['names', 'unit.name = ANY(:names)', parseTexts(query.divisionsName)],
    ['descriptions', 'unit.description = ANY(:descriptions)', parseTexts(query.divisionsDescription)],
  ];
  for (const [param, condition, values] of filters) {
    if (values.length) qb.andWhere(condition, { [param]: values });
  }
}

// Rows of a list: parents for a center or department, the tree below for a division
export async function toUnitRows(ds: DataSource, level: UnitLevel, units: BuUnit[], query: SearchBuInfoDto = {}) {
  const base = units.map((unit) => ({
    id: unit.id,
    name: unit.name,
    description: unit.description,
    [`${level}_status`]: unit.status,
    created_at: unit.created_at,
    updated_at: unit.updated_at,
  }));
  if (level === 'division') {
    const centers = await loadCenters(ds, units.map((unit) => unit.id), query);
    return base.map((row, index) => ({ ...row, bi_hub_centers: centers.get(units[index].id) ?? [] }));
  }
  const [divisions, centers] = await Promise.all([
    loadNames(ds, 'division', units.map((unit) => unit.division_id)),
    loadNames(ds, 'center', units.map((unit) => unit.center_id)),
  ]);
  return base.map((row, index) => ({
    ...row,
    bi_hub_division: divisions.get(units[index].division_id) ?? null,
    ...(level === 'department' ? { bi_hub_center: centers.get(units[index].center_id) ?? null } : {}),
  }));
}

export async function loadCreator(ds: DataSource, userId?: number | null) {
  if (!userId) return null;
  const [user] = await ds.query('SELECT id, username, email FROM users WHERE id = $1', [userId]);
  return user ?? null;
}

async function loadNames(ds: DataSource, level: UnitLevel, ids: Array<number | undefined>) {
  const wanted = [...new Set(ids.filter((id): id is number => !!id))];
  if (!wanted.length) return new Map<number, NamedRow>();
  const rows: NamedRow[] = await ds.query(`SELECT id, name FROM ${UNIT_TABLES[level]} WHERE id = ANY($1)`, [wanted]);
  return new Map(rows.map((row) => [row.id, row]));
}

async function loadCenters(ds: DataSource, divisionIds: number[], query: SearchBuInfoDto) {
  const centers = await loadChildren(ds, 'center', 'division_id', divisionIds, {
    ids: parseIds(query.centerIds),
    names: parseTexts(query.centersName),
    descriptions: parseTexts(query.centersDescription),
  });
  const departments = await loadChildren(ds, 'department', 'center_id', centers.map((center) => center.id), {
    ids: parseIds(query.departmentIds),
    names: parseTexts(query.departmentsName),
    descriptions: parseTexts(query.departmentsDescription),
  });
  const departmentsOf = groupByParent(departments, (row) => row);
  return groupByParent(centers, (row) => ({ ...row, bi_hub_departments: departmentsOf.get(row.id) ?? [] }));
}

function loadChildren(
  ds: DataSource,
  level: UnitLevel,
  parentColumn: 'division_id' | 'center_id',
  parentIds: number[],
  only: { ids: number[]; names: string[]; descriptions: string[] },
): Promise<NamedRow[]> {
  if (!parentIds.length) return Promise.resolve([]);
  return ds.query(
    `SELECT ch.id, ch.name, ch.description, ch.${parentColumn} AS parent_id FROM ${UNIT_TABLES[level]} ch
     WHERE ch.${parentColumn} = ANY($1::int[]) AND ${alive('ch')}
       AND (cardinality($2::int[]) = 0 OR ch.id = ANY($2::int[]))
       AND (cardinality($3::text[]) = 0 OR ch.name = ANY($3::text[]))
       AND (cardinality($4::text[]) = 0 OR ch.description = ANY($4::text[]))
     ORDER BY ch.id`,
    [parentIds, only.ids, only.names, only.descriptions],
  );
}

function groupByParent<T>(rows: NamedRow[], map: (row: Omit<NamedRow, 'parent_id'>) => T): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const { parent_id: parentId, ...row } of rows) {
    groups.set(parentId, [...(groups.get(parentId) ?? []), map(row)]);
  }
  return groups;
}
