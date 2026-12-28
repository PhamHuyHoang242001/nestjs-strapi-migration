import { exportExcelToResponse } from '@common/utils';
import { MaToolBranchConfig } from '@modules/databases/ma-tool-branch-config.entity';
import { Users } from '@modules/databases/user.entity';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Response } from 'express';
import { DataSource } from 'typeorm';
import { MaToolListQueryDto } from '../common/ma-tool-list-query.dto';
import { listResponse, pageOf, parseIds, parseRequiredIds, sheetNameOf, sortOf } from '../common/ma-tool-query.helper';
import { DownloadBranchUserDto } from './ma-tool-branch.dto';

const SORT_MAP = { username: 'username', email: 'email', createdAt: 'created_at', updatedAt: 'updated_at' };

// Users whose primary (or cross) branch is a given branch
@Injectable()
export class MaToolBranchUserService {
  constructor(private readonly dataSource: DataSource) {}

  private usersOf(branchId: number, isPrimary: boolean) {
    return this.dataSource
      .createQueryBuilder(Users, 'u')
      .select(['u.id', 'u.username', 'u.email'])
      .where(
        `EXISTS (SELECT 1 FROM ma_tool_mapping_user_branches m WHERE m.user_id = u.id AND m.deleted_at IS NULL
          AND m.branch_id = :branchId AND COALESCE(m.is_primary, false) = :isPrimary)`,
        { branchId, isPrimary },
      );
  }

  async findUsers(branchId: number, isPrimary: boolean, query: MaToolListQueryDto) {
    const page = pageOf(query);
    const { column, dir } = sortOf(query, SORT_MAP, isPrimary ? 'updatedAt' : 'username');
    const [rows, total] = await this.usersOf(branchId, isPrimary)
      .orderBy(`u.${column}`, dir)
      .addOrderBy('u.id', 'ASC')
      .skip(page.offset)
      .take(page.limit)
      .getManyAndCount();
    return listResponse(rows.map(this.toRef), total, page);
  }

  async download(branchId: number, isPrimary: boolean, query: DownloadBranchUserDto, res: Response) {
    const branch = await this.dataSource
      .getRepository(MaToolBranchConfig)
      .findOne({ where: { id: branchId }, select: { id: true, branch_sbv_code: true } });
    if (!branch) throw new NotFoundException('Branch not found');

    const { column, dir } = sortOf(query, SORT_MAP, 'createdAt');
    // Always starts from the users of this branch, so no other user can be exported
    const qb = this.usersOf(branchId, isPrimary);
    if (query.download_type === 'multiple') {
      qb.andWhere('u.id = ANY(:ids)', { ids: parseRequiredIds(query.ids) });
    } else {
      const keyword = query.keyword?.trim();
      if (keyword) qb.andWhere('(u.email ILIKE :kw OR u.username ILIKE :kw)', { kw: `%${keyword}%` });
      const userIds = parseIds(query.userIds);
      if (userIds.length) {
        const inBranch = await this.usersOf(branchId, isPrimary)
          .andWhere('u.id = ANY(:userIds)', { userIds })
          .getCount();
        if (inBranch !== userIds.length) throw new BadRequestException('A user is not in this branch');
        qb.andWhere('u.id = ANY(:userIds)', { userIds });
      }
    }
    const users = await qb.orderBy(`u.${column}`, dir).addOrderBy('u.id', 'ASC').getMany();

    await exportExcelToResponse(res, {
      sheetName: sheetNameOf(`${branch.branch_sbv_code}_${isPrimary ? 'Primary' : 'Cross'}_User`),
      columns: [
        { header: 'ID', key: 'id', width: 10 },
        { header: 'USERNAME', key: 'username', width: 30 },
        { header: 'EMAIL', key: 'email', width: 40 },
      ],
      rows: users.map(this.toRef),
    });
  }

  private readonly toRef = (user: Users) => ({ id: user.id, username: user.username, email: user.email });
}
