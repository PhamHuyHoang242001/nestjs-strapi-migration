import type { DataScope } from '@common/authorization/types/data-scope.types';
import { MaToolTemplateType } from '@common/enums/ma-tool.enums';
import { applyDataScope } from '@modules/data-access/helpers/data-scope-applier';
import { MaToolTemplate } from '@modules/databases/ma-tool-template.entity';
import { MaToolWorkspaceBookmark } from '@modules/databases/ma-tool-workspace-bookmark.entity';
import { MaToolWorkspaceHistory } from '@modules/databases/ma-tool-workspace-history.entity';
import { MaToolWorkspace, MaToolWorkspaceStatusEnum } from '@modules/databases/ma-tool-workspace.entity';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MaToolPageQueryDto, SearchMaToolWorkspaceDto, SearchMaToolWorkspaceHistoryDto } from './dto';
import { MaToolAccessService } from './ma-tool-access.service';
import { MaToolPeopleService } from './ma-tool-people.service';
import { pageOf, parseIds, resolvePage, resolveSort } from './ma-tool-query.helper';
import { MaToolViewer } from './ma-tool-route.decorator';
import { applyWorkspaceFilters } from './ma-tool-workspace-filter.helper';
import { formatWorkspace } from './ma-tool-workspace-format.helper';
import { HISTORY_SORT_MAP, WORKSPACE_SORT_MAP, WORKSPACE_TABLE, WORKSPACE_VERB } from './ma-tool-workspace.constants';

// 'admin' shows every status; 'user' shows active workspaces only
export type WorkspaceAudience = 'admin' | 'user';

const { ACTIVE } = MaToolWorkspaceStatusEnum;

@Injectable()
export class MaToolWorkspaceService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly people: MaToolPeopleService,
    private readonly access: MaToolAccessService,
  ) {}

  async findAll(query: SearchMaToolWorkspaceDto, scope: DataScope | null, viewerId: number, audience: WorkspaceAudience) {
    const paging = resolvePage(query);
    const { column, dir } = resolveSort(query, WORKSPACE_SORT_MAP, 'updatedAt');
    const qb = this.buildQuery(viewerId, audience);
    applyDataScope(qb, 'workspace', WORKSPACE_TABLE, scope);
    applyWorkspaceFilters(qb, query, viewerId, audience);
    const [workspaces, total] = await qb
      .orderBy(`workspace.${column}`, dir)
      .addOrderBy('workspace.id', column === 'id' ? dir : 'DESC')
      .skip(paging.offset)
      .take(paging.limit)
      .getManyAndCount();

    const ids = workspaces.map((workspace) => workspace.id);
    const [people, users, templates] = await Promise.all([
      this.people.getPeople('workspace', ids),
      this.people.getUsers(workspaces.flatMap((item) => [item.created_by_user_id, item.updated_by_user_id])),
      audience === 'admin' && ids.length
        ? this.templatesQuery()
            .leftJoin('template.exploit_workspaces', 'exploit')
            .addSelect(['exploit.id', 'exploit.name'])
            .andWhere('template.workspace_id IN (:...ids)', { ids })
            .getMany()
        : null,
    ]);
    const data = workspaces.map((workspace) =>
      formatWorkspace(workspace, {
        people: people.get(workspace.id),
        createdBy: users.get(workspace.created_by_user_id),
        updatedBy: users.get(workspace.updated_by_user_id),
        templates: templates?.filter((template) => template.workspace_id === workspace.id),
      }),
    );
    return pageOf(data, total, paging);
  }

  findBookmarked(query: MaToolPageQueryDto, scope: DataScope | null, viewerId: number) {
    const { page, limit, sortField, sortValue } = query;
    return this.findAll({ page, limit, sortField, sortValue, isBookmark: 'true' }, scope, viewerId, 'user');
  }

  async findOne(id: number, scope: DataScope | null, viewer: MaToolViewer, audience: WorkspaceAudience) {
    await this.assertAccessible(id, scope, audience);
    const workspace = await this.buildQuery(viewer.userId, audience).andWhere('workspace.id = :id', { id }).getOne();
    if (!workspace) throw new NotFoundException('Workspace not found');
    const [people, users] = await Promise.all([
      this.people.getPeople('workspace', [id]),
      this.people.getUsers([workspace.created_by_user_id, workspace.updated_by_user_id]),
    ]);
    const extras = {
      people: people.get(id),
      createdBy: users.get(workspace.created_by_user_id),
      updatedBy: users.get(workspace.updated_by_user_id),
    };
    if (audience === 'user') return { data: formatWorkspace(workspace, extras) };

    const [templates, sharingTemplates, isAllowUpdate] = await Promise.all([
      this.templatesQuery().andWhere('template.workspace_id = :id', { id }).getMany(),
      this.templatesQuery()
        .innerJoin('template.exploit_workspaces', 'exploit', 'exploit.id = :id', { id })
        .getMany(),
      this.access.canUse(WORKSPACE_VERB.EDIT, id, viewer),
    ]);
    return {
      data: {
        ...formatWorkspace(workspace, { ...extras, templates, sharingTemplates }),
        isAllowUpdate,
        isAllowDelete: viewer.isSuperAdmin,
      },
    };
  }

  async findHistory(query: SearchMaToolWorkspaceHistoryDto, scope: DataScope | null) {
    const workspaceId = +query.workSpaceId;
    await this.assertAccessible(workspaceId, scope, 'admin');
    const paging = resolvePage(query);
    const { column, dir } = resolveSort(query, HISTORY_SORT_MAP);
    const updatedByIds = parseIds(query.updatedByIds);
    const qb = this.dataSource
      .createQueryBuilder(MaToolWorkspaceHistory, 'history')
      .innerJoin('history.workspace', 'workspace')
      .addSelect(['workspace.id', 'workspace.name'])
      .where('history.workspace_id = :workspaceId', { workspaceId })
      .andWhere('history.is_deleted IS NOT TRUE');
    if (updatedByIds.length) qb.andWhere('history.updated_by_user_id IN (:...updatedByIds)', { updatedByIds });
    const [rows, total] = await qb
      .orderBy(`history.${column}`, dir)
      .addOrderBy('history.id', column === 'id' ? dir : 'DESC')
      .skip(paging.offset)
      .take(paging.limit)
      .getManyAndCount();
    const users = await this.people.getUsers(rows.map((row) => row.updated_by_user_id));
    const data = rows.map((row) => {
      const updatedBy = users.get(row.updated_by_user_id) ?? null;
      return {
        id: row.id,
        change_log: row.change_log,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        workspace: { id: row.workspace.id, name: row.workspace.name },
        updatedBy,
        workspace_history_created_by: updatedBy,
      };
    });
    return pageOf(data, total, paging);
  }

  // 404 = no such live workspace, 403 = it exists but is outside the caller's data scope
  async assertAccessible(id: number, scope: DataScope | null, audience: WorkspaceAudience): Promise<void> {
    const live = () => {
      const qb = this.dataSource
        .createQueryBuilder(MaToolWorkspace, 'workspace')
        .where('workspace.id = :id', { id })
        .andWhere('workspace.is_deleted IS NOT TRUE');
      return audience === 'user' ? qb.andWhere('workspace.status = :active', { active: ACTIVE }) : qb;
    };
    if (!(await live().getExists())) throw new NotFoundException('Workspace not found');
    if (scope === null) return;
    const scoped = live();
    applyDataScope(scoped, 'workspace', WORKSPACE_TABLE, scope);
    if (!(await scoped.getExists())) throw new ForbiddenException('No permission');
  }

  async addBookmark(workspaceId: number, scope: DataScope | null, userId: number) {
    await this.assertAccessible(workspaceId, scope, 'user');
    const repo = this.dataSource.getRepository(MaToolWorkspaceBookmark);
    const bookmark =
      (await repo.findOne({ where: { workspace_id: workspaceId, user_id: userId } })) ??
      (await repo.save(repo.create({ workspace_id: workspaceId, user_id: userId })));
    return { data: { id: bookmark.id, createdAt: bookmark.created_at, updatedAt: bookmark.updated_at } };
  }

  async removeBookmark(workspaceId: number, userId: number) {
    const { affected } = await this.dataSource
      .getRepository(MaToolWorkspaceBookmark)
      .delete({ workspace_id: workspaceId, user_id: userId });
    if (!affected) throw new NotFoundException('Bookmark not found');
    return { data: null };
  }

  private buildQuery(viewerId: number, audience: WorkspaceAudience) {
    const qb = this.dataSource
      .createQueryBuilder(MaToolWorkspace, 'workspace')
      .leftJoin('workspace.s3', 's3')
      .addSelect(['s3.id', 's3.bucket_name', 's3.aws_region', 's3.endpoint_url'])
      .leftJoin('workspace.workspace_bookmarks', 'bookmark', 'bookmark.user_id = :viewerId', { viewerId })
      .addSelect(['bookmark.id'])
      .where('workspace.is_deleted IS NOT TRUE');
    return audience === 'user' ? qb.andWhere('workspace.status = :active', { active: ACTIVE }) : qb;
  }

  // Data Uploader templates only: BI Payment ones belong to a program
  private templatesQuery() {
    return this.dataSource
      .createQueryBuilder(MaToolTemplate, 'template')
      .select(['template.id', 'template.name', 'template.workspace_id'])
      .where('template.is_deleted IS NOT TRUE')
      .andWhere('template.template_type = :type', { type: MaToolTemplateType.MA_TOOL })
      .andWhere('template.bi_payment_program_id IS NULL')
      .orderBy('template.id', 'ASC');
  }
}
