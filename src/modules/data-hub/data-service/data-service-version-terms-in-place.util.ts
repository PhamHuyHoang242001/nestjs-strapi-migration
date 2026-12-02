import { EntityManager } from 'typeorm';
import { DataHubServiceChange } from '@modules/databases/data-hub-enums';
import { buildChange, diffSnapshots, RefItem } from './data-service-diff.util';
import { FIELD_META } from './data-service-field-meta';
import { queryRows } from './data-service-query-rows.util';

// The term fields of a version snapshot (what an in-place term rewrite changes).
export interface TermRefs {
  physicalTerms: RefItem[];
  sourceTables: RefItem[];
}

const termSnapshot = (refs: TermRefs) => ({ physical_terms: refs.physicalTerms, source_tables: refs.sourceTables });
const FIELD_ORDER = new Map(FIELD_META.map((m, i) => [m.field, i]));

// Puts the given terms on an existing version instead of writing a new one (the source-table import adds terms to
// the active version): the version's term links are replaced, and the latest CREATE / UPDATE history entry of that
// version is patched so its change log shows the version as it now is. Returns false when the terms are unchanged.
export async function rewriteVersionTerms(
  manager: EntityManager,
  versionId: number,
  termIds: number[],
  before: TermRefs,
  after: TermRefs,
): Promise<boolean> {
  if (diffSnapshots(termSnapshot(before), termSnapshot(after)).length === 0) return false;
  await manager.query('DELETE FROM data_hub_data_service_version_physical_terms WHERE data_service_version_id = $1', [
    versionId,
  ]);
  await manager.query(
    `INSERT INTO data_hub_data_service_version_physical_terms (data_service_version_id, physical_term_id)
     SELECT $1, UNNEST($2::int[])`,
    [versionId, [...new Set(termIds)]],
  );

  const [entry] = await queryRows<{ id: number; action: string; changes: DataHubServiceChange[] | null }>(
    manager,
    `SELECT h.id, h.action, h.changes FROM data_hub_data_service_histories h
     WHERE h.data_service_version_id = $1 AND h.action IN ('CREATE', 'UPDATE') ORDER BY h.id DESC LIMIT 1 FOR UPDATE`,
    [versionId],
  );
  if (!entry) return true;
  const changes = (entry.changes ?? []).slice();
  for (const field of ['source_tables', 'physical_terms'] as const) {
    const meta = FIELD_META.find((m) => m.field === field);
    if (!meta) continue;
    const at = changes.findIndex((c) => c.field === field);
    // CREATE lists the version from nothing; UPDATE keeps the value of the version before it (unchanged by the
    // import: when the entry has no such change yet, that value is the one this version had).
    const change = buildChange(
      meta,
      entry.action === 'CREATE' ? null : termSnapshot(before)[field],
      termSnapshot(after)[field],
    );
    if (at >= 0 && entry.action !== 'CREATE') change.old = changes[at].old;
    if (at >= 0) changes.splice(at, 1);
    if (JSON.stringify(change.old ?? null) !== JSON.stringify(change.new ?? null)) changes.push(change);
  }
  changes.sort((a, b) => (FIELD_ORDER.get(a.field) ?? 0) - (FIELD_ORDER.get(b.field) ?? 0));
  await manager.query('UPDATE data_hub_data_service_histories SET changes = $2::jsonb WHERE id = $1', [
    entry.id,
    JSON.stringify(changes),
  ]);
  return true;
}
