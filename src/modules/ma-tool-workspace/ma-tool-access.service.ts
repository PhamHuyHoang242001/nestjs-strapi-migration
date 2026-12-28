import { OwnerScopeResolverService } from '@common/authorization/services/owner-scope-resolver.service';
import { PermissionCacheService } from '@common/authorization/services/permission-cache.service';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { MaToolViewer } from './ma-tool-route.decorator';
import { WORKSPACE_TABLE } from './ma-tool-workspace.constants';

// Record-level checks the guards cannot do: a parent named in the body, or a verb chosen by the request
@Injectable()
export class MaToolAccessService {
  constructor(
    private readonly permissionCache: PermissionCacheService,
    private readonly ownerScope: OwnerScopeResolverService,
  ) {}

  // Same outcome as the guards: a verb from a role needs an access rule or an owned workspace,
  // a verb that comes only from owning a workspace works inside that workspace.
  async canUse(verb: string, workspaceId: number, viewer: MaToolViewer): Promise<boolean> {
    if (viewer.isSuperAdmin) return true;
    const permissions = await this.permissionCache.getPermissions(viewer.userId);
    if (permissions.has(verb)) {
      const accessible = await this.permissionCache.getAccessibleRecords(viewer.userId, WORKSPACE_TABLE, verb);
      if (accessible.includes(workspaceId)) return true;
    } else if (!(await this.ownerScope.getUserImpliedVerbs(viewer.userId)).has(verb)) {
      return false;
    }
    return this.ownerScope.isInOwnedScope(viewer.userId, WORKSPACE_TABLE, workspaceId);
  }

  async assertCanUse(verb: string, workspaceId: number, viewer: MaToolViewer): Promise<void> {
    if (!(await this.canUse(verb, workspaceId, viewer))) throw new ForbiddenException('No permission on this workspace');
  }
}
