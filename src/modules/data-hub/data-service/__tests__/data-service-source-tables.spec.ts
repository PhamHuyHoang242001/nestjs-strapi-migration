import { makeSqlMock, SqlHandler } from '../../dictionary/__tests__/dictionary-test-helpers';
import { syncSourceTables } from '../data-service-source-tables.util';

// Terms picked by id in the body (the service's own or shared ones), row-locked.
const PICKED = /WHERE p.id = ANY\(\$1::int\[\]\) AND .*FOR UPDATE/s;
// Terms on the service's active version.
const LINKED = /SELECT l.physical_term_id AS id FROM data_hub_data_services s/;
const linked = (...ids: number[]): [RegExp, () => unknown[]] => [LINKED, () => ids.map((id) => ({ id }))];
const TABLES = /AS usable\s+FROM data_hub_source_tables st WHERE st.id = ANY/;
const LOCK_TABLES = /SELECT st.id FROM data_hub_source_tables st WHERE st.id = ANY\(\$1\).*ORDER BY st.id FOR UPDATE/s;
const NAME_CHECK = /WHERE .*LOWER\(st.name\) = \$1/s;
const CODES_TAKEN = /JOIN UNNEST\(\$1::int\[\], \$2::text\[\]\)/;
const TERM_UPDATE = /UPDATE data_hub_physical_terms p\s+SET code = u.code/;
// New-term ids come from the sequence (one row per term), then one INSERT ... UNNEST.
const RESERVE = /nextval\(pg_get_serial_sequence\('data_hub_physical_terms'/;
const reserve = (...ids: number[]): [RegExp, () => unknown[]] => [RESERVE, () => ids.map((id) => ({ id }))];
const PARK = /SET code = '~moving~' \|\| id/;
const MAPPED = /SELECT DISTINCT p.logical_term_id/;

const own = (over: Record<string, unknown> = {}) => ({
  id: 7,
  code: 'cust_id',
  technical_description: 'd',
  data_type: 'VARCHAR',
  is_required: false,
  example_value: null,
  source_table_id: 5,
  logical_term_id: null,
  status: 'active',
  ...over,
});

const run = (handlers: SqlHandler[], groups: unknown[], extra: Record<string, unknown> = {}) => {
  const mock = makeSqlMock(handlers);
  const promise = syncSourceTables(mock.manager as never, {
    dataServiceId: 10,
    departmentId: 1,
    scopeDepartmentIds: [1, 2],
    userId: 3,
    groups: groups as never,
    ...extra,
  });
  return { ...mock, promise };
};

describe('syncSourceTables', () => {
  it('creates a new table in the service department and a new term in it', async () => {
    const { promise, calls } = run(
      [[/INSERT INTO data_hub_source_tables/, () => [{ id: 20 }]], reserve(30)],
      [
        {
          name: 'dw.new',
          description: 'x',
          terms: [{ code: 'a', technical_description: 'td', data_type: 'VARCHAR', example_value: '' }],
        },
      ],
    );
    await expect(promise).resolves.toEqual({ termIds: [30], affectedLogicalIds: [] });
    const table = calls.find((c) => /INSERT INTO data_hub_source_tables/.test(c.sql));
    expect(table?.params).toEqual(['dw.new', 'x', 1, 3]);
    const term = calls.find((c) => /INSERT INTO data_hub_physical_terms/.test(c.sql));
    expect(term?.params).toEqual([[30], ['a'], ['td'], ['VARCHAR'], [false], [null], [20], [null], 3]);
    expect(calls.find((c) => NAME_CHECK.test(c.sql))?.params).toEqual(['dw.new', null]);
  });

  it('keeps an unchanged term without writing it; a term left out is only left off the version, never deleted', async () => {
    const { promise, calls } = run(
      [
        [TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]],
        [PICKED, () => [own()]],
        linked(7, 8),
      ],
      [{ id: 5, name: 'dw.t', terms: [{ id: 7, code: 'cust_id', technical_description: 'd', data_type: 'VARCHAR' }] }],
    );
    await expect(promise).resolves.toEqual({ termIds: [7], affectedLogicalIds: [] });
    expect(calls.find((c) => PICKED.test(c.sql))?.params).toEqual([[7]]);
    expect(calls.some((c) => /deleted_at = NOW\(\)/.test(c.sql))).toBe(false);
    expect(calls.some((c) => TERM_UPDATE.test(c.sql) || PARK.test(c.sql))).toBe(false);
    expect(calls.some((c) => /UPDATE data_hub_source_tables/.test(c.sql))).toBe(false);
  });

  it('rewrites a term whose only change is Data Type / Required, without touching its logical term', async () => {
    const { promise, calls } = run(
      [
        [TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]],
        [PICKED, () => [own({ logical_term_id: 2 })]],
        linked(7),
      ],
      [
        {
          id: 5,
          name: 'dw.t',
          terms: [{ id: 7, code: 'cust_id', technical_description: 'd', data_type: 'NUMBER', is_required: true }],
        },
      ],
    );
    await expect(promise).resolves.toEqual({ termIds: [7], affectedLogicalIds: [] });
    const upd = calls.find((c) => TERM_UPDATE.test(c.sql));
    expect(upd?.params).toEqual([[7], ['cust_id'], ['d'], ['NUMBER'], [true], [null], [5], [2], 3]);
  });

  it('updates an edited term and flags its logical term when the code changes', async () => {
    const { promise, calls } = run(
      [
        [TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]],
        [PICKED, () => [own({ logical_term_id: 2 })]],
        linked(7),
      ],
      [
        {
          id: 5,
          name: 'dw.t',
          terms: [{ id: 7, code: 'cust_no', technical_description: 'd2', data_type: 'VARCHAR', example_value: 'e' }],
        },
      ],
    );
    await expect(promise).resolves.toEqual({ termIds: [7], affectedLogicalIds: [2] });
    const upd = calls.find((c) => TERM_UPDATE.test(c.sql));
    expect(upd?.params).toEqual([[7], ['cust_no'], ['d2'], ['VARCHAR'], [false], ['e'], [5], [2], 3]);
  });

  it('swaps codes between two picked terms: both are parked first, then written, then new terms inserted', async () => {
    const { promise, calls } = run(
      [
        [TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]],
        [PICKED, () => [own({ id: 7, code: 'x' }), own({ id: 8, code: 'y' })]],
        linked(7, 8),
        reserve(9),
      ],
      [
        {
          id: 5,
          name: 'dw.t',
          terms: [
            { code: 'z', technical_description: 'd', data_type: 'VARCHAR' },
            { id: 7, code: 'y', technical_description: 'd', data_type: 'VARCHAR' },
            { id: 8, code: 'x', technical_description: 'd', data_type: 'VARCHAR' },
          ],
        },
      ],
    );
    await expect(promise).resolves.toEqual({ termIds: [9, 7, 8], affectedLogicalIds: [] });
    const kind = (sql: string) => {
      if (PARK.test(sql)) return 'park';
      if (TERM_UPDATE.test(sql)) return 'update';
      return /INSERT INTO data_hub_physical_terms/.test(sql) ? 'insert' : null;
    };
    const order = calls.map((c) => kind(c.sql)).filter(Boolean);
    expect(order).toEqual(['park', 'update', 'insert']);
    expect(calls.find((c) => PARK.test(c.sql))?.params).toEqual([[7, 8]]);
  });

  it('locks mapped logical terms before the physicals; a table rename versions the logicals of all its terms', async () => {
    const { promise, calls } = run(
      [
        [TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]],
        [
          MAPPED,
          () => [
            { logical_term_id: 3, in_renamed: true },
            { logical_term_id: 4, in_renamed: false },
          ],
        ],
        [/FROM data_hub_logical_terms lt/, () => [{ id: 3 }, { id: 4 }]],
        [PICKED, () => [own()]],
        linked(7),
      ],
      [{ id: 5, name: 'dw.t2', terms: [{ id: 7, code: 'cust_id', technical_description: 'd', data_type: 'VARCHAR' }] }],
    );
    await expect(promise).resolves.toEqual({ termIds: [7], affectedLogicalIds: [3] });
    expect(calls.find((c) => MAPPED.test(c.sql))?.params).toEqual([[7], [5]]);
    const lockAt = calls.findIndex((c) => /FROM data_hub_logical_terms lt/.test(c.sql));
    expect(lockAt).toBeGreaterThan(-1);
    expect(lockAt).toBeLessThan(calls.findIndex((c) => PICKED.test(c.sql)));
  });

  it('maps terms to logical terms: re-mapping versions both logicals, unknown logical ids are rejected', async () => {
    const LOCK = /FROM data_hub_logical_terms lt/;
    const { promise, calls } = run(
      [
        [TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]],
        [MAPPED, () => [{ logical_term_id: 2, in_renamed: false }]],
        [LOCK, () => [{ id: 2 }, { id: 4 }]],
        [PICKED, () => [own({ logical_term_id: 2 })]],
        linked(7),
        reserve(9),
      ],
      [
        {
          id: 5,
          name: 'dw.t',
          terms: [
            { id: 7, code: 'cust_id', technical_description: 'd', data_type: 'VARCHAR', logical_term_id: 4 },
            { code: 'new_col', technical_description: 'n', data_type: 'VARCHAR', logical_term_id: 4 },
          ],
        },
      ],
    );
    await expect(promise).resolves.toEqual({ termIds: [7, 9], affectedLogicalIds: [2, 4] });
    expect(calls.find((c) => LOCK.test(c.sql))?.params).toEqual([[2, 4]]);
    expect(calls.find((c) => TERM_UPDATE.test(c.sql))?.params).toEqual([
      [7],
      ['cust_id'],
      ['d'],
      ['VARCHAR'],
      [false],
      [null],
      [5],
      [4],
      3,
    ]);
    expect(calls.find((c) => /INSERT INTO data_hub_physical_terms/.test(c.sql))?.params).toEqual([
      [9],
      ['new_col'],
      ['n'],
      ['VARCHAR'],
      [false],
      [null],
      [5],
      [4],
      3,
    ]);

    const bad = run(
      [[TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]]],
      [
        {
          id: 5,
          name: 'dw.t',
          terms: [{ code: 'x', technical_description: 'd', data_type: 'VARCHAR', logical_term_id: 99 }],
        },
      ],
    );
    await expect(bad.promise).rejects.toThrow('INVALID_LOGICAL_TERMS: 99');
  });

  it('locks the body tables first and never deletes a table the service left', async () => {
    const { promise, calls } = run(
      [
        [TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]],
        [PICKED, () => [own()]],
        linked(7, 8),
      ],
      [{ id: 5, name: 'dw.t', terms: [{ id: 7, code: 'cust_id', technical_description: 'd', data_type: 'VARCHAR' }] }],
    );
    await expect(promise).resolves.toEqual({ termIds: [7], affectedLogicalIds: [] });
    const lock = calls.findIndex((c) => LOCK_TABLES.test(c.sql));
    expect(calls[lock].params).toEqual([[5]]);
    expect(lock).toBeLessThan(calls.findIndex((c) => TABLES.test(c.sql)));
    expect(calls.some((c) => /UPDATE data_hub_source_tables st SET deleted_at/.test(c.sql))).toBe(false);
  });

  it('picks an active term of the table that another service uses: linked as is, nothing inserted', async () => {
    const { promise, calls } = run(
      [
        [TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]],
        [PICKED, () => [own({ id: 40 })]],
        linked(),
      ],
      [{ id: 5, name: 'dw.t', terms: [{ id: 40, code: 'cust_id', technical_description: 'd', data_type: 'VARCHAR' }] }],
    );
    await expect(promise).resolves.toEqual({ termIds: [40], affectedLogicalIds: [] });
    expect(calls.some((c) => /INSERT INTO data_hub_physical_terms/.test(c.sql) || TERM_UPDATE.test(c.sql))).toBe(false);
    // its own code is not counted as taken
    expect(calls.find((c) => CODES_TAKEN.test(c.sql))?.params).toEqual([[5], ['cust_id'], [40]]);
  });

  it('an edit of a shared term is written once and shows on every service using it', async () => {
    const { promise, calls } = run(
      [
        [TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]],
        [PICKED, () => [own({ id: 40 })]],
        linked(),
      ],
      [
        {
          id: 5,
          name: 'dw.t',
          terms: [{ id: 40, code: 'cust_id', technical_description: 'd2', data_type: 'VARCHAR' }],
        },
      ],
    );
    await expect(promise).resolves.toEqual({ termIds: [40], affectedLogicalIds: [] });
    expect(calls.find((c) => TERM_UPDATE.test(c.sql))?.params[0]).toEqual([40]);
  });

  it('400 for a term of another table, or an inactive term the service does not have yet', async () => {
    const otherTable = run(
      [
        [TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]],
        [PICKED, () => [own({ id: 40, source_table_id: 6 })]],
        linked(),
      ],
      [{ id: 5, name: 'dw.t', terms: [{ id: 40, code: 'cust_id', technical_description: 'd', data_type: 'VARCHAR' }] }],
    );
    await expect(otherTable.promise).rejects.toThrow('INVALID_PHYSICAL_TERMS: 40');
    const inactive = run(
      [
        [TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]],
        [PICKED, () => [own({ id: 40, status: 'inactive' })]],
        linked(),
      ],
      [{ id: 5, name: 'dw.t', terms: [{ id: 40, code: 'cust_id', technical_description: 'd', data_type: 'VARCHAR' }] }],
    );
    await expect(inactive.promise).rejects.toThrow('INVALID_PHYSICAL_TERMS: 40');
    // a term the service already has may still be moved to another of its tables
    const move = run(
      [
        [TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]],
        [PICKED, () => [own({ id: 7, source_table_id: 6 })]],
        linked(7),
      ],
      [{ id: 5, name: 'dw.t', terms: [{ id: 7, code: 'cust_id', technical_description: 'd', data_type: 'VARCHAR' }] }],
    );
    await expect(move.promise).resolves.toEqual({ termIds: [7], affectedLogicalIds: [] });
  });

  it('renames an existing table after checking the new name is free', async () => {
    const { promise, calls } = run(
      [[TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]]],
      [{ id: 5, name: 'dw.t2', description: 'desc', terms: [] }],
    );
    await promise;
    expect(calls.find((c) => NAME_CHECK.test(c.sql))?.params).toEqual(['dw.t2', 5]);
    expect(calls.find((c) => /UPDATE data_hub_source_tables/.test(c.sql))?.params).toEqual([5, 'dw.t2', 'desc', 3]);
  });

  it("403 for a table outside the caller's departments; 400 for a missing one", async () => {
    const forbidden = run(
      [[TABLES, () => [{ id: 5, name: 'dw.other', description: null, usable: false }]]],
      [{ id: 5, name: 'dw.other', terms: [] }],
    );
    await expect(forbidden.promise).rejects.toThrow('SOURCE_TABLE_FORBIDDEN: dw.other');
    const scopeCall = forbidden.calls.find((c) => TABLES.test(c.sql));
    const scopeSql = scopeCall?.sql ?? '';
    expect(scopeSql).toContain('$2::int[] IS NULL');
    expect(scopeSql).toContain('st.department_id = ANY($2::int[])');
    expect(scopeSql).toContain('uv.department_id = ANY($2::int[])');
    // the edited service keeps the tables of the terms on its active version
    expect(scopeSql).toContain('ss.id = $3::int');
    expect(scopeCall?.params).toEqual([[5], [1, 2], 10]);

    const missing = run([[TABLES, () => []]], [{ id: 5, name: 'x', terms: [] }]);
    await expect(missing.promise).rejects.toThrow('INVALID_SOURCE_TABLES: 5');
  });

  it('409 when a new table name is taken or a new code already exists in the table (pick that term instead)', async () => {
    const name = run([[NAME_CHECK, () => [{ id: 1 }]]], [{ name: 'DW.T', terms: [] }]);
    await expect(name.promise).rejects.toThrow('SOURCE_TABLE_NAME_EXISTS: DW.T');

    const code = run(
      [
        [TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]],
        [CODES_TAKEN, () => [{ code: 'cust_id', table_name: 'dw.t' }]],
      ],
      [{ id: 5, name: 'dw.t', terms: [{ code: 'CUST_ID', technical_description: 'd', data_type: 'VARCHAR' }] }],
    );
    await expect(code.promise).rejects.toThrow('PHYSICAL_CODE_EXISTS: dw.t.cust_id');
    const check = code.calls.find((c) => CODES_TAKEN.test(c.sql));
    expect(check?.params).toEqual([[5], ['cust_id'], []]);
    expect(code.calls.some((c) => /INSERT INTO data_hub_physical_terms/.test(c.sql))).toBe(false);
  });

  it('400 for a term id that does not exist', async () => {
    const { promise } = run(
      [[TABLES, () => [{ id: 5, name: 'dw.t', description: null, usable: true }]]],
      [{ id: 5, name: 'dw.t', terms: [{ id: 99, code: 'x', technical_description: 'd', data_type: 'VARCHAR' }] }],
    );
    await expect(promise).rejects.toThrow('INVALID_PHYSICAL_TERMS: 99');
  });

  it('payload checks: duplicate tables, duplicate term ids, duplicate codes in one table', async () => {
    const twoTables = [
      { name: 'A', terms: [] },
      { name: 'a', terms: [] },
    ];
    await expect(run([], twoTables).promise).rejects.toThrow('DUPLICATE_SOURCE_TABLES');
    const sameTermTwice = [
      { id: 1, name: 'A', terms: [{ id: 3, code: 'x', technical_description: 'd', data_type: 'VARCHAR' }] },
      { id: 2, name: 'B', terms: [{ id: 3, code: 'y', technical_description: 'd', data_type: 'VARCHAR' }] },
    ];
    await expect(run([], sameTermTwice).promise).rejects.toThrow('DUPLICATE_PHYSICAL_TERMS');
    const sameCode = [
      {
        name: 'A',
        terms: [
          { code: 'x', technical_description: 'd', data_type: 'VARCHAR' },
          { code: 'X', technical_description: 'd', data_type: 'VARCHAR' },
        ],
      },
    ];
    await expect(run([], sameCode).promise).rejects.toThrow('DUPLICATE_TERM_CODES: A: X');
    // the same code in two different tables is fine
    const ok = run(
      [[/INSERT INTO data_hub_source_tables/, () => [{ id: 20 }]], reserve(31, 30)],
      [
        { name: 'A', terms: [{ code: 'x', technical_description: 'd', data_type: 'VARCHAR' }] },
        { name: 'B', terms: [{ code: 'x', technical_description: 'd', data_type: 'VARCHAR' }] },
      ],
    );
    // reserved ids are handed out ascending in body order, as row-by-row inserts would assign them
    await expect(ok.promise).resolves.toMatchObject({ termIds: [30, 31] });
  });
});
