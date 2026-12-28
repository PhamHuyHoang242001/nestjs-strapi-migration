import { MA_REPORT_WHOLE_BANK_CODE } from '@configuration/env.config';
import { MaToolMappingUserBranchHistory } from '@modules/databases/ma-tool-mapping-user-branch-history.entity';
import { MaToolMappingUserBranch } from '@modules/databases/ma-tool-mapping-user-branch.entity';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import { loadUserRefs, UserRef } from '../common/ma-tool-people.helper';
import { parseRequiredIds } from '../common/ma-tool-query.helper';
import { loadUserBranches } from './ma-tool-user-branch.service';
import { AssignUserBranchDto, EditUserBranchDto } from './ma-tool-user-branch.dto';
import { BranchRef, changeLogOf, mayUseCrossBranches, snapshotOf } from './user-branch-rules.helper';

@Injectable()
export class MaToolUserBranchWriteService {
  constructor(private readonly dataSource: DataSource) {}

  assign({ userIds, ...branches }: AssignUserBranchDto, actorId: number) {
    return this.dataSource.transaction(async (manager) => {
      const users = await this.lockUsers(manager, userIds);
      if (users.length !== userIds.length) throw new BadRequestException('Unknown user id');
      await this.replace(manager, users, branches, actorId, 'assign');
      return { mappings: await this.findMappings(manager, userIds) };
    });
  }

  edit(userId: number, body: EditUserBranchDto, actorId: number) {
    return this.dataSource.transaction(async (manager) => {
      const users = await this.lockUsers(manager, [userId]);
      if (!users.length) throw new NotFoundException('User not found');
      const totalMappings = await this.replace(manager, users, body, actorId, 'edit');
      return {
        userId,
        primaryBranchId: body.primaryBranchId,
        crossBranchIds: body.crossBranchIds,
        totalMappings,
      };
    });
  }

  // `ids` are user ids: every branch of those users is removed
  async deleteMany(value: string, actorId: number) {
    const userIds = parseRequiredIds(value);
    return this.dataSource.transaction(async (manager) => {
      const rows: Array<{ user_id: number }> = await manager.query(
        `SELECT DISTINCT user_id FROM ma_tool_mapping_user_branches WHERE user_id = ANY($1) AND deleted_at IS NULL`,
        [userIds],
      );
      await this.removeAll(manager, userIds, actorId);
      return { success: rows.length, error: userIds.length - rows.length };
    });
  }

  // Swaps all branches of the given users for the new set and writes one history row per user
  private async replace(
    manager: EntityManager,
    users: UserRef[],
    { primaryBranchId, crossBranchIds }: EditUserBranchDto,
    actorId: number,
    mode: 'assign' | 'edit',
  ): Promise<number> {
    await this.assertBranches(manager, primaryBranchId, crossBranchIds);
    const userIds = users.map((user) => user.id);
    const before = await loadUserBranches(manager, userIds);
    // Editing keeps the person who first assigned the branches
    const [first]: Array<{ created_by_user_id: number }> =
      mode === 'edit'
        ? await manager.query(
            `SELECT created_by_user_id FROM ma_tool_mapping_user_branches
             WHERE user_id = ANY($1) AND deleted_at IS NULL ORDER BY id LIMIT 1`,
            [userIds],
          )
        : [];
    await this.removeAll(manager, userIds, actorId);

    const authors = { created_by_user_id: first?.created_by_user_id ?? actorId, updated_by_user_id: actorId };
    const rows = userIds.flatMap((user_id) => [
      { user_id, branch_id: primaryBranchId, is_primary: true, ...authors },
      ...crossBranchIds.map((branch_id) => ({ user_id, branch_id, is_primary: false, ...authors })),
    ]);
    await manager.save(MaToolMappingUserBranch, rows, { chunk: 500 });

    const after = await loadUserBranches(manager, userIds);
    await manager.insert(
      MaToolMappingUserBranchHistory,
      users.map((user) => ({
        user_id: user.id,
        change_log: changeLogOf(snapshotOf(user, before, mode), snapshotOf(user, after, mode)),
        created_by_user_id: actorId,
        updated_by_user_id: actorId,
      })),
    );
    return rows.length;
  }

  // Row lock, so two requests for the same user cannot both insert a set of branches
  private lockUsers(manager: EntityManager, userIds: number[]): Promise<UserRef[]> {
    return manager.query(
      `SELECT id, username, email FROM users WHERE id = ANY($1) AND deleted_at IS NULL ORDER BY id FOR UPDATE`,
      [userIds],
    );
  }

  private async removeAll(manager: EntityManager, userIds: number[], actorId: number) {
    await manager.update(
      MaToolMappingUserBranch,
      { user_id: In(userIds), deleted_at: IsNull() },
      { is_deleted: true, deleted_at: new Date(), updated_by_user_id: actorId },
    );
  }

  private async assertBranches(manager: EntityManager, primaryId: number, crossIds: number[]) {
    const wanted = [...new Set([primaryId, ...crossIds])];
    const branches: BranchRef[] = await manager.query(
      `SELECT id, branch_sbv_code, branch_name FROM ma_tool_branch_configs
       WHERE id = ANY($1) AND deleted_at IS NULL AND is_deleted IS NOT TRUE`,
      [wanted],
    );
    if (branches.length !== wanted.length) throw new BadRequestException('Unknown branch id');
    const primary = branches.find((branch) => branch.id === primaryId);
    if (!mayUseCrossBranches(primary, crossIds, MA_REPORT_WHOLE_BANK_CODE)) {
      throw new BadRequestException('Only the whole-bank branch can have other cross branches');
    }
  }

  private async findMappings(manager: EntityManager, userIds: number[]) {
    const rows = await manager
      .getRepository(MaToolMappingUserBranch)
      .createQueryBuilder('m')
      .innerJoin('m.branch', 'b')
      .select(['m.id', 'm.is_primary', 'm.user_id', 'm.created_by_user_id', 'm.updated_by_user_id'])
      .addSelect(['m.created_at', 'm.updated_at', 'b.id', 'b.branch_sbv_code', 'b.branch_name'])
      .where('m.user_id = ANY(:userIds)', { userIds })
      .orderBy('m.id', 'ASC')
      .getMany();
    const users = await loadUserRefs(
      manager,
      rows.flatMap((row) => [row.user_id, row.created_by_user_id, row.updated_by_user_id]),
    );
    return rows.map((row) => ({
      id: row.id,
      is_primary: row.is_primary,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      user: users.get(row.user_id) ?? null,
      branch: row.branch,
      createdBy: users.get(row.created_by_user_id) ?? null,
      updatedBy: users.get(row.updated_by_user_id) ?? null,
    }));
  }
}
