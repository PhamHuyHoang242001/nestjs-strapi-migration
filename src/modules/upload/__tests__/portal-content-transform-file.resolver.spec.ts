import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PortalContentTransformFileResolver } from '../portal-content-transform-file.resolver';

describe('PortalContentTransformFileResolver', () => {
  const query = jest.fn();
  const hasPermission = jest.fn();
  const resolver = new PortalContentTransformFileResolver({ query } as any, { hasPermission } as any);
  const request = (user?: object) => ({ id: 1, model: 'ai_app', info: { user } }) as any;

  it('handles only portal content models', () => {
    expect(['ai_app', 'ai_usecase', 'winnovate_idea'].every((model) => resolver.supports(model as any))).toBe(true);
    expect(['bi_diagnostic_report', 'toString'].some((model) => resolver.supports(model as any))).toBe(false);
  });

  it('needs a user with the portal permission, or a super admin', async () => {
    hasPermission.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await expect(resolver.authorize(request())).rejects.toThrow(ForbiddenException);
    await expect(resolver.authorize(request({ id: 5 }))).rejects.toThrow(ForbiddenException);
    await resolver.authorize(request({ id: 5 }));
    await resolver.authorize(request({ id: 6, type: 'super_admin' }));
    expect(hasPermission).toHaveBeenCalledTimes(2);
  });

  it('gives the stored file, and 404 when there is none', async () => {
    query.mockResolvedValueOnce([{ pdf_url: ' /uploads/a.pdf ' }]).mockResolvedValueOnce([{ pdf_url: null }]);
    expect(await resolver.transform(request())).toEqual({ url: '/uploads/a.pdf', type: 'application/pdf' });
    await expect(resolver.transform(request())).rejects.toThrow(NotFoundException);
  });
});
