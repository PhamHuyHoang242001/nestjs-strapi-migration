/**
 * Data Uploader workspace and template APIs end to end: real Postgres, real guards, real SQL.
 *
 * Only BearerGuard (to choose the caller per request) and Kafka are replaced.
 * Run against a disposable DB that has the module and permission seeds and the ma-tool migrations.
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
import { PermissionCacheService } from '../src/common/authorization';
import { STATUS } from '../src/common/enums';
import { BearerGuard } from '../src/common/guards/bearer.guard';
import { KafkaAdapter } from '../src/common/infrastructure/kafka.adapter';
import { BASE_URL } from '../src/configuration/env.config';
import { MaToolTemplateModule } from '../src/modules/ma-tool-template/ma-tool-template.module';
import { MaToolWorkspaceModule } from '../src/modules/ma-tool-workspace/ma-tool-workspace.module';

const PREFIX = `WTE2E_${Date.now()}_${process.pid}_`;
const WORKSPACES = 'ma_tool_workspaces';
const VIEW = 'workspace_view';
const EDITOR_VERBS = [VIEW, 'workspace_create', 'workspace_edit', 'du_template_create', 'du_template_edit'];

describe('Data Uploader workspace and template (e2e, real DB)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let current: any = null;
  let workspaceA: number;
  let workspaceB: number;
  let configId: number;

  const users: Record<string, any> = {};
  const publish = jest.spyOn(KafkaAdapter, 'publish').mockResolvedValue();

  const one = async (sql: string, params: unknown[] = []) => (await ds.query(sql, params))[0];
  const as = (name: string) => {
    current = users[name];
    return request(app.getHttpServer());
  };
  const admin = (path = '') => `/${BASE_URL}/admin/ma-tool${path}`;
  const url = (path = '') => `/${BASE_URL}/ma-tool${path}`;
  const person = (name: string) => ({ id: users[name].id, email: users[name].email });
  const idsOf = (rows: Array<{ id: number }>) => rows.map((row) => row.id).sort((a, b) => a - b);
  const lastEvent = () => publish.mock.calls.slice(-1)[0]?.[0].transform() as any;
  const template = (id: number) => one('SELECT * FROM ma_tool_templates WHERE id = $1', [id]);

  const clearCache = async (userId: number) => {
    // Cached rights are keyed by user id only, and another cloned DB on the same Redis can hold the same id
    await app.get(PermissionCacheService).invalidateUser(userId);
    await app.get(PermissionCacheService).invalidateOwnerScopeUser(userId);
  };

  async function addUser(name: string, verbs: string[], type = 'user') {
    const email = `${PREFIX}${name}@test.local`.toLowerCase();
    const repo = ds.getRepository('User');
    const user: any = await repo.save(repo.create({ username: `${PREFIX}${name}`, email, type }));
    const role: any = await ds.getRepository('Role').save({ name: `${PREFIX}${name}`, status: STATUS.ACTIVE });
    await ds.getRepository('UserRole').save({ user_id: user.id, role_id: role.id });
    for (const code of verbs) {
      const permission = await ds.getRepository('Permission').findOneOrFail({ where: { code } });
      await ds.getRepository('RolePermission').save({ role_id: role.id, permission_id: permission.id });
    }
    await clearCache(user.id);
    users[name] = { id: user.id, username: `${PREFIX}${name}`, email, type, roleId: role.id };
  }

  // Same rows the data-access screen writes for a role rule on one workspace
  async function allowWorkspace(name: string, workspaceId: number) {
    const module: any = await ds.getRepository('Module').findOneOrFail({ where: { table_name: WORKSPACES } });
    const access: any = await ds
      .getRepository('DataAccess')
      .save({ data_id: workspaceId, module_id: module.id, scope_type: 'allow' });
    await ds.getRepository('RoleDataAccess').save({ role_id: users[name].roleId, data_access_id: access.id });
  }

  const createWorkspace = async (name: string, extra: object = {}): Promise<number> => {
    const body = { name: `${PREFIX}${name}`, allowedUserIds: [users.uploader.id, users.approver.id], ...extra };
    return (await as('root').post(admin('/workspace')).send(body).expect(200)).body.data.id;
  };

  const column = (extra: object = {}) => ({ name: 'Kind', type: 'text', order: 1, isRequire: true, ...extra });
  const sheets = (columns: object[] = [column()]) => [{ name: 'Main', order: 1, columns }];
  const body = (name: string, extra: object = {}) => ({
    name: `${PREFIX}${name}`,
    workspaceId: workspaceA,
    uploadMethod: 'append',
    uploaderIds: [users.uploader.id],
    approverIds: [users.approver.id],
    requestActiveAt: '2026-01-05',
    sheets: sheets(),
    ...extra,
  });
  const createTemplate = async (name: string, extra: object = {}): Promise<number> =>
    (await as('editor').post(url('/template')).send(body(name, extra)).expect(200)).body.data.id;
  const setStatus = (name: string, id: number, status: string, extra: object = {}) =>
    as(name).patch(url(`/template/${id}/update-status`)).send({ status, ...extra });

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({ imports: [AppModule, MaToolWorkspaceModule, MaToolTemplateModule] })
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
    // One fixed port on 127.0.0.1, so no other program can answer instead of the app
    await app.listen(0, '127.0.0.1');
    ds = app.get(DataSource);

    await addUser('root', [], 'super_admin');
    await addUser('editor', EDITOR_VERBS);
    await addUser('approver', [VIEW, 'du_template_approve']);
    await addUser('uploader', [VIEW]);
    await addUser('remover', [VIEW, 'du_template_delete']);
    await addUser('outsider', [...EDITOR_VERBS, 'du_template_approve', 'du_template_delete']);
    await addUser('nobody', []);
    await addUser('owner', []);

    workspaceA = await createWorkspace('A', { adminIds: [users.owner.id], approverIds: [users.approver.id] });
    workspaceB = await createWorkspace('B');
    for (const name of ['editor', 'approver', 'uploader', 'remover', 'nobody']) await allowWorkspace(name, workspaceA);
    await allowWorkspace('outsider', workspaceB);
    await ds
      .getRepository('ResourceOwner')
      .save({ resource_type: 'workspace', resource_id: workspaceA, role_id: users.owner.roleId });
    for (const user of Object.values(users)) await clearCache(user.id);

    const [config] = await ds.query(
      `INSERT INTO ma_tool_validation_configs (name, key, input_type, column_types)
       VALUES ($1, 'in_list', 'list', '["text","number"]') RETURNING id`,
      [`${PREFIX}list`],
    );
    configId = config.id;
  }, 60000);

  beforeEach(() => publish.mockClear());

  // Never leave this run's cached rights behind for another DB on the same Redis
  afterAll(async () => {
    for (const user of Object.values(users)) await clearCache(user.id);
    await app?.close();
  });

  describe('workspace access', () => {
    it('refuses callers without the permission, even with an access rule', async () => {
      await as('nobody').get(admin('/workspace')).expect(403);
      await as('nobody').get(url('/workspace')).expect(403);
      await as('nobody').get(url(`/workspace/${workspaceA}`)).expect(403);
      await as('uploader').post(admin('/workspace')).send({ name: 'x' }).expect(403);
      await as('uploader').patch(admin(`/workspace/${workspaceA}`)).send({ fullname: 'x' }).expect(403);
    });

    it('limits lists and records to workspaces the caller may reach', async () => {
      for (const path of [admin('/workspace'), url('/workspace')]) {
        const query = { keyword: PREFIX };
        expect(idsOf((await as('editor').get(path).query(query).expect(200)).body.data)).toEqual([workspaceA]);
        expect(idsOf((await as('outsider').get(path).query(query).expect(200)).body.data)).toEqual([workspaceB]);
        expect(idsOf((await as('owner').get(path).query(query).expect(200)).body.data)).toEqual([workspaceA]);
        const all = (await as('root').get(path).query(query).expect(200)).body;
        expect(idsOf(all.data)).toEqual([workspaceA, workspaceB]);
        expect(all.meta).toBeDefined();
      }
      await as('outsider').get(admin(`/workspace/${workspaceA}`)).expect(403);
      await as('outsider').patch(admin(`/workspace/${workspaceA}`)).send({ fullname: 'x' }).expect(403);
      await as('editor').get(admin('/workspace/999999999')).expect(404);
    });

    it('lets only a super admin delete', async () => {
      await as('owner').delete(admin(`/workspace/${workspaceA}`)).expect(403);
      await as('editor').delete(admin(`/workspace/delete-many`)).query({ ids: `${workspaceA}` }).expect(403);
    });
  });

  describe('workspace flow', () => {
    it('gives the creator access to the new workspace', async () => {
      const name = `${PREFIX}Mine`;
      const { id } = (await as('editor').post(admin('/workspace')).send({ name }).expect(200)).body.data;
      await as('editor').get(admin(`/workspace/${id}`)).expect(200);
      await as('editor').patch(admin(`/workspace/${id}`)).send({ fullname: 'Mine' }).expect(200);
      await as('editor').post(admin('/workspace')).send({ name: name.toUpperCase() }).expect(400);
      await as('root').delete(admin(`/workspace/${id}`)).expect(200);
      await as('root').get(admin(`/workspace/${id}`)).expect(404);
    });

    it('checks the S3 connection of an s3 workspace', async () => {
      const s3Body = { name: `${PREFIX}S3`, storageType: 's3' };
      await as('root').post(admin('/workspace')).send(s3Body).expect(400);
      await as('root').post(admin('/workspace')).send({ ...s3Body, s3Id: 999999999 }).expect(400);
    });

    it('updates as Subject Owner and logs only the sent fields', async () => {
      const path = admin(`/workspace/${workspaceA}`);
      await as('owner').patch(path).send({ fullname: 'Workspace A', name: `${PREFIX}A` }).expect(200);
      const { data } = (await as('owner').get(path).expect(200)).body;
      expect(data).toMatchObject({ id: workspaceA, fullname: 'Workspace A' });

      const history = await as('owner').get(admin('/workspace-history')).query({ workSpaceId: workspaceA }).expect(200);
      expect(history.body.data).toHaveLength(2);
      const logs = history.body.data.map((row: any) => row.change_log);
      expect(logs).toContainEqual(
        expect.objectContaining({ change_description: ['name', 'fullname'], old_data: expect.anything() }),
      );
      expect(logs).toContainEqual(expect.objectContaining({ old_data: null }));
      await as('outsider').get(admin('/workspace-history')).query({ workSpaceId: workspaceA }).expect(403);
    });

    it('lists the people of a workspace', async () => {
      const get = (path: string) => as('editor').get(path).query({ workspaceId: workspaceA }).expect(200);
      expect(idsOf((await get(admin('/admin-workspace'))).body.data)).toEqual([users.owner.id]);
      expect(idsOf((await get(admin('/approver-workspace'))).body.data)).toEqual([users.approver.id]);
      for (const path of [admin('/allow-user-workspace'), url('/allow-user-workspace')]) {
        const ids = idsOf((await get(path)).body.data);
        expect(ids).toEqual(expect.arrayContaining([users.uploader.id, users.approver.id]));
      }
    });

    it('keeps bookmarks per user', async () => {
      await as('uploader').post(url('/workspace/bookmark')).send({ workspaceId: workspaceA }).expect(200);
      await as('uploader').post(url('/workspace/bookmark')).send({ workspaceId: workspaceB }).expect(403);
      expect((await as('uploader').get(url('/workspace/bookmark')).expect(200)).body.data).toHaveLength(1);
      expect((await as('editor').get(url('/workspace/bookmark')).expect(200)).body.data).toHaveLength(0);
      await as('editor').delete(url(`/workspace/${workspaceA}/bookmark`)).expect(404);
      await as('uploader').delete(url(`/workspace/${workspaceA}/bookmark`)).expect(200);
    });
  });

  describe('template access', () => {
    let id: number;
    beforeAll(async () => {
      id = await createTemplate('Access');
    });

    it('refuses callers without the permission', async () => {
      await as('nobody').get(url('/template')).expect(403);
      await as('nobody').get(url('/validation-config')).expect(403);
      await as('uploader').post(url('/template')).send(body('No')).expect(403);
      await as('uploader').patch(url(`/template/${id}`)).send({ description: 'x' }).expect(403);
      await as('editor').delete(url(`/template/${id}`)).expect(403);
      await as('editor').patch(url('/template/update-status')).send({ ids: [id], status: 'approval' }).expect(403);
    });

    it('refuses callers with the permission but no access to the workspace', async () => {
      await as('outsider').get(url(`/template/${id}`)).expect(403);
      await as('outsider').get(url(`/template/${id}/download`)).expect(403);
      await as('outsider').get(url('/template-history')).query({ templateId: id }).expect(403);
      await as('outsider').post(url('/template')).send(body('No')).expect(403);
      await as('outsider').patch(url(`/template/${id}`)).send({ description: 'x' }).expect(403);
      await as('outsider').post(url('/template/bookmark')).send({ templateId: id }).expect(403);
      await as('outsider').delete(url(`/template/${id}`)).expect(403);
      await setStatus('outsider', id, 'approval').expect(403);
      expect((await as('outsider').get(url('/template')).query({ keyword: PREFIX }).expect(200)).body.data).toEqual([]);
      await as('editor').get(url('/template/999999999')).expect(404);
    });

    it('shows templates to members, the Subject Owner and super admins', async () => {
      for (const name of ['uploader', 'owner', 'root']) {
        const { data } = (await as(name).get(url('/template')).query({ keyword: PREFIX }).expect(200)).body;
        expect(idsOf(data)).toEqual([id]);
        await as(name).get(url(`/template/${id}`)).expect(200);
      }
      const detail = async (name: string) => (await as(name).get(url(`/template/${id}`)).expect(200)).body.data;
      expect(await detail('uploader')).toMatchObject({ canUpdate: false, canDelete: false, is_uploader: true });
      expect(await detail('editor')).toMatchObject({ canUpdate: true, canDelete: false, is_uploader: false });
      expect(await detail('owner')).toMatchObject({ canUpdate: true, canDelete: true });
    });

    it('cannot be moved to a workspace the caller may not edit', async () => {
      await as('editor').patch(url(`/template/${id}`)).send({ workspaceId: workspaceB }).expect(403);
      expect((await template(id)).workspace_id).toBe(workspaceA);
    });
  });

  describe('template rules', () => {
    it.each([
      ['a bad name', { name: 'a/b' }],
      ['an external image', { imageUrl: 'https://x.test/a.png' }],
      ['a final status', { status: 'active' }],
      ['no sheets', { sheets: [] }],
      ['no upload method', { uploadMethod: undefined }],
      ['an unknown column type', { sheets: sheets([column({ type: 'money' })]) }],
      ['duplicate columns', { sheets: sheets([column(), column({ name: 'KIND', order: 2 })]) }],
      ['an unknown rule', { sheets: sheets([column({ validations: [{ validationRuleConfigId: 999999999 }] })]) }],
    ])('refuses %s', async (_name, extra) => {
      await as('editor').post(url('/template')).send(body('Bad', extra)).expect(400);
    });

    it('refuses people outside the workspace, shared roles and taken names', async () => {
      const post = (extra: object) => as('editor').post(url('/template')).send(body('Bad', extra));
      await post({ uploaderIds: [users.outsider.id] }).expect(400);
      await post({ uploaderIds: [users.approver.id] }).expect(400);
      await post({ name: `${PREFIX}ACCESS` }).expect(400);
      await post({ exploitWorkspaceIds: [999999999] }).expect(404);
      expect(await one(`SELECT id FROM ma_tool_templates WHERE name = $1`, [`${PREFIX}Bad`])).toBeUndefined();
    });
  });

  describe('template flow', () => {
    let id: number;
    beforeAll(async () => {
      const validations = [{ validationRuleConfigId: configId, ruleValue: { enum: ['A', 'B'] } }];
      id = await createTemplate('Flow', { sheets: sheets([column({ validations })]), exploitWorkspaceIds: [workspaceB] });
    });
    const detail = async () => (await as('editor').get(url(`/template/${id}`)).expect(200)).body.data;

    it('returns sheets, people and rules', async () => {
      expect(await detail()).toMatchObject({
        template_status: 'draft',
        version: null,
        uploaders: [person('uploader')],
        approvers: [person('approver')],
        exploit_workspaces: [{ id: workspaceB }],
        workspace: { id: workspaceA, admins: [{ admin: person('owner') }] },
        sheet_templates: [
          { name: 'Main', columns: [{ name: 'Kind', validation_rules: [{ value: { enum: ['A', 'B'] }, key: 'in_list' }] }] },
        ],
      });
      const { data } = (await as('editor').get(url('/validation-config')).expect(200)).body;
      const text = data.find((group: any) => group.column_type === 'text');
      expect(text.rules).toContainEqual(expect.objectContaining({ id: configId, key: 'in_list' }));
    });

    it('downloads the empty workbook', async () => {
      const res = await as('uploader')
        .get(url(`/template/${id}/download`))
        .buffer()
        .parse((stream, done) => {
          const chunks: Buffer[] = [];
          stream.on('data', (chunk) => chunks.push(chunk));
          stream.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(res.headers['content-disposition']).toContain('.xlsx');
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(res.body);
      expect(workbook.getWorksheet('Main').getCell('A1').value).toBe('Kind');
      expect(workbook.getWorksheet('Main').getCell('A2').dataValidation.formulae).toEqual(['"A,B"']);
    });

    it('updates people and links and clears what is sent empty', async () => {
      const patch = (extra: object) => as('owner').patch(url(`/template/${id}`)).send(extra);
      await patch({ ownerIds: [users.uploader.id], exploitWorkspaceIds: [], uploaderIds: [] }).expect(200);
      expect(await detail()).toMatchObject({
        owners: [person('uploader')],
        exploit_workspaces: [],
        uploaders: [person('uploader')],
      });
      await patch({ approverIds: [users.uploader.id] }).expect(400);
      await patch({ ownerIds: [users.outsider.id] }).expect(400);
      await patch({ ownerIds: [] }).expect(200);
      expect((await detail()).owners).toEqual([]);
    });

    it('submits, then locks name, workspace and upload method', async () => {
      const patch = (extra: object) => as('editor').patch(url(`/template/${id}`)).send(extra);
      await patch({ status: 'approval' }).expect(400);
      await patch({ status: 'active' }).expect(400);
      await patch({ status: 'submit', sheets: sheets([column({ type: 'number' })]) }).expect(200);
      expect(await detail()).toMatchObject({ template_status: 'submit', version: 1, updatedBy: person('editor') });
      expect(lastEvent()).toMatchObject({ event: 'submit_template_ma_tool_successfully' });
      expect(lastEvent().pr_obj.data[0]).toMatchObject({ templateId: id, changedGroups: ['sheet'] });
      await patch({ name: `${PREFIX}Other` }).expect(400);
    });

    it('needs the approve permission to approve and goes live when the day has come', async () => {
      await setStatus('editor', id, 'approval').expect(403);
      await setStatus('approver', id, 'approval', { activatedAt: '2026-01-05' }).expect(200);
      expect(await template(id)).toMatchObject({ template_status: 'active', approved_by_id: users.approver.id });
      expect(publish).toHaveBeenCalledTimes(1);
      expect(lastEvent().event).toBe('activate_template_ma_tool_successfully');
      await setStatus('approver', id, 'inactive').expect(403);
      await setStatus('editor', id, 'inactive').expect(200);
      await setStatus('editor', id, 'inactive').expect(400);
    });

    it('keeps the history with the sheet differences', async () => {
      const get = (path: string) => as('uploader').get(url(path)).query({ templateId: id, sortField: 'id', sortValue: 'ASC' });
      const { data, meta } = (await get('/template-history').expect(200)).body;
      expect(data.map((row: any) => row.change_log.new_data.template_status)).toEqual([
        'draft',
        undefined,
        undefined,
        'submit',
        'approval',
        'active',
        'inactive',
      ]);
      expect(meta).toBeDefined();
      expect(data[3].change_log.new_data.sheet_templates).toEqual([
        { name: 'Main', sheet_columns: [{ name: 'Kind', type: 'number' }] },
      ]);
      const updaters = (await as('uploader').get(url('/template-history/user-update')).query({ templateId: id }).expect(200))
        .body.data;
      expect(idsOf(updaters)).toEqual(idsOf([users.editor, users.approver, users.owner]));
    });

    it('waits for a start day in the future and can be rejected', async () => {
      const later = await createTemplate('Later', { status: 'submit' });
      await setStatus('approver', later, 'approval', { activatedAt: '2999-01-01' }).expect(200);
      expect((await template(later)).template_status).toBe('approval');
      const refused = await createTemplate('Refused', { status: 'submit' });
      await setStatus('approver', refused, 'rejected', { reason: 'No' }).expect(200);
      expect(await template(refused)).toMatchObject({ template_status: 'rejected', reason: 'No' });
    });

    it('approves many and counts the ones it cannot', async () => {
      const [a, b, draft] = [
        await createTemplate('Bulk1', { status: 'submit' }),
        await createTemplate('Bulk2', { status: 'submit' }),
        await createTemplate('Bulk3'),
      ];
      const send = (name: string, ids: number[]) =>
        as(name).patch(url('/template/update-status')).send({ ids, status: 'approval' }).expect(200);
      expect((await send('outsider', [a, b])).body.data).toEqual({ success: 0, error: 2 });
      expect((await send('approver', [a, b, draft, 999999999])).body.data).toEqual({ success: 2, error: 2 });
      expect((await template(draft)).template_status).toBe('draft');
    });

    it('filters, counts and bookmarks', async () => {
      const list = async (query: object) =>
        (await as('uploader').get(url('/template')).query({ keyword: PREFIX, limit: 100, ...query }).expect(200)).body.data;
      const drafts = await list({ status: 'draft' });
      expect(drafts.every((row: any) => row.template_status === 'draft')).toBe(true);
      expect(await list({ isUploaderDocument: 'true', status: 'draft' })).toHaveLength(drafts.length);
      const { data: stats } = (await as('uploader').get(url('/template/stats')).query({ keyword: PREFIX }).expect(200)).body;
      expect(stats.draft).toBe(`${drafts.length}`);
      expect(Number(stats.total)).toBe((await list({})).length);
      await as('uploader').get(url('/template')).query({ status: 'nope' }).expect(400);

      await as('uploader').post(url('/template/bookmark')).send({ templateId: id }).expect(200);
      expect(idsOf(await list({ isBookmark: 'true' }))).toEqual([id]);
      await as('editor').delete(url(`/template/${id}/bookmark`)).expect(404);
      await as('uploader').delete(url(`/template/${id}/bookmark`)).expect(200);
      expect(await list({ isBookmark: 'true' })).toEqual([]);

      const creators = (await as('uploader').get(url('/template/user-create')).expect(200)).body.data;
      expect(creators).toEqual([expect.objectContaining(person('editor'))]);
      expect((await as('outsider').get(url('/template/user-update')).expect(200)).body.data).toEqual([]);
    });

    it('deletes only templates in a closed status and without documents', async () => {
      const live = await createTemplate('Live', { status: 'submit' });
      await as('remover').delete(url(`/template/${live}`)).expect(403);
      const used = await createTemplate('Used');
      await ds.query(`INSERT INTO ma_tool_documents (document_name, template_id, document_status) VALUES ('d', $1, 'submit')`, [used]);
      await as('remover').delete(url(`/template/${used}`)).expect(403);

      const [a, b] = [await createTemplate('Del1'), await createTemplate('Del2')];
      const many = (name: string, ids: number[]) =>
        as(name).delete(url('/template/delete-many')).query({ ids: ids.join(',') });
      await many('remover', [a, live]).expect(400);
      expect((await many('outsider', [a]).expect(200)).body.data).toEqual({ success: 0, error: 1 });
      expect((await many('remover', [a, used]).expect(200)).body.data).toEqual({ success: 1, error: 1 });
      await as('remover').delete(url(`/template/${b}`)).expect(200);
      expect(await template(b)).toMatchObject({ is_deleted: true, template_updated_by_id: users.remover.id });
      expect(lastEvent().event).toBe('delete_template_ma_tool_successfully');
      await as('editor').get(url(`/template/${b}`)).expect(404);
    });

    it('blocks deleting a workspace that still has templates', async () => {
      await as('root').delete(admin(`/workspace/${workspaceA}`)).expect(400);
      const { body: result } = await as('root')
        .delete(admin('/workspace/delete-many'))
        .query({ ids: `${workspaceA},${workspaceB}` })
        .expect(200);
      expect(result.data).toEqual({ success: 1, error: 1 });
    });
  });
});
