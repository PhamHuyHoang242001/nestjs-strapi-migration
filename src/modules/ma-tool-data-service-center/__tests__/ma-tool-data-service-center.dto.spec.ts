import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { formatCenter } from '../data-service-center-query.helper';
import { CreateDataServiceCenterDto, UpdateDataServiceCenterDto } from '../ma-tool-data-service-center.dto';

const BODY = {
  moduleCode: 'ma_tool',
  moduleName: 'Báo cáo SBV',
  description: ' line 1\nline 2 ',
  moduleStatus: 'active',
  imageUrl: '/uploads/a.png',
  linkPortal: '/ma-tool',
  groupAdmins: [1],
  callToActionText: 'Khám phá ngay',
};
const errorsOf = (body: object) =>
  validateSync(plainToInstance(CreateDataServiceCenterDto, body)).map((error) => error.property);

describe('data service center form', () => {
  it('accepts a complete form and keeps line breaks in the description', () => {
    expect(errorsOf(BODY)).toEqual([]);
    expect(plainToInstance(CreateDataServiceCenterDto, BODY).description).toBe('line 1\nline 2');
  });

  it.each([
    ['moduleCode', 'a b'],
    ['moduleName', 'a/b'],
    ['imageUrl', 'https://evil.test/a.png'],
    ['linkPortal', '//evil.test'],
    ['linkCms', 'https://evil.test'],
    ['callToActionText', 'Go 1!'],
    ['moduleStatus', 'deleted'],
    ['groupAdmins', ['x']],
  ])('refuses a bad %s', (field, value) => {
    expect(errorsOf({ ...BODY, [field]: value })).toEqual([field]);
  });

  it('lets an update send one field and does not take a module code', () => {
    const body = plainToInstance(UpdateDataServiceCenterDto, { moduleCode: 'x', moduleName: 'New' });
    expect(validateSync(body, { whitelist: true })).toEqual([]);
    expect(body).toEqual({ moduleName: 'New' });
  });
});

it('hides the CMS link and authors from the portal', () => {
  const center = formatCenter({ id: 1, center_status: 'active', link_cms: '/cms', created_by_user_id: 3 } as any);
  expect(center.module_status).toBe('active');
  expect(JSON.stringify(center)).not.toContain('cms');
  expect(center).not.toHaveProperty('created_by_user_id');
});
