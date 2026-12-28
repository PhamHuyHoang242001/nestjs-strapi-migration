import { PERMISSION_META_KEY } from '@common/authorization/constants/authorization.constant';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { BiccDepartmentConfigController } from '../bicc-department-config.controller';
import { CreateBiccDepartmentConfigDto } from '../dto';
import { OrganizationInfoController } from '../organization-info.controller';
import { departmentScopeOf } from '../organization-scope.helper';
import { OrganizationUnitControllers } from '../organization-unit.controller';

const codesOf = (controller: any, method: string) =>
  Reflect.getMetadata(PERMISSION_META_KEY, controller.prototype[method]);

describe('organization rules', () => {
  it.each([
    ['findAll', 'view'],
    ['findOne', 'view'],
    ['create', 'create'],
    ['update', 'edit'],
  ])('guards %s with the config permission "%s"', (method, action) => {
    for (const controller of [BiccDepartmentConfigController, ...OrganizationUnitControllers]) {
      expect(codesOf(controller, method)).toEqual([`bh_bicc_dept_config_${action}`]);
    }
  });

  it('guards every delete with the config delete permission', () => {
    const wanted = ['bh_bicc_dept_config_delete'];
    expect(codesOf(BiccDepartmentConfigController, 'deleteMany')).toEqual(wanted);
    expect(codesOf(OrganizationInfoController, 'deleteMany')).toEqual(wanted);
    for (const controller of OrganizationUnitControllers) expect(codesOf(controller, 'deleteOne')).toEqual(wanted);
  });

  it('closes the scope when it is missing and opens it only for a super admin', () => {
    const scope = { explicit: [1], ownedRoots: null };
    const of = (type: string, dataScope?: unknown) => departmentScopeOf({ info: { user: { type }, dataScope } } as any);
    expect(of('user')).toEqual({ explicit: [], ownedRoots: null });
    expect(of('user', scope)).toBe(scope);
    expect(of('super_admin', scope)).toBeNull();
  });

  it.each([
    [{ name: ' Finance ', code: ' FIN1 ' }, 0],
    [{ name: '  ', code: 'FIN1' }, 1],
    [{ name: 'x'.repeat(51), code: 'FIN1' }, 1],
    [{ name: 'Finance', code: 'FIN-1' }, 1],
    [{ name: 'Finance', code: 'ABCDEFGHIJK' }, 1],
    [{ name: 'Finance' }, 1],
  ])('checks name and code: %j', (body, errors) => {
    expect(validateSync(plainToInstance(CreateBiccDepartmentConfigDto, body))).toHaveLength(errors);
  });
});
