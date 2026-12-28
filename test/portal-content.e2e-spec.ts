/**
 * Portal content APIs end to end: real Postgres, real guards, real SQL.
 *
 * Only BearerGuard is replaced, to choose the caller per request. The AI service is a local HTTP
 * server and S3 is a stub. Run against a disposable DB that has the permission seeds.
 */
import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as fs from 'fs';
import * as http from 'http';
import { AddressInfo } from 'net';
import * as path from 'path';
import { Readable } from 'stream';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { initializeTransactionalContext, StorageDriver } from 'typeorm-transactional';

// Must run before the DI container creates the transactional DataSource, as in main.ts
initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });

import { AppModule } from '../src/app.module';
import { PermissionCacheService } from '../src/common/authorization/services/permission-cache.service';
import { STATUS } from '../src/common/enums';
import { BearerGuard } from '../src/common/guards/bearer.guard';
import { BASE_URL } from '../src/configuration/env.config';
import { AiAppModule } from '../src/modules/ai-app/ai-app.module';
import { AiServiceConfig } from '../src/modules/ai-app/ai-service.config';
import { AiCatalogModule } from '../src/modules/ai-catalog/ai-catalog.module';
import { DataContractS3Service } from '../src/modules/data-contract/data-contract-s3.service';
import { DataContractModule } from '../src/modules/data-contract/data-contract.module';
import { FeedbackUserModule } from '../src/modules/feedback-user/feedback-user.module';
import { NewsModule } from '../src/modules/news/news.module';
import { ServiceTokenService } from '../src/modules/service-token/service-token.service';
import { PortalContentTransformFileResolver } from '../src/modules/upload/portal-content-transform-file.resolver';
import { WinnovateModule } from '../src/modules/winnovate/winnovate.module';

const RUN = `${Date.now()}_${process.pid}`;
const PREFIX = `PORTALE2E_${RUN}_`;
const BACKEND = 'https://portal.test';
const FILE_URL = `${BACKEND}/uploads/a.pdf`;
const PICTURE = Buffer.from('picture').toString('base64');

describe('Portal content (e2e, real DB)', () => {
  let app: INestApplication;
  let ds: DataSource;
  let current: any = null;
  let aiServer: http.Server;
  let aiReply: { status: number; body: unknown };
  let aiCalls: { path: string; key: string; body: any }[] = [];
  const users: Record<string, any> = {};
  const publicFiles: string[] = [];

  const one = async (sql: string, params: unknown[] = []) => (await ds.query(sql, params))[0];
  const insert = async (table: string, row: Record<string, unknown>): Promise<number> => {
    const names = Object.keys(row);
    const slots = names.map((_, i) => `$${i + 1}`);
    const values = Object.values(row);
    const sql = `INSERT INTO ${table} (${names.join(', ')}) VALUES (${slots.join(', ')}) RETURNING id`;
    return (await one(sql, values)).id;
  };
  const as = (name: string | null) => {
    current = name ? users[name] : null;
    return request(app.getHttpServer());
  };
  const url = (route: string) => `/${BASE_URL}/${route}`;
  const get = (name: string, route: string, query: object = {}) => as(name).get(url(route)).query(query);
  const post = (name: string, route: string, body: object = {}) => as(name).post(url(route)).send(body);
  const ids = (res: request.Response) => res.body.data.map((row: any) => row.id);

  async function addUser(name: string, verbs: string[], type = 'user') {
    const email = `${PREFIX}${name}@test.local`.toLowerCase();
    const user: any = await ds.getRepository('User').save({ username: `${PREFIX}${name}`, email, type });
    const role: any = await ds.getRepository('Role').save({ name: `${PREFIX}${name}`, status: STATUS.ACTIVE });
    await ds.getRepository('UserRole').save({ user_id: user.id, role_id: role.id });
    for (const code of verbs) {
      const permission = await ds.getRepository('Permission').findOneOrFail({ where: { code } });
      await ds.getRepository('RolePermission').save({ role_id: role.id, permission_id: permission.id });
    }
    users[name] = { id: user.id, email, type };
    // The cache is keyed by user id only, and another test database may have used the same id
    await app.get(PermissionCacheService).invalidateUser(user.id);
  }

  beforeAll(async () => {
    aiServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        const isToken = req.url === '/token';
        const body = isToken ? Object.fromEntries(new URLSearchParams(text)) : JSON.parse(text);
        aiCalls.push({ path: req.url, key: String(req.headers['x-ai-key'] ?? ''), body });
        const reply = isToken
          ? { status: 200, body: { token_type: 'Bearer', access_token: 'renewed', expires_in: 3600 } }
          : aiReply;
        res.writeHead(reply.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(reply.body));
      });
    });
    await new Promise<void>((resolve) => aiServer.listen(0, '127.0.0.1', resolve));

    const modules = [AiAppModule, AiCatalogModule, WinnovateModule, NewsModule, DataContractModule, FeedbackUserModule];
    const fixture = await Test.createTestingModule({ imports: [AppModule, ...modules] })
      .overrideGuard(BearerGuard)
      .useValue({
        canActivate: (ctx: any) => {
          if (!current) throw new UnauthorizedException();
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

    await addUser('plain', []);
    await addUser('other', []);
    await addUser('ode', ['ai_app_ode_upload', 'view_portal']);
    await addUser('admin', [], 'super_admin');
    // The table of the configs module has no migration yet
    await ds.query(`CREATE TABLE IF NOT EXISTS configs (
      id SERIAL PRIMARY KEY, created_at TIMESTAMP NOT NULL DEFAULT now(), updated_at TIMESTAMP NOT NULL DEFAULT now(),
      deleted_at TIMESTAMP, is_deleted BOOLEAN DEFAULT false, created_by_user_id INT, updated_by_user_id INT,
      key VARCHAR NOT NULL UNIQUE, value JSONB)`);
  });

  afterAll(async () => {
    for (const file of publicFiles) fs.rmSync(path.join(process.cwd(), 'public', file), { force: true });
    for (const { id } of Object.values(users)) await app.get(PermissionCacheService).invalidateUser(id);
    await new Promise((resolve) => aiServer?.close(resolve));
    await app?.close();
  });

  describe('signed-in user', () => {
    it.each([
      ['get', 'ai-app/all'],
      ['get', 'ai-app/1'],
      ['post', 'ai-app/1/like'],
      ['post', 'ai-app/1/bookmark'],
      ['post', 'ai-app/1/custom-profile/invocation'],
      ['post', 'ai-app/1/generate'],
      ['post', 'ai-app/1/ode-extract'],
      ['post', 'ai-app/1/cavet-extract'],
      ['get', 'ai-app-category/all'],
      ['get', 'voc-history/detail'],
      ['get', 'ai-generative/all'],
      ['get', 'ai-generative/1'],
      ['get', 'ai-model/all'],
      ['get', 'ai-model/1'],
      ['get', 'ai-usecase/1/all'],
      ['get', 'ai-usecase/1'],
      ['get', 'winnovate-category/all'],
      ['get', 'winnovate-category/1'],
      ['get', 'winnovate-group/all'],
      ['get', 'winnovate-group/1'],
      ['get', 'winnovate-topic/all'],
      ['get', 'winnovate-topic/1'],
      ['get', 'winnovate-idea/all'],
      ['get', 'winnovate-idea/group'],
      ['get', 'winnovate-idea/topic'],
      ['get', 'winnovate-idea/1'],
      ['post', 'winnovate-idea/1/bookmark'],
      ['get', 'news'],
      ['get', 'news/1'],
      ['post', 'news'],
      ['delete', 'news/1'],
      ['get', 'data-contracts/list'],
      ['get', 'data-contracts/contract/1'],
      ['post', 'data-contracts/subscriptions'],
      ['get', 'data-contracts/sample/1'],
      ['get', 'data-contracts/result/1'],
      ['post', 'feedback'],
      ['post', 'common-service/generate-media-hash'],
      ['post', 'admin/common-service/generate-media-hash'],
    ])('%s /%s answers 401 without one', async (method, route) => {
      await (as(null) as any)[method](url(route)).expect(401);
    });
  });

  describe('ai-app', () => {
    let categoryId: number;
    let ide: number;
    let ode: number;

    async function addApp(name: string, columns: object = {}) {
      const id = await insert('ai_apps', {
        name,
        bu: 'bu',
        po: 'po',
        email: 'po@test.local',
        ai_app_category_id: categoryId,
        ...columns,
      });
      const endpoint = `http://127.0.0.1:${(aiServer.address() as AddressInfo).port}/app/${id}`;
      const key = { token_key: 'x-ai-key', token_value: 'stored' };
      await insert('ai_app_apis', { name, endpoint, method: 'POST', ai_app_id: id, ...key });
      return id;
    }

    beforeAll(async () => {
      const { port } = aiServer.address() as AddressInfo;
      jest.spyOn(app.get(AiServiceConfig), 'read').mockReturnValue({
        backendUrl: BACKEND,
        tokenEndpoint: `http://127.0.0.1:${port}/token`,
        grantType: 'client_credentials',
        scope: 'scope',
        clientId: 'client',
        clientSecret: 'not-a-real-secret',
        tlsInsecure: false,
      });
      categoryId = await insert('ai_app_categories', { name: `${PREFIX}cat`, image_url: '/uploads/c.png' });
      ide = await addApp(`${PREFIX}IDE`, { pdf_url: '/uploads/guide.pdf', image_url: '/uploads/i.png' });
      ode = await addApp('ODE');
      const withoutApi = { name: `${PREFIX}no api`, bu: 'b', po: 'p', email: 'e', ai_app_category_id: categoryId };
      await insert('ai_apps', withoutApi);
    });
    beforeEach(() => {
      aiCalls = [];
      aiReply = { status: 200, body: {} };
    });

    it('lists the apps of a category that have a service', async () => {
      const res = await get('plain', 'ai-app/all', { categoryId, sortField: 'name', sortValue: 'ASC' }).expect(200);
      expect(ids(res).sort()).toEqual([ide, ode].sort());
      expect(res.body.meta).toMatchObject({ totalItems: 2, currentPage: 1, itemsPerPage: 10 });
      const row = res.body.data.find((item: any) => item.id === ide);
      expect(row).toMatchObject({
        document_id: String(ide),
        url: '/uploads/i.png',
        pdf_url: `/api/media/transform-file/${ide}?model=ai_app`,
        total_like: 0,
        is_like: null,
        is_enable: true,
      });
      await get('plain', 'ai-app/all', { sortField: 'email' }).expect(400);
      const categories = await get('plain', 'ai-app-category/all', { keyword: PREFIX }).expect(200);
      expect(categories.body.data).toMatchObject([{ id: categoryId, url: '/uploads/c.png', image: '/uploads/c.png' }]);
    });

    it('keeps likes and bookmarks per user', async () => {
      const like = (name: string, quantity: number) => post(name, `ai-app/${ide}/like`, { quantity }).expect(200);
      await Promise.all([like('plain', 1), like('plain', 1)]);
      await like('other', 1);
      await post('plain', `ai-app/${ide}/bookmark`, { is_save_bookmark: true }).expect(200);
      const mine = await get('plain', 'ai-app/all', { isSaveBookmark: '1', sortField: 'total_like' }).expect(200);
      expect(mine.body.data).toMatchObject([{ id: ide, total_like: 2, is_like: true, is_save_bookmark: true }]);
      expect(ids(await get('other', 'ai-app/all', { isSaveBookmark: '1' }))).toEqual([]);
      await like('other', -1);
      const rows = await ds.query('SELECT user_id, is_like FROM user_ai_apps WHERE ai_app_id = $1 ORDER BY id', [ide]);
      expect(rows).toEqual([
        { user_id: users.plain.id, is_like: true },
        { user_id: users.other.id, is_like: false },
      ]);
      await post('plain', 'ai-app/999999999/like', { quantity: 1 }).expect(404);
    });

    it('shows one app without its service address or key', async () => {
      const { body } = await get('plain', `ai-app/${ide}`).expect(200);
      expect(body.data).toMatchObject({ id: ide, image_url: '/uploads/i.png' });
      expect(JSON.stringify(body)).not.toMatch(/127\.0\.0\.1|stored/);
      await get('plain', 'ai-app/999999999').expect(404);
      const resolver = new PortalContentTransformFileResolver(ds, app.get(PermissionCacheService));
      const file = { id: ide, model: 'ai_app', info: { user: users.ode } };
      await resolver.authorize(file);
      await expect(resolver.authorize({ ...file, info: { user: users.plain } })).rejects.toThrow();
      expect((await resolver.transform(file)).url).toBe('/uploads/guide.pdf');
    });

    it('needs the upload permission for ODE, on every route that runs the ODE app', async () => {
      aiReply.body = { filename: 'a.pdf', info_extracted: [{ image: PICTURE, account_info: [] }] };
      const body = { url: FILE_URL, filename: 'a.pdf' };
      await post('plain', `ai-app/${ode}/ode-extract`, body).expect(403);
      await post('plain', `ai-app/${ode}/generate`, body).expect(403);
      await post('plain', `ai-app/${ode}/cavet-extract`, body).expect(403);
      await post('plain', `ai-app/${ode}/custom-profile/invocation`, { dataframe_records: [{ a: 1 }] }).expect(403);
      expect(aiCalls).toEqual([]);

      for (const name of ['ode', 'admin']) {
        const res = await post(name, `ai-app/${ode}/ode-extract`, body).expect(200);
        const { image } = res.body.data.info_extracted[0];
        publicFiles.push(image);
        expect(fs.readFileSync(path.join(process.cwd(), 'public', image), 'utf8')).toBe('picture');
      }
      expect(aiCalls[0]).toEqual({ path: `/app/${ode}`, key: 'stored', body });
      const history = await one('SELECT * FROM ai_app_histories WHERE ai_app_id = $1 ORDER BY id', [ode]);
      expect(history).toMatchObject({ user_id: users.ode.id, body, endpoint: expect.stringContaining('/app/') });
      expect((await one('SELECT total_quantity_used FROM ai_apps WHERE id = $1', [ode])).total_quantity_used).toBe(2);
    });

    it('runs the other apps for any signed-in user', async () => {
      aiReply.body = { tables_image: { t1: [PICTURE, PICTURE] }, text: 'ok' };
      const generated = await post('plain', `ai-app/${ide}/generate`, { url: FILE_URL }).expect(200);
      publicFiles.push(...generated.body.data.tables_image.t1);
      expect(new Set(generated.body.data.tables_image.t1).size).toBe(2);
      await post('plain', `ai-app/${ide}/cavet-extract`, { url: FILE_URL }).expect(200);
      expect(aiCalls[1].body).toEqual({ url: FILE_URL, role: 'EDA_PORTAL' });
    });

    it('renews the key of the profile model before calling it', async () => {
      const records = { dataframe_records: [{ task: 'x', payload: { cif: 1 } }] };
      await post('plain', `ai-app/${ide}/custom-profile/invocation`, records).expect(200);
      await post('plain', `ai-app/${ide}/custom-profile/invocation`, records).expect(200);
      expect(aiCalls.map((call) => call.path)).toEqual(['/token', `/app/${ide}`, `/app/${ide}`]);
      expect(aiCalls[0].body).toMatchObject({ client_id: 'client', scope: 'scope' });
      expect(aiCalls[2]).toMatchObject({ key: 'Bearer renewed', body: records });
    });

    it('refuses foreign file links and hides errors of the service', async () => {
      await post('plain', `ai-app/${ide}/generate`, { url: 'http://169.254.169.254/uploads/x' }).expect(400);
      await post('plain', `ai-app/${ide}/generate`, {}).expect(400);
      expect(aiCalls).toEqual([]);
      aiReply = { status: 500, body: { trace: 'internal detail' } };
      const res = await post('plain', `ai-app/${ide}/generate`, { url: FILE_URL }).expect(502);
      expect(JSON.stringify(res.body)).not.toContain('internal detail');
    });
  });

  describe('voc', () => {
    const body = { date: '2001-02-03', type: 'loan', name: 'first', data: { score: 1 } };

    it('accepts the webhook only with an active service token', async () => {
      const send = (token?: string) => {
        const req = as('admin').post(url('ai-app/voc/webhook'));
        return (token ? req.set('Authorization', `Bearer ${token}`) : req).send(body);
      };
      await send().expect(401);
      await send('not-a-token').expect(401);
      const service = app.get(ServiceTokenService, { strict: false });
      const { serviceToken } = await service.generateServiceToken({ type: 'service', id: `${PREFIX}voc` } as any);
      const first = await send(serviceToken).expect(200);
      expect((await send(serviceToken).expect(200)).body.data.id).toBe(first.body.data.id);

      const { id } = await one('SELECT id FROM jwt_tokens WHERE token = $1', [serviceToken]);
      await service.softDelete(id);
      await send(serviceToken).expect(401);
    });

    it('reads one day', async () => {
      const res = await get('plain', 'voc-history/detail', { date: body.date, type: 'loan' }).expect(200);
      expect(res.body.data).toMatchObject(body);
      expect((await get('plain', 'voc-history/detail', { date: '1999-01-01' }).expect(200)).body.data).toBeNull();
      await get('plain', 'voc-history/detail', { date: '2001-02-31x' }).expect(400);
      await get('plain', 'voc-history/detail').expect(400);
    });
  });

  it('ai-catalog: lists tools, published models and their use cases', async () => {
    const tool = await insert('ai_generatives', { name: `${PREFIX}gen`, short_desc: 'd', logo_url: '/uploads/l.png' });
    const base = { impact: 'i', purpose: 'p', type: 'bi-hub' };
    const model = await insert('ai_models', { name: `${PREFIX}m`, ...base, is_published: true });
    const draft = await insert('ai_models', { name: `${PREFIX}d`, ...base });
    const usecase = await insert('ai_usecases', { name: 'u', ai_model_id: model, pdf_url: '/uploads/u.pdf' });

    const tools = await get('plain', 'ai-generative/all', { keyword: PREFIX, sortField: 'published_at' }).expect(200);
    expect(tools.body.data).toMatchObject([{ id: tool, url: '/uploads/l.png' }]);
    expect((await get('plain', `ai-generative/${tool}`).expect(200)).body.data.id).toBe(tool);
    expect(ids(await get('plain', 'ai-model/all', { keyword: PREFIX, type: 'bi-hub' }).expect(200))).toEqual([model]);
    expect(ids(await get('plain', 'ai-model/all', { keyword: PREFIX }).expect(200))).toEqual([]);
    await get('plain', `ai-model/${model}`).expect(200);
    await get('plain', `ai-model/${draft}`).expect(404);
    const usecases = await get('plain', `ai-usecase/${model}/all`).expect(200);
    expect(usecases.body.data).toMatchObject([
      { id: usecase, pdf_url: `/api/media/transform-file/${usecase}?model=ai_usecase` },
    ]);
    await get('plain', `ai-usecase/${draft}/all`).expect(404);
    await get('plain', `ai-usecase/${usecase}`).expect(200);
  });

  it('winnovate: category > group > topic > idea, with counts and bookmarks', async () => {
    const live = { is_published: true };
    const category = await insert('winnovate_categories', { name: `${PREFIX}c`, ...live });
    const group = await insert('winnovate_groups', { name: 'g', category_id: category, priority: 1, ...live });
    const empty = await insert('winnovate_groups', { name: 'e', category_id: category, priority: 2, ...live });
    const topicA = await insert('winnovate_topics', { name: 'a', category_id: category, ...live });
    const topicB = await insert('winnovate_topics', { name: 'b', category_id: category, ...live });
    for (const topic of [topicA, topicB]) {
      await insert('winnovate_topics_groups', { winnovate_topic_id: topic, winnovate_group_id: group });
    }
    const idea = (name: string, topic: number, more: object = live) =>
      insert('winnovate_ideas', {
        name,
        winnovate_category_id: category,
        winnovate_group_id: group,
        winnovate_topic_id: topic,
        ...more,
      });
    const first = await idea('one', topicA, { ...live, pdf_url: '/uploads/one.pdf' });
    const second = await idea('two', topicA);
    const third = await idea('three', topicB);
    const draft = await idea('draft', topicB, {});

    const categories = await get('plain', 'winnovate-category/all', { keyword: PREFIX }).expect(200);
    expect(categories.body.data).toMatchObject([{ id: category, is_enable: true }]);
    const groups = await get('plain', 'winnovate-group/all', { categoryId: category }).expect(200);
    expect(groups.body.data).toMatchObject([
      { total_idea: 3 },
      { id: group, total_idea: 3 },
      { id: empty, total_idea: 0 },
    ]);
    expect((await get('plain', `winnovate-group/${group}`).expect(200)).body.data.total_idea).toBe(3);

    const byName = { sortField: 'name', sortValue: 'ASC' };
    const topics = async (groupId: number) =>
      (await get('plain', 'winnovate-topic/all', { categoryId: category, ...byName, groupId })).body.data;
    expect(await topics(group)).toMatchObject([
      { id: topicA, total_idea: 2, idea_pct: '66.67' },
      { id: topicB, total_idea: 1, idea_pct: '33.33' },
    ]);
    expect(await topics(empty)).toEqual([]);

    const list = (query: object = {}) => get('plain', 'winnovate-idea/all', { categoryId: category, ...query });
    expect(ids(await list(byName).expect(200))).toEqual([first, third, second]);
    expect(ids(await list({ groupId: group, topicId: topicB, keyword: 'THR' }).expect(200))).toEqual([third]);
    const save = (id: number, is_save_bookmark: boolean) =>
      post('plain', `winnovate-idea/${id}/bookmark`, { is_save_bookmark });
    await Promise.all([save(first, true).expect(200), save(first, true).expect(200)]);
    const saved = await list({ isSaveBookmark: '1' }).expect(200);
    expect(saved.body.data).toMatchObject([
      { id: first, topic: 'a', pdf_url: `/api/media/transform-file/${first}?model=winnovate_idea` },
    ]);
    const countSql = 'SELECT COUNT(*)::int FROM winnovate_idea_bookmarks WHERE winnovate_idea_id = $1';
    const { count } = await one(countSql, [first]);
    expect(count).toBe(1);
    await save(first, false).expect(200);
    await save(first, false).expect(200);
    expect(ids(await list({ isSaveBookmark: '1' }))).toEqual([]);
    await save(draft, true).expect(404);
    await get('plain', `winnovate-idea/${draft}`).expect(404);

    expect(ids(await get('plain', 'winnovate-idea/group', { categoryId: category }))).toEqual([group, empty]);
    expect(ids(await get('plain', 'winnovate-idea/topic', { categoryId: category }))).toEqual([topicA, topicB]);
    await get('plain', 'winnovate-idea/all').expect(400);
    await get('plain', `winnovate-topic/${topicA}`).expect(200);
  });

  describe('news', () => {
    let id: number;
    const news = { title: `${PREFIX}title`, type: 'FEATURE', content: '<p>ok</p><script>x()</script>' };
    const remove = (name: string) => as(name).delete(url(`news/${id}`));

    it('is written only by a super admin', async () => {
      await post('ode', 'news', news).expect(403);
      const res = await as('admin')
        .post(url('news'))
        .field(news)
        .attach('files', Buffer.from('%PDF'), { filename: 'Báo cáo.pdf', contentType: 'application/pdf' })
        .expect(200);
      id = res.body.data.id;
      const [file] = res.body.data.files;
      publicFiles.push(file.url);
      expect(res.body.data).toMatchObject({ title: news.title, content: '<p>ok</p>', viewer_news_count: 0 });
      expect(file).toMatchObject({ name: 'Báo cáo.pdf', type: '.pdf', fileUrl: file.url });
      expect(fs.existsSync(path.join(process.cwd(), 'public', file.url))).toBe(true);
      await remove('ode').expect(403);
    });

    it('refuses bad input and file types', async () => {
      await post('admin', 'news', { ...news, type: 'OTHER' }).expect(400);
      await post('admin', 'news', { ...news, title: ' ' }).expect(400);
      await as('admin').post(url('news')).field(news).attach('files', Buffer.from('x'), 'a.html').expect(400);
      const { count } = await one('SELECT COUNT(*)::int FROM news WHERE title = $1', [news.title]);
      expect(count).toBe(1);
    });

    it('counts each reader once and disappears after delete', async () => {
      await get('plain', `news/${id}`).expect(200);
      await get('plain', `news/${id}`).expect(200);
      expect((await get('other', `news/${id}`).expect(200)).body.data.viewer_news_count).toBe(2);
      expect(ids(await get('plain', 'news', { keyword: PREFIX }).expect(200))).toEqual([id]);
      await remove('admin').expect(200);
      await remove('admin').expect(404);
      await get('plain', `news/${id}`).expect(404);
      expect(ids(await get('plain', 'news', { keyword: PREFIX }).expect(200))).toEqual([]);
    });
  });

  it('data-contracts: search, detail, subscribe, sample and approved result', async () => {
    const s3 = app.get(DataContractS3Service, { strict: false });
    const open = jest
      .spyOn(s3, 'openFile')
      .mockImplementation(() => Promise.resolve(Readable.from([Buffer.from('a;b\n1;2\n')])));
    const metadata = {
      columns: [{ column_name: 'a' }, { column_name: 'z' }],
      data_sample_bucket: 'samples',
      data_sample_path: 'dir/sample.csv',
      data_result_bucket: 'results',
      data_result_path: 'dir/result "1".csv',
    };
    const add = (name: string, more: object) => {
      const title = `${PREFIX}${name}`;
      const base = { title, display_title: title, version: '1', custom_status: 'active', metadata };
      return insert('data_contracts', { ...base, ...more });
    };
    const id = await add('live', { is_published: true });
    const inactive = await add('inactive', { is_published: true, custom_status: 'inactive' });
    const draft = await add('draft', {});

    const list = await get('plain', 'data-contracts/list', { query: PREFIX }).expect(200);
    expect(list.body.data.data_contracts).toMatchObject([{ id, document_id: String(id), metadata }]);
    expect(list.body.meta.totalItems).toBe(1);
    expect((await one('SELECT user_id FROM search_logs WHERE query = $1', [PREFIX])).user_id).toBe(users.plain.id);
    await get('plain', `data-contracts/contract/${inactive}`).expect(400);
    await get('plain', `data-contracts/contract/${draft}`).expect(404);

    const subscribe = () => post('plain', 'data-contracts/subscriptions', { dataContractDocumentId: String(id) });
    const both = await Promise.all([subscribe(), subscribe()]);
    expect(both.map((res) => res.status).sort()).toEqual([200, 400]);
    await get('plain', `data-contracts/result/${id}`).expect(403);
    expect(open).not.toHaveBeenCalled();
    await ds.query(`UPDATE subscriptions SET custom_status = 'approved' WHERE data_contract_id = $1`, [id]);

    const result = await get('plain', `data-contracts/result/${id}`).responseType('blob').expect(200);
    expect(result.body.toString()).toBe('a;b\n1;2\n');
    expect(result.headers['content-disposition']).toBe('attachment; filename="result _1_.csv"');
    expect(open).toHaveBeenLastCalledWith('results', metadata.data_result_path);
    await get('other', `data-contracts/result/${id}`).expect(403);
    await get('other', `data-contracts/sample/${id}`).expect(200);

    await get('plain', `data-contracts/contract/${id}`).expect(200);
    const detail = await get('plain', `data-contracts/contract/${id}`).expect(200);
    expect(detail.body.data).toMatchObject({
      subscribed_status: 'approved',
      views: 1,
      downloads: 1,
      subscribers: 1,
      preview_data: [{ a: '1', z: 'Not available' }],
    });
    open.mockRejectedValue(new Error('S3 is down'));
    const other = await get('other', `data-contracts/contract/${id}`).expect(200);
    expect(other.body.data).toMatchObject({ subscribed_status: 'not subscribed', preview_data: [] });
  });

  it('feedback: stores the rating of the caller', async () => {
    const { body } = await post('plain', 'feedback', { description: ' good ', rating: 5 }).expect(200);
    const row = await one('SELECT description, rating, user_id FROM feedback_users WHERE id = $1', [body.data.id]);
    expect(row).toEqual({ description: 'good', rating: 5, user_id: users.plain.id });
    for (const bad of [{ rating: 6 }, { rating: 0 }, { description: ' ' }]) {
      await post('plain', 'feedback', { description: 'x', rating: 1, ...bad }).expect(400);
    }
  });

  it('common-service: gives a code for a file link', async () => {
    const make = (route: string) => post('plain', `${route}/generate-media-hash`, { data_id: 1, data_type: 'ai_app' });
    expect((await make('common-service').expect(200)).body.data.hash).toMatch(/^[\w-]{10}$/);
    expect((await make('admin/common-service').expect(200)).body.data.hash).toMatch(/^[\w-]{10}$/);
    await post('plain', 'common-service/generate-media-hash', { data_id: 1 }).expect(400);
  });
});
