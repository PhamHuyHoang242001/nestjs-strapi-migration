import { DataSource, EntityManager } from 'typeorm';
import { activeSql, DataHubPageMeta, escapeLike, liveSql, searchTerm, toPaging } from './data-hub-query.util';

type Runner = DataSource | EntityManager;

// Which physical terms a grouped read covers, as a condition on alias `p` (data_hub_physical_terms) whose
// placeholders start at $1. Each screen builds its own: a service's active version, the active services of a
// consumer, or the whole dictionary.
export interface TermScope {
  sql: string;
  params: unknown[];
}

export interface SourceTableGroup {
  id: number;
  name: string;
  description: string | null;
  term_count: number;
}

export interface GroupedTerm {
  id: number;
  code: string;
  technical_description: string;
  data_type: string | null;
  is_required: boolean;
  example_value: string | null;
  logical_term: { id: number; code: string } | null;
  status: string;
  data_services: TermServiceRef[];
}

// A live service whose active version links a physical term.
export interface TermServiceRef {
  id: number;
  service_code: string;
  service_type: string;
  status: string;
  name: string;
}

// Extra conditions on the table (alias `st`); `bind` appends a parameter and returns its placeholder.
export type SourceTableFilter = (bind: (value: unknown) => string) => string[];

// Source tables holding at least one term of the scope, newest first, with the number of those terms.
// `keyword` matches the table name/description or a term code/description inside the scope.
export async function listSourceTableGroups(
  runner: Runner,
  scope: TermScope,
  q: { keyword?: string; page?: number; limit?: number },
  filter?: SourceTableFilter,
): Promise<{ data: SourceTableGroup[]; meta: DataHubPageMeta }> {
  const { page, limit, offset } = toPaging(q);
  const params = [...scope.params];
  let search = '';
  const text = searchTerm(q.keyword);
  if (text) {
    params.push(`%${escapeLike(text)}%`);
    const n = params.length;
    search = `AND (st.name ILIKE $${n} ESCAPE '\\' OR st.description ILIKE $${n} ESCAPE '\\'
               OR EXISTS (SELECT 1 FROM data_hub_physical_terms p WHERE p.source_table_id = st.id AND ${liveSql('p')}
                          AND (${scope.sql}) AND (p.code ILIKE $${n} ESCAPE '\\' OR p.technical_description ILIKE $${n} ESCAPE '\\')))`;
  }
  const bind = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };
  search += (filter?.(bind) ?? []).map((c) => ` AND (${c})`).join('');
  const inScope = `FROM data_hub_physical_terms p WHERE p.source_table_id = st.id AND ${liveSql('p')} AND (${scope.sql})`;
  // The total only needs "has a term in scope" (same rows as term_count > 0) so it stops at the first term;
  // the page counts the terms of its own rows only.
  const [[count], rows] = await Promise.all([
    runner.query<Array<{ total: number }>>(
      `SELECT COUNT(*)::int AS total FROM data_hub_source_tables st
       WHERE ${liveSql('st')} AND EXISTS (SELECT 1 ${inScope}) ${search}`,
      params,
    ),
    runner.query<SourceTableGroup[]>(
      `SELECT st.id, st.name, st.description, tc.term_count FROM data_hub_source_tables st
       JOIN LATERAL (SELECT COUNT(*)::int AS term_count ${inScope}) tc ON tc.term_count > 0
       WHERE ${liveSql('st')} ${search}
       ORDER BY st.created_at DESC, st.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    ),
  ]);
  return {
    data: rows.map((r) => ({ ...r, id: Number(r.id), term_count: Number(r.term_count) })),
    meta: { total: Number(count?.total ?? 0), page, limit },
  };
}

// A page of groups with their terms nested (one batched query for the page's terms), so the screens expand a
// group without another call.
export async function listSourceTableGroupsWithTerms(
  runner: Runner,
  scope: TermScope,
  q: { keyword?: string; page?: number; limit?: number },
  filter?: SourceTableFilter,
): Promise<{ data: Array<SourceTableGroup & { physical_terms: GroupedTerm[] }>; meta: DataHubPageMeta }> {
  const res = await listSourceTableGroups(runner, scope, q, filter);
  const terms = await listGroupsTerms(
    runner,
    scope,
    res.data.map((g) => g.id),
  );
  return { ...res, data: res.data.map((g) => ({ ...g, physical_terms: terms.get(g.id) ?? [] })) };
}

// Terms of one source table inside the scope (not paged: a table rarely holds many terms of one scope).
export async function listGroupTerms(runner: Runner, scope: TermScope, sourceTableId: number): Promise<GroupedTerm[]> {
  return (await listGroupsTerms(runner, scope, [sourceTableId])).get(sourceTableId) ?? [];
}

// Terms inside the scope of several source tables in one query, keyed by source table id.
export async function listGroupsTerms(
  runner: Runner,
  scope: TermScope,
  sourceTableIds: number[],
): Promise<Map<number, GroupedTerm[]>> {
  const out = new Map<number, GroupedTerm[]>();
  if (sourceTableIds.length === 0) return out;
  const n = scope.params.length + 1;
  const rows: Array<{
    id: number;
    source_table_id: number;
    code: string;
    technical_description: string;
    data_type: string | null;
    is_required: boolean;
    example_value: string | null;
    logical_id: number | null;
    logical_code: string | null;
    status: string;
    data_services: TermServiceRef[];
  }> = await runner.query(
    `SELECT p.id, p.source_table_id, p.code, p.technical_description, p.data_type, p.is_required, p.example_value,
            lt.id AS logical_id, lt.code AS logical_code, p.status, ${termServicesJsonSql('p')} AS data_services
     FROM data_hub_physical_terms p
     LEFT JOIN data_hub_logical_terms lt ON lt.id = p.logical_term_id AND ${liveSql('lt')}
     WHERE p.source_table_id = ANY($${n}::int[]) AND ${liveSql('p')} AND (${scope.sql})
     ORDER BY p.created_at DESC, p.id DESC`,
    [...scope.params, sourceTableIds],
  );
  for (const r of rows) {
    const list = out.get(Number(r.source_table_id)) ?? [];
    list.push({
      id: Number(r.id),
      code: r.code,
      technical_description: r.technical_description,
      data_type: r.data_type,
      is_required: r.is_required,
      example_value: r.example_value,
      logical_term:
        r.logical_id === null || r.logical_code === null ? null : { id: Number(r.logical_id), code: r.logical_code },
      status: r.status,
      data_services: r.data_services,
    });
    out.set(Number(r.source_table_id), list);
  }
  return out;
}

// Scope: terms on a service's active version.
export const serviceVersionScope = (versionId: number): TermScope => ({
  sql: `p.id IN (SELECT vp.physical_term_id FROM data_hub_data_service_version_physical_terms vp
                 WHERE vp.data_service_version_id = $1)`,
  params: [versionId],
});

// Live services whose active version links physical term `alias` (any status), as a JSON array of TermServiceRef.
export const termServicesJsonSql = (alias: string): string =>
  `COALESCE((SELECT json_agg(json_build_object('id', us.id, 'service_code', us.service_code,
                                               'service_type', us.service_type, 'status', us.status,
                                               'name', COALESCE(uv.name, '')) ORDER BY us.service_code)
             FROM data_hub_data_service_version_physical_terms ul
             JOIN data_hub_data_services us ON us.active_version_id = ul.data_service_version_id AND ${liveSql('us')}
             LEFT JOIN data_hub_data_service_versions uv ON uv.id = us.active_version_id
             WHERE ul.physical_term_id = ${alias}.id), '[]'::json)`;

// Physical term `alias` is on the active version of a live service (any status): such a term cannot be made inactive.
export const termInUseSql = (alias: string): string =>
  `EXISTS (SELECT 1 FROM data_hub_data_service_version_physical_terms ul
           JOIN data_hub_data_services us ON us.active_version_id = ul.data_service_version_id AND ${liveSql('us')}
           WHERE ul.physical_term_id = ${alias}.id)`;

// Physical terms (alias `p`) on the active version of a live, active service, joined to that version as `uv`
// (department / division of the service). Used as `FROM ... ${ACTIVE_SERVICE_TERMS_SQL} WHERE ...`.
export const ACTIVE_SERVICE_TERMS_SQL = `JOIN data_hub_data_service_version_physical_terms ul ON ul.physical_term_id = p.id
  JOIN data_hub_data_services us ON us.active_version_id = ul.data_service_version_id AND ${activeSql('us')}
  JOIN data_hub_data_service_versions uv ON uv.id = us.active_version_id AND ${liveSql('uv')}`;

// A physical term can be picked (service form, logical term form) and is counted while it is live and active.
// Inactive terms stay in the dictionary (listed with their status) but cannot be put on a service or a logical term.
export const usableTermSql = (alias: string): string => activeSql(alias);

// Scope: the whole dictionary (every live term, active or inactive).
export const dictionaryScope = (): TermScope => ({ sql: 'TRUE', params: [] });

// Source tables (alias `st`) a caller may put on a service (form picker and the save check share this rule):
// - the edited service $serviceParam (may be NULL) already links terms of it on its active version; otherwise
// - it belongs to one of the departments in $deptsParam (an int[]; NULL = every department, super_admin): created
//   there, or holding terms used by an active service whose active version is there.
export const sourceTableScopeSql = (
  deptsParam: string,
  serviceParam: string,
): string => `(EXISTS (SELECT 1 FROM data_hub_data_services ss
             JOIN data_hub_data_service_version_physical_terms sl ON sl.data_service_version_id = ss.active_version_id
             JOIN data_hub_physical_terms sp ON sp.id = sl.physical_term_id AND ${liveSql('sp')}
             WHERE ss.id = ${serviceParam} AND sp.source_table_id = st.id)
  OR ${deptsParam} IS NULL OR st.department_id = ANY(${deptsParam})
  OR EXISTS (SELECT 1 FROM data_hub_physical_terms p ${ACTIVE_SERVICE_TERMS_SQL}
             WHERE p.source_table_id = st.id AND ${liveSql('p')} AND uv.department_id = ANY(${deptsParam})))`;
