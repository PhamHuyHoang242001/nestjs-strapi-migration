import type { DataScope } from '@common/authorization/types/data-scope.types';
import { MaToolTemplateType } from '@common/enums/ma-tool.enums';
import { applyDataScope } from '@modules/data-access/helpers/data-scope-applier';
import { MaToolTemplate } from '@modules/databases/ma-tool-template.entity';
import { MaToolWorkspaceStatusEnum } from '@modules/databases/ma-tool-workspace.entity';
import { parseIds } from '@modules/ma-tool-workspace/ma-tool-query.helper';
import { WORKSPACE_TABLE } from '@modules/ma-tool-workspace/ma-tool-workspace.constants';
import { EntityManager, SelectQueryBuilder } from 'typeorm';
import { MaToolTemplateFilterDto } from './dto';

// Live Data Uploader templates of active workspaces inside the caller's scope (null = every workspace).
// Templates of a BI Payment program share the table but are not Data Uploader templates.
export function reachableTemplates(manager: EntityManager, scope: DataScope | null) {
  const qb = manager
    .createQueryBuilder(MaToolTemplate, 'template')
    .innerJoin('template.workspace', 'workspace')
    .where('template.is_deleted IS NOT TRUE')
    .andWhere('template.template_type = :templateType', { templateType: MaToolTemplateType.MA_TOOL })
    .andWhere('template.bi_payment_program_id IS NULL')
    .andWhere('workspace.is_deleted IS NOT TRUE')
    .andWhere('workspace.deleted_at IS NULL')
    .andWhere('workspace.status = :workspaceStatus', { workspaceStatus: MaToolWorkspaceStatusEnum.ACTIVE });
  applyDataScope(qb, 'workspace', WORKSPACE_TABLE, scope);
  return qb;
}

export function applyTemplateFilters(
  qb: SelectQueryBuilder<MaToolTemplate>,
  query: MaToolTemplateFilterDto,
  viewerId: number,
) {
  if (query.workspaceId) qb.andWhere('workspace.id = :workspaceId', { workspaceId: +query.workspaceId });
  const keyword = query.keyword?.trim();
  if (keyword) {
    qb.andWhere('(template.name ILIKE :keyword OR template.description ILIKE :keyword)', { keyword: `%${keyword}%` });
  }
  const createdByIds = parseIds(query.createdByIds);
  if (createdByIds.length) qb.andWhere('template.template_created_by_id IN (:...createdByIds)', { createdByIds });
  const updatedByIds = parseIds(query.updatedByIds);
  if (updatedByIds.length) qb.andWhere('template.template_updated_by_id IN (:...updatedByIds)', { updatedByIds });
  if (query.isBookmark === 'true') {
    qb.andWhere(
      `EXISTS (SELECT 1 FROM ma_tool_template_bookmarks mark
        WHERE mark.template_id = template.id AND mark.user_id = :markedBy AND mark.deleted_at IS NULL)`,
      { markedBy: viewerId },
    );
  }
}
