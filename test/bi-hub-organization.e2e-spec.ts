/**
 * BI Hub organization APIs end to end: real Postgres, real guards, real SQL.
 *
 * Only BearerGuard is replaced, to choose the caller per request, and the image upload, so no file is written
 * into public/. Run against a disposable DB that has the module and permission seeds.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as ExcelJS from 'exceljs';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { initializeTransactionalContext, StorageDriver } from 'typeorm-transactional';

// Must run before the DI container creates the transactional DataSource, as in main.ts
initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });

import { AppModule } from '../src/app.module';
import { STATUS } from '../src/common/enums';
import { BearerGuard } from '../src/common/guards/bearer.guard';
import { BASE_URL } from '../src/configuration/env.config';
import { BiHubOrganizationModule } from '../src/modules/bi-hub-organization/bi-hub-organization.module';
import { CustomUploadService } from '../src/modules/upload/custom-upload.service';

const PREFIX = `ORGE2E_${Date.now()}_${process.pid}_`;
const RUN = Date.now().toString(36).slice(-6);
const CONFIG = ['view', 'create', 'edit', 'delete'].map((action) => `bh_bicc_dept_config_${action}`);
const PORTAL_PATHS = ['descriptive', 'diagnostic', 'kpi-incentive'];
const BICC = 'admin/bi-hub/bicc-department';
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

describe('BI Hub organization (e2e, real DB)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let current: any = null;
  const users: Record<string, any> = {};
  const roleIds: number[] = [];
  let bucketId: number;
  let deptA: number;
  let deptB: number;

  const one = async (sql: string, params: unknown[] = []) => (await ds.query(sql, params))[0];
  const as = (name: string) => {
    current = users[name];
    return request(app.getHttpServer());
  };
  const url = (path: string) => `/${BASE_URL}/${path}`;

  async function addUser(name: string, verbs: string[], type = 'user') {
    const email = `${PREFIX}${name}@test.local`.toLowerCase();
    const repo = ds.getRepository('User');
    const user: any = await repo.save(repo.create({ username: `${PREFIX}${name}`, email, type }));
    const role: any = await ds.getRepository('Role').save({ name: `${PREFIX}${name}`, status: STATUS.ACTIVE });
    roleIds.push(role.id);
    await ds.getRepository('UserRole').save({ user_id: user.id, role_id: role.id });
    for (const code of verbs) {
      const permission = await ds.getRepository('Permission').findOneOrFail({ where: { code } });
      await ds.getRepository('RolePermission').save({ role_id: role.id, permission_id: permission.id });
    }
    users[name] = { id: user.id, email, type, roleId: role.id };
  }

  const createDept = (name: string, fields: Record<string, string>, fileName = 'a.png', mime = 'image/png') => {
    const req = as(name).post(url(BICC));
    for (const [key, value] of Object.entries(fields)) req.field(key, value);
    return fileName ? req.attach('files', PNG, { filename: fileName, contentType: mime }) : req;
  };

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({ imports: [AppModule, BiHubOrganizationModule] })
      .overrideGuard(BearerGuard)
      .useValue({
        canActivate: (ctx: any) => {
          ctx.switchToHttp().getRequest().info = { user: current };
          return true;
        },
      })
      .compile();
    app = fixture.createNestApplication();
    app.setGlobalPrefix(BASE_URL);
    // main.ts registers two pipes, so every body is transformed twice
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.listen(0, '127.0.0.1');
    ds = app.get(DataSource);
    jest
      .spyOn(app.get(CustomUploadService, { strict: false }), 'moveAndCreateMedia')
      .mockResolvedValue([{ url: '/uploads/a.png' }] as any);

    await addUser('admin', [...CONFIG, 'bh_bicc_dept_view']);
    await addUser('otherAdmin', CONFIG);
    await addUser('reader', ['bh_bicc_dept_view']);
    await addUser('reporter', ['bh_report_view', 'bh_report_edit']);
    await addUser('owner', []);
    await addUser('nobody', []);
    await addUser('root', [], 'super_admin');
    bucketId = (await one(`INSERT INTO ma_tool_s3 (bucket_name) VALUES ($1) RETURNING id`, [`${PREFIX}bucket`])).id;
  });

  afterAll(async () => {
    await ds?.query('DELETE FROM resource_owners WHERE role_id = ANY($1)', [roleIds]);
    await app?.close();
  });

  describe('BICC department config', () => {
    it('refuses callers without the config permission', async () => {
      for (const name of ['nobody', 'reader', 'reporter']) {
        await as(name).get(url(BICC)).expect(403);
        await as(name).get(url(`${BICC}/1`)).expect(403);
        await createDept(name, { name: 'x', code: 'x' }).expect(403);
        await as(name).patch(url(`${BICC}/1`)).send({ name: 'x' }).expect(403);
        await as(name).delete(url(BICC)).query({ ids: '1' }).expect(403);
      }
    });

    it('creates a department with its bucket and opens it to its creator', async () => {
      const fields = { name: `${PREFIX}A`, code: `A${RUN}`, s3Ids: String(bucketId) };
      const res = await createDept('admin', fields).expect(200);
      deptA = res.body.data.id;
      expect(res.body.data).toMatchObject({
        name: `${PREFIX}A`,
        code: `A${RUN}`,
        bicc_department_status: 'active',
        image: { url: '/uploads/a.png' },
        s3_buckets: [{ id: bucketId, bucket_name: `${PREFIX}bucket` }],
        createdBy: { id: users.admin.id, email: users.admin.email },
      });
      const grants = await ds.query(
        `SELECT p.code FROM data_access_users dau
         INNER JOIN data_access da ON da.id = dau.data_access_id
         INNER JOIN modules m ON m.id = da.module_id AND m.table_name = 'bi_hub_bicc_departments'
         INNER JOIN permission p ON p.id = dau.permission_id
         WHERE dau.user_id = $1 AND da.data_id = $2 ORDER BY p.code`,
        [users.admin.id, deptA],
      );
      expect(grants.map((row: any) => row.code)).toEqual(['bh_bicc_dept_delete', 'bh_bicc_dept_edit', 'bh_bicc_dept_view']);
      deptB = (await createDept('otherAdmin', { name: `${PREFIX}B`, code: `B${RUN}` }).expect(200)).body.data.id;
    });

    it('refuses bad input', async () => {
      await createDept('admin', { name: `${PREFIX}a`, code: `C${RUN}` }).expect(400);
      await createDept('admin', { name: `${PREFIX}C`, code: `a${RUN}` }).expect(400);
      await createDept('admin', { name: `${PREFIX}C`, code: 'a-b' }).expect(400);
      await createDept('admin', { name: `${PREFIX}C`, code: `C${RUN}`, s3Ids: '999999999' }).expect(400);
      await createDept('admin', { name: `${PREFIX}C`, code: `C${RUN}` }, '').expect(400);
      await createDept('admin', { name: `${PREFIX}C`, code: `C${RUN}` }, 'a.html').expect(400);
    });

    it('lists every department and marks the ones the caller can open', async () => {
      const list = async (name: string, query: object = {}) =>
        (await as(name).get(url(BICC)).query({ keyword: PREFIX, sortField: 'name', sortValue: 'ASC', ...query }).expect(200))
          .body;
      const page = await list('admin');
      expect(page.data.map((row: any) => [row.id, row.is_enable])).toEqual([
        [deptA, true],
        [deptB, false],
      ]);
      expect(page.data[0].s3_buckets).toEqual([{ id: bucketId, bucket_name: `${PREFIX}bucket` }]);
      expect(page.meta.totalItems).toBe(2);
      expect((await list('root')).data.map((row: any) => row.is_enable)).toEqual([true, true]);
      expect((await list('admin', { s3Ids: bucketId })).data.map((row: any) => row.id)).toEqual([deptA]);
      await as('admin').get(url(BICC)).query({ sortField: 'id; DROP' }).expect(400);
    });

    it('updates single fields and accepts its own name again', async () => {
      const path = url(`${BICC}/${deptA}`);
      await as('admin').patch(path).field('name', `${PREFIX}A`).expect(200);
      expect((await as('admin').get(path).expect(200)).body.data.s3_buckets).toHaveLength(1);
      await as('admin').patch(path).field('name', `${PREFIX}B`).expect(400);
      const { body } = await as('otherAdmin').patch(path).field('s3Ids', '').expect(200);
      expect(body.data).toMatchObject({ name: `${PREFIX}A`, s3_buckets: [], updatedBy: { id: users.otherAdmin.id } });
      await as('admin').patch(path).field('s3Ids', String(bucketId)).expect(200);
      await as('admin').get(url(`${BICC}/999999999`)).expect(404);
      await as('admin').patch(url(`${BICC}/999999999`)).send({ name: 'x' }).expect(404);
    });

    it('leaves the PIC list of the descriptive module reachable', async () => {
      await as('reporter').get(url(`${BICC}/pic`)).query({ biccDepartmentId: deptA }).expect(200);
    });
  });

  describe('portal', () => {
    const list = async (name: string, query: object = {}) =>
      (await as(name).get(url('bi-hub/bicc-department')).query({ keyword: PREFIX, sortValue: 'ASC', ...query }).expect(200))
        .body.data;
    const open = async (name: string, id: number, status: number) => {
      for (const section of PORTAL_PATHS) {
        await as(name).get(url(`bi-hub/${section}/bicc-department/${id}`)).expect(status);
      }
    };

    beforeAll(async () => {
      await ds.getRepository('ResourceOwner').save({
        resource_type: 'bicc_department',
        resource_id: deptB,
        role_id: users.owner.roleId,
      });
    });

    it('refuses callers without the permission', async () => {
      await as('nobody').get(url('bi-hub/bicc-department')).expect(403);
      await open('nobody', deptA, 403);
      await open('otherAdmin', deptA, 403);
    });

    it('shows a caller without record access closed cards only', async () => {
      const cards = await list('reader');
      expect(cards).toEqual([
        { id: deptA, name: `${PREFIX}A`, code: `A${RUN}`, url: '/uploads/a.png', is_enable: false },
        { id: deptB, name: `${PREFIX}B`, code: `B${RUN}`, url: '/uploads/a.png', is_enable: false },
      ]);
      expect(await list('reader', { isEnable: 'true' })).toEqual([]);
      await open('reader', deptA, 403);
    });

    it('opens the granted department, the owned one, and everything for a super admin', async () => {
      const enabled = async (name: string) => (await list(name, { isEnable: 'true' })).map((row: any) => row.id);
      expect(await enabled('admin')).toEqual([deptA]);
      expect(await enabled('owner')).toEqual([deptB]);
      expect(await enabled('root')).toEqual([deptA, deptB]);
      await open('admin', deptA, 200);
      await open('admin', deptB, 403);
      await open('owner', deptB, 200);
      await open('owner', deptA, 403);
      await open('root', deptA, 200);
      await open('root', 999999999, 404);
      await as('owner').get(url(BICC)).expect(403);
    });
  });

  describe('division, center, department', () => {
    const ids: Record<string, number> = {};

    it('refuses callers without the config permission', async () => {
      for (const level of ['division', 'center', 'department']) {
        const path = url(`admin/bi-hub/${level}`);
        await as('reporter').get(path).expect(403);
        await as('reporter').get(`${path}/1`).expect(403);
        await as('reporter').post(path).send({ name: 'x' }).expect(403);
        await as('reporter').patch(`${path}/1`).send({ name: 'x' }).expect(403);
        await as('reporter').delete(path).query({ id: 1 }).expect(403);
      }
      await as('reporter').get(url('admin/bi-hub/bu-info')).expect(200);
      await as('reporter').delete(url('admin/bi-hub/bu-info')).query({ divisionIdsReq: '1' }).expect(403);
      await as('nobody').get(url('admin/bi-hub/bu-info')).expect(403);
    });

    it('creates a branch and returns the division as a tree', async () => {
      const make = async (level: string, body: object) =>
        (ids[level] = (await as('admin').post(url(`admin/bi-hub/${level}`)).send(body).expect(200)).body.id);
      await make('division', { name: `${PREFIX}Div` });
      await as('admin').post(url('admin/bi-hub/center')).send({ name: 'Cen' }).expect(400);
      await make('center', { name: `${PREFIX}Cen`, divisionId: ids.division });
      await make('department', { name: `${PREFIX}Dep`, divisionId: ids.division, centerId: ids.center });

      for (const query of [{ keyword: `${PREFIX}Dep` }, { departmentIds: ids.department }, { centerIds: ids.center }]) {
        const { body } = await as('admin').get(url('admin/bi-hub/division')).query(query).expect(200);
        expect(body.data).toHaveLength(1);
        expect(body.data[0]).toMatchObject({
          id: ids.division,
          division_status: 'active',
          bi_hub_centers: [{ id: ids.center, bi_hub_departments: [{ id: ids.department, name: `${PREFIX}Dep` }] }],
        });
      }
      const detail = await as('admin').get(url(`admin/bi-hub/department/${ids.department}`)).expect(200);
      expect(detail.body).toMatchObject({
        bi_hub_division: { id: ids.division },
        bi_hub_center: { id: ids.center },
        createdBy: { id: users.admin.id, email: users.admin.email },
      });
    });

    it('lets the creator or a super admin change it, and refuses deleting a parent', async () => {
      const path = url(`admin/bi-hub/center/${ids.center}`);
      await as('otherAdmin').patch(path).send({ description: 'x' }).expect(403);
      await as('root').patch(path).send({ description: 'x' }).expect(200);
      await as('admin').delete(url('admin/bi-hub/division')).query({ id: ids.division }).expect(400);
      await as('admin').delete(url('admin/bi-hub/center')).query({ id: ids.center }).expect(400);
      for (const level of ['department', 'center', 'division']) {
        await as('admin').delete(url(`admin/bi-hub/${level}`)).query({ id: ids[level] }).expect(200);
      }
      await as('admin').get(url(`admin/bi-hub/division/${ids.division}`)).expect(404);
    });
  });

  describe('labels', () => {
    let labelId: number;
    const label = async () => one('SELECT status, updated_by_user_id FROM bi_hub_labels WHERE id = $1', [labelId]);

    beforeAll(async () => {
      labelId = (await one(`INSERT INTO bi_hub_labels (name) VALUES ($1) RETURNING id`, [`${PREFIX}Label`])).id;
      await ds.query('INSERT INTO bi_hub_label_users (label_id, user_id) VALUES ($1, $2), ($1, $3), ($1, $3)', [
        labelId,
        users.reader.id,
        users.owner.id,
      ]);
    });

    it('sets the status with the edit permission only', async () => {
      const approve = (name: string, body: object) =>
        as(name).patch(url(`admin/bi-hub/label/approval/${labelId}`)).send(body);
      await approve('admin', {}).expect(403);
      await approve('reporter', { status: 'other' }).expect(400);
      const { body } = await approve('reporter', {}).expect(200);
      expect(body.data).toEqual({ id: labelId, name: `${PREFIX}Label`, label_status: 'active' });
      await approve('reporter', { status: 'inactive' }).expect(200);
      expect(await label()).toEqual({ status: 'inactive', updated_by_user_id: users.reporter.id });
      await as('reporter').patch(url('admin/bi-hub/label/approval/999999999')).send({}).expect(404);
    });

    it('returns the user counts and the users of a label', async () => {
      const counts = await as('reporter').get(url('admin/bi-hub/label/users-count')).expect(200);
      expect(counts.body.data).toContain(2);
      expect(counts.body.data).toEqual([...new Set<number>(counts.body.data)].sort((a, b) => a - b));
      await as('nobody').get(url('admin/bi-hub/label/users-count')).expect(403);
      await as('nobody').get(url(`admin/bi-hub/label/download/${labelId}`)).expect(403);
      await as('reporter').get(url('admin/bi-hub/label/download/999999999')).expect(404);
      const file = await as('reporter')
        .get(url(`admin/bi-hub/label/download/${labelId}`))
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(file.body);
      const emails = book.getWorksheet('Users').getColumn(1).values.slice(1);
      expect(emails).toEqual(['Email', users.owner.email, users.reader.email]);
    });
  });

  describe('deleting BICC departments', () => {
    const remove = async (name: string, ids: string) =>
      (await as(name).delete(url(BICC)).query({ ids }).expect(200)).body.data;

    it.each([
      ['descriptive report', 'bi_hub_reports'],
      ['diagnostic report', 'bi_hub_diagnostic_reports'],
      ['payment project', 'bi_payment_projects'],
    ])('keeps a department used by a %s', async (_name, table) => {
      const required = await ds.query(
        `SELECT column_name, data_type, udt_name FROM information_schema.columns
         WHERE table_name = $1 AND is_nullable = 'NO' AND column_default IS NULL AND column_name <> 'bicc_department_id'`,
        [table],
      );
      const value = async (column: any) => {
        if (column.data_type === 'USER-DEFINED') {
          return (await one(`SELECT (enum_range(NULL::"${column.udt_name}"))[1]::text AS v`)).v;
        }
        if (/time|date/.test(column.data_type)) return new Date();
        return /int|numeric/.test(column.data_type) ? 1 : column.data_type === 'boolean' ? false : `${PREFIX}x`;
      };
      const values = [deptA, ...(await Promise.all(required.map(value)))];
      const columns = ['bicc_department_id', ...required.map((column: any) => `"${column.column_name}"`)];
      const row = await one(
        `INSERT INTO ${table} (${columns}) VALUES (${values.map((_, index) => `$${index + 1}`)}) RETURNING id`,
        values,
      );
      expect(await remove('root', String(deptA))).toEqual({ error: 1, success: 0 });
      await ds.query(`UPDATE ${table} SET is_deleted = true WHERE id = $1`, [row.id]);
    });

    it('deletes only what the caller created, unless a super admin asks', async () => {
      expect(await remove('admin', `${deptA},${deptB},999999999`)).toEqual({ error: 1, success: 1 });
      expect(await one('SELECT 1 FROM bicc_departments_s3s WHERE bicc_department_id = $1', [deptA])).toBeUndefined();
      await as('admin').get(url(`${BICC}/${deptA}`)).expect(404);
      await as('root').get(url(`bi-hub/diagnostic/bicc-department/${deptA}`)).expect(404);
      expect(await remove('root', String(deptB))).toEqual({ error: 0, success: 1 });
      await createDept('admin', { name: `${PREFIX}A`, code: `A${RUN}` }).expect(200);
    });
  });
});
