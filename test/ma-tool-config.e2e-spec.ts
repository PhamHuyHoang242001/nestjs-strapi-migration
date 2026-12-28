/**
 * MA Tool config, data service center and SBV download APIs end to end: real Postgres, real guards, real SQL.
 *
 * Only BearerGuard (to choose the caller per request), Kafka and S3 are replaced.
 * Run against a disposable DB that has the module and permission seeds and the ma-tool migrations.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as ExcelJS from 'exceljs';
import { Readable } from 'stream';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { initializeTransactionalContext, StorageDriver } from 'typeorm-transactional';

// Both must run before the app is imported: the config file reads the environment once
initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });
const RUN = `${Date.now() % 1e8}${process.pid % 100}`;
const WHOLE_BANK = `W${RUN}`;
const HEAD_OFFICE = `H${RUN}`;
Object.assign(process.env, {
  MA_REPORT_WHOLE_BANK_CODE: WHOLE_BANK,
  MA_REPORT_HEAD_OFFICE_CODE: HEAD_OFFICE,
  MA_REPORT_TEMPLATE_FOLDER: 'templates/',
  MA_REQUEST_DOWNLOAD: 'requests/',
  MA_REPORT_NOTE_TEMPLATE: 'templates/note.xlsx',
  ADMIN_JWT_SECRET: 'e2e-only',
});

import { AppModule } from '../src/app.module';
import { PermissionCacheService } from '../src/common/authorization';
import { STATUS } from '../src/common/enums';
import { BearerGuard } from '../src/common/guards/bearer.guard';
import { KafkaAdapter } from '../src/common/infrastructure/kafka.adapter';
import { BASE_URL } from '../src/configuration/env.config';
import { MaToolConfigModule } from '../src/modules/ma-tool-config/ma-tool-config.module';
import { MaToolDataServiceCenterModule } from '../src/modules/ma-tool-data-service-center/ma-tool-data-service-center.module';
import { SbvRptCvtOutputS3Service } from '../src/modules/sbv-rpt-cvt-output/sbv-rpt-cvt-output-s3.service';

const PREFIX = `CFGE2E_${RUN}_`;
const crud = (name: string, update = 'update') =>
  ['view', 'create', update, 'delete'].map((action) => `${name}_${action}`);
const VERBS = [
  ...crud('perm_s3'),
  ...crud('perm_service_config'),
  ...crud('perm_branch_config'),
  ...crud('data_service_center', 'edit'),
  'perm_report_config_view',
  'perm_report_view',
];
const REPORTS = 'ma_tool_cstb_rpt_properties';

describe('MA Tool config (e2e, real DB)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let current: any = null;
  const users: Record<string, any> = {};
  const branch: Record<string, number> = {};
  let reportA: number;
  let reportB: number;
  const readFile = jest.fn();
  const publish = jest.spyOn(KafkaAdapter, 'publish').mockResolvedValue();

  const one = async (sql: string, params: unknown[] = []) => (await ds.query(sql, params))[0];
  const as = (name: string) => {
    current = users[name];
    return request(app.getHttpServer());
  };
  const url = (path: string) => `/${BASE_URL}/${path}`;
  const get = (name: string, path: string, query: object = {}) => as(name).get(url(path)).query(query);
  const post = (name: string, path: string, body: object = {}) => as(name).post(url(path)).send(body);
  const patch = (name: string, path: string, body: object = {}) => as(name).patch(url(path)).send(body);
  const del = (name: string, path: string) => as(name).delete(url(path));
  const person = (name: string) => ({ id: users[name].id, email: users[name].email });

  async function readSheet(test: request.Test) {
    const res = await test
      .buffer(true)
      .parse((stream, done) => {
        const chunks: Buffer[] = [];
        stream.on('data', (chunk: Buffer) => chunks.push(chunk));
        stream.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body);
    return workbook.worksheets[0];
  }

  async function addUser(name: string, verbs: string[], type = 'user') {
    const email = `${PREFIX}${name}@test.local`.toLowerCase();
    const username = `${PREFIX}${name}`;
    const repo = ds.getRepository('User');
    const user: any = await repo.save(repo.create({ username, email, type }));
    const role: any = await ds.getRepository('Role').save({ name: username, status: STATUS.ACTIVE });
    await ds.getRepository('UserRole').save({ user_id: user.id, role_id: role.id });
    for (const code of verbs) {
      const permission = await ds.getRepository('Permission').findOneOrFail({ where: { code } });
      await ds.getRepository('RolePermission').save({ role_id: role.id, permission_id: permission.id });
    }
    // Cached rights are keyed by user id only, and another cloned DB on the same Redis can hold the same id
    await app.get(PermissionCacheService).invalidateUser(user.id);
    users[name] = { id: user.id, username, email, type, roleId: role.id };
  }

  async function allowReport(name: string, reportId: number) {
    const permission: any = await ds.getRepository('Permission').findOneOrFail({ where: { code: 'perm_report_view' } });
    const module: any = await ds.getRepository('Module').findOneOrFail({ where: { table_name: REPORTS } });
    const access: any = await ds
      .getRepository('DataAccess')
      .save({ data_id: reportId, module_id: module.id, scope_type: 'allow' });
    await ds
      .getRepository('UserDataAccess')
      .save({ user_id: users[name].id, data_access_id: access.id, permission_id: permission.id });
    await app.get(PermissionCacheService).invalidateUser(users[name].id);
  }

  const insert = async (table: string, values: Record<string, unknown>): Promise<number> => {
    const columns = Object.keys(values);
    const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})
      RETURNING id`;
    return (await one(sql, Object.values(values))).id;
  };
  const addBranch = (key: string, sbvCode: string) =>
    insert('ma_tool_branch_configs', {
      branch_code: `${PREFIX}${key}`,
      branch_sbv_code: sbvCode,
      branch_name: `${PREFIX}${key} name`,
      branch_status: 'active',
      is_deleted: false,
    });
  const addReport = async (code: string, perBranch: string) => {
    await insert('ma_tool_cstb_rpt_export_mappings', {
      rpt_code: `${PREFIX}${code}`,
      rpt_code_sbv: `SBV${code}`,
      export_template: `tpl_${code}`,
    });
    return insert(REPORTS, {
      rpt_code: `${PREFIX}${code}`,
      frq_code: 'M',
      branch_rpt_ind: perBranch,
      rpt_status: true,
      is_root: true,
      is_deleted: false,
    });
  };

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      imports: [AppModule, MaToolConfigModule, MaToolDataServiceCenterModule],
    })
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

    await addUser('admin', VERBS);
    await addUser('nobody', []);
    await addUser('member', ['perm_report_view']);
    await addUser('root', [], 'super_admin');
    branch.hanoi = await addBranch('HN', `A${RUN}`);
    branch.hue = await addBranch('HUE', `B${RUN}`);
    branch.whole = await addBranch('WB', WHOLE_BANK);
    reportA = await addReport('RA', 'Y');
    reportB = await addReport('RB', 'N');
    await allowReport('member', reportA);
    await insert('ma_tool_mapping_user_branches', {
      user_id: users.member.id,
      branch_id: branch.hanoi,
      is_primary: false,
    });
  });

  beforeEach(() => {
    publish.mockClear();
    readFile.mockReset();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('guards', () => {
    it.each([
      ['admin/ma-tool/s3'],
      ['ma-tool/service'],
      ['ma-tool/branch'],
      ['ma-tool/branch/all/branches'],
      ['ma-tool/branch/all/download'],
      ['ma-tool/mapping-branch'],
      ['ma-tool/mapping-branch/primary?userId=1'],
      ['ma-tool/mapping-branch/1/mapping'],
      ['ma-tool/user-branch-history?userId=1'],
      ['ma-tool/reports'],
      ['ma-tool/reports/all/rpt-codes'],
      ['ma-tool/report-config-history?reportConfigId=1'],
      ['admin/ma-tool/data-service-center'],
    ])('GET %s: 403 without the code, open with it and for a super admin', async (path) => {
      await get('nobody', path).expect(403);
      for (const name of ['admin', 'root']) {
        const { status } = await get(name, path);
        // 404 = past the guard, the fixed id 1 may not exist
        expect([200, 404]).toContain(status);
      }
    });

    it('refuses every write without its code', async () => {
      const writes = [
        post('nobody', 'admin/ma-tool/s3'),
        patch('nobody', 'admin/ma-tool/s3/1'),
        del('nobody', 'admin/ma-tool/s3?id=1'),
        del('nobody', 'admin/ma-tool/s3/delete-many?ids=1'),
        post('nobody', 'ma-tool/service'),
        patch('nobody', 'ma-tool/service/1'),
        del('nobody', 'ma-tool/service/delete-many?ids=1'),
        post('nobody', 'ma-tool/mapping-branch'),
        patch('nobody', 'ma-tool/mapping-branch/1/edit'),
        del('nobody', 'ma-tool/mapping-branch/delete-many?ids=1'),
        post('nobody', 'admin/ma-tool/data-service-center'),
        patch('nobody', 'admin/ma-tool/data-service-center/1'),
        del('nobody', 'admin/ma-tool/data-service-center?ids=1'),
        del('nobody', 'admin/ma-tool/data-service-center/1'),
        post('nobody', 'ma-tool/request-download-reports'),
        post('nobody', 'ma-tool/download-reports/note-report'),
        get('nobody', 'ma-tool/download-reports-status/1'),
      ];
      for (const write of writes) await write.expect(403);
    });
  });

  describe('S3', () => {
    let id: number;
    const body = { bucketName: `${PREFIX}bucket`, endPoint: 'http://s3.test', region: 'ap-southeast-1', prefix: 'a/b' };

    it('creates, refuses the same name in another case, lists and updates', async () => {
      const created = await post('admin', 'admin/ma-tool/s3', body).expect(200);
      id = created.body.data.id;
      expect(created.body.data).toMatchObject({
        bucket_name: body.bucketName,
        endpoint: 'http://s3.test',
        region: 'ap-southeast-1',
        prefix: 'a/b',
        workspaces: [],
        createdBy: person('admin'),
      });
      await post('admin', 'admin/ma-tool/s3', { ...body, bucketName: body.bucketName.toLowerCase() }).expect(400);
      await patch('root', `admin/ma-tool/s3/${id}`, { bucketName: body.bucketName, description: 'new' }).expect(200);
      const list = await get('admin', 'admin/ma-tool/s3', { keyword: PREFIX, updatedByIds: users.root.id }).expect(200);
      expect(list.body.meta.totalItems).toBe(1);
      expect(list.body.data[0]).toMatchObject({ id, description: 'new', prefix: 'a/b', updatedBy: person('root') });
      await get('admin', 'admin/ma-tool/s3', { sortField: 'role_arn' }).expect(400);
      await get('admin', 'admin/ma-tool/s3/999999999').expect(404);
    });

    it('keeps an S3 that a workspace uses', async () => {
      const workspace = await insert('ma_tool_workspaces', { name: `${PREFIX}ws`, s3_id: id });
      const detail = await get('admin', `admin/ma-tool/s3/${id}`).expect(200);
      expect(detail.body.data.workspaces).toEqual([{ id: workspace, name: `${PREFIX}ws` }]);
      const byWorkspace = await get('admin', 'admin/ma-tool/s3', { workspaceIds: workspace }).expect(200);
      expect(byWorkspace.body.data).toHaveLength(1);
      await del('admin', `admin/ma-tool/s3?id=${id}`).expect(400);
      const many = await del('admin', `admin/ma-tool/s3/delete-many?ids=${id}`).expect(200);
      expect(many.body.data).toEqual({ success: 0, error: 1 });
      await ds.query('UPDATE ma_tool_workspaces SET deleted_at = now() WHERE id = $1', [workspace]);
      await del('admin', `admin/ma-tool/s3?id=${id}`).expect(200);
      await get('admin', `admin/ma-tool/s3/${id}`).expect(404);
    });
  });

  describe('service config', () => {
    it('creates a service with a working token and revokes it on delete', async () => {
      const s3 = await insert('ma_tool_s3', { bucket_name: `${PREFIX}svc`, is_deleted: false });
      const body = { serviceName: `${PREFIX}Svc`, serviceCode: `${PREFIX}SVC`, inputType: 'S3', inputS3: s3 };
      await post('admin', 'ma-tool/service', { ...body, inputS3: 999999999 }).expect(400);
      const { data } = (await post('admin', 'ma-tool/service', body).expect(200)).body;
      expect(data).toMatchObject({ serviceName: body.serviceName, inputS3: { id: s3 }, outputS3: null });
      expect(data.createdBy).toEqual({ ...person('admin'), username: users.admin.username });
      const token = () => one('SELECT is_delete, type FROM jwt_tokens WHERE token = $1', [data.token]);
      expect((await token()).is_delete).toBe(false);

      await post('admin', 'ma-tool/service', body).expect(400);
      const updated = await patch('admin', `ma-tool/service/${data.id}`, { serviceDescription: 'd' }).expect(200);
      expect(updated.body.data).toMatchObject({ serviceDescription: 'd', serviceCode: body.serviceCode });
      const list = await get('admin', 'ma-tool/service', { keyword: PREFIX, sortField: 'code' }).expect(200);
      expect(list.body.data.map((item: any) => item.id)).toEqual([data.id]);

      const removed = await del('admin', `ma-tool/service/delete-many?ids=${data.id},999999999`).expect(200);
      expect(removed.body.data).toEqual({ success: 1, error: 1 });
      expect((await token()).is_delete).toBe(true);
      await get('admin', `ma-tool/service/${data.id}`).expect(404);
    });

    it('does not load the token when another module joins the service', async () => {
      const id = await insert('ma_tool_service_configs', { service_name: `${PREFIX}x`, service_token: 'secret' });
      const row = await ds.getRepository('MaToolServiceConfig').findOneByOrFail({ id });
      expect(JSON.stringify(row)).not.toContain('secret');
    });
  });

  describe('user branches', () => {
    it('assigns branches, applying the whole-bank rule', async () => {
      const assign = (primaryBranchId: number, crossBranchIds: number[], userIds = [users.nobody.id]) =>
        post('admin', 'ma-tool/mapping-branch', { userIds, primaryBranchId, crossBranchIds });
      await assign(branch.hanoi, [branch.hanoi, branch.hue]).expect(400);
      await assign(branch.hanoi, []).expect(400);
      await assign(branch.hanoi, [999999999]).expect(400);
      await assign(branch.hanoi, [branch.hanoi], [999999999]).expect(400);
      const { mappings } = (await assign(branch.hanoi, [branch.hanoi]).expect(200)).body.data;
      expect(mappings.map((item: any) => item.is_primary)).toEqual([true, false]);
      expect(mappings[0].branch).toEqual({
        id: branch.hanoi,
        branch_sbv_code: `A${RUN}`,
        branch_name: `${PREFIX}HN name`,
      });
    });

    it('edits, keeps the first author and writes the history', async () => {
      const edit = await patch('root', `ma-tool/mapping-branch/${users.nobody.id}/edit`, {
        primaryBranchId: branch.whole,
        crossBranchIds: [branch.hanoi, branch.hue],
      }).expect(200);
      expect(edit.body.data.totalMappings).toBe(3);
      const authors = await one(
        `SELECT DISTINCT created_by_user_id, updated_by_user_id FROM ma_tool_mapping_user_branches
         WHERE user_id = $1 AND deleted_at IS NULL`,
        [users.nobody.id],
      );
      expect(authors).toEqual({ created_by_user_id: users.admin.id, updated_by_user_id: users.root.id });

      const history = await get('admin', 'ma-tool/user-branch-history', { userId: users.nobody.id }).expect(200);
      expect(history.body.meta.totalItems).toBe(2);
      expect(history.body.data[0].username).toBe(users.nobody.username);
      expect(history.body.data[0].change_log.old_data.primaryBranch[0].id).toBe(branch.hanoi);
      expect(history.body.data[0].change_log.new_data.crossBranch).toHaveLength(2);
    });

    it('lists users with their branches and exports them', async () => {
      const list = await get('admin', 'ma-tool/mapping-branch', { keyword: `${PREFIX}nobody` }).expect(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0]).toMatchObject({
        userId: users.nobody.id,
        primaryBranch: { id: branch.whole, branchCode: WHOLE_BANK },
        crossBranchCount: 2,
        updatedBy: { id: users.root.id },
      });
      const filtered = await get('admin', 'ma-tool/mapping-branch', { primaryBranchIds: branch.hue }).expect(200);
      expect(filtered.body.data).toEqual([]);
      const primary = await get('admin', 'ma-tool/mapping-branch/primary', { userId: users.nobody.id }).expect(200);
      expect(primary.body.data.primaryBranch.id).toBe(branch.whole);

      const sheet = await readSheet(
        get('admin', 'ma-tool/mapping-branch/all/download-user', { download_type: 'multiple', ids: users.nobody.id }),
      );
      expect(sheet.name).toBe('List_User');
      expect(sheet.rowCount).toBe(2);
      expect(sheet.getRow(2).getCell(4).value).toBe(`${WHOLE_BANK} - ${PREFIX}WB name`);
    });

    it('lists branches with their users, and exports only users of that branch', async () => {
      const list = await get('admin', 'ma-tool/branch', { keyword: PREFIX, primaryIds: users.nobody.id }).expect(200);
      expect(list.body.data.map((item: any) => item.id)).toEqual([branch.whole]);
      expect(list.body.data[0].primaryUsers).toEqual([{ ...person('nobody'), username: users.nobody.username }]);
      const cross = await get('admin', `ma-tool/branch/cross-user/${branch.hanoi}`).expect(200);
      expect(cross.body.data.map((user: any) => user.id).sort()).toEqual([users.nobody.id, users.member.id].sort());

      const sheet = await readSheet(get('admin', `ma-tool/branch/download-primary/${branch.whole}`));
      expect(sheet.rowCount).toBe(2);
      expect(sheet.getRow(2).getCell(1).value).toBe(users.nobody.id);
      await get('admin', 'ma-tool/branch/download-primary/999999999').expect(404);
      const all = await readSheet(get('admin', 'ma-tool/branch/all/download', { keyword: PREFIX }));
      expect(all.rowCount).toBe(4);
    });

    it('gives any user their own cross branches only', async () => {
      const own = await get('nobody', 'ma-tool/branch/user/branches').expect(200);
      expect(own.body.data.map((item: any) => item.id).sort()).toEqual([branch.hanoi, branch.hue].sort());
      const other = await get('member', `ma-tool/branch/user/branches?userId=${users.nobody.id}`).expect(200);
      expect(other.body.data.map((item: any) => item.id)).toEqual([branch.hanoi]);
    });

    it('removes all branches of a user', async () => {
      const path = `ma-tool/mapping-branch/delete-many?ids=${users.nobody.id}`;
      expect((await del('admin', path).expect(200)).body.data).toEqual({ success: 1, error: 0 });
      expect((await del('admin', path).expect(200)).body.data).toEqual({ success: 0, error: 1 });
      const detail = await get('admin', `ma-tool/mapping-branch/${users.nobody.id}/mapping`).expect(200);
      expect(detail.body.data).toMatchObject({ primaryBranch: null, crossBranches: [] });
    });
  });

  describe('report config', () => {
    it('lets only a super admin change the groups, and keeps a history', async () => {
      const groupIds = [users.member.roleId];
      await patch('admin', `ma-tool/reports/${reportA}`, { groupIds }).expect(403);
      await patch('root', `ma-tool/reports/${reportA}`, { groupIds: [999999999] }).expect(400);
      const res = await patch('root', `ma-tool/reports/${reportA}`, { groupIds }).expect(200);
      expect(res.body.data).toMatchObject({ rptCodeSbv: 'SBVRA', groups: [{ id: users.member.roleId }] });
      expect(res.body.data.updatedBy.id).toBe(users.root.id);
      const history = await get('admin', 'ma-tool/report-config-history', { reportConfigId: reportA }).expect(200);
      expect(history.body.data).toHaveLength(1);
      expect(history.body.data[0].change_log.old_data).toEqual({ group_users: [] });

      const list = await get('admin', 'ma-tool/reports', { groupUsers: groupIds[0], frqCode: 'M,Q' }).expect(200);
      expect(list.body.data.map((item: any) => item.id)).toEqual([reportA]);
      expect(list.body.data[0].groupUsers).toHaveLength(1);
      const bySbv = await get('admin', 'ma-tool/reports', { keyword: 'SBVRB', status: 'true' }).expect(200);
      expect(bySbv.body.data[0].id).toBe(reportB);
    });

    it('returns the report codes of the caller', async () => {
      const codes = async (name: string) =>
        (await get(name, 'ma-tool/reports/user/report-codes').expect(200)).body.data.map((item: any) => item.id);
      expect(await codes('member')).toEqual([reportA]);
      // Being named in a group gives no access
      expect(await codes('nobody')).toEqual([]);
      expect(await codes('root')).toEqual(expect.arrayContaining([reportA, reportB]));
    });
  });

  describe('data service center', () => {
    let id: number;
    const base = 'ma-tool/data-service-center';
    const body = () => ({
      moduleCode: `C${RUN}`,
      moduleName: 'Center',
      description: 'text',
      moduleStatus: 'active',
      imageUrl: '/uploads/a.png',
      linkPortal: '/portal',
      linkCms: '/cms',
      groupAdmins: [users.admin.roleId],
      callToActionText: 'Mở',
    });

    it('creates, updates one field and refuses a used code', async () => {
      id = (await post('admin', `admin/${base}`, body()).expect(200)).body.data.id;
      await post('admin', `admin/${base}`, { ...body(), moduleCode: `c${RUN}` }).expect(400);
      await patch('admin', `admin/${base}/${id}`, { moduleName: 'Renamed', moduleCode: 'other' }).expect(200);
      const { data } = (await get('admin', `admin/${base}/${id}`).expect(200)).body;
      expect(data).toMatchObject({ module_code: `C${RUN}`, module_name: 'Renamed', link_cms: '/cms' });
      expect(data.group_admins).toEqual([expect.objectContaining({ id: users.admin.roleId })]);
      expect(data.createdBy).toEqual(person('admin'));
    });

    it('lets any user read, bookmark and open it', async () => {
      const read = async (query: object = {}) =>
        (await get('nobody', base, { keyword: `C${RUN}`, ...query }).expect(200)).body.data;
      const [item] = await read();
      expect(item).toMatchObject({ id, is_bookmark: false, user_module_usage_count: 0 });
      expect(item).not.toHaveProperty('link_cms');
      expect(item).not.toHaveProperty('group_admins');

      expect(await read({ isBookmark: 'true' })).toEqual([]);
      for (let i = 0; i < 2; i++) await post('nobody', `${base}/bookmark`, { moduleId: id }).expect(200);
      expect(await read({ isBookmark: 'true' })).toHaveLength(1);
      for (let i = 0; i < 2; i++) await post('nobody', `${base}/${id}/view`).expect(200);
      expect((await read())[0]).toMatchObject({ is_bookmark: true, user_module_usage_count: 1 });
      const mine = await get('nobody', `${base}/recently-used`).expect(200);
      expect(mine.body.data.map((center: any) => center.id)).toEqual([id]);
      const others = await get('member', `${base}/recently-used`).expect(200);
      expect(others.body.data).toEqual([]);
      expect((await get('member', `${base}/${id}`).expect(200)).body.data.is_bookmark).toBe(false);
      await get('nobody', `${base}/module-type`).expect(200);

      await del('member', `${base}/${id}/bookmark`).expect(404);
      await del('nobody', `${base}/${id}/bookmark`).expect(200);
      expect(await read({ isBookmark: 'true' })).toEqual([]);
    });

    it('hides an inactive center from the portal and keeps one in use', async () => {
      await ds.query('UPDATE ma_tool_cstb_rpt_properties SET data_service_center_id = $1 WHERE id = $2', [id, reportB]);
      await del('admin', `admin/${base}/${id}`).expect(400);
      await ds.query('UPDATE ma_tool_cstb_rpt_properties SET data_service_center_id = NULL WHERE id = $1', [reportB]);
      await patch('admin', `admin/${base}/${id}`, { moduleStatus: 'inactive' }).expect(200);
      await get('nobody', `${base}/${id}`).expect(404);
      await post('nobody', `${base}/${id}/view`).expect(404);
      const removed = await del('admin', `admin/${base}?ids=${id}`).expect(200);
      expect(removed.body.data).toEqual({ success: 1, error: 0 });
    });
  });

  describe('SBV downloads', () => {
    const own = `A${RUN}`;
    const other = `B${RUN}`;
    const ask = (name: string, ids: unknown[], extra: object = {}) =>
      post(name, 'ma-tool/request-download-reports', { ids, verNo: 1, submissionType: 'S', ...extra });
    const output = (rpt: string, branchCode: string) =>
      insert('ma_tool_sbv_rpt_cvt_outputs', {
        report_date: '2026-01-31',
        frq_code: 'M',
        rpt_code: `${PREFIX}${rpt}`,
        branch_sbv_code: branchCode,
        file_name: `SBV${rpt}-${branchCode}-HO-202601-XI-M.xlsx`,
        output_file_path: 'out/a.xlsx',
      });

    it('stores the request, sends one event and shows the status to its owner', async () => {
      const id = await output('RA', own);
      const { data } = (await ask('member', [id, `NIL|${PREFIX}RA|${own}|202602`]).expect(200)).body;
      expect(data).toEqual({
        fileName: 'reports.zip',
        zipStatus: 'processing',
        logId: expect.any(Number),
        zipFilePath: `requests/${data.logId}/reports.zip`,
      });
      const log = await one('SELECT "user", reports FROM ma_tool_log_download_files WHERE id = $1', [data.logId]);
      expect(log.user).toEqual(person('member'));
      expect(log.reports).toEqual([
        { id, rptCode: `${PREFIX}RA`, outputFilePath: 'out/a.xlsx', fileName: `SBVRA-${own}-HO-202601-SI-M-1.xlsx` },
        { outputFilePath: 'templates/tpl_RA.xlsx', fileName: `SBVRA-${own}-${HEAD_OFFICE}-202602-ST-N-1.xlsx` },
      ]);
      expect(publish).toHaveBeenCalledTimes(1);
      expect(publish.mock.calls[0][0]).toMatchObject({ event: 'zip_file', key: `${data.logId}` });

      const status = `ma-tool/download-reports-status/${data.logId}`;
      expect((await get('member', status).expect(200)).body.data).toBe('processing');
      await get('admin', status).expect(403);
      await get('root', status).expect(403);
    });

    it('refuses a report or a branch the caller does not have', async () => {
      await ask('member', [await output('RB', own)]).expect(403);
      await ask('member', [await output('RA', other)]).expect(403);
      await ask('member', [`NIL|${PREFIX}RB|${own}|202601`]).expect(403);
      await ask('member', [`NIL|${PREFIX}RA|${other}|202601`]).expect(403);
      await ask('member', ['NIL|x']).expect(400);
      await ask('member', [999999999]).expect(400);
      await ask('member', [], {}).expect(400);
      await ask('member', [1], { submissionType: 'X' }).expect(400);
      expect(publish).not.toHaveBeenCalled();
    });

    it('fills the explanation file', async () => {
      const template = new ExcelJS.Workbook();
      template.addWorksheet('Note').getCell('A1').value = 'Unit';
      const buffer = Buffer.from(await template.xlsx.writeBuffer());
      readFile.mockImplementation(() => Promise.resolve({ Body: Readable.from([buffer]) }));
      await insert('ma_tool_report_adtl_configs', {
        rpt_code: `${PREFIX}RA`,
        approver_id: 'E01',
        approver_phone: '0900',
        department: 'Dept',
      });
      const note = (name: string, extra: object = {}) =>
        post(name, 'ma-tool/download-reports/note-report', {
          downloadType: 'report',
          reportDate: '2026-01-31',
          rptCode: `${PREFIX}RA`,
          branch: own,
          submissionType: 's',
          rptType: 'm',
          verNo: '1',
          ...extra,
        });
      const sheet = await readSheet(note('member'));
      expect(['A1', 'B1', 'C7', 'C9', 'C12'].map((cell) => sheet.getCell(cell).value)).toEqual([
        'Unit',
        own,
        'E01',
        'Dept',
        `SBVRA-${own}-${HEAD_OFFICE}-202601-SI-M-1.xlsx`,
      ]);
      await note('member', { branch: other }).expect(403);
      await note('member', { rptCode: `${PREFIX}RB` }).expect(403);
      await note('member', { branch: '' }).expect(400);
      await note('member', { branch: `${own},${other}` }).expect(400);
      const zip = await note('root', { branch: '', rptCode: `${PREFIX}RB` }).expect(200);
      expect(zip.headers['content-disposition']).toContain(`SBVRB-${HEAD_OFFICE}-${HEAD_OFFICE}-202601-ST-R-01.xlsx`);
    });
  });
});
