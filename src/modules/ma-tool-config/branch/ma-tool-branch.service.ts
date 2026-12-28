import { exportExcelToResponse } from '@common/utils';
import { MaToolBranchConfig } from '@modules/databases/ma-tool-branch-config.entity';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Response } from 'express';
import { DataSource, SelectQueryBuilder } from 'typeorm';
import { MaToolListQueryDto } from '../common/ma-tool-list-query.dto';
import { UserRef } from '../common/ma-tool-people.helper';
import { listResponse, pageOf, parseIds, parseRequiredIds, sortOf } from '../common/ma-tool-query.helper';
import { DownloadBranchDto, OwnBranchQueryDto, SearchBranchDto } from './ma-tool-branch.dto';

const SORT_MAP = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  branch_code: 'branch_code',
  branch_sbv_code: 'branch_sbv_code',
  branch_name: 'branch_name',
};

// Codes are swapped on purpose: the old API shows the SBV code as `branchCode`
@Injectable()
export class MaToolBranchService {
  constructor(private readonly dataSource: DataSource) {}

  private liveQuery() {
    return this.dataSource
      .getRepository(MaToolBranchConfig)
      .createQueryBuilder('b')
      .select(['b.id', 'b.branch_code', 'b.branch_sbv_code', 'b.branch_name', 'b.branch_status', 'b.updated_at'])
      .where('b.is_deleted IS NOT TRUE');
  }

  async findAll(query: SearchBranchDto) {
    const page = pageOf(query);
    const { column, dir } = sortOf(query, SORT_MAP, 'updatedAt');
    const [rows, total] = await this.filter(this.liveQuery(), query, parseIds(query.primaryIds))
      .orderBy(`b.${column}`, dir)
      .addOrderBy('b.id', 'DESC')
      .skip(page.offset)
      .take(page.limit)
      .getManyAndCount();
    const users = await this.primaryUsers(rows.map((row) => row.id));
    const data = rows.map((row) => ({
      id: row.id,
      branchCode: row.branch_sbv_code,
      branchName: row.branch_name,
      updatedAt: row.updated_at,
      status: row.branch_status,
      primaryUsers: users.get(row.id) ?? [],
    }));
    return listResponse(data, total, page);
  }

  async findOne(id: number) {
    const row = await this.liveQuery().andWhere('b.id = :id', { id }).getOne();
    if (!row) throw new NotFoundException('Branch not found');
    return {
      id: row.id,
      branchCode: row.branch_sbv_code,
      branchName: row.branch_name,
      branchStatus: row.branch_status,
    };
  }

  async findNames(query: MaToolListQueryDto) {
    const page = pageOf(query);
    const { column, dir } = sortOf(query, SORT_MAP, 'branch_sbv_code', 'ASC');
    const [rows, total] = await this.filter(this.liveQuery(), query, [])
      .orderBy(`b.${column}`, dir)
      .addOrderBy('b.id', 'DESC')
      .skip(page.offset)
      .take(page.limit)
      .getManyAndCount();
    const data = rows.map((row) => ({
      id: row.id,
      branchCode: row.branch_sbv_code,
      branchName: row.branch_name,
      branchSbvCode: row.branch_code,
    }));
    return listResponse(data, total, page);
  }

  async findOwn(userId: number, query: OwnBranchQueryDto) {
    const { dir } = sortOf(query, { branch_sbv_code: 'branch_sbv_code' }, 'branch_sbv_code', 'ASC');
    const rows = await this.liveQuery()
      .andWhere(
        `EXISTS (SELECT 1 FROM ma_tool_mapping_user_branches m WHERE m.branch_id = b.id AND m.deleted_at IS NULL
          AND m.is_primary IS NOT TRUE AND m.user_id = :userId)`,
        { userId },
      )
      .orderBy('b.branch_sbv_code', dir)
      .getMany();
    return rows.map(({ id, branch_sbv_code, branch_name, branch_code }) => ({
      id,
      branch_sbv_code,
      branch_name,
      branch_code,
    }));
  }

  async download(query: DownloadBranchDto, res: Response) {
    const { column, dir } = sortOf(query, SORT_MAP, 'createdAt');
    const qb = this.liveQuery();
    if (query.download_type === 'multiple') qb.andWhere('b.id = ANY(:ids)', { ids: parseRequiredIds(query.ids) });
    else this.filter(qb, query, parseIds(query.primaryUserIds));
    const branches = await qb.orderBy(`b.${column}`, dir).addOrderBy('b.id', 'DESC').getMany();
    const users = await this.primaryUsers(branches.map((branch) => branch.id));

    await exportExcelToResponse(res, {
      sheetName: 'All_Branches',
      columns: [
        { header: 'ID', key: 'id', width: 10 },
        { header: 'BRANCH CODE', key: 'branch_code' },
        { header: 'BRANCH NAME', key: 'branch_name', width: 40 },
        { header: 'TOTAL PRIMARY USER', key: 'total_primary_user' },
        { header: 'STATUS', key: 'status' },
      ],
      rows: branches.map((branch) => ({
        id: branch.id,
        branch_code: branch.branch_sbv_code,
        branch_name: branch.branch_name,
        total_primary_user: users.get(branch.id)?.length ?? 0,
        status: branch.branch_status,
      })),
    });
  }

  private filter(
    qb: SelectQueryBuilder<MaToolBranchConfig>,
    query: { keyword?: string; status?: string },
    primaryUserIds: number[],
  ) {
    const keyword = query.keyword?.trim();
    if (keyword) qb.andWhere('(b.branch_sbv_code ILIKE :kw OR b.branch_name ILIKE :kw)', { kw: `%${keyword}%` });
    if (query.status) qb.andWhere('b.branch_status = :status', { status: query.status });
    if (primaryUserIds.length) {
      qb.andWhere(
        `EXISTS (SELECT 1 FROM ma_tool_mapping_user_branches m WHERE m.branch_id = b.id AND m.deleted_at IS NULL
          AND m.is_primary AND m.user_id = ANY(:primaryUserIds))`,
        { primaryUserIds },
      );
    }
    return qb;
  }

  private async primaryUsers(branchIds: number[]): Promise<Map<number, UserRef[]>> {
    const users = new Map<number, UserRef[]>();
    if (!branchIds.length) return users;
    const rows: Array<UserRef & { branch_id: number }> = await this.dataSource.query(
      `SELECT m.branch_id, u.id, u.username, u.email
       FROM ma_tool_mapping_user_branches m JOIN users u ON u.id = m.user_id AND u.deleted_at IS NULL
       WHERE m.branch_id = ANY($1) AND m.is_primary AND m.deleted_at IS NULL
       ORDER BY u.id`,
      [branchIds],
    );
    for (const { branch_id, ...user } of rows) users.set(branch_id, [...(users.get(branch_id) ?? []), user]);
    return users;
  }
}
