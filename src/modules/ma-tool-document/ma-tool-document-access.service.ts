import { OwnerScopeResolverService } from '@common/authorization/services/owner-scope-resolver.service';
import { PermissionCacheService } from '@common/authorization/services/permission-cache.service';
import type { DataScope } from '@common/authorization/types/data-scope.types';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { WORKSPACE_TABLE } from './ma-tool-document.constants';

export interface DocumentViewer {
  userId: number;
  email: string;
  username?: string;
  isSuperAdmin: boolean;
}

// Data-access rules can target a workspace but not a document, so every document right is a right on its workspace
@Injectable()
export class MaToolDocumentAccessService {
  constructor(
    private readonly permissionCache: PermissionCacheService,
    private readonly ownerScope: OwnerScopeResolverService,
  ) {}

  // Workspaces where the caller holds `verb`. For routes whose verb depends on the body; null = no limit.
  async resolveWorkspaceScope(viewer: DocumentViewer, verb: string): Promise<DataScope | null> {
    if (viewer.isSuperAdmin) return null;
    const hasVerb = await this.permissionCache.hasPermission(viewer.userId, verb);
    if (!hasVerb && !(await this.ownerScope.getUserImpliedVerbs(viewer.userId)).has(verb)) {
      throw new ForbiddenException(`Missing required permission: ${verb}`);
    }
    // Someone who has the verb only by owning a workspace must not use single-record grants
    const [explicit, rootIds] = await Promise.all([
      hasVerb ? this.permissionCache.getAccessibleRecords(viewer.userId, WORKSPACE_TABLE, verb) : [],
      this.ownerScope.getOwnedRoots(viewer.userId, WORKSPACE_TABLE),
    ]);
    return { explicit, ownedRoots: rootIds.length ? { rootTable: WORKSPACE_TABLE, rootIds } : null };
  }

  async canActInWorkspace(viewer: DocumentViewer, workspaceId: number, verb: string): Promise<boolean> {
    if (viewer.isSuperAdmin) return true;
    return this.ownerScope.canCreateUnderParent(viewer.userId, WORKSPACE_TABLE, workspaceId, verb);
  }
}
