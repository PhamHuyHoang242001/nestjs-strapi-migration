import type { DataScope } from '@common/authorization/types/data-scope.types';
import { CreatorAccessGrantService } from '@modules/data-access/services/creator-access-grant.service';
import { MaToolS3 } from '@modules/databases/ma-tool-s3.entity';
import { MaToolTemplate } from '@modules/databases/ma-tool-template.entity';
import { MaToolWorkspaceHistory } from '@modules/databases/ma-tool-workspace-history.entity';
import {
  MaToolWorkspace,
  MaToolWorkspaceStatusEnum,
  MaToolWorkspaceStorageTypeEnum,
} from '@modules/databases/ma-tool-workspace.entity';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { CreateMaToolWorkspaceDto, UpdateMaToolWorkspaceDto } from './dto';
import { MaToolPeopleService } from './ma-tool-people.service';
import { parseIds } from './ma-tool-query.helper';
import { buildWorkspaceChangeLog, toWorkspaceSnapshot, WorkspaceSnapshot } from './ma-tool-workspace-format.helper';
import { WORKSPACE_TABLE } from './ma-tool-workspace.constants';
import { MaToolWorkspaceService } from './ma-tool-workspace.service';

@Injectable()
export class MaToolWorkspaceWriteService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly workspaces: MaToolWorkspaceService,
    private readonly people: MaToolPeopleService,
    private readonly creatorAccessGrant: CreatorAccessGrantService,
  ) {}

  async create(dto: CreateMaToolWorkspaceDto, userId: number) {
    const { workspace, granted } = await this.dataSource.transaction(async (manager) => {
      const name = await this.assertNameFree(manager, dto.name);
      const storageType = dto.storageType ?? MaToolWorkspaceStorageTypeEnum.SFTP;
      await this.assertStorage(manager, storageType, dto.s3Id);
      const saved = await manager.save(
        manager.create(MaToolWorkspace, {
          name,
          fullname: dto.fullname?.trim(),
          description: dto.description,
          image_url: dto.imageUrl,
          storage_type: storageType,
          s3_id: dto.s3Id,
          status: dto.status ?? MaToolWorkspaceStatusEnum.ACTIVE,
          is_deleted: false,
          created_by_user_id: userId,
          updated_by_user_id: userId,
        }),
      );
      await this.savePeople(manager, saved.id, dto);
      await this.saveHistory(manager, saved.id, userId, await this.loadSnapshot(manager, saved.id));
      const params = { tableName: WORKSPACE_TABLE, dataId: saved.id, userId };
      return { workspace: saved, granted: await this.creatorAccessGrant.grantCreatorAccess(manager, params) };
    });

    // After commit, so no request caches the state from before the grant
    if (granted) await this.creatorAccessGrant.invalidateUserCache(userId).catch(() => {});
    return {
      data: {
        id: workspace.id,
        name: workspace.name,
        fullname: workspace.fullname,
        description: workspace.description,
        image_url: workspace.image_url,
        workspace_status: workspace.status,
        storage_type: workspace.storage_type,
        is_deleted: false,
        createdAt: workspace.created_at,
        updatedAt: workspace.updated_at,
      },
    };
  }

  async update(id: number, dto: UpdateMaToolWorkspaceDto, userId: number, scope: DataScope | null) {
    await this.workspaces.assertAccessible(id, scope, 'admin');
    await this.dataSource.transaction(async (manager) => {
      // Two updates at once would otherwise log each other's values as their own
      const workspace = await manager.findOne(MaToolWorkspace, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!workspace) throw new NotFoundException('Workspace not found');
      const before = await this.loadSnapshot(manager, id);
      const columns: Partial<MaToolWorkspace> = { updated_by_user_id: userId };
      const fields: Array<keyof WorkspaceSnapshot> = [];
      const change = (field: keyof WorkspaceSnapshot, values: Partial<MaToolWorkspace> = {}) => {
        Object.assign(columns, values);
        fields.push(field);
      };

      if (dto.name?.trim()) change('name', { name: await this.assertNameFree(manager, dto.name, id) });
      if (dto.fullname?.trim()) change('fullname', { fullname: dto.fullname.trim() });
      if (dto.description !== undefined) change('description', { description: dto.description });
      if (dto.imageUrl?.trim()) change('image_url', { image_url: dto.imageUrl.trim() });
      if (dto.storageType || dto.s3Id !== undefined) {
        const s3Id = dto.s3Id === undefined ? workspace.s3_id : dto.s3Id;
        await this.assertStorage(manager, dto.storageType ?? workspace.storage_type, s3Id);
        if (dto.storageType) change('storage_type', { storage_type: dto.storageType });
        if (dto.s3Id !== undefined) change('s3', { s3_id: dto.s3Id });
      }
      if (dto.status) change('workspace_status', { status: dto.status });
      if (dto.adminIds) change('admin_workspaces');
      if (dto.allowedUserIds) change('allowed_users');
      if (dto.approverIds) change('approvers');

      await manager.update(MaToolWorkspace, id, columns);
      await this.savePeople(manager, id, dto);
      if (fields.length) {
        await this.saveHistory(manager, id, userId, await this.loadSnapshot(manager, id), before, fields);
      }
    });
    return { data: null };
  }

  async deleteOne(id: number, userId: number) {
    await this.workspaces.assertAccessible(id, null, 'admin');
    if (!(await this.softDeleteEmpty([id], userId)).length) {
      throw new BadRequestException('Workspace still has templates');
    }
    return { data: null };
  }

  // Missing workspaces and those that still have templates are counted as errors, the rest are deleted
  async deleteMany(ids: string, userId: number) {
    const requested = parseIds(ids);
    if (!requested.length) throw new BadRequestException('Invalid IDs');
    const deleted = await this.softDeleteEmpty(requested, userId);
    return { data: { success: deleted.length, error: requested.length - deleted.length } };
  }

  private async softDeleteEmpty(ids: number[], userId: number): Promise<number[]> {
    return this.dataSource.transaction(async (manager) => {
      const live = await manager.find(MaToolWorkspace, { where: { id: In(ids) }, lock: { mode: 'pessimistic_write' } });
      const inUse = await manager
        .createQueryBuilder(MaToolTemplate, 'template')
        .select('DISTINCT template.workspace_id', 'id')
        .where('template.workspace_id IN (:...ids)', { ids })
        .andWhere('template.is_deleted IS NOT TRUE')
        .getRawMany<{ id: number }>();
      const blocked = new Set(inUse.map((row) => Number(row.id)));
      const deletable = live.filter((item) => !item.is_deleted && !blocked.has(item.id)).map((item) => item.id);
      if (deletable.length) {
        // Both columns: some readers check is_deleted, others deleted_at
        const columns = { is_deleted: true, deleted_at: new Date(), updated_by_user_id: userId };
        await manager.update(MaToolWorkspace, { id: In(deletable) }, columns);
      }
      return deletable;
    });
  }

  private async assertNameFree(manager: EntityManager, rawName: string, exceptId = 0): Promise<string> {
    const name = rawName.trim();
    if (!name) throw new BadRequestException('Invalid name');
    const taken = await manager
      .createQueryBuilder(MaToolWorkspace, 'workspace')
      .where('LOWER(workspace.name) = LOWER(:name)', { name })
      .andWhere('workspace.id <> :exceptId', { exceptId })
      .andWhere('workspace.is_deleted IS NOT TRUE')
      .getExists();
    if (taken) throw new BadRequestException('Workspace name already exists');
    return name;
  }

  private async assertStorage(manager: EntityManager, storageType: MaToolWorkspaceStorageTypeEnum, s3Id?: number | null) {
    if (storageType === MaToolWorkspaceStorageTypeEnum.S3 && !s3Id) throw new BadRequestException('Invalid s3Id');
    if (s3Id && !(await manager.exists(MaToolS3, { where: { id: s3Id } }))) throw new BadRequestException('S3 not found');
  }

  private async savePeople(manager: EntityManager, id: number, dto: UpdateMaToolWorkspaceDto) {
    if (dto.adminIds) await this.people.replaceLinks(manager, 'workspace', 'admins', id, dto.adminIds);
    if (dto.allowedUserIds) await this.people.replaceLinks(manager, 'workspace', 'allowed_users', id, dto.allowedUserIds);
    if (dto.approverIds) await this.people.replaceLinks(manager, 'workspace', 'approvers', id, dto.approverIds);
  }

  private async loadSnapshot(manager: EntityManager, id: number): Promise<WorkspaceSnapshot> {
    const workspace = await manager
      .createQueryBuilder(MaToolWorkspace, 'workspace')
      .leftJoin('workspace.s3', 's3')
      .addSelect(['s3.id', 's3.bucket_name'])
      .where('workspace.id = :id', { id })
      .getOneOrFail();
    return toWorkspaceSnapshot(workspace, (await this.people.getPeople('workspace', [id], manager)).get(id));
  }

  private saveHistory(
    manager: EntityManager,
    workspaceId: number,
    userId: number,
    after: WorkspaceSnapshot,
    before?: WorkspaceSnapshot,
    fields?: Array<keyof WorkspaceSnapshot>,
  ) {
    return manager.save(
      manager.create(MaToolWorkspaceHistory, {
        workspace_id: workspaceId,
        change_log: buildWorkspaceChangeLog(after, before, fields),
        created_by_user_id: userId,
        updated_by_user_id: userId,
      }),
    );
  }
}
