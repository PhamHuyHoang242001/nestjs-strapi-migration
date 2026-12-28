import { BiccDepartmentConfigWriteService } from '../bicc-department-config-write.service';

const image = (extra = {}) => ({ buffer: Buffer.from('x'), originalname: 'a.png', mimetype: 'image/png', size: 1, ...extra });
const viewer = { userId: 7, isSuperAdmin: false };

function build({ taken = [] as string[], buckets = [] as number[] } = {}) {
  const queries: Array<[string, unknown[]]> = [];
  const manager = {
    save: jest.fn().mockResolvedValue({ id: 5 }),
    update: jest.fn(),
    query: jest.fn(async (sql: string, params: unknown[]) => {
      queries.push([sql, params]);
      if (sql.includes('COUNT(*)')) return [{ count: 3 }];
      if (sql.includes('RETURNING')) return [[{ id: 1 }], 1];
      return [];
    }),
  };
  const createQueryBuilder = () => {
    let field = '';
    const qb = {
      where: (sql: string) => {
        field = sql.includes('dept.name') ? 'name' : 'code';
        return qb;
      },
      andWhere: () => qb,
      getExists: async () => taken.includes(field),
    };
    return qb;
  };
  const dataSource = {
    createQueryBuilder,
    query: jest.fn().mockResolvedValue(buckets.map((id) => ({ id }))),
    transaction: (work: (m: unknown) => unknown) => work(manager),
  };
  const read = { findOne: jest.fn(async (id: number) => ({ data: { id } })), getDepartment: jest.fn() };
  const grant = { grantCreatorAccess: jest.fn().mockResolvedValue(true), invalidateUserCache: jest.fn() };
  const uploads = { moveAndCreateMedia: jest.fn().mockResolvedValue([{ url: '/uploads/a.png' }]) };
  const service = new BiccDepartmentConfigWriteService(dataSource as any, read as any, grant as any, uploads as any);
  return { service, manager, grant, uploads, queries };
}

describe('BiccDepartmentConfigWriteService', () => {
  it('creates the department with its buckets and gives the creator access', async () => {
    const { service, manager, grant, queries } = build({ buckets: [3, 4] });
    await expect(service.create({ name: 'A', code: 'A1', s3Ids: '3,4' }, image(), viewer)).resolves.toEqual({
      data: { id: 5 },
    });
    expect(manager.save.mock.calls[0][1]).toMatchObject({ image: '/uploads/a.png', status: 'active' });
    expect(queries.find(([sql]) => sql.startsWith('INSERT'))[1]).toEqual([5, [3, 4]]);
    expect(grant.grantCreatorAccess).toHaveBeenCalledWith(manager, {
      tableName: 'bi_hub_bicc_departments',
      dataId: 5,
      userId: 7,
    });
    expect(grant.invalidateUserCache).toHaveBeenCalledWith(7);
  });

  it.each([
    ['no image', undefined],
    ['another file type', image({ mimetype: 'text/html' })],
    ['a page named as an image type', image({ originalname: 'a.html' })],
  ])('refuses %s and stores nothing', async (_name, file) => {
    const { service, uploads } = build();
    await expect(service.create({ name: 'A', code: 'A1' }, file, viewer)).rejects.toThrow('JPG or PNG');
    expect(uploads.moveAndCreateMedia).not.toHaveBeenCalled();
  });

  it.each(['name', 'code'])('refuses a %s in use before the image is stored', async (field) => {
    const { service, uploads } = build({ taken: [field] });
    await expect(service.create({ name: 'A', code: 'A1' }, image(), viewer)).rejects.toThrow(`Department ${field}`);
    expect(uploads.moveAndCreateMedia).not.toHaveBeenCalled();
  });

  it('refuses an unknown S3 bucket', async () => {
    const { service } = build({ buckets: [3] });
    await expect(service.create({ name: 'A', code: 'A1', s3Ids: '3,9' }, image(), viewer)).rejects.toThrow('S3 bucket');
  });

  it('keeps the buckets when s3Ids is absent and clears them when it is empty', async () => {
    const kept = build();
    await kept.service.update(5, { name: 'B' }, undefined, viewer);
    expect(kept.queries).toEqual([]);
    const cleared = build();
    await cleared.service.update(5, { s3Ids: '' }, undefined, viewer);
    expect(cleared.queries[0][0]).toContain('DELETE FROM bicc_departments_s3s');
    expect(cleared.queries[1][1]).toEqual([5, []]);
  });

  it('counts departments that had to stay as errors', async () => {
    const { service, queries } = build();
    await expect(service.deleteMany('1,2,3', viewer)).resolves.toEqual({ data: { error: 2, success: 1 } });
    const [sql, params] = queries[1];
    expect(params).toEqual([[1, 2, 3], 7, false]);
    for (const table of ['bi_hub_reports', 'bi_hub_diagnostic_reports', 'bi_payment_projects']) expect(sql).toContain(table);
    await expect(service.deleteMany(',', viewer)).rejects.toThrow('Invalid IDs');
  });
});
