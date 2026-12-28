import { MaToolWorkspace } from '@modules/databases/ma-tool-workspace.entity';
import { SelectQueryBuilder } from 'typeorm';
import { SearchMaToolWorkspaceDto } from './dto';
import { parseIds } from './ma-tool-query.helper';
import type { WorkspaceAudience } from './ma-tool-workspace.service';

export function applyWorkspaceFilters(
  qb: SelectQueryBuilder<MaToolWorkspace>,
  query: SearchMaToolWorkspaceDto,
  viewerId: number,
  audience: WorkspaceAudience,
) {
  const keyword = query.keyword?.trim();
  if (keyword) {
    const columns = ['name', 'fullname', ...(audience === 'admin' ? ['description'] : [])];
    const matches = columns.map((column) => `workspace.${column} ILIKE :keyword`).join(' OR ');
    qb.andWhere(`(${matches})`, { keyword: `%${keyword}%` });
  }
  if (audience === 'admin' && query.status) qb.andWhere('workspace.status = :status', { status: query.status });

  const updatedIds = parseIds(query.updatedIds);
  if (updatedIds.length) qb.andWhere('workspace.updated_by_user_id IN (:...updatedIds)', { updatedIds });
  const excludeIds = parseIds(query.excludeIds);
  if (excludeIds.length) qb.andWhere('workspace.id NOT IN (:...excludeIds)', { excludeIds });

  const linked = (table: string, param: string, userIds: number[]) => {
    if (!userIds.length) return;
    qb.andWhere(
      `EXISTS (SELECT 1 FROM ${table} link WHERE link.workspace_id = workspace.id AND link.user_id IN (:...${param}))`,
      { [param]: userIds },
    );
  };
  linked('ma_tool_workspace_admins', 'adminIds', parseIds(query.adminIds));
  linked('ma_tool_workspace_allowed_users', 'allowedUserIds', parseIds(query.allowedUserIds));
  linked('ma_tool_workspace_approvers', 'approverIds', parseIds(query.approverIds));
  if (query.isBookmark === 'true') linked('ma_tool_workspace_bookmarks', 'bookmarkedBy', [viewerId]);
}
