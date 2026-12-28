import { exportExcelToResponse } from '@common/utils';
import { MaToolMappingUserBranchHistory } from '@modules/databases/ma-tool-mapping-user-branch-history.entity';
import { Users } from '@modules/databases/user.entity';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Response } from 'express';
import { DataSource, EntityManager } from 'typeorm';
import { loadUserRefs } from '../common/ma-tool-people.helper';
import { listResponse, pageOf, parseIds, parseRequiredIds, sortOf } from '../common/ma-tool-query.helper';
import { DownloadUserBranchDto, SearchUserBranchDto, SearchUserBranchHistoryDto } from './ma-tool-user-branch.dto';
import { groupBranches, UserBranchRow } from './user-branch-rules.helper';

const SORT_MAP = { username: 'u.username', email: 'u.email', updatedAt: 'mapping_updated_at' };
const HISTORY_SORT_MAP = { createdAt: 'created_at', updatedAt: 'updated_at' };
const OWN_MAPPING = 'FROM ma_tool_mapping_user_branches m WHERE m.user_id = u.id AND m.deleted_at IS NULL';

export function loadUserBranches(db: DataSource | EntityManager, userIds: number[]): Promise<UserBranchRow[]> {
  return db.query(
    `SELECT m.user_id, COALESCE(m.is_primary, false) AS is_primary, b.id, b.branch_sbv_code, b.branch_name
     FROM ma_tool_mapping_user_branches m
     JOIN ma_tool_branch_configs b ON b.id = m.branch_id AND b.deleted_at IS NULL
     WHERE m.user_id = ANY($1) AND m.deleted_at IS NULL
     ORDER BY m.id`,
    [userIds],
  );
}

@Injectable()
export class MaToolUserBranchService {
  constructor(private readonly dataSource: DataSource) {}

  async findAll(query: SearchUserBranchDto) {
    const page = pageOf(query);
    const qb = this.listQuery(query);
    const total = await qb.getCount();
    const users = await this.sorted(qb, query).offset(page.offset).limit(page.limit).getMany();
    const userIds = users.map((user) => user.id);
    const [branches, changes] = await Promise.all([
      loadUserBranches(this.dataSource, userIds),
      this.latestChanges(userIds),
    ]);
    const data = users.map((user) => {
      const own = groupBranches(branches, user.id);
      return {
        userId: user.id,
        username: user.username,
        email: user.email,
        ...own,
        crossBranchCount: own.crossBranches.length,
        updatedAt: changes.get(user.id)?.updated_at ?? null,
        updatedBy: changes.get(user.id)?.updatedBy ?? null,
      };
    });
    return listResponse(data, total, page);
  }

  async findByUser(userId: number) {
    const user = (await loadUserRefs(this.dataSource, [userId])).get(userId);
    if (!user) throw new NotFoundException('User not found');
    const branches = await loadUserBranches(this.dataSource, [userId]);
    return { userId, username: user.username, email: user.email, ...groupBranches(branches, userId) };
  }

  async download(query: DownloadUserBranchDto, res: Response) {
    const filters = query.download_type === 'multiple' ? { keyword: query.keyword } : query;
    const qb = this.listQuery(filters);
    if (query.download_type === 'multiple') qb.andWhere('u.id = ANY(:ids)', { ids: parseRequiredIds(query.ids) });
    const users = await this.sorted(qb, query).getMany();
    const branches = await loadUserBranches(
      this.dataSource,
      users.map((user) => user.id),
    );

    await exportExcelToResponse(res, {
      sheetName: 'List_User',
      columns: [
        { header: 'ID', key: 'id', width: 10 },
        { header: 'USERNAME', key: 'username', width: 30 },
        { header: 'EMAIL', key: 'email', width: 40 },
        { header: 'PRIMARY BRANCH', key: 'primary_branch', width: 40 },
        { header: 'CROSS BRANCH ACCESS', key: 'cross_branch_access' },
      ],
      rows: users.map((user) => {
        const { primaryBranch, crossBranches } = groupBranches(branches, user.id);
        return {
          id: user.id,
          username: user.username,
          email: user.email,
          primary_branch: primaryBranch ? `${primaryBranch.branchCode} - ${primaryBranch.branchName}` : '',
          cross_branch_access: crossBranches.length,
        };
      }),
    });
  }

  async findHistory(query: SearchUserBranchHistoryDto) {
    const page = pageOf(query);
    const { column, dir } = sortOf(query, HISTORY_SORT_MAP, 'createdAt');
    const qb = this.dataSource
      .getRepository(MaToolMappingUserBranchHistory)
      .createQueryBuilder('h')
      .select(['h.id', 'h.change_log', 'h.updated_by_user_id', 'h.created_at', 'h.updated_at'])
      .where('h.user_id = :userId', { userId: +query.userId });
    const updaterIds = parseIds(query.updatedByIds);
    if (updaterIds.length) qb.andWhere('h.updated_by_user_id = ANY(:updaterIds)', { updaterIds });
    const [rows, total] = await qb
      .orderBy(`h.${column}`, dir)
      .addOrderBy('h.id', 'DESC')
      .skip(page.offset)
      .take(page.limit)
      .getManyAndCount();

    const users = await loadUserRefs(
      this.dataSource,
      rows.map((row) => row.updated_by_user_id),
    );
    const data = rows.map((row) => {
      const updatedBy = users.get(row.updated_by_user_id) ?? null;
      const changeLog = row.change_log as { new_data?: { user?: { username?: string } } } | null;
      return {
        id: row.id,
        change_log: changeLog,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        updatedBy,
        username: changeLog?.new_data?.user?.username,
        mapping_history_created_by: updatedBy,
      };
    });
    return listResponse(data, total, page);
  }

  // Users that have at least one branch
  private listQuery(query: SearchUserBranchDto) {
    const qb = this.dataSource
      .createQueryBuilder(Users, 'u')
      .select(['u.id', 'u.username', 'u.email'])
      .where(`EXISTS (SELECT 1 ${OWN_MAPPING})`);
    const keyword = query.keyword?.trim();
    if (keyword) qb.andWhere('(u.username ILIKE :kw OR u.email ILIKE :kw)', { kw: `%${keyword}%` });
    const primaryIds = parseIds(query.primaryBranchIds);
    if (primaryIds.length) {
      qb.andWhere(`EXISTS (SELECT 1 ${OWN_MAPPING} AND m.is_primary AND m.branch_id = ANY(:primaryIds))`, {
        primaryIds,
      });
    }
    const crossIds = parseIds(query.crossBranchIds);
    if (crossIds.length) {
      qb.andWhere(`EXISTS (SELECT 1 ${OWN_MAPPING} AND m.is_primary IS NOT TRUE AND m.branch_id = ANY(:crossIds))`, {
        crossIds,
      });
    }
    const updaterIds = parseIds(query.updatedIds);
    if (updaterIds.length) {
      qb.andWhere(`EXISTS (SELECT 1 ${OWN_MAPPING} AND m.updated_by_user_id = ANY(:updaterIds))`, { updaterIds });
    }
    return qb;
  }

  private sorted(qb: ReturnType<MaToolUserBranchService['listQuery']>, query: SearchUserBranchDto) {
    const { column, dir } = sortOf(query, SORT_MAP, 'updatedAt');
    return qb
      .addSelect(`(SELECT MAX(m.updated_at) ${OWN_MAPPING})`, 'mapping_updated_at')
      .orderBy(column, dir)
      .addOrderBy('u.id', 'ASC');
  }

  private async latestChanges(userIds: number[]) {
    const rows: Array<{ user_id: number; updated_at: Date; updated_by_user_id: number }> = await this.dataSource.query(
      `SELECT DISTINCT ON (user_id) user_id, updated_at, updated_by_user_id
       FROM ma_tool_mapping_user_branches WHERE user_id = ANY($1) AND deleted_at IS NULL
       ORDER BY user_id, updated_at DESC, id DESC`,
      [userIds],
    );
    const users = await loadUserRefs(
      this.dataSource,
      rows.map((row) => row.updated_by_user_id),
    );
    return new Map(rows.map((row) => [row.user_id, { ...row, updatedBy: users.get(row.updated_by_user_id) ?? null }]));
  }
}
