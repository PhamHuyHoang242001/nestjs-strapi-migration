import { BadRequestException, ConflictException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { liveSql } from '../common/data-hub-query.util';
import { lockLogicalTerms } from '../dictionary/logical-term-mapping.util';
import { DataServiceSourceTableInputDto } from './dto';
import { queryRows } from './data-service-query-rows.util';
import { assertSourceTablePayload, lower } from './data-service-source-table-payload.util';
import { lockTables, resolveTables } from './data-service-source-table-resolve.util';
import { insertTerms } from './data-service-term-insert.util';

export interface SourceTableSyncInput {
  dataServiceId: number;
  // Department of the service: new tables are created in it.
  departmentId: number;
  // Departments whose tables the caller may use (null = all); see sourceTableScopeSql.
  scopeDepartmentIds: number[] | null;
  userId: number;
  groups: DataServiceSourceTableInputDto[];
}

export interface SourceTableSyncResult {
  // Terms of the new version, in body order (picked existing terms and the ones just created).
  termIds: number[];
  // Logical terms whose attached physicals changed (renamed, moved, re-mapped, table renamed) and need a history
  // version.
  affectedLogicalIds: number[];
}

interface PickedTerm {
  id: number;
  code: string;
  technical_description: string;
  data_type: string | null;
  is_required: boolean;
  example_value: string | null;
  source_table_id: number;
  logical_term_id: number | null;
  status: string;
}

// Applies the service's desired source tables and terms inside the write transaction (after the department
// check): updates/creates tables, then for each term either picks an existing one (`id`, edited in place when its
// fields differ) or creates it in its table. A physical term belongs to its source table and is shared by every
// service linking it, so terms left out of the body are only left out of the new version: nothing is deleted.
export async function syncSourceTables(
  manager: EntityManager,
  input: SourceTableSyncInput,
): Promise<SourceTableSyncResult> {
  const { dataServiceId, userId, groups } = input;
  assertSourceTablePayload(groups);

  // Tables of the body are row-locked in id order first (the same order every writer uses).
  await lockTables(
    manager,
    groups.filter((g) => g.id !== undefined).map((g) => Number(g.id)),
  );
  const { tableIds, renamedIds } = await resolveTables(manager, input);
  const pickedIds = groups.flatMap((g) => g.terms.filter((t) => t.id !== undefined).map((t) => Number(t.id)));

  // Logical terms are locked before the physicals, the same order the logical form uses, so the two writers
  // cannot deadlock. A renamed table changes the label of every term in it, whichever services use them.
  const mapped = await queryRows<{ logical_term_id: number; in_renamed: boolean }>(
    manager,
    `SELECT DISTINCT p.logical_term_id, p.source_table_id = ANY($2::int[]) AS in_renamed
     FROM data_hub_physical_terms p
     WHERE ${liveSql('p')} AND p.logical_term_id IS NOT NULL
       AND (p.id = ANY($1::int[]) OR p.source_table_id = ANY($2::int[]))`,
    [pickedIds, renamedIds],
  );
  // Logical terms picked in the body are locked in the same pass and must be live.
  const picked = [
    ...new Set(
      groups.flatMap((g) => g.terms.map((t) => t.logical_term_id)).filter((x): x is number => typeof x === 'number'),
    ),
  ];
  const live = await lockLogicalTerms(manager, [
    ...new Set([...mapped.map((m) => Number(m.logical_term_id)), ...picked]),
  ]);
  const badLogical = picked.filter((id) => !live.has(id));
  if (badLogical.length > 0) throw new BadRequestException(`INVALID_LOGICAL_TERMS: ${badLogical.join(', ')}`);
  const affected = new Set(mapped.filter((m) => m.in_renamed).map((m) => Number(m.logical_term_id)));

  // Picked terms, locked so a concurrent status switch or another service's edit waits for this save.
  const current = await queryRows<PickedTerm>(
    manager,
    `SELECT p.id, p.code, p.technical_description, p.data_type, p.is_required, p.example_value, p.source_table_id,
            p.logical_term_id, p.status
     FROM data_hub_physical_terms p WHERE p.id = ANY($1::int[]) AND ${liveSql('p')} ORDER BY p.id FOR UPDATE`,
    [pickedIds],
  );
  const currentById = new Map(current.map((t) => [Number(t.id), t]));
  const linked = await linkedTermIds(manager, dataServiceId);
  const wanted = groups.flatMap((g, i) =>
    g.terms.map((t) => ({
      ...t,
      example_value: t.example_value ? t.example_value : null,
      is_required: t.is_required ?? false,
      source_table_id: tableIds[i],
    })),
  );
  // A term the service already has may be edited or moved like before. Any other term must be active and is
  // picked inside the table it belongs to (a table the caller may use, checked by resolveTables).
  const invalid = wanted
    .filter((t) => {
      if (t.id === undefined) return false;
      const cur = currentById.get(t.id);
      if (!cur) return true;
      if (linked.has(t.id)) return false;
      return cur.status !== 'active' || Number(cur.source_table_id) !== t.source_table_id;
    })
    .map((t) => t.id);
  if (invalid.length > 0) throw new BadRequestException(`INVALID_PHYSICAL_TERMS: ${invalid.join(', ')}`);
  await assertCodesFree(manager, pickedIds, wanted);

  // Picked terms paired with their current row; `moved` = code or table changes.
  // `logical` = the mapping after the save (absent in the body keeps the current one).
  const kept = wanted.flatMap((t) => {
    const cur = t.id === undefined ? undefined : currentById.get(t.id);
    if (!cur) return [];
    const now = cur.logical_term_id === null ? null : Number(cur.logical_term_id);
    const logical = t.logical_term_id === undefined ? now : t.logical_term_id;
    const moved = cur.code !== t.code || Number(cur.source_table_id) !== t.source_table_id;
    return [{ t, cur, logical, remapped: logical !== now, moved }];
  });
  const changed = kept.filter(
    ({ t, cur, moved, remapped }) =>
      moved ||
      remapped ||
      cur.technical_description !== t.technical_description ||
      cur.data_type !== t.data_type ||
      cur.is_required !== t.is_required ||
      (cur.example_value ?? null) !== t.example_value,
  );
  const moved = changed.filter((c) => c.moved);
  // The per-table code index is checked row by row, so codes being renamed or moved are first parked on an
  // id-based placeholder: swaps between picked terms and re-using a freed code then never collide.
  if (moved.length > 0) {
    await manager.query(`UPDATE data_hub_physical_terms SET code = '~moving~' || id WHERE id = ANY($1)`, [
      moved.map((c) => Number(c.cur.id)),
    ]);
  }
  // One statement for every edited term (moved codes are parked above, so no row clashes mid-update). An edit of a
  // shared term shows on every service using it.
  if (changed.length > 0) {
    await manager.query(
      `UPDATE data_hub_physical_terms p
       SET code = u.code, technical_description = u.technical_description, data_type = u.data_type,
           is_required = u.is_required, example_value = u.example_value,
           source_table_id = u.source_table_id, logical_term_id = u.logical_term_id,
           updated_by = $9, updated_at = NOW()
       FROM UNNEST($1::int[], $2::text[], $3::text[], $4::text[], $5::boolean[], $6::text[], $7::int[], $8::int[])
         AS u(id, code, technical_description, data_type, is_required, example_value, source_table_id, logical_term_id)
       WHERE p.id = u.id`,
      [
        changed.map(({ t }) => t.id),
        changed.map(({ t }) => t.code),
        changed.map(({ t }) => t.technical_description),
        changed.map(({ t }) => t.data_type),
        changed.map(({ t }) => t.is_required),
        changed.map(({ t }) => t.example_value),
        changed.map(({ t }) => t.source_table_id),
        changed.map(({ logical }) => logical),
        userId,
      ],
    );
  }
  // Logical terms whose physicals changed: renamed/moved terms, and both sides of a re-mapping.
  for (const { cur, logical, moved: wasMoved, remapped } of changed) {
    if ((wasMoved || remapped) && cur.logical_term_id !== null) affected.add(Number(cur.logical_term_id));
    if (remapped && logical !== null) affected.add(logical);
  }

  const fresh = wanted.filter((t) => t.id === undefined);
  const newIds = await insertTerms(manager, userId, fresh);
  fresh.forEach((t) => t.logical_term_id && affected.add(t.logical_term_id));
  let next = 0;
  const termIds = wanted.map((t) => (t.id !== undefined ? t.id : newIds[next++]));
  return { termIds, affectedLogicalIds: [...affected] };
}

// Terms on the service's active version (none for a service being created).
async function linkedTermIds(manager: EntityManager, dataServiceId: number): Promise<Set<number>> {
  const rows = await queryRows<{ id: number }>(
    manager,
    `SELECT l.physical_term_id AS id FROM data_hub_data_services s
     JOIN data_hub_data_service_version_physical_terms l ON l.data_service_version_id = s.active_version_id
     WHERE s.id = $1`,
    [dataServiceId],
  );
  return new Set(rows.map((r) => Number(r.id)));
}

// Codes are unique inside a source table: a new term (or a picked one renamed / moved) may not take the code of any
// other live term there, active or inactive; an existing code must be picked instead. Terms picked in the same
// request are being rewritten, so their current codes do not count as taken.
async function assertCodesFree(
  manager: EntityManager,
  pickedIds: number[],
  wanted: Array<{ code: string; source_table_id: number }>,
): Promise<void> {
  if (wanted.length === 0) return;
  const taken = await queryRows<{ code: string; table_name: string }>(
    manager,
    `SELECT p.code, st.name AS table_name FROM data_hub_physical_terms p
     JOIN data_hub_source_tables st ON st.id = p.source_table_id
     JOIN UNNEST($1::int[], $2::text[]) AS w(table_id, code) ON w.table_id = p.source_table_id AND LOWER(p.code) = w.code
     WHERE ${liveSql('p')} AND NOT (p.id = ANY($3::int[]))`,
    [wanted.map((t) => t.source_table_id), wanted.map((t) => lower(t.code)), pickedIds],
  );
  if (taken.length > 0) {
    throw new ConflictException(`PHYSICAL_CODE_EXISTS: ${taken.map((t) => `${t.table_name}.${t.code}`).join(', ')}`);
  }
}
