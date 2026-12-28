import 'reflect-metadata';
import { PermissionGuard } from '@common/authorization';
import { PERMISSION_META_KEY } from '@common/authorization/constants/authorization.constant';
import { IsSuperAdminGuard } from '@common/guards/is-super-admin.guard';
import { ModuleManagementController } from '@modules/module/module-management.controller';
import { PermissionController } from '@modules/permission/permission.controller';
import { PermissionMatrixController } from '../permission-matrix.controller';

const guards = (handler: object): unknown[] => Reflect.getMetadata('__guards__', handler) as unknown[];

// These endpoints decide who may do what, so being signed in is never enough to write to them.
describe('role permission and permission definition endpoints', () => {
  it.each([
    ['getMatrixForRole', 'perm_role_view'],
    ['getSummary', 'perm_role_view'],
    ['updateMatrixForRole', 'perm_role_update'],
  ] as const)('permission matrix %s needs %s', (method, code) => {
    const handler = PermissionMatrixController.prototype[method];
    expect(guards(handler)).toContain(PermissionGuard);
    expect(Reflect.getMetadata(PERMISSION_META_KEY, handler)).toEqual([code]);
  });

  it.each(['create', 'update', 'delete'] as const)('module and permission %s is for super admins only', (method) => {
    expect(guards(ModuleManagementController.prototype[method])).toContain(IsSuperAdminGuard);
    expect(guards(PermissionController.prototype[method])).toContain(IsSuperAdminGuard);
  });
});
