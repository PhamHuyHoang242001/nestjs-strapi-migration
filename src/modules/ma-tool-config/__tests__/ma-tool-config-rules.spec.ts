import { UserType } from '@modules/databases/user.entity';
import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { listResponse, pageOf, parseRequiredIds, sheetNameOf, sortOf } from '../common/ma-tool-query.helper';
import { scopeOf } from '../common/ma-tool-route.helper';
import { CreateMaToolS3Dto } from '../s3/ma-tool-s3.dto';
import { CreateMaToolServiceDto } from '../service-config/ma-tool-service-config.dto';
import { changeLogOf, groupBranches, mayUseCrossBranches, snapshotOf } from '../user-branch/user-branch-rules.helper';

const HANOI = { id: 1, branch_sbv_code: '0101', branch_name: 'Ha Noi' };
const WHOLE_BANK = { id: 9, branch_sbv_code: '9999', branch_name: 'Whole bank' };
const errorsOf = <T extends object>(type: new () => T, body: object) =>
  validateSync(plainToInstance(type, body)).map((error) => error.property);

describe('list helpers', () => {
  it('caps the page size and builds the shared meta', () => {
    const page = pageOf({ page: '2', limit: '9999' });
    expect(page).toEqual({ page: 2, limit: 200, offset: 200 });
    expect(listResponse(['a'], 201, page)).toMatchObject({ data: ['a'], meta: { totalItems: 201 } });
  });

  it('sorts only by listed fields', () => {
    const map = { name: 'service_name' };
    expect(sortOf({}, map, 'name')).toEqual({ column: 'service_name', dir: 'DESC' });
    for (const sortField of ['service_token', 'constructor']) {
      expect(() => sortOf({ sortField }, map, 'name')).toThrow(BadRequestException);
    }
  });

  it('refuses an empty or non-numeric id list', () => {
    expect(parseRequiredIds('1,2')).toEqual([1, 2]);
    expect(() => parseRequiredIds('')).toThrow(BadRequestException);
    expect(() => parseRequiredIds('1,x')).toThrow(BadRequestException);
  });

  it('makes a sheet name Excel accepts', () => {
    expect(sheetNameOf('01/02:[x]_Primary_User')).toBe('01_02__x__Primary_User');
    expect(sheetNameOf('a'.repeat(50))).toHaveLength(31);
  });
});

describe('scopeOf', () => {
  it('gives everything to a super admin only, and nothing when the scope is missing', () => {
    const scope = { explicit: [1], ownedRoots: null };
    expect(scopeOf({ info: { user: { type: UserType.SUPER_ADMIN }, dataScope: scope } } as any)).toBeNull();
    expect(scopeOf({ info: { user: { type: 'user' }, dataScope: scope } } as any)).toBe(scope);
    expect(scopeOf({ info: { user: { type: 'user' } } } as any)).toEqual({ explicit: [], ownedRoots: null });
  });
});

describe('user branch rules', () => {
  it('allows other cross branches only for the whole-bank branch', () => {
    expect(mayUseCrossBranches(HANOI, [1], '9999')).toBe(true);
    expect(mayUseCrossBranches(HANOI, [2], '9999')).toBe(false);
    expect(mayUseCrossBranches(HANOI, [1, 2], '9999')).toBe(false);
    expect(mayUseCrossBranches(WHOLE_BANK, [1, 2], '9999')).toBe(true);
  });

  it('allows nothing extra when the whole-bank code is not configured', () => {
    expect(mayUseCrossBranches({ ...HANOI, branch_sbv_code: '' }, [1, 2], '')).toBe(false);
  });

  it('writes the history in the two shapes the screen reads', () => {
    const user = { id: 5, username: 'u', email: 'e' };
    const rows = [
      { ...HANOI, user_id: 5, is_primary: true },
      { ...HANOI, user_id: 5, is_primary: false },
      { ...WHOLE_BANK, user_id: 6, is_primary: true },
    ];
    expect(snapshotOf(user, rows, 'assign')).toEqual({ user, primaryBranch: HANOI, crossBranch: [HANOI] });
    expect(snapshotOf(user, rows, 'edit').primaryBranch).toEqual([HANOI]);
    const before = snapshotOf(user, [], 'assign');
    expect(before.primaryBranch).toBeNull();
    expect(changeLogOf(before, before).change_description).toEqual(['user', 'primaryBranch', 'crossBranch']);
    expect(groupBranches(rows, 5).primaryBranch).toEqual({ id: 1, branchCode: '0101', branchName: 'Ha Noi' });
  });
});

describe('body validation', () => {
  it('checks the S3 form', () => {
    const body = { bucketName: ' b ', endPoint: 'http://s3', region: 'ap-southeast-1' };
    expect(errorsOf(CreateMaToolS3Dto, body)).toEqual([]);
    expect(errorsOf(CreateMaToolS3Dto, { ...body, prefix: 'a/b' })).toEqual([]);
    expect(errorsOf(CreateMaToolS3Dto, { ...body, prefix: '' })).toEqual([]);
    for (const prefix of ['/a', 'a/', 'a b']) {
      expect(errorsOf(CreateMaToolS3Dto, { ...body, prefix })).toEqual(['prefix']);
    }
    expect(errorsOf(CreateMaToolS3Dto, { ...body, bucketName: ' ', region: 'mars' })).toEqual(['bucketName', 'region']);
  });

  it('checks the service form', () => {
    expect(errorsOf(CreateMaToolServiceDto, { serviceName: 'Dịch vụ 1', serviceCode: 'svc_1' })).toEqual([]);
    expect(errorsOf(CreateMaToolServiceDto, { serviceName: 'a<b', serviceCode: 'a b' })).toEqual([
      'serviceName',
      'serviceCode',
    ]);
  });
});
