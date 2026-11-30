import { PhysicalTermDetailService } from '../physical-term-detail.service';
import { PhysicalTermQueryService } from '../physical-term-query.service';
import { PhysicalTermStatusService } from '../physical-term-status.service';
import { makeSqlMock, userRefsStub } from './dictionary-test-helpers';

const services = [
  { id: 9, service_code: 'API-1', service_type: 'API', status: 'active', name: 'Svc' },
  { id: 12, service_code: 'SFTP-2', service_type: 'SFTP', status: 'inactive', name: 'Other' },
];

describe('PhysicalTermQueryService.available', () => {
  const row = (over: Record<string, unknown> = {}) => ({
    id: 1,
    code: 'cust_nm',
    technical_description: 'd',
    example_value: null,
    logical_id: null,
    logical_code: null,
    st_id: 5,
    st_name: 'dw.customer',
    data_services: services,
    ...over,
  });
  const build = () =>
    makeSqlMock([
      [/COUNT\(\*\)::int AS total/, () => [{ total: 1 }]],
      [/ORDER BY st\.name, p\.code/, () => [row()]],
    ]);

  it('lists unmapped active terms, naming their source table and every service using them', async () => {
    const { dataSource, calls } = build();
    const res = await new PhysicalTermQueryService(dataSource as never).available({ page: 1, limit: 10 } as never);
    expect(res.data[0]).toEqual({
      id: 1,
      code: 'cust_nm',
      technical_description: 'd',
      example_value: null,
      logical_term: null,
      source_table: { id: 5, name: 'dw.customer' },
      data_services: services,
    });
    expect(calls[0].sql).toContain('p.logical_term_id IS NULL');
    // inactive terms cannot be attached; a term no longer belongs to one service
    expect(calls[0].sql).toContain("p.status = 'active'");
    expect(calls[0].sql).not.toContain('data_service_id');
    expect(calls[1].sql).toContain('json_agg');
    expect(calls[1].sql).toContain('us.active_version_id = ul.data_service_version_id');
  });

  it('keeps terms already on the edited logical term and searches code, table and service', async () => {
    const { dataSource, calls } = build();
    await new PhysicalTermQueryService(dataSource as never).available({
      keyword: 'a_',
      logical_term_id: 7,
      page: 1,
      limit: 10,
    } as never);
    expect(calls[0].params).toEqual(['%a\\_%', 7]);
    expect(calls[0].sql).toContain('p.logical_term_id IS NULL OR p.logical_term_id = $2');
    expect(calls[0].sql).toContain('st.name ILIKE $1');
    expect(calls[0].sql).toContain('ss.service_code ILIKE $1');
  });
});

describe('PhysicalTermDetailService.getById', () => {
  it('returns the term with its status, source table, the services using it and their consumers', async () => {
    const { dataSource, calls } = makeSqlMock([
      [
        /WHERE p\.id = \$1/,
        () => [
          {
            id: 1,
            code: 'cust_nm',
            technical_description: 'd',
            example_value: 'e',
            logical_id: 7,
            logical_code: 'CUST',
            logical_short_description: 'short',
            st_id: 5,
            st_name: 'dw.customer',
            st_description: null,
            status: 'active',
            data_services: services,
            created_by: 1,
            updated_by: null,
            created_at: 't',
            updated_at: 't',
          },
        ],
      ],
      [/SELECT DISTINCT c\.id/, () => [{ id: 9, code: 'APP', name: 'App' }]],
    ]);
    const res = await new PhysicalTermDetailService(dataSource as never, userRefsStub as never).getById(1);
    expect(res).toMatchObject({
      code: 'cust_nm',
      logical_term: { id: 7, code: 'CUST', short_description: 'short' },
      source_table: { id: 5, name: 'dw.customer', description: null },
      status: 'active',
      data_services: services,
      systems_out: [{ id: 9, code: 'APP', name: 'App' }],
    });
    expect(res).not.toHaveProperty('data_service');
    expect(calls[0].sql).not.toContain('data_service_id');
  });

  it('404 when the term is not live', async () => {
    const { dataSource } = makeSqlMock([]);
    await expect(new PhysicalTermDetailService(dataSource as never, userRefsStub as never).getById(1)).rejects.toThrow(
      'PHYSICAL_TERM_NOT_FOUND',
    );
  });
});

describe('PhysicalTermStatusService.setStatus', () => {
  const LOCK = /FROM data_hub_physical_terms p JOIN data_hub_source_tables st .*FOR UPDATE OF p/s;
  const USING = /SELECT DISTINCT s.service_code FROM data_hub_data_service_version_physical_terms l/;
  const UPDATE = /UPDATE data_hub_physical_terms SET status/;
  const access = { sourceTableDepartmentIds: jest.fn().mockResolvedValue([1, 2]) };
  const caller = { id: 3, type: 'user' } as never;
  const run = (handlers: Array<[RegExp, () => unknown]>, status: string) => {
    const mock = makeSqlMock(handlers);
    const promise = new PhysicalTermStatusService(mock.dataSource as never, access as never).setStatus(
      1,
      status as never,
      caller,
    );
    return { ...mock, promise };
  };

  it('deactivates a term no service uses', async () => {
    const { promise, calls } = run(
      [
        [LOCK, () => [{ status: 'active', usable: true }]],
        [USING, () => []],
      ],
      'inactive',
    );
    await expect(promise).resolves.toEqual({ id: 1, status: 'inactive' });
    expect(calls.find((c) => UPDATE.test(c.sql))?.params).toEqual([1, 'inactive', 3]);
    // only the active version of a live service counts as using the term
    const using = calls.find((c) => USING.test(c.sql))?.sql ?? '';
    expect(using).toContain('s.active_version_id = l.data_service_version_id');
    expect(using).toContain('s.deleted_at IS NULL');
    // the caller's departments decide which tables' terms may be switched
    expect(calls.find((c) => LOCK.test(c.sql))?.params).toEqual([1, [1, 2]]);
  });

  it('409 PHYSICAL_TERM_IN_USE while a service uses the term; nothing is written', async () => {
    const { promise, calls } = run(
      [
        [LOCK, () => [{ status: 'active', usable: true }]],
        [USING, () => [{ service_code: 'API-1' }, { service_code: 'SFTP-2' }]],
      ],
      'inactive',
    );
    await expect(promise).rejects.toThrow('PHYSICAL_TERM_IN_USE: API-1, SFTP-2');
    expect(calls.some((c) => UPDATE.test(c.sql))).toBe(false);
  });

  it('activates without the usage check', async () => {
    const { promise, calls } = run([[LOCK, () => [{ status: 'inactive', usable: true }]]], 'active');
    await expect(promise).resolves.toEqual({ id: 1, status: 'active' });
    expect(calls.some((c) => USING.test(c.sql))).toBe(false);
  });

  it('404 missing, 403 outside the caller departments, 400 unchanged', async () => {
    await expect(run([], 'inactive').promise).rejects.toThrow('PHYSICAL_TERM_NOT_FOUND');
    await expect(run([[LOCK, () => [{ status: 'active', usable: false }]]], 'inactive').promise).rejects.toThrow(
      'SOURCE_TABLE_FORBIDDEN',
    );
    await expect(run([[LOCK, () => [{ status: 'active', usable: true }]]], 'active').promise).rejects.toThrow(
      'NO_CHANGES',
    );
  });
});
