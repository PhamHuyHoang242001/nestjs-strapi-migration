import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { ApiCatalogUploadService } from '../api-catalog-upload.service';
import { ApiVersionState } from '@modules/databases/api-catalog-version.entity';
import { ApiPackageStatus } from '@modules/databases/api-catalog-package.entity';

const USER_ID = 100;
const OTHER_USER_ID = 200;
const PACKAGE_ID = 1;
const VERSION_ID = 5;
const PUBLISHER_ID = 7;
const PIC_IDS = [11, 12];
const COWORKER_IDS = [21, 22];

// Metadata every write now carries: publishing unit, people in charge, usage guide, coworker packages.
const META_FIELDS = {
  publisher_id: PUBLISHER_ID,
  responsible_user_ids: PIC_IDS,
  usage_guide_html: '<p>Hướng dẫn</p>',
  kind: 'personal',
  coworker_package_ids: COWORKER_IDS,
  http_method: 'POST' as const,
  endpoint_path: '/v2/ai/demo',
  input_format: 'body' as const,
  call_mode: 'sync' as const,
  sync_timeout: '30s',
  mock_req: { sync: { hello: 1 } },
  mock_res: { sync: { ok: true } },
};

// Stand-in for AssetHubItemMetaService: the asserts resolve by default (id validation is covered
// by that service's own spec) and the replace calls are recorded so the write order can be checked.
function makeItemMeta() {
  return {
    assertPublisher: jest.fn().mockResolvedValue(undefined),
    assertUsers: jest.fn(async (_m: unknown, ids: number[]) => ids),
    assertCoworkerPackages: jest.fn(async (_m: unknown, ids: number[]) => ids),
    replaceResponsibles: jest.fn().mockResolvedValue(undefined),
    replaceVersionCoworkers: jest.fn().mockResolvedValue(undefined),
    listSupporterIds: jest.fn().mockResolvedValue([]),
    assertSupporterUsers: jest.fn(async (_m: unknown, ids: number[]) => ids),
    replaceSupporters: jest.fn().mockResolvedValue(undefined),
  };
}

function makeDs(txResult?: unknown) {
  const ds: any = {
    transaction: jest.fn(async (cb: (manager: any) => unknown) => {
      const manager: any = {
        create: jest.fn((Entity: any, data: any) => ({ ...data })),
        save: jest.fn(async (Entity: any, obj: any) => ({ ...obj, id: Math.floor(Math.random() * 1000) + 1 })),
        update: jest.fn(),
        findOne: jest.fn(),
        query: jest.fn().mockResolvedValue([{ max: '1' }]),
      };
      return txResult !== undefined ? txResult : cb(manager);
    }),
  };
  return ds;
}

describe('ApiCatalogUploadService', () => {
  let service: ApiCatalogUploadService;
  let packageRepo: any;
  let versionRepo: any;
  let dataSource: any;
  let avatarUrl: any;
  let permissionQuery: any;
  let itemMeta: any;

  beforeEach(() => {
    jest.clearAllMocks();

    packageRepo = {
      findOne: jest.fn(),
      save: jest.fn(async (x: any) => ({ ...x, id: PACKAGE_ID })),
    };
    versionRepo = {
      findOne: jest.fn(),
      save: jest.fn(async (x: any) => ({ ...x, id: VERSION_ID })),
    };
    dataSource = makeDs();
    avatarUrl = { assertStrapiUrl: jest.fn() };
    permissionQuery = { getUserPermissions: jest.fn() };
    itemMeta = makeItemMeta();

    service = new ApiCatalogUploadService(packageRepo, versionRepo, dataSource, avatarUrl, permissionQuery, itemMeta);
  });

  describe('createNew — persists avatar_url inline; no file rows', () => {
    const dto = {
      avatar_url: '/uploads/avatar.png',
      name: 'My Prompt',
      short_description: 'desc',
      category_id: 1,
      ...META_FIELDS,
    };

    function captureDs(saved: any[], updates: any[] = []) {
      return {
        transaction: jest.fn(async (cb: any) => {
          const manager = {
            create: jest.fn((_Entity: any, data: any) => ({ ...data })),
            save: jest.fn(async (_Entity: any, obj: any) => {
              const row = { ...obj, id: 1 };
              saved.push({ entity: _Entity?.name, row });
              return row;
            }),
            update: jest.fn(async (_Entity: any, id: any, patch: any) => {
              updates.push({ entity: _Entity?.name, id, patch });
            }),
          };
          return cb(manager);
        }),
      } as any;
    }

    it('first version is old_version=null, version_no=1, and sets code=api_<id> post-insert in the tx', async () => {
      const saved: any[] = [];
      const updates: any[] = [];
      dataSource = captureDs(saved, updates);
      service = new ApiCatalogUploadService(packageRepo, versionRepo, dataSource, avatarUrl, permissionQuery, itemMeta);

      await service.createNew(dto as any, USER_ID);

      const versionRow = saved.map((s) => s.row).find((r) => r.version_no === 1);
      expect(versionRow.old_version).toBeNull();
      expect(versionRow.state).toBe(ApiVersionState.PENDING);
      const codeUpdate = updates.find((u) => u.entity === 'ApiPackage');
      expect(codeUpdate).toBeDefined();
      expect(codeUpdate.patch).toEqual({ code: 'api_catalog_1' });
    });

    it('stores avatar_url inline on the v1 version; no file entity saved', async () => {
      const saved: any[] = [];
      dataSource = captureDs(saved);
      service = new ApiCatalogUploadService(packageRepo, versionRepo, dataSource, avatarUrl, permissionQuery, itemMeta);

      await service.createNew(dto as any, USER_ID);

      const versionRow = saved.map((s) => s.row).find((r) => r.version_no === 1);
      expect(versionRow.avatar_url).toBe('/uploads/avatar.png');
      expect(versionRow).not.toHaveProperty('definition');
      // No ZIP/file concept exists — nothing but ApiPackage + ApiVersion is saved.
      expect(saved.some((s) => s.entity === 'ApiVersionFile')).toBe(false);
      expect(saved.some((s) => s.entity === 'Media')).toBe(false);
      // Avatar origin is validated (SSRF guard) when provided.
      expect(avatarUrl.assertStrapiUrl).toHaveBeenCalledWith('/uploads/avatar.png');
    });

    it('avatar_url null and SSRF guard skipped when avatar omitted', async () => {
      const saved: any[] = [];
      dataSource = captureDs(saved);
      service = new ApiCatalogUploadService(packageRepo, versionRepo, dataSource, avatarUrl, permissionQuery, itemMeta);

      await service.createNew({ ...dto, avatar_url: undefined } as any, USER_ID);

      const versionRow = saved.map((s) => s.row).find((r) => r.version_no === 1);
      expect(versionRow.avatar_url).toBeNull();
      expect(avatarUrl.assertStrapiUrl).not.toHaveBeenCalled();
    });
  });

  // ---- approve — single tx atomicity ----
  describe('approve — single tx sets active_version_id and version.state', () => {
    it('approve sets state=approved and package.active_version_id=vid in same tx', async () => {
      const version = { id: VERSION_ID, api_catalog_package_id: PACKAGE_ID, state: ApiVersionState.PENDING };
      const pkg = { id: PACKAGE_ID, active_version_id: null, status: ApiPackageStatus.ACTIVE };

      let savedVersion: any;
      let savedPkg: any;

      dataSource.transaction = jest.fn(async (cb: any) => {
        const manager = {
          findOne: jest.fn().mockImplementation(async (_Entity: any, { where }: any) => {
            if (where.id === VERSION_ID) return { ...version };
            if (where.id === PACKAGE_ID) return { ...pkg };
            return null;
          }),
          save: jest.fn(async (_Entity: any, obj: any) => {
            if (obj.state !== undefined) savedVersion = obj;
            if (obj.active_version_id !== undefined) savedPkg = obj;
            return { ...obj };
          }),
        };
        return cb(manager);
      });

      await service.approve(VERSION_ID, USER_ID);

      expect(savedVersion?.state).toBe(ApiVersionState.APPROVED);
      expect(savedVersion?.reviewed_by).toBe(USER_ID);
      expect(savedPkg?.active_version_id).toBe(VERSION_ID);
    });

    it('finalizes version_no=(old_version ?? 0)+1: update-pending old_version=1 → approved version_no=2', async () => {
      const version = {
        id: VERSION_ID,
        api_catalog_package_id: PACKAGE_ID,
        state: ApiVersionState.PENDING,
        old_version: 1,
        version_no: 1,
      };
      const pkg = { id: PACKAGE_ID, active_version_id: 3, status: ApiPackageStatus.ACTIVE };
      let savedVersion: any;
      dataSource.transaction = jest.fn(async (cb: any) => {
        const manager = {
          findOne: jest.fn().mockImplementation(async (_E: any, { where }: any) => {
            if (where.id === VERSION_ID) return { ...version };
            if (where.id === PACKAGE_ID) return { ...pkg };
            return null;
          }),
          save: jest.fn(async (_E: any, obj: any) => {
            if (obj.version_no !== undefined && obj.state === ApiVersionState.APPROVED) savedVersion = obj;
            return { ...obj };
          }),
        };
        return cb(manager);
      });

      await service.approve(VERSION_ID, USER_ID);
      expect(savedVersion?.version_no).toBe(2);
      expect(savedVersion?.old_version).toBe(1);
    });

    it('first approve (old_version=null) → version_no=1', async () => {
      const version = { id: VERSION_ID, api_catalog_package_id: PACKAGE_ID, state: ApiVersionState.PENDING, old_version: null, version_no: 1 };
      const pkg = { id: PACKAGE_ID, active_version_id: null, status: ApiPackageStatus.ACTIVE };
      let savedVersion: any;
      dataSource.transaction = jest.fn(async (cb: any) => {
        const manager = {
          findOne: jest.fn().mockImplementation(async (_E: any, { where }: any) => {
            if (where.id === VERSION_ID) return { ...version };
            if (where.id === PACKAGE_ID) return { ...pkg };
            return null;
          }),
          save: jest.fn(async (_E: any, obj: any) => {
            if (obj.version_no !== undefined && obj.state === ApiVersionState.APPROVED) savedVersion = obj;
            return { ...obj };
          }),
        };
        return cb(manager);
      });

      await service.approve(VERSION_ID, USER_ID);
      expect(savedVersion?.version_no).toBe(1);
    });

    it('duplicate approved version_no (PG 23505) → ConflictException (409)', async () => {
      const pgError = new QueryFailedError('UPDATE', [], new Error('dup key'));
      (pgError as any).code = '23505';
      dataSource.transaction = jest.fn().mockRejectedValue(pgError);

      await expect(service.approve(VERSION_ID, USER_ID)).rejects.toBeInstanceOf(ConflictException);
    });

    it('approve of non-pending version → ForbiddenException', async () => {
      dataSource.transaction = jest.fn(async (cb: any) => {
        const manager = {
          findOne: jest.fn().mockResolvedValue({ id: VERSION_ID, state: ApiVersionState.APPROVED }),
          save: jest.fn(),
        };
        return cb(manager);
      });

      await expect(service.approve(VERSION_ID, USER_ID)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('approve with missing version → NotFoundException', async () => {
      dataSource.transaction = jest.fn(async (cb: any) => {
        const manager = {
          findOne: jest.fn().mockResolvedValue(null),
          save: jest.fn(),
        };
        return cb(manager);
      });

      await expect(service.approve(VERSION_ID, USER_ID)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  // ---- reject — reason required ----
  describe('reject — reason is required', () => {
    it('reject with reason → state=rejected + reject_reason saved', async () => {
      versionRepo.findOne = jest.fn().mockResolvedValue({
        id: VERSION_ID,
        state: ApiVersionState.PENDING,
        api_catalog_package_id: PACKAGE_ID,
      });
      versionRepo.save = jest.fn(async (v: any) => v);

      await service.reject(VERSION_ID, { reason: 'needs revision' }, USER_ID);

      const saved = versionRepo.save.mock.calls[0][0];
      expect(saved.state).toBe(ApiVersionState.REJECTED);
      expect(saved.reject_reason).toBe('needs revision');
      expect(saved.reviewed_by).toBe(USER_ID);
    });

    it('reject of non-pending version → ForbiddenException', async () => {
      versionRepo.findOne = jest.fn().mockResolvedValue({
        id: VERSION_ID,
        state: ApiVersionState.APPROVED,
      });

      await expect(service.reject(VERSION_ID, { reason: 'x' }, USER_ID)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('version not found → NotFoundException', async () => {
      versionRepo.findOne = jest.fn().mockResolvedValue(null);

      await expect(service.reject(VERSION_ID, { reason: 'x' }, USER_ID)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  // ---- createVersion — success path + pending guard ----
  describe('createVersion — success path + pending guard', () => {
    const dto = {
      name: 'v2',
      short_description: 'desc',
      category_id: 1,
      ...META_FIELDS,
    };

    it('sets old_version=latest approved, version_no=placeholder (=old_version) inline in one tx', async () => {
      packageRepo.findOne = jest.fn().mockResolvedValue({ id: PACKAGE_ID, is_deleted: false, created_by: USER_ID });
      permissionQuery.getUserPermissions.mockResolvedValue(['ai_hub_api_catalog_upload']);

      const saved: any[] = [];
      dataSource.transaction = jest.fn(async (cb: any) => {
        const manager = {
          // First query = SELECT ... FOR UPDATE (result ignored); MAX(approved version_no) → 3.
          query: jest.fn().mockResolvedValue([{ max: '3' }]),
          create: jest.fn((_E: any, data: any) => ({ ...data })),
          update: jest.fn(),
          save: jest.fn(async (_E: any, obj: any) => {
            const row = { ...obj, id: 99 };
            saved.push({ entity: _E?.name, row });
            return row;
          }),
        };
        return cb(manager);
      });
      service = new ApiCatalogUploadService(packageRepo, versionRepo, dataSource, avatarUrl, permissionQuery, itemMeta);

      const dtoV2 = { ...dto, avatar_url: '/uploads/av.png', changelog_note: 'bump' };
      const result = await service.createVersion(PACKAGE_ID, dtoV2 as any, USER_ID);

      // Pending update: version_no is the placeholder sharing the live approved number (3); approve
      // later finalizes it to 4. old_version records the predecessor (3).
      expect(result.version.version_no).toBe(3);

      const versionRow = saved.find((s) => s.entity === 'ApiVersion')?.row;
      expect(versionRow).toMatchObject({
        api_catalog_package_id: PACKAGE_ID,
        version_no: 3,
        old_version: 3,
        state: ApiVersionState.PENDING,
        submitted_by: USER_ID,
        changelog_note: 'bump',
        avatar_url: '/uploads/av.png',
      });
      // No file rows exist for prompts.
      expect(saved.some((s) => s.entity === 'ApiVersionFile')).toBe(false);
      expect(avatarUrl.assertStrapiUrl).toHaveBeenCalledWith('/uploads/av.png');
    });

    it('catches PG 23505 unique-violation → ConflictException (409)', async () => {
      packageRepo.findOne = jest.fn().mockResolvedValue({ id: PACKAGE_ID, is_deleted: false, created_by: USER_ID });
      permissionQuery.getUserPermissions.mockResolvedValue(['ai_hub_api_catalog_upload']);

      // Simulate PG unique-violation error from the partial-unique pending index.
      const pgError = new QueryFailedError('INSERT', [], new Error('dup key'));
      (pgError as any).code = '23505';
      dataSource.transaction = jest.fn().mockRejectedValue(pgError);

      await expect(service.createVersion(PACKAGE_ID, dto as any, USER_ID)).rejects.toBeInstanceOf(ConflictException);
    });

    it('existing pending version → ConflictException before avatar validation or transaction', async () => {
      packageRepo.findOne = jest.fn().mockResolvedValue({ id: PACKAGE_ID, is_deleted: false, created_by: USER_ID });
      permissionQuery.getUserPermissions.mockResolvedValue(['ai_hub_api_catalog_upload']);
      versionRepo.findOne.mockResolvedValue({ id: VERSION_ID, state: ApiVersionState.PENDING });

      const request = service.createVersion(
        PACKAGE_ID,
        { ...dto, avatar_url: '/uploads/invalid.png' } as any,
        USER_ID,
      );
      await expect(request).rejects.toBeInstanceOf(ConflictException);
      await expect(request).rejects.toMatchObject({ status: 409 });

      expect(versionRepo.findOne).toHaveBeenCalledWith({
        where: {
          api_catalog_package_id: PACKAGE_ID,
          state: ApiVersionState.PENDING,
          is_deleted: false,
        },
        select: { id: true },
      });
      expect(avatarUrl.assertStrapiUrl).not.toHaveBeenCalled();
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('other DB errors are re-thrown unchanged', async () => {
      packageRepo.findOne = jest.fn().mockResolvedValue({ id: PACKAGE_ID, is_deleted: false, created_by: USER_ID });
      permissionQuery.getUserPermissions.mockResolvedValue(['ai_hub_api_catalog_upload']);

      const pgError = new QueryFailedError('INSERT', [], new Error('connection lost'));
      (pgError as any).code = '57014'; // some other error
      dataSource.transaction = jest.fn().mockRejectedValue(pgError);

      await expect(service.createVersion(PACKAGE_ID, dto as any, USER_ID)).rejects.toBeInstanceOf(QueryFailedError);
    });

    it('package not found → NotFoundException', async () => {
      packageRepo.findOne = jest.fn().mockResolvedValue(null);

      await expect(service.createVersion(999, dto as any, USER_ID)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('non-owner non-approver → ForbiddenException (guard before avatar validation)', async () => {
      packageRepo.findOne = jest.fn().mockResolvedValue({ id: PACKAGE_ID, is_deleted: false, created_by: OTHER_USER_ID });
      permissionQuery.getUserPermissions.mockResolvedValue(['ai_hub_api_catalog_upload']); // no ai_hub_api_catalog_approve

      await expect(
        service.createVersion(PACKAGE_ID, { ...dto, avatar_url: '/uploads/av.png' } as any, USER_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);

      // Ownership guard runs BEFORE avatar SSRF validation.
      expect(avatarUrl.assertStrapiUrl).not.toHaveBeenCalled();
    });

    it('owner with ai_hub_api_catalog_upload (no approve) → allowed', async () => {
      packageRepo.findOne = jest.fn().mockResolvedValue({ id: PACKAGE_ID, is_deleted: false, created_by: USER_ID });
      permissionQuery.getUserPermissions.mockResolvedValue(['ai_hub_api_catalog_upload']);

      const saved: any[] = [];
      dataSource.transaction = jest.fn(async (cb: any) => {
        const manager = {
          query: jest.fn().mockResolvedValue([{ max: '1' }]),
          create: jest.fn((_E: any, data: any) => ({ ...data })),
          update: jest.fn(),
          save: jest.fn(async (_E: any, obj: any) => {
            saved.push({ entity: _E?.name, row: { ...obj, id: 99 } });
            return { ...obj, id: 99 };
          }),
        };
        return cb(manager);
      });
      service = new ApiCatalogUploadService(packageRepo, versionRepo, dataSource, avatarUrl, permissionQuery, itemMeta);

      const result = await service.createVersion(PACKAGE_ID, dto as any, USER_ID);
      expect(result.version).toBeDefined();
      // latest approved = 1 → placeholder version_no = 1 (approve later → 2).
      expect(result.version.version_no).toBe(1);
    });

    it('no approved version yet (resubmit after reject): old_version=null, version_no falls back to 1', async () => {
      packageRepo.findOne = jest.fn().mockResolvedValue({ id: PACKAGE_ID, is_deleted: false, created_by: USER_ID });
      permissionQuery.getUserPermissions.mockResolvedValue(['ai_hub_api_catalog_upload']);

      const saved: any[] = [];
      dataSource.transaction = jest.fn(async (cb: any) => {
        const manager = {
          query: jest.fn().mockResolvedValue([{ max: null }]),
          create: jest.fn((_E: any, data: any) => ({ ...data })),
          update: jest.fn(),
          save: jest.fn(async (_E: any, obj: any) => {
            saved.push({ entity: _E?.name, row: { ...obj, id: 99 } });
            return { ...obj, id: 99 };
          }),
        };
        return cb(manager);
      });
      service = new ApiCatalogUploadService(packageRepo, versionRepo, dataSource, avatarUrl, permissionQuery, itemMeta);

      const result = await service.createVersion(PACKAGE_ID, dto as any, USER_ID);
      expect(result.version.version_no).toBe(1);
      const versionRow = saved.find((s) => s.entity === 'ApiVersion')?.row;
      expect(versionRow.old_version).toBeNull();
      expect(versionRow.version_no).toBe(1);
    });

    it('non-owner with ai_hub_api_catalog_approve (approver) → ForbiddenException', async () => {
      packageRepo.findOne = jest.fn().mockResolvedValue({ id: PACKAGE_ID, is_deleted: false, created_by: OTHER_USER_ID });
      permissionQuery.getUserPermissions.mockResolvedValue(['ai_hub_api_catalog_approve']);
      await expect(service.createVersion(PACKAGE_ID, dto as any, USER_ID)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('owner + approver → allowed (both conditions satisfied)', async () => {
      packageRepo.findOne = jest.fn().mockResolvedValue({ id: PACKAGE_ID, is_deleted: false, created_by: USER_ID });
      permissionQuery.getUserPermissions.mockResolvedValue(['ai_hub_api_catalog_upload', 'ai_hub_api_catalog_approve']);

      const saved: any[] = [];
      dataSource.transaction = jest.fn(async (cb: any) => {
        const manager = {
          query: jest.fn().mockResolvedValue([{ max: '1' }]),
          create: jest.fn((_E: any, data: any) => ({ ...data })),
          update: jest.fn(),
          save: jest.fn(async (_E: any, obj: any) => {
            saved.push({ entity: _E?.name, row: { ...obj, id: 99 } });
            return { ...obj, id: 99 };
          }),
        };
        return cb(manager);
      });
      service = new ApiCatalogUploadService(packageRepo, versionRepo, dataSource, avatarUrl, permissionQuery, itemMeta);

      const result = await service.createVersion(PACKAGE_ID, dto as any, USER_ID);
      expect(result.version).toBeDefined();
      // latest approved = 1 → placeholder version_no = 1 (approve later → 2).
      expect(result.version.version_no).toBe(1);
    });
  });

  describe('editVersion — submitting a sync draft', () => {
    const dto = { name: 'from-sync', short_description: 'desc', category_id: 1, ...META_FIELDS };

    function stubDraft(opts?: { createdBy?: number }) {
      versionRepo.findOne = jest.fn().mockResolvedValue({
        id: VERSION_ID,
        api_catalog_package_id: PACKAGE_ID,
        state: ApiVersionState.DRAFT,
        version_no: 1,
        old_version: null,
        submitted_by: OTHER_USER_ID,
      });
      packageRepo.findOne = jest.fn().mockResolvedValue({ id: PACKAGE_ID, is_deleted: false, created_by: opts?.createdBy ?? USER_ID });
      permissionQuery.getUserPermissions.mockResolvedValue(['ai_hub_api_catalog_upload']);
    }

    function draftManager() {
      return {
        query: jest.fn(async (sql: string) => (sql.includes('MAX(version_no)') ? [{ max: '3' }] : [])),
        findOne: jest.fn().mockResolvedValue({
          id: VERSION_ID,
          api_catalog_package_id: PACKAGE_ID,
          state: ApiVersionState.DRAFT,
          version_no: 1,
          old_version: null,
        }),
        update: jest.fn(),
        save: jest.fn(async (_E: any, obj: any) => obj),
      };
    }

    it('rejects the existing pending version as superseded and turns the draft into the pending one', async () => {
      stubDraft();
      const manager = draftManager();
      dataSource.transaction = jest.fn(async (cb: any) => cb(manager));
      service = new ApiCatalogUploadService(packageRepo, versionRepo, dataSource, avatarUrl, permissionQuery, itemMeta);

      const result = await service.editVersion(VERSION_ID, dto as any, USER_ID);

      expect(manager.update).toHaveBeenCalledWith(
        expect.anything(),
        { api_catalog_package_id: PACKAGE_ID, state: ApiVersionState.PENDING, is_deleted: false },
        {
          state: ApiVersionState.REJECTED,
          reject_reason: 'Được thay bằng bản mới',
          reviewed_by: USER_ID,
          reviewed_at: expect.any(Date),
        },
      );
      const saved = manager.save.mock.calls.find((c: any[]) => c[1].id === VERSION_ID)[1];
      expect(saved).toMatchObject({ state: ApiVersionState.PENDING, old_version: 3, version_no: 3, submitted_by: USER_ID });
      expect(result.version).toEqual({ id: VERSION_ID, version_no: 3 });
    });

    it('requires a usage guide when submitting a draft', async () => {
      stubDraft();
      await expect(
        service.editVersion(VERSION_ID, { ...dto, usage_guide_html: '<p> </p>' } as any, USER_ID),
      ).rejects.toThrow('INVALID_USAGE_GUIDE');
    });

    it('someone who neither created nor supports the package cannot submit it', async () => {
      stubDraft({ createdBy: OTHER_USER_ID });
      await expect(service.editVersion(VERSION_ID, dto as any, USER_ID)).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('editVersion — latest rejected only', () => {
    const dto = {
      name: 'v2-fixed',
      short_description: 'desc',
      category_id: 1,
      changelog_note: 'resubmit',
      ...META_FIELDS,
    };

    function stubLookups(opts?: {
      pending?: boolean;
      newestId?: number;
      state?: ApiVersionState;
      submittedBy?: number;
      createdBy?: number;
      codes?: string[];
    }) {
      const state = opts?.state ?? ApiVersionState.REJECTED;
      versionRepo.findOne = jest.fn().mockImplementation(async ({ where }: any) => {
        if (where.id === VERSION_ID) {
          return {
            id: VERSION_ID,
            api_catalog_package_id: PACKAGE_ID,
            state,
            version_no: 1,
            old_version: null,
            submitted_by: opts?.submittedBy ?? USER_ID,
            mock_req: { orig: true },
            mock_res: { orig: 'res' },
          };
        }
        if (where.state === ApiVersionState.PENDING) return opts?.pending ? { id: 88 } : null;
        if (where.api_catalog_package_id && !where.state && !where.id) {
          return { id: opts?.newestId ?? VERSION_ID, state };
        }
        return null;
      });
      packageRepo.findOne = jest.fn().mockResolvedValue({
        id: PACKAGE_ID,
        is_deleted: false,
        created_by: opts?.createdBy ?? USER_ID,
      });
      permissionQuery.getUserPermissions.mockResolvedValue(opts?.codes ?? ['ai_hub_api_catalog_upload']);
    }

    it('resubmits latest rejected in place and returns to pending', async () => {
      stubLookups();
      dataSource.transaction = jest.fn(async (cb: any) => {
        const manager = {
          query: jest
            .fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([{ id: VERSION_ID, state: ApiVersionState.REJECTED }]),
          findOne: jest.fn().mockResolvedValue({
            id: VERSION_ID,
            api_catalog_package_id: PACKAGE_ID,
            state: ApiVersionState.REJECTED,
            version_no: 1,
            old_version: null,
          }),
          update: jest.fn(),
          save: jest.fn(async (_E: any, obj: any) => obj),
        };
        return cb(manager);
      });
      service = new ApiCatalogUploadService(packageRepo, versionRepo, dataSource, avatarUrl, permissionQuery, itemMeta);
      const result = await service.editVersion(VERSION_ID, dto as any, USER_ID);
      expect(result.version).toEqual({ id: VERSION_ID, version_no: 1 });
    });

    it('non-rejected version → ForbiddenException', async () => {
      stubLookups({ state: ApiVersionState.APPROVED });
      await expect(service.editVersion(VERSION_ID, dto as any, USER_ID)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('pending already exists → ConflictException', async () => {
      stubLookups({ pending: true });
      await expect(service.editVersion(VERSION_ID, dto as any, USER_ID)).rejects.toBeInstanceOf(ConflictException);
    });

    it('neither submitter nor creator, even with approve → ForbiddenException', async () => {
      stubLookups({
        submittedBy: OTHER_USER_ID,
        createdBy: OTHER_USER_ID,
        codes: ['ai_hub_api_catalog_upload', 'ai_hub_api_catalog_approve'],
      });
      await expect(service.editVersion(VERSION_ID, dto as any, USER_ID)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('package supporter with ai_hub_api_catalog_upload may resubmit latest rejected', async () => {
      stubLookups({ submittedBy: OTHER_USER_ID, createdBy: OTHER_USER_ID, codes: ['ai_hub_api_catalog_upload'] });
      itemMeta.listSupporterIds.mockResolvedValue([USER_ID]);
      dataSource.transaction = jest.fn(async (cb: any) => {
        const manager = {
          query: jest
            .fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([{ id: VERSION_ID, state: ApiVersionState.REJECTED }]),
          findOne: jest.fn().mockResolvedValue({
            id: VERSION_ID,
            api_catalog_package_id: PACKAGE_ID,
            state: ApiVersionState.REJECTED,
            version_no: 1,
            old_version: null,
          }),
          update: jest.fn(),
          save: jest.fn(async (_E: any, obj: any) => obj),
        };
        return cb(manager);
      });
      service = new ApiCatalogUploadService(packageRepo, versionRepo, dataSource, avatarUrl, permissionQuery, itemMeta);
      const result = await service.editVersion(VERSION_ID, dto as any, USER_ID);
      expect(result.version).toEqual({ id: VERSION_ID, version_no: 1 });
    });

    it('submitter without ai_hub_api_catalog_upload → ForbiddenException', async () => {
      stubLookups({ codes: ['ai_hub_api_catalog_approve'] });
      await expect(service.editVersion(VERSION_ID, dto as any, USER_ID)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('approver cannot edit pending (SO-only)', async () => {
      stubLookups({
        state: ApiVersionState.PENDING,
        submittedBy: OTHER_USER_ID,
        createdBy: OTHER_USER_ID,
        codes: ['ai_hub_api_catalog_approve'],
      });
      await expect(service.editVersion(VERSION_ID, dto as any, USER_ID)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('upload-only author on pending → ConflictException', async () => {
      stubLookups({ state: ApiVersionState.PENDING, pending: true });
      await expect(service.editVersion(VERSION_ID, dto as any, USER_ID)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  // ---- toggleStatus ----
  describe('toggleStatus — active/inactive visibility toggle', () => {
    it('updates the package status and returns {id, status}', async () => {
      const pkg: any = { id: PACKAGE_ID, status: ApiPackageStatus.ACTIVE, is_deleted: false, created_by: USER_ID };
      packageRepo.findOne = jest.fn().mockResolvedValue(pkg);
      packageRepo.save = jest.fn(async (p: any) => p);

      const result = await service.toggleStatus(PACKAGE_ID, { status: ApiPackageStatus.INACTIVE } as any, USER_ID);

      expect(packageRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: PACKAGE_ID, status: ApiPackageStatus.INACTIVE }),
      );
      expect(result).toEqual({ id: PACKAGE_ID, status: ApiPackageStatus.INACTIVE });
    });

    it('package not found → NotFoundException', async () => {
      packageRepo.findOne = jest.fn().mockResolvedValue(null);

      await expect(
        service.toggleStatus(999, { status: ApiPackageStatus.INACTIVE } as any, USER_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  // ---- getMyPermissions ----
  describe('getMyPermissions', () => {
    it('returns canUpload=true when ai_hub_api_catalog_upload held', async () => {
      permissionQuery.getUserPermissions.mockResolvedValue(['ai_hub_api_catalog_upload']);
      const result = await service.getMyPermissions(USER_ID);
      expect(result).toEqual({ canUpload: true, canApprove: false, isWorkspaceSO: false });
    });

    it('returns canApprove=true when ai_hub_api_catalog_approve held', async () => {
      permissionQuery.getUserPermissions.mockResolvedValue(['ai_hub_api_catalog_approve']);
      const result = await service.getMyPermissions(USER_ID);
      expect(result).toEqual({ canUpload: false, canApprove: true, isWorkspaceSO: false });
    });

    it('returns both false when no prompt codes held', async () => {
      permissionQuery.getUserPermissions.mockResolvedValue(['some_other_code']);
      const result = await service.getMyPermissions(USER_ID);
      expect(result).toEqual({ canUpload: false, canApprove: false, isWorkspaceSO: false });
    });
  });
});
