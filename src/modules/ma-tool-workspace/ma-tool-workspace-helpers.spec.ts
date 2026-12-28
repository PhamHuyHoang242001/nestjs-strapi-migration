import { BadRequestException } from '@nestjs/common';
import { MaToolAccessService } from './ma-tool-access.service';
import { parseIds, resolvePage, resolveSort } from './ma-tool-query.helper';
import { scopeOf } from './ma-tool-route.decorator';
import { buildWorkspaceChangeLog, formatWorkspace, toWorkspaceSnapshot } from './ma-tool-workspace-format.helper';
import { WORKSPACE_SORT_MAP } from './ma-tool-workspace.constants';

const user = (id: number) => ({ id, email: `u${id}@test.local`, username: `u${id}` });
const people = { admins: [user(1)], allowed_users: [user(2)], approvers: [] };
const workspace: any = { id: 9, name: 'W', status: 'active', storage_type: 'sftp', created_at: 'c', updated_at: 'u' };

describe('query helpers', () => {
  it('parses id lists and refuses anything that is not a positive id', () => {
    expect(parseIds('3, 4,,3')).toEqual([3, 4]);
    expect(parseIds(['5', '6'])).toEqual([5, 6]);
    expect(parseIds(undefined)).toEqual([]);
    expect(() => parseIds('1,x')).toThrow(BadRequestException);
    expect(() => parseIds('0')).toThrow(BadRequestException);
  });

  it('keeps page and limit in range', () => {
    expect(resolvePage({})).toEqual({ page: 1, limit: 10, offset: 0 });
    expect(resolvePage({ page: '3', limit: '20' }).offset).toBe(40);
    expect(resolvePage({ page: '0', limit: '99999' })).toEqual({ page: 1, limit: 1000, offset: 0 });
  });

  it('sorts only by listed fields', () => {
    expect(resolveSort({}, WORKSPACE_SORT_MAP, 'updatedAt')).toEqual({ column: 'updated_at', dir: 'DESC' });
    expect(() => resolveSort({ sortField: 'constructor' }, WORKSPACE_SORT_MAP)).toThrow(BadRequestException);
    expect(() => resolveSort({ sortValue: 'ASC; DROP' }, WORKSPACE_SORT_MAP)).toThrow(BadRequestException);
  });
});

describe('scopeOf', () => {
  it('gives a super admin every record and hides everything when no scope was built', () => {
    expect(scopeOf({ info: { user: { id: 1, type: 'super_admin' } } } as any)).toBeNull();
    expect(scopeOf({ info: { user: { id: 1, type: 'user' } } } as any)).toEqual({ explicit: [], ownedRoots: null });
  });
});

describe('workspace format', () => {
  it('returns id and email of people and hides internal columns', () => {
    const row = formatWorkspace({ ...workspace, workspace_bookmarks: [{ id: 1 }] }, { people, createdBy: user(3) });
    expect(row).toMatchObject({ status: 'active', isBookMark: true, createdBy: { id: 3 }, updatedBy: null, s3: null });
    expect(row.admins).toEqual([{ id: 1, email: 'u1@test.local' }]);
    expect(row).not.toHaveProperty('is_deleted');
  });

  it('logs a creation in full and an update with the sent fields only', () => {
    const before = toWorkspaceSnapshot(workspace, people);
    const after = toWorkspaceSnapshot({ ...workspace, name: 'New' }, people);
    expect(buildWorkspaceChangeLog(after)).toEqual({ change_description: [], new_data: after, old_data: null });
    expect(buildWorkspaceChangeLog(after, before, ['name'])).toEqual({
      change_description: ['name'],
      new_data: { name: 'New' },
      old_data: { name: 'W' },
    });
  });
});

describe('MaToolAccessService', () => {
  const build = (o: { verbs?: string[]; records?: number[]; implied?: string[]; owned?: boolean }) =>
    new MaToolAccessService(
      {
        getPermissions: async () => new Set(o.verbs ?? []),
        getAccessibleRecords: async () => o.records ?? [],
      } as any,
      { getUserImpliedVerbs: async () => new Set(o.implied ?? []), isInOwnedScope: async () => !!o.owned } as any,
    );
  const viewer = { userId: 1, isSuperAdmin: false };

  it.each([
    ['verb and access rule', { verbs: ['v'], records: [9] }, true],
    ['verb without access rule', { verbs: ['v'], records: [8] }, false],
    ['access rule without verb', { records: [9] }, false],
    ['verb from owning the workspace', { implied: ['v'], owned: true }, true],
    ['verb from owning another workspace', { implied: ['v'], owned: false }, false],
    ['owned workspace but a verb owners do not get', { owned: true }, false],
  ])('%s', async (_name, options, expected) => {
    expect(await build(options).canUse('v', 9, viewer)).toBe(expected);
  });

  it('lets a super admin through and throws for the rest', async () => {
    expect(await build({}).canUse('v', 9, { userId: 1, isSuperAdmin: true })).toBe(true);
    await expect(build({}).assertCanUse('v', 9, viewer)).rejects.toThrow('No permission');
  });
});
