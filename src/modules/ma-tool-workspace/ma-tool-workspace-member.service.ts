import type { DataScope } from '@common/authorization/types/data-scope.types';
import { applyDataScope } from '@modules/data-access/helpers/data-scope-applier';
import { MaToolWorkspaceAdmin } from '@modules/databases/ma-tool-workspace-admin.entity';
import { MaToolWorkspaceApprover } from '@modules/databases/ma-tool-workspace-approver.entity';
import { MaToolWorkspace } from '@modules/databases/ma-tool-workspace.entity';
import { Users } from '@modules/databases/user.entity';
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { MaToolPageQueryDto, SearchMaToolWorkspaceUserDto } from './dto';
import { MaToolPeopleService } from './ma-tool-people.service';
import { WORKSPACE_TABLE } from './ma-tool-workspace.constants';
import { MaToolWorkspaceService, WorkspaceAudience } from './ma-tool-workspace.service';

const MEMBER_SQL = `
  SELECT link.user_id FROM ma_tool_workspace_allowed_users link WHERE link.workspace_id = :memberOf
  UNION
  SELECT link.user_id FROM ma_tool_workspace_approvers link WHERE link.workspace_id = :memberOf`;

// Which users are named on workspaces. "Member" = allowed user or approver of the workspace.
@Injectable()
export class MaToolWorkspaceMemberService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly workspaces: MaToolWorkspaceService,
    private readonly people: MaToolPeopleService,
  ) {}

  findAdmins(query: MaToolPageQueryDto, scope: DataScope | null) {
    return this.people.listUsers(this.linkedUsers(MaToolWorkspaceAdmin, scope), query);
  }

  findApprovers(query: MaToolPageQueryDto, scope: DataScope | null) {
    return this.people.listUsers(this.linkedUsers(MaToolWorkspaceApprover, scope), query);
  }

  async findMembers(query: SearchMaToolWorkspaceUserDto, scope: DataScope | null, audience: WorkspaceAudience) {
    const workspaceId = +query.workspaceId;
    await this.workspaces.assertAccessible(workspaceId, scope, audience);
    const members = this.dataSource
      .createQueryBuilder(Users, 'member')
      .select('member.id')
      .where(`member.id IN (${MEMBER_SQL})`, { memberOf: workspaceId });
    return this.people.listUsers(members, query);
  }

  // People named on a template must be members of its workspace
  async areMembers(workspaceId: number, userIds: number[], manager: EntityManager = this.dataSource.manager) {
    const unique = [...new Set(userIds)];
    if (!unique.length) return true;
    const count = await manager
      .createQueryBuilder(Users, 'u')
      .where('u.id IN (:...unique)', { unique })
      .andWhere(`u.id IN (${MEMBER_SQL})`, { memberOf: workspaceId })
      .getCount();
    return count === unique.length;
  }

  private linkedUsers(entity: typeof MaToolWorkspaceAdmin | typeof MaToolWorkspaceApprover, scope: DataScope | null) {
    const qb = this.dataSource
      .createQueryBuilder(entity, 'link')
      .select('link.user_id')
      .innerJoin(MaToolWorkspace, 'workspace', 'workspace.id = link.workspace_id')
      .where('workspace.is_deleted IS NOT TRUE')
      .andWhere('workspace.deleted_at IS NULL');
    applyDataScope(qb, 'workspace', WORKSPACE_TABLE, scope);
    return qb;
  }
}
