/**
 * Data Uploader document APIs end to end: real Postgres, real guards, real SQL.
 *
 * Only BearerGuard (to choose the caller per request), Kafka and S3 are replaced.
 * Run against a disposable DB that has the module and permission seeds and the ma-tool migrations.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Readable } from 'stream';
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
import { MaToolDocumentModule } from '../src/modules/ma-tool-document/ma-tool-document.module';
import { SbvRptCvtOutputS3Service } from '../src/modules/sbv-rpt-cvt-output/sbv-rpt-cvt-output-s3.service';

const PREFIX = `DOCE2E_${Date.now()}_${process.pid}_`;
const VERBS = ['du_document_view', 'du_document_upload', 'du_document_approve'];
const [VIEW, UPLOAD, APPROVE] = VERBS;
const WORKSPACES = 'ma_tool_workspaces';

describe('Data Uploader document (e2e, real DB)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let current: any = null;
  let workspaceA: number;
  let workspaceB: number;
  let templateA: number;
  let templateConvert: number;
  let templateDraft: number;
  let documentId: number;

  const users: Record<string, any> = {};
  const roleIds: number[] = [];
  const readFile = jest.fn();
  const publish = jest.spyOn(KafkaAdapter, 'publish').mockResolvedValue();

  const one = async (sql: string, params: unknown[] = []) => (await ds.query(sql, params))[0];
  const as = (name: string) => {
    current = users[name];
    return request(app.getHttpServer());
  };
  const url = (path = '') => `/${BASE_URL}/ma-tool/document${path}`;
  const row = (id: number) => one('SELECT * FROM ma_tool_documents WHERE id = $1', [id]);
  const events = () => publish.mock.calls.map(([event]) => event.transform() as any);
  const person = (name: string) => ({ id: users[name].id, email: users[name].email });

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
    // Cached rights are keyed by user id only, and another cloned DB on the same Redis can hold the same id
    await app.get(PermissionCacheService).invalidateUser(user.id);
    users[name] = { id: user.id, username: `${PREFIX}${name}`, email, type, roleId: role.id };
  }

  // Same rows the data-access screen writes for a role rule on one workspace
  async function allowWorkspace(name: string, workspaceId: number, scope_type = 'allow') {
    const module: any = await ds.getRepository('Module').findOneOrFail({ where: { table_name: WORKSPACES } });
    const access: any = await ds
      .getRepository('DataAccess')
      .save({ data_id: workspaceId, module_id: module.id, scope_type });
    await ds.getRepository('RoleDataAccess').save({ role_id: users[name].roleId, data_access_id: access.id });
  }

  const insert = async (table: string, values: Record<string, unknown>): Promise<number> => {
    const columns = Object.keys(values);
    const sql = `INSERT INTO ${table} (${columns.map((c) => `"${c}"`).join(', ')})
      VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`;
    return (await one(sql, Object.values(values))).id;
  };
  const addTemplate = (workspace_id: number, name: string, extra: object = {}) =>
    insert('ma_tool_templates', {
      name: `${PREFIX}${name}`,
      workspace_id,
      template_status: 'active',
      upload_method: 'append',
      version: 3,
      ...extra,
    });

  const body = (extra: object = {}) => ({
    workspaceId: workspaceA,
    templateId: templateA,
    name: `${PREFIX}file.xlsx`,
    description: 'first',
    fileUrl: '/uploads/file_ab12.xlsx',
    fileSize: '12',
    fileNameOriginal: 'file',
    ...extra,
  });
  const create = (name: string, extra: object = {}) => as(name).post(url()).send(body(extra));
  const createId = async (extra: object = {}): Promise<number> =>
    (await create('uploader', extra).expect(200)).body.data.id;
  const passValidation = (id: number) =>
    ds.query(`UPDATE ma_tool_documents SET validation_status = 'sucessfully' WHERE id = $1`, [id]);
  const setStatus = (name: string, ids: number[], status: string, extra: object = {}) =>
    as(name).patch(url('/update-status')).send({ ids, status, ...extra });
  const list = (name: string, query: object = {}) => as(name).get(url()).query(query);

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({ imports: [AppModule, MaToolDocumentModule] })
      .overrideGuard(BearerGuard)
      .useValue({
        canActivate: (ctx: any) => {
          ctx.switchToHttp().getRequest().info = { user: current };
          return true;
        },
      })
      .overrideProvider(SbvRptCvtOutputS3Service)
      .useValue({ readFile })
      .compile();
    app = fixture.createNestApplication();
    app.setGlobalPrefix(BASE_URL);
    // main.ts registers two pipes, so every body is transformed twice
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    // One fixed port on 127.0.0.1, so no other program can answer instead of the app
    await app.listen(0, '127.0.0.1');
    ds = app.get(DataSource);

    await addUser('uploader', [VIEW, UPLOAD]);
    await addUser('approver', [VIEW, APPROVE]);
    await addUser('viewer', [VIEW]);
    await addUser('outsider', VERBS);
    await addUser('nobody', []);
    await addUser('owner', []);
    await addUser('root', [], 'super_admin');

    const s3 = await insert('ma_tool_s3', { bucket_name: 'bucket-a', endpoint_url: 'http://s3.test', role_arn: 'arn:a' });
    workspaceA = await insert(WORKSPACES, { name: `${PREFIX}A`, status: 'active', storage_type: 's3', s3_id: s3 });
    workspaceB = await insert(WORKSPACES, { name: `${PREFIX}B`, status: 'active', storage_type: 'sftp' });
    for (const name of ['uploader', 'approver', 'viewer', 'nobody']) await allowWorkspace(name, workspaceA);
    await allowWorkspace('outsider', workspaceB);
    await ds
      .getRepository('ResourceOwner')
      .save({ resource_type: 'workspace', resource_id: workspaceA, role_id: users.owner.roleId });

    templateA = await addTemplate(workspaceA, 'T', { template_created_by_id: users.owner.id });
    templateConvert = await addTemplate(workspaceA, 'Convert', { is_convert: true });
    templateDraft = await addTemplate(workspaceA, 'Draft', { template_status: 'draft' });
    await insert('ma_tool_template_owners', { template_id: templateA, user_id: users.owner.id });
    await insert('ma_tool_template_approvers', { template_id: templateA, user_id: users.approver.id });
    await insert('ma_tool_workspace_admins', { workspace_id: workspaceA, user_id: users.root.id });
    const share = 'INSERT INTO ma_tool_workspaces_sharing_templates (template_id, workspace_id) VALUES ($1, $2)';
    await ds.query(share, [templateA, workspaceB]);
    const sheet = await insert('ma_tool_sheet_templates', { template_id: templateA, name: 'Sheet1', order: 1 });
    const column = await insert('ma_tool_sheet_columns', {
      ma_tool_sheet_template_id: sheet,
      name: 'amount',
      type: 'number',
      order: 1,
      is_require: true,
    });
    for (const rule of [{ min: 1 }, { max: 9 }]) {
      await insert('ma_tool_validation_rules', { sheet_column_id: column, rule_value: JSON.stringify(rule) });
    }
  });

  beforeEach(() => {
    publish.mockClear();
    readFile.mockReset();
  });

  afterAll(async () => {
    await ds.query('DELETE FROM resource_owners WHERE role_id = ANY($1)', [roleIds]);
    await app.close();
  });

  describe('create', () => {
    it('refuses callers without the verb or without the workspace', async () => {
      await create('nobody').expect(403);
      await create('viewer').expect(403);
      await create('outsider').expect(403);
      // Naming a workspace the caller can reach does not open a template of another one
      await create('outsider', { workspaceId: workspaceB }).expect(404);
      expect(publish).not.toHaveBeenCalled();
    });

    it.each([
      ['a path outside the upload folder', { fileUrl: '/uploads/../../etc/passwd.csv' }],
      ['a file type that is not a table', { fileUrl: '/uploads/a.exe' }],
      ['a missing original name', { fileNameOriginal: undefined }],
      ['the retired re-upload type', { backDateType: 'REUPFILE' }],
      ['a back date in the future', { backDateMode: true, backDateType: 'REUPDATE', backDateTime: '2099-01-01' }],
      ['back date mode without a date', { backDateMode: true, backDateType: 'REUPDATE' }],
    ])('rejects %s', async (_name, extra) => {
      await create('uploader', extra).expect(400);
    });

    it('needs an active template', async () => {
      await create('uploader', { templateId: templateDraft }).expect(404);
    });

    it('stores the draft and one log per sheet, and asks the worker to validate it', async () => {
      documentId = await createId({ backDateType: '', backDateTime: '' });
      const document = await row(documentId);
      expect(document).toMatchObject({
        document_name: `${PREFIX}file.xlsx`,
        document_type: 'ma-tool',
        document_status: 'draft',
        validation_status: 'processing',
        convert_status: null,
        s3_upload_status: 'processing',
        sftp_upload_status: null,
        uploaded_by_id: users.uploader.id,
        back_date_mode: false,
      });
      expect(document.s3_portal_destination_path).toContain(`portal/ma/${PREFIX}A/${PREFIX}T/file_${documentId}_`);
      const log = await one('SELECT * FROM ma_tool_validation_logs WHERE document_id = $1', [documentId]);
      expect(log).toMatchObject({ sheet_name: 'Sheet1', total_column: 1, total_row: 0, logs: [] });

      const [event] = events();
      expect(event).toMatchObject({ topic: 'data_validator', event: 'execute_validate_document_ma_tool' });
      expect(event.di_obj.data).toMatchObject({
        documentId,
        fileUrl: '/uploads/file_ab12.xlsx',
        templateVersion: 3,
        columnNumber: 1,
        processorMode: 'validate_document',
        destinationPath: null,
        originDestinationPath: document.s3_portal_destination_path,
        sheets: [{ logId: log.id, name: 'Sheet1', columns: [{ name: 'amount', validation_rules: { min: 1, max: 9 } }] }],
      });
    });

    it('lets the workspace owner and a super admin upload', async () => {
      await create('owner').expect(200);
      await create('owner', { workspaceId: workspaceB }).expect(403);
      await create('root').expect(200);
    });

    it('marks only a document of the same template as replaced', async () => {
      const other = await createId({ templateId: templateConvert });
      await createId({ backDateFileId: other });
      expect((await row(other)).is_reuploaded).toBe(false);
      const old = await createId();
      await createId({ backDateFileId: old });
      expect((await row(old)).is_reuploaded).toBe(true);
    });
  });

  describe('read', () => {
    it('lists documents of reachable workspaces only', async () => {
      const mine = await list('viewer', { keyword: PREFIX, limit: 100 }).expect(200);
      expect(mine.body.data.map((d: any) => d.id)).toContain(documentId);
      expect(mine.body.meta).toMatchObject({ currentPage: 1, itemsPerPage: 100, totalItems: mine.body.data.length });
      const total = mine.body.meta.totalItems;
      expect((await list('owner', { keyword: PREFIX }).expect(200)).body.meta.totalItems).toBe(total);
      expect((await list('root', { keyword: PREFIX }).expect(200)).body.meta.totalItems).toBe(total);
      expect((await list('outsider').expect(200)).body.data).toEqual([]);
      await list('nobody').expect(403);
    });

    it('returns the row in the known shape', async () => {
      const { body: res } = await list('viewer', { sortField: 'id', sortValue: 'ASC' }).expect(200);
      expect(res.data[0]).toMatchObject({
        id: documentId,
        name: `${PREFIX}file.xlsx`,
        description: 'first',
        template: { id: templateA, name: `${PREFIX}T`, upload_method: 'append', workspace: { id: workspaceA } },
        document_created_by: person('uploader'),
        validation_logs: [{ sheet_name: 'Sheet1', logs: [], total_row: 0 }],
        is_exist_validation_log: false,
      });
    });

    it.each([
      ['template', () => ({ templateId: templateConvert }), 1],
      ['workspace', () => ({ workspaceId: workspaceB }), 0],
      ['creator', () => ({ createdByIds: users.owner.id }), 1],
      ['updater', () => ({ updatedByIds: users.root.id }), 1],
      ['approver', () => ({ approvedByIds: users.approver.id }), 0],
      ['rejecter', () => ({ rejectedByIds: users.approver.id }), 0],
      ['re-uploaded', () => ({ isReuploaded: 'true' }), 1],
      ['back date', () => ({ backDateMode: 'true', backDateType: 'REUPDATE' }), 0],
      ['status', () => ({ documentStatus: 'approval' }), 0],
      ['upload method', () => ({ uploadMethod: 'override', s3UploadStatus: 'processing' }), 0],
      ['approval dates', () => ({ startDateApproval: '2020-01-01', endDateApproval: '2099-01-01' }), 0],
    ])('filters by %s', async (_name, query, count) => {
      expect((await list('viewer', query()).expect(200)).body.data).toHaveLength(count);
    });

    it('rejects unknown sort fields and broken id lists', async () => {
      await list('viewer', { sortField: 'password' }).expect(400);
      await list('viewer', { createdByIds: '1,x' }).expect(400);
    });

    it('opens the detail inside the scope only', async () => {
      const detail = (name: string, id = documentId) => as(name).get(url(`/${id}`));
      await detail('nobody').expect(403);
      await detail('outsider').expect(403);
      await detail('viewer', 999999999).expect(404);
      const { data } = (await detail('viewer').expect(200)).body;
      expect(data).toMatchObject({ id: documentId, is_approver: false });
      expect(data.template).toMatchObject({
        id: templateA,
        workspace: { id: workspaceA, name: `${PREFIX}A` },
        owners: [person('owner')],
        approvers: [person('approver')],
        uploaders: [],
        template_created_by: person('owner'),
      });
      for (const name of ['approver', 'owner', 'root']) {
        expect((await detail(name).expect(200)).body.data.is_approver).toBe(true);
      }
    });

    it('hides BI Payment files, deleted documents and inactive workspaces', async () => {
      const id = await createId();
      await ds.query(`UPDATE ma_tool_documents SET document_type = 'bi-payment' WHERE id = $1`, [id]);
      await as('root').get(url(`/${id}`)).expect(404);
      await ds.query(`UPDATE ma_tool_documents SET document_type = 'ma-tool', is_deleted = true WHERE id = $1`, [id]);
      await as('root').get(url(`/${id}`)).expect(404);

      const setWorkspace = (status: string) =>
        ds.query(`UPDATE ma_tool_workspaces SET status = $1 WHERE id = $2`, [status, workspaceA]);
      await setWorkspace('inactive');
      expect((await list('viewer').expect(200)).body.data).toEqual([]);
      await setWorkspace('active');
    });
  });

  describe('update', () => {
    it('changes the description for uploaders of the workspace', async () => {
      const update = (name: string) => as(name).patch(url(`/${documentId}`)).send({ description: 'second' });
      await update('viewer').expect(403);
      await update('outsider').expect(403);
      expect((await update('uploader').expect(200)).body).toEqual({ data: { id: documentId } });
      expect((await row(documentId)).notes).toBe('second');
      await update('owner').expect(200);
      expect((await row(documentId)).document_updated_by_id).toBe(users.owner.id);
    });
  });

  describe('status', () => {
    const result = (idsSuccess: number[], idsError: number[]) => ({
      data: { success: idsSuccess.length, error: idsError.length, idsSuccess, idsError },
    });

    it('checks the verb that belongs to the status', async () => {
      await setStatus('nobody', [documentId], 'submit').expect(403);
      await setStatus('viewer', [documentId], 'submit').expect(403);
      await setStatus('approver', [documentId], 'submit').expect(403);
      await setStatus('uploader', [documentId], 'approval').expect(403);
      await setStatus('uploader', [documentId], 'draft').expect(400);
      await setStatus('uploader', [], 'submit').expect(400);
      await setStatus('uploader', [999999999], 'submit').expect(404);
    });

    it('submits a validated draft and tells the approvers', async () => {
      expect((await setStatus('uploader', [documentId], 'submit').expect(200)).body).toEqual(result([], [documentId]));
      expect(publish).not.toHaveBeenCalled();
      await passValidation(documentId);
      expect((await setStatus('outsider', [documentId], 'submit').expect(200)).body).toEqual(result([], [documentId]));
      expect((await setStatus('uploader', [documentId], 'submit').expect(200)).body).toEqual(result([documentId], []));

      const [event] = events();
      expect(event).toMatchObject({
        topic: 'notification',
        event: 'submit_document_ma_tool_successfully',
        subject: { id: `${users.uploader.id}` },
      });
      const [notice] = event.pr_obj.data;
      expect(notice.approvers.map((u: any) => u.id)).toEqual([users.approver.id]);
      expect(notice.listUser.map((u: any) => u.id).sort()).toEqual(
        [users.uploader.id, users.owner.id, users.root.id].sort(),
      );
    });

    it('approves once and sends the file to every storage', async () => {
      expect((await setStatus('outsider', [documentId], 'approval').expect(200)).body).toEqual(result([], [documentId]));
      const both = await Promise.all([
        setStatus('approver', [documentId], 'approval'),
        setStatus('approver', [documentId], 'approval'),
      ]);
      expect(both.map((res) => res.body.data.success).sort()).toEqual([0, 1]);
      expect(await row(documentId)).toMatchObject({ document_status: 'approval', approved_by_id: users.approver.id });

      expect(events()).toHaveLength(1);
      const [doc] = events()[0].di_obj.data.docs;
      expect(doc).toMatchObject({ id: documentId, storage_client: ['s3', 'sftp'] });
      expect(doc.listS3).toEqual([
        expect.objectContaining({ bucket_name: 'bucket-a', endpoint: 'http://s3.test', role_arn: 'arn:a' }),
      ]);
    });

    it('rejects with a reason, and reports the ones it cannot change', async () => {
      const id = await createId();
      await passValidation(id);
      await setStatus('owner', [id], 'submit').expect(200);
      publish.mockClear();
      const res = await setStatus('root', [id, documentId], 'rejected', { rejectionReason: 'wrong month' }).expect(200);
      expect(res.body).toEqual(result([id], [documentId]));
      expect(await row(id)).toMatchObject({
        document_status: 'rejected',
        rejection_reason: 'wrong month',
        rejected_by_id: users.root.id,
      });
      expect(events()[0].pr_obj.data[0].reason).toBe('wrong month');
    });
  });

  describe('counters and people', () => {
    it('counts submitted, approved and rejected documents in scope', async () => {
      const stats = (name: string, query: object = {}) => as(name).get(url('/stats')).query(query);
      const expected = { total: 2, submit: 0, approval: 1, rejected: 1 };
      expect((await stats('viewer').expect(200)).body).toEqual({ data: expected });
      expect((await stats('owner').expect(200)).body).toEqual({ data: expected });
      expect((await stats('viewer', { approvedByIds: users.approver.id }).expect(200)).body.data.total).toBe(1);
      expect((await stats('outsider').expect(200)).body.data.total).toBe(0);
      await stats('nobody').expect(403);
    });

    it.each([
      ['users-created', ['uploader', 'owner', 'root']],
      ['users-updated', ['uploader', 'owner', 'approver', 'root']],
      ['users-approval', ['approver']],
      ['users-reject', ['root']],
    ])('lists %s', async (path, names) => {
      const res = await as('viewer').get(url(`/${path}`)).query({ keyword: PREFIX }).expect(200);
      expect(res.body.data).toEqual(names.map(person).sort((a, b) => a.email.localeCompare(b.email)));
      expect(res.body.meta.totalItems).toBe(names.length);
      expect((await as('outsider').get(url(`/${path}`)).expect(200)).body.data).toEqual([]);
      await as('nobody').get(url(`/${path}`)).expect(403);
    });

    it('returns the upload status of visible documents', async () => {
      const status = (name: string) => as(name).get(url('/upload-status')).query({ ids: `${documentId},999999999` });
      expect((await status('viewer').expect(200)).body).toEqual({
        data: [{ id: documentId, s3_upload_status: 'processing' }],
      });
      expect((await status('outsider').expect(200)).body).toEqual({ data: [] });
      await status('nobody').expect(403);
    });
  });

  describe('download', () => {
    const download = (name: string, id: number, path = 'download') => as(name).get(url(`/${path}/${id}`)).buffer(true);

    it('never reads storage for a caller outside the scope', async () => {
      for (const path of ['download', 'download-convert']) {
        await download('nobody', documentId, path).expect(403);
        await download('outsider', documentId, path).expect(403);
        await download('viewer', 999999999, path).expect(404);
        await as('viewer').get(url(`/${path}/..%2F..%2Fetc%2Fpasswd`)).expect(400);
      }
      expect(readFile).not.toHaveBeenCalled();
    });

    it('streams the stored original', async () => {
      readFile.mockImplementation(async () => ({ Body: Readable.from([Buffer.from('abc')]), ContentType: 'text/csv' }));
      const { s3_portal_destination_path: key } = await row(documentId);
      for (const name of ['viewer', 'owner', 'root']) {
        const res = await download(name, documentId).expect(200);
        expect(res.text).toBe('abc');
        expect(res.headers['content-disposition']).toBe(`attachment; filename="${PREFIX}file.xlsx"`);
        expect(readFile.mock.lastCall[1]).toBe(key);
      }
    });

    it('streams the CSV copy, or answers 404 when there is none', async () => {
      await download('viewer', documentId, 'download-convert').expect(404);
      const id = await createId({ templateId: templateConvert });
      expect(events()[0].di_obj.data).toMatchObject({ processorMode: 'convert_excel_to_csv' });
      readFile.mockResolvedValueOnce({ Body: Readable.from([Buffer.from('a,b')]), ContentType: 'text/csv' });
      const res = await download('viewer', id, 'download-convert').expect(200);
      expect(res.headers['content-disposition']).toContain('file.csv"');
      expect(readFile.mock.lastCall[1]).toMatch(/\/convert\/.*\.csv$/);

      readFile.mockRejectedValueOnce(Object.assign(new Error('no key'), { name: 'NoSuchKey' }));
      await download('viewer', id).expect(404);
    });
  });

  it('respects a deny rule on the workspace', async () => {
    await addUser('denied', VERBS);
    await allowWorkspace('denied', workspaceA);
    await allowWorkspace('denied', workspaceA, 'deny');
    expect((await list('denied').expect(200)).body.data).toEqual([]);
    await as('denied').get(url(`/${documentId}`)).expect(403);
    await create('denied').expect(403);
  });
});
