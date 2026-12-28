import 'reflect-metadata';
import { PERMISSION_META_KEY } from '@common/authorization/constants/authorization.constant';
import { DATA_ACCESS_META_KEY } from '@common/authorization/constants/authorization.constant';
import { SkillPackageController } from '../skill-package.controller';

// Controller perm mapping — verify write routes carry correct codes and view routes
// carry no DataAccess metadata (M6: no DataAccessInterceptor on skill routes).
describe('SkillPackageController — perm mapping', () => {
  const getPerm = (prop: string): string[] | undefined =>
    Reflect.getMetadata(PERMISSION_META_KEY, SkillPackageController.prototype[prop]);

  const getDataAccess = (prop: string): unknown =>
    Reflect.getMetadata(DATA_ACCESS_META_KEY, SkillPackageController.prototype[prop]);

  it('createItem carries ai_hub_skill_package_upload', () => {
    expect(getPerm('createItem')).toEqual(['ai_hub_skill_package_upload']);
  });

  it('createVersion carries ai_hub_skill_package_upload', () => {
    expect(getPerm('createVersion')).toEqual(['ai_hub_skill_package_upload']);
  });

  it.each(['downloadPendingVersionZip', 'previewPendingVersionZipFile'])('%s is approver-only (ai_hub_skill_package_approve)', (prop) => {
    expect(getPerm(prop)).toEqual(['ai_hub_skill_package_approve']);
  });

  it('approveVersion carries ai_hub_skill_package_approve', () => {
    expect(getPerm('approveVersion')).toEqual(['ai_hub_skill_package_approve']);
  });

  it('rejectVersion carries ai_hub_skill_package_approve', () => {
    expect(getPerm('rejectVersion')).toEqual(['ai_hub_skill_package_approve']);
  });

  it('toggleStatus carries ai_hub_skill_package_upload or ai_hub_skill_package_approve', () => {
    expect(getPerm('toggleStatus')).toEqual(['ai_hub_skill_package_upload', 'ai_hub_skill_package_approve']);
  });

  // BearerGuard-only routes must NOT have @RequirePermission (no guard code).
  it('listItems has no RequirePermission metadata (auth-only)', () => {
    expect(getPerm('listItems')).toBeUndefined();
  });

  // Workspace counters moved to GET /v1/asset-hub/stats — this controller no longer serves them.
  it('no longer registers a stats route', () => {
    expect((SkillPackageController.prototype as unknown as Record<string, unknown>).stats).toBeUndefined();
  });

  it('getItem has no RequirePermission metadata', () => {
    expect(getPerm('getItem')).toBeUndefined();
  });

  it('downloadZip accepts the download, upload or approve code', () => {
    expect(getPerm('downloadZip')).toEqual([
      'ai_hub_skill_package_download',
      'ai_hub_skill_package_upload',
      'ai_hub_skill_package_approve',
    ]);
  });

  it('previewZipFile has no RequirePermission metadata (auth-only, part of the detail page)', () => {
    expect(getPerm('previewZipFile')).toBeUndefined();
  });

  it('listReviews carries ai_hub_skill_package_approve', () => {
    expect(getPerm('listReviews')).toEqual(['ai_hub_skill_package_approve']);
  });

  it('listReviewSubmitters carries ai_hub_skill_package_approve', () => {
    expect(getPerm('listReviewSubmitters')).toEqual(['ai_hub_skill_package_approve']);
  });

  it('getDiff carries ai_hub_skill_package_upload or ai_hub_skill_package_approve', () => {
    expect(getPerm('getDiff')).toEqual(['ai_hub_skill_package_upload', 'ai_hub_skill_package_approve']);
  });

  it('editVersion carries ai_hub_skill_package_upload or ai_hub_skill_package_approve', () => {
    expect(getPerm('editVersion')).toEqual(['ai_hub_skill_package_upload', 'ai_hub_skill_package_approve']);
  });

  it('getVersion has no RequirePermission metadata (service-layer authz only)', () => {
    expect(getPerm('getVersion')).toBeUndefined();
  });

  it('myPermissions has no RequirePermission metadata', () => {
    expect(getPerm('myPermissions')).toBeUndefined();
  });

  // M6: verify no DataAccess metadata on any skill route.
  const allMethods = [
    'listItems',
    'getItem',
    'previewZipFile',
    'listReviews',
    'listReviewSubmitters',
    'getVersion',
    'getDiff',
    'myPermissions',
    'createItem',
    'createVersion',
    'editVersion',
    'approveVersion',
    'rejectVersion',
    'toggleStatus',
  ];

  it.each(allMethods)('%s has no DataAccess metadata (M6 — no owner-scope on skill routes)', (method) => {
    expect(getDataAccess(method)).toBeUndefined();
  });
});
