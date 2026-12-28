import { RequireDataAccess } from '@common/authorization/decorators/require-data-access.decorator';
import { RequireOwnerScope } from '@common/authorization/decorators/require-owner-scope.decorator';
import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { RequestWithInfo } from '@common/types/request-with-info';
import { UserType } from '@modules/databases/user.entity';
import { applyDecorators } from '@nestjs/common';
import { ReportViewer } from './bi-hub-descriptive-report.service';
import { REPORT_TABLE } from './descriptive-report.constants';

// Verb + the caller's record scope for that same verb (read it with `scopeOf`)
export const ReportScoped = (verb: string) =>
  applyDecorators(RequirePermission(verb), RequireDataAccess(REPORT_TABLE, verb));

// Same, for routes that change the one report named by `:id`
export const ReportWrite = (verb: string) =>
  applyDecorators(ReportScoped(verb), RequireOwnerScope({ table: REPORT_TABLE, scopeFromParam: 'id' }));

export const scopeOf = (req: RequestWithInfo) => req.info?.dataScope ?? null;

export const viewerOf = (req: RequestWithInfo): ReportViewer => ({
  userId: Number(req.info?.user?.id),
  isSuperAdmin: req.info?.user?.type === UserType.SUPER_ADMIN,
});
