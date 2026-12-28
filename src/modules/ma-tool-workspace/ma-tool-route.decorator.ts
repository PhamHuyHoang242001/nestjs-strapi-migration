import { RequireDataAccess } from '@common/authorization/decorators/require-data-access.decorator';
import { RequireOwnerScope } from '@common/authorization/decorators/require-owner-scope.decorator';
import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import type { DataScope } from '@common/authorization/types/data-scope.types';
import { RequestWithInfo } from '@common/types/request-with-info';
import { UserType } from '@modules/databases/user.entity';
import { applyDecorators } from '@nestjs/common';
import { WORKSPACE_TABLE } from './ma-tool-workspace.constants';

export interface MaToolViewer {
  userId: number;
  isSuperAdmin: boolean;
}

// Verb + the workspaces the caller can use that verb on (read them with `scopeOf`).
// Templates and documents have no access rules of their own, so their routes use the workspace scope too.
export const WorkspaceScoped = (verb: string) =>
  applyDecorators(RequirePermission(verb), RequireDataAccess(WORKSPACE_TABLE, verb));

// Same, for routes that change the one record named by `:id`
export const MaToolWrite = (verb: string, table: string) =>
  applyDecorators(WorkspaceScoped(verb), RequireOwnerScope({ table, scopeFromParam: 'id' }));

export const viewerOf = (req: RequestWithInfo): MaToolViewer => ({
  userId: Number(req.info?.user?.id),
  isSuperAdmin: req.info?.user?.type === UserType.SUPER_ADMIN,
});

// null = every record. An empty scope would hide everything if the interceptor ever did not run.
export const scopeOf = (req: RequestWithInfo): DataScope | null => {
  if (viewerOf(req).isSuperAdmin) return null;
  return req.info?.dataScope ?? { explicit: [], ownedRoots: null };
};
