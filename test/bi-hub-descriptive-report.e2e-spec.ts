/**
 * Descriptive report APIs end to end: real Postgres, real guards, real SQL.
 *
 * Only BearerGuard is replaced, to choose the caller per request.
 * Run against a disposable DB that has the module and permission seeds (bh_report_*).
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { initializeTransactionalContext, StorageDriver } from 'typeorm-transactional';

// Must run before the DI container creates the transactional DataSource, as in main.ts
initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });

import { AppModule } from '../src/app.module';
import { STATUS } from '../src/common/enums';
import { BearerGuard } from '../src/common/guards/bearer.guard';
import { TransformFileAuthGuard } from '../src/common/transform-file/transform-file-auth.guard';
import { BASE_URL } from '../src/configuration/env.config';

const PREFIX = `DESCE2E_${Date.now()}_${process.pid}_`;
const VERBS = ['bh_report_view', 'bh_report_create', 'bh_report_edit', 'bh_report_delete', 'bh_report_download'];
// Division, center and department belong to the config screen
const CONFIG_VERBS = ['view', 'create', 'edit', 'delete'].map((action) => `bh_bicc_dept_config_${action}`);
const FILE = { fileUrl: '/uploads/a.xlsx', name: 'a.xlsx', type: '.xlsx' };

describe('Descriptive report (e2e, real DB)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let current: any = null;

  const users: Record<string, any> = {};
  const roleIds: number[] = [];
  let deptA: number;
  let deptB: number;
  let labelId: number;
  let bu: { division: number; center: number; department: number };
  let reportId: number;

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

  // Same row the data-access screen writes: one record, one verb, one user
  async function allow(name: string, table: string, dataId: number, code: string) {
    const permission: any = await ds.getRepository('Permission').findOneOrFail({ where: { code } });
    const module: any = await ds.getRepository('Module').findOneOrFail({ where: { table_name: table } });
    const access: any = await ds
      .getRepository('DataAccess')
      .save({ data_id: dataId, module_id: module.id, scope_type: 'allow' });
    await ds
      .getRepository('UserDataAccess')
      .save({ user_id: users[name].id, data_access_id: access.id, permission_id: permission.id });
  }

  const adhoc = (extra: object = {}) => ({
    name: `${PREFIX}adhoc`,
    requester: 'requester@test.local',
    pic: String(users.pic.id),
    subAdmin: String(users.supporter.id),
    labels: String(labelId),
    reportType: 'adhoc',
    reportStatus: 'ongoing',
    reportStatusActive: 'active',
    biccDepartment: deptA,
    ...bu,
    isSensitive: false,
    description: 'first',
    dim: 'dim',
    fact: 'fact',
    orderDate: '2026-01-01T00:00:00.000Z',
    dueDate: '2099-01-01T00:00:00.000Z',
    ...extra,
  });

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(BearerGuard)
      .useValue({
        canActivate: (ctx: any) => {
          ctx.switchToHttp().getRequest().info = { user: current };
          return true;
        },
      })
      .overrideGuard(TransformFileAuthGuard)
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
    // One fixed port on 127.0.0.1. Supertest would open a random port per request, which another
    // program on the machine may already hold on 127.0.0.1 and then answer instead of the app.
    await app.listen(0, '127.0.0.1');
    ds = app.get(DataSource);

    await addUser('editor', [...VERBS, ...CONFIG_VERBS]);
    await addUser('outsider', [...VERBS, ...CONFIG_VERBS]);
    await addUser('viewer', ['bh_report_view']);
    await addUser('owner', []);
    await addUser('pic', []);
    await addUser('supporter', ['bh_report_view', 'bh_report_edit']);

    const dept = (code: string) =>
      one(`INSERT INTO bi_hub_bicc_departments (name, code, is_deleted) VALUES ($1, $1, false) RETURNING id`, [code]);
    deptA = (await dept(`${PREFIX}A`)).id;
    deptB = (await dept(`${PREFIX}B`)).id;
    await allow('editor', 'bi_hub_bicc_departments', deptA, 'bh_report_create');
    await ds.getRepository('ResourceOwner').save({
      resource_type: 'bicc_department',
      resource_id: deptA,
      role_id: users.owner.roleId,
    });
  });

  afterAll(async () => {
    await ds.query('DELETE FROM resource_owners WHERE role_id = ANY($1)', [roleIds]);
    await app.close();
  });

  describe('catalog', () => {
    it('creates a label and refuses the same name in another case', async () => {
      const res = await as('editor').post(url('admin/bi-hub/label')).send({ name: `${PREFIX}Label` }).expect(200);
      labelId = res.body.id;
      await as('editor').post(url('admin/bi-hub/label')).send({ name: `${PREFIX}LABEL` }).expect(400);
      const list = await as('viewer').get(url('bi-hub/label')).query({ keyword: PREFIX }).expect(200);
      expect(list.body.data.map((label: any) => label.id)).toEqual([labelId]);
      const updaters = await as('editor').get(url('admin/bi-hub/label/updated-users')).expect(200);
      expect(updaters.body).toContainEqual({ id: users.editor.id, email: users.editor.email });
    });

    it('creates division > center > department and lists the joined path', async () => {
      const make = async (level: string, body: object) =>
        (await as('editor').post(url(`admin/bi-hub/${level}`)).send(body).expect(200)).body.id;
      const division = await make('division', { name: `${PREFIX}Div`, description: 'd' });
      const center = await make('center', { name: 'Cen', divisionId: division });
      const department = await make('department', { name: 'Dep', divisionId: division, centerId: center });
      bu = { division, center, department };

      const info = await as('editor').get(url('admin/bi-hub/bu-info')).query({ keyword: PREFIX }).expect(200);
      expect(info.body.meta.totalItems).toBe(1);
      expect(info.body.data[0].bu_name).toBe(`${PREFIX}Div_Cen_Dep`);
      const list = await as('editor').get(url('admin/bi-hub/department')).query({ centerIds: center }).expect(200);
      expect(list.body.data[0].bi_hub_center).toEqual({ id: center, name: 'Cen' });
    });

    it('lets only the creator change a division, and rejects unknown levels', async () => {
      const path = url(`admin/bi-hub/division/${bu.division}`);
      await as('outsider').patch(path).send({ description: 'x' }).expect(403);
      await as('editor').patch(path).send({ description: 'x' }).expect(200);
      await as('editor').get(url('admin/bi-hub/unknown')).expect(404);
    });
  });

  describe('create', () => {
    const create = (name: string, body: object) => as(name).post(url('admin/bi-hub/report')).send(body);

    it('refuses callers without the verb or outside a permitted department', async () => {
      await create('viewer', adhoc()).expect(403);
      await create('outsider', adhoc()).expect(403);
      await create('editor', adhoc({ biccDepartment: deptB })).expect(403);
    });

    it('checks the rules of each report type', async () => {
      await create('editor', adhoc({ dueDate: undefined })).expect(400);
      await create('editor', adhoc({ reportType: 'regular' })).expect(400);
      await create('editor', adhoc({ labels: '999999999' })).expect(400);
      await create('editor', adhoc({ file: { ...FILE, type: '.exe' } })).expect(400);
      await create('editor', adhoc({ subAdmin: '1,2,3,4,5,6,7,8,9,10,11' })).expect(400);
    });

    it('stores the report, its people, history and the creator grant', async () => {
      const res = await create('editor', adhoc()).expect(200);
      reportId = res.body.id;
      const report = await one('SELECT * FROM bi_hub_reports WHERE id = $1', [reportId]);
      expect(res.body.code).toBe(`BICC_${PREFIX}A_${report.original_report_id}`);
      expect(report).toMatchObject({
        code: res.body.code,
        bu_name: `${PREFIX}Div_Cen_Dep`,
        progress_status: 'inprogress',
        version: 0,
        sending_date: null,
        created_by_user_id: users.editor.id,
      });
      const history = await one('SELECT * FROM bi_hub_history_reports WHERE report_id = $1', [reportId]);
      expect(history).toMatchObject({ code: res.body.code, action: 'create', is_change_link: false });
      expect(history.change_log.change_description).toBe('create_new');
      expect(history.labels).toEqual([{ id: labelId, name: `${PREFIX}Label` }]);
    });

    it('accepts a regular report without ad-hoc dates', async () => {
      const body = adhoc({
        name: `${PREFIX}regular`,
        reportType: 'regular',
        orderDate: undefined,
        dueDate: undefined,
        frequency: 'monthly',
        regularType: 'auto',
        sendingDate: '2026-02-01T00:00:00.000Z',
        file: FILE,
      });
      const { body: created } = await create('editor', body).expect(200);
      const row = await one('SELECT progress_status, order_date FROM bi_hub_reports WHERE id = $1', [created.id]);
      expect(row).toEqual({ progress_status: 'completed', order_date: null });
    });
  });

  describe('read', () => {
    const list = (name: string, query: object = {}) =>
      as(name).get(url('bi-hub/report')).query({ biccDepartmentId: deptA, reportType: 'adhoc', ...query });

    it('shows the report to its creator and to the department owner only', async () => {
      expect((await list('editor').expect(200)).body.data.map((r: any) => r.id)).toEqual([reportId]);
      expect((await list('owner').expect(200)).body.data.map((r: any) => r.id)).toEqual([reportId]);
      expect((await list('outsider').expect(200)).body.data).toEqual([]);
      await list('pic').expect(403);
    });

    it('answers 403 outside the scope and 404 for a missing report', async () => {
      await as('outsider').get(url(`bi-hub/report/${reportId}`)).expect(403);
      await as('editor').get(url('bi-hub/report/999999999')).expect(404);
    });

    it('does not open the report to its PIC or supporter', async () => {
      await as('pic').get(url(`bi-hub/report/${reportId}`)).expect(403);
      await as('supporter').get(url(`bi-hub/report/${reportId}`)).expect(403);
      await as('supporter').patch(url(`admin/bi-hub/report/${reportId}`)).send({ name: 'x' }).expect(403);
    });

    it('returns people as id + email and the write flags', async () => {
      const { body } = await as('editor').get(url(`admin/bi-hub/report/${reportId}`)).expect(200);
      expect(body.pic).toEqual([{ id: users.pic.id, email: users.pic.email }]);
      expect(body.admins).toEqual([{ id: users.supporter.id, email: users.supporter.email }]);
      expect(body).toMatchObject({ dim: 'dim', fact: 'fact', isAllowUpdate: true, isAllowDelete: true, file: null });
    });

    it.each([
      ['keyword on the division name', () => ({ keyword: `${PREFIX}Div` }), 1],
      ['label', () => ({ labelIds: labelId }), 1],
      ['PIC', () => ({ picIds: users.pic.id }), 1],
      ['other PIC', () => ({ picIds: users.viewer.id }), 0],
      ['supporter', () => ({ subAdminIds: users.supporter.id }), 1],
      ['updater', () => ({ updatedByIds: users.editor.id }), 1],
      ['order date range', () => ({ fromOrderDate: '2025-12-31', toOrderDate: '2026-01-02' }), 1],
      ['closed status', () => ({ reportStatus: 'closed' }), 0],
      ['favourite', () => ({ isFavourite: 'true' }), 0],
    ])('filters by %s', async (_name, query, count) => {
      expect((await list('editor', query()).expect(200)).body.data).toHaveLength(count);
    });

    it.each(['createdAt', 'updatedAt', 'name', 'order_date', 'due_date', 'total_view', 'average_ratings'])(
      'sorts by %s',
      async (sortField) => {
        await list('editor', { sortField, sortValue: 'ASC' }).expect(200);
      },
    );

    it('rejects an unknown sort field and a broken id list', async () => {
      await list('editor', { sortField: 'password' }).expect(400);
      await list('editor', { labelIds: '1,abc' }).expect(400);
    });

    it('lists PICs and updaters within the scope', async () => {
      const pics = (name: string) =>
        as(name).get(url('bi-hub/bicc-department/pic')).query({ biccDepartmentId: deptA }).expect(200);
      expect((await pics('editor')).body.data).toEqual([{ id: users.pic.id, email: users.pic.email }]);
      expect((await pics('outsider')).body.data).toEqual([]);
      const updaters = await as('editor').get(url('admin/bi-hub/report/updated-users')).expect(200);
      expect(updaters.body.data).toEqual([{ id: users.editor.id, email: users.editor.email }]);
      await as('editor').get(url('bi-hub/report/updated-user')).query({ reportId }).expect(200);
      await as('outsider').get(url('bi-hub/report/updated-user')).query({ reportId }).expect(403);
    });
  });

  describe('personal', () => {
    it('counts views without touching updated_at', async () => {
      const before = await one('SELECT updated_at FROM bi_hub_reports WHERE id = $1', [reportId]);
      const { body } = await as('editor').post(url('bi-hub/report/view')).send({ reportId }).expect(200);
      expect(body).toEqual({ id: reportId, total_view: 1 });
      expect(await one('SELECT updated_at FROM bi_hub_reports WHERE id = $1', [reportId])).toEqual(before);
    });

    it('toggles favourite and averages ratings', async () => {
      const favourite = () => as('editor').post(url('bi-hub/favourite')).send({ reportId }).expect(200);
      expect((await favourite()).body.is_favourite).toBe(true);
      expect((await as('editor').get(url(`bi-hub/report/${reportId}`))).body.is_favourite).toBe(true);
      expect((await as('owner').get(url(`bi-hub/report/${reportId}`))).body.is_favourite).toBe(false);
      expect((await favourite()).body.is_favourite).toBe(false);

      const rate = (name: string, value: number) => as(name).post(url('bi-hub/rate')).send({ reportId, rate: value });
      await rate('editor', 1).expect(200);
      await rate('editor', 5).expect(200);
      expect((await rate('owner', 2).expect(200)).body.average_ratings).toBe(3.5);
      await rate('editor', 6).expect(400);
      await rate('outsider', 5).expect(403);
    });

    it('keeps tags private to their owner', async () => {
      const tag = { tagName: 'mine', reportType: 'adhoc' };
      const { body } = await as('editor').post(url('bi-hub/tag')).send(tag).expect(200);
      const put = (name: string, action: string) =>
        as(name).patch(url(`bi-hub/${action}/${body.id}`)).send({ reportId, reportType: 'adhoc' });
      await put('editor', 'tag').expect(200);
      await put('editor', 'tag').expect(200);
      await put('owner', 'untag').expect(404);
      const detail = (name: string) => as(name).get(url(`bi-hub/report/${reportId}`));
      expect((await detail('editor')).body.tags).toEqual([{ id: body.id, name: 'mine' }]);
      expect((await detail('owner')).body.tags).toEqual([]);
      expect((await as('editor').get(url('bi-hub/report-filter')).expect(200)).body.tags).toHaveLength(1);
      await put('editor', 'untag').expect(200);
      expect((await detail('editor')).body.tags).toEqual([]);
      await put('editor', 'tag').expect(200);
      await as('owner').delete(url(`bi-hub/tag/${body.id}`)).expect(404);
      await as('editor').delete(url(`bi-hub/tag/${body.id}`)).expect(200);
    });

    it('saves list settings per report type', async () => {
      const save = (type: string, value: unknown) =>
        as('editor').post(url('bi-hub/save-config')).send({ type, value }).expect(200);
      await save('adhoc', ['a']);
      await save('regular', { b: 1 });
      expect((await as('editor').get(url('bi-hub/config')).expect(200)).body).toMatchObject({
        adhoc: ['a'],
        regular: { b: 1 },
      });
    });
  });

  describe('update', () => {
    const update = (name: string, body: object) => as(name).patch(url(`admin/bi-hub/report/${reportId}`)).send(body);
    const histories = () => ds.query('SELECT * FROM bi_hub_history_reports WHERE report_id = $1 ORDER BY id', [reportId]);

    it('refuses callers outside the scope', async () => {
      await update('outsider', { name: 'x' }).expect(403);
    });

    it('records exactly the fields that changed, and nothing for a no-op', async () => {
      await update('editor', { name: `${PREFIX}renamed`, description: 'first', pic: String(users.viewer.id) }).expect(200);
      await update('editor', { name: `${PREFIX}renamed` }).expect(200);
      const rows = await histories();
      expect(rows).toHaveLength(2);
      expect(rows[1].change_log.change_description).toEqual(['name', 'pic']);
      expect(rows[1].change_log.old_data.name).toBe(`${PREFIX}adhoc`);
    });

    it('makes a new version for a new file and reopens the report when the file is removed', async () => {
      const first = await update('editor', { file: FILE }).expect(200);
      expect(first.body.code).toMatch(/_V1$/);
      expect((await one('SELECT progress_status p FROM bi_hub_reports WHERE id = $1', [reportId])).p).toBe('completed');
      const second = await update('editor', { file: { fileUrl: null } }).expect(200);
      expect(second.body.code).toMatch(/_V2$/);
      expect((await one('SELECT progress_status p FROM bi_hub_reports WHERE id = $1', [reportId])).p).toBe('inprogress');
      await update('editor', { file: FILE }).expect(200);
      const current = await ds.query('SELECT 1 FROM bi_hub_report_files WHERE bi_hub_report_id = $1 AND lastest_version', [
        reportId,
      ]);
      expect(current).toHaveLength(1);
    });

    it('gives different versions to two uploads at the same time', async () => {
      const [a, b] = await Promise.all([update('editor', { file: FILE }), update('editor', { file: FILE })]);
      expect(a.body.code).not.toBe(b.body.code);
    });

    it('lists history with its filters', async () => {
      const history = (query: object) =>
        as('editor').get(url('bi-hub/history-report')).query({ reportId, ...query }).expect(200);
      const all = await history({});
      expect(all.body.meta.totalItems).toBe(7);
      expect(all.body.data[0].updatedBy).toEqual({ id: users.editor.id, email: users.editor.email });
      expect((await history({ isLinkReportChange: 'true' })).body.meta.totalItems).toBe(5);
      await as('outsider').get(url('bi-hub/history-report')).query({ reportId }).expect(403);
    });
  });

  describe('file and export', () => {
    it('opens a report link only for people who can view it, and logs it', async () => {
      const link = { fileUrl: 'https://bi.test.local/r/1', type: 'power_bi' };
      await as('editor').patch(url(`admin/bi-hub/report/${reportId}`)).send({ file: link }).expect(200);
      const open = (name: string) => as(name).get(url(`media/transform-file/${reportId}?model=bi_descriptive_report`));
      const res = await open('editor').expect(302);
      expect(res.headers.location).toContain('https://bi.test.local/r/1?report_code=BICC_');
      expect((await open('outsider')).status).not.toBe(302);
      const log = await one(`SELECT new_data FROM bi_descriptive_logs WHERE client_email = $1`, [users.editor.email]);
      expect(log.new_data.id).toBe(reportId);
    });

    it('exports only reports in the download scope', async () => {
      const download = (name: string, query: object) => as(name).get(url('admin/bi-hub/report/download')).query(query);
      await allow('editor', 'bi_hub_reports', reportId, 'bh_report_download');
      const res = await download('editor', { download_type: 'ALL', biccDepartmentId: deptA }).expect(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
      await download('editor', { download_type: 'MULTIPLE', ids: String(reportId) }).expect(200);
      await download('editor', { download_type: 'ALL' }).expect(400);
      await download('viewer', { download_type: 'MULTIPLE', ids: String(reportId) }).expect(403);
    });
  });

  describe('delete', () => {
    it('keeps labels and units that a report still uses', async () => {
      await as('editor').delete(url('admin/bi-hub/label')).query({ ids: labelId }).expect(400);
      await as('editor').delete(url('admin/bi-hub/department')).query({ id: bu.department }).expect(400);
      const res = await as('editor')
        .delete(url('admin/bi-hub/bu-info'))
        .query({ divisionIdsReq: bu.division, centerIdsReq: bu.center, departmentIdsReq: bu.department })
        .expect(200);
      expect(res.body.errors.delete_error).toBe(3);
    });

    it('deletes in scope and counts the rest as errors', async () => {
      await as('outsider').delete(url(`admin/bi-hub/report/${reportId}`)).expect(403);
      const many = (name: string) => as(name).delete(url('admin/bi-hub/report-many')).query({ ids: reportId });
      expect((await many('outsider').expect(200)).body).toEqual({ success: 0, error: 1 });
      expect((await many('editor').expect(200)).body).toEqual({ success: 1, error: 0 });
      await as('editor').get(url(`bi-hub/report/${reportId}`)).expect(404);
      await as('editor').delete(url(`admin/bi-hub/report/${reportId}`)).expect(404);
    });

    it('deletes a whole unused branch in one request', async () => {
      await ds.query('UPDATE bi_hub_reports SET is_deleted = true WHERE bicc_department_id = $1', [deptA]);
      const res = await as('editor')
        .delete(url('admin/bi-hub/bu-info'))
        .query({ divisionIdsReq: bu.division, centerIdsReq: bu.center, departmentIdsReq: bu.department })
        .expect(200);
      expect(res.body.errors.delete_error).toBe(0);
    });
  });
});
