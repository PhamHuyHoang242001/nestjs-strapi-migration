import { MaToolDataServiceCenterStatus } from '@common/enums/ma-tool.enums';
import { MaToolDataServiceCenterBookmark } from '@modules/databases/ma-tool-data-service-center-bookmark.entity';
import { MaToolDataServiceCenterUserUse } from '@modules/databases/ma-tool-data-service-center-user-use.entity';
import { MaToolDataServiceCenter } from '@modules/databases/ma-tool-data-service-center.entity';
import { MaToolListQueryDto } from '@modules/ma-tool-config/common/ma-tool-list-query.dto';
import { listResponse, pageOf, sortOf } from '@modules/ma-tool-config/common/ma-tool-query.helper';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { applyCenterFilters, CENTER_SORT_MAP, centerQuery, formatCenter } from './data-service-center-query.helper';
import { SearchDataServiceCenterDto } from './ma-tool-data-service-center.dto';

const OWN_USE = `FROM ma_tool_data_service_center_user_uses use
  WHERE use.center_id = c.id AND use.user_id = :userId AND use.deleted_at IS NULL`;

@Injectable()
export class MaToolDataServiceCenterService {
  constructor(private readonly dataSource: DataSource) {}

  private activeQuery() {
    return centerQuery(this.dataSource).andWhere('c.center_status = :active', {
      active: MaToolDataServiceCenterStatus.ACTIVE,
    });
  }

  async findAll(query: SearchDataServiceCenterDto, userId: number) {
    const page = pageOf(query);
    const { column, dir } = sortOf(query, CENTER_SORT_MAP, 'createdAt');
    const qb = applyCenterFilters(this.activeQuery(), query);
    if (query.dataType) qb.andWhere('c.data_type = :dataType', { dataType: query.dataType });
    if (query.isBookmark === 'true') {
      qb.andWhere(
        `EXISTS (SELECT 1 FROM ma_tool_data_service_center_bookmarks bm WHERE bm.center_id = c.id
          AND bm.user_id = :userId AND bm.deleted_at IS NULL AND bm.is_bookmarked IS NOT FALSE)`,
        { userId },
      );
    }
    const [rows, total] = await qb
      .orderBy(`c.${column}`, dir)
      .addOrderBy('c.id', 'DESC')
      .skip(page.offset)
      .take(page.limit)
      .getManyAndCount();
    return listResponse(await this.format(rows, userId), total, page);
  }

  async findRecentlyUsed(query: MaToolListQueryDto, userId: number) {
    const page = pageOf(query);
    const qb = this.activeQuery().andWhere(`EXISTS (SELECT 1 ${OWN_USE})`, { userId });
    const total = await qb.getCount();
    const rows = await qb
      .addSelect(`(SELECT MAX(use.updated_at) ${OWN_USE})`, 'last_used_at')
      .orderBy('last_used_at', 'DESC')
      .addOrderBy('c.id', 'DESC')
      .offset(page.offset)
      .limit(page.limit)
      .getMany();
    return listResponse(await this.format(rows, userId), total, page);
  }

  async findOne(id: number, userId: number) {
    return (await this.format([await this.getActive(id)], userId))[0];
  }

  findTypes(): Promise<Array<{ data_type: string }>> {
    return centerQuery(this.dataSource)
      .select('c.data_type', 'data_type')
      .andWhere('c.data_type IS NOT NULL')
      .groupBy('c.data_type')
      .orderBy('c.data_type', 'ASC')
      .getRawMany();
  }

  async bookmark(centerId: number, userId: number) {
    await this.getActive(centerId);
    const repo = this.dataSource.getRepository(MaToolDataServiceCenterBookmark);
    const existing = await repo.findOne({ where: { center_id: centerId, user_id: userId } });
    if (existing?.is_bookmarked === false) await repo.update(existing.id, { is_bookmarked: true });
    const row = existing ?? (await repo.save({ center_id: centerId, user_id: userId, is_bookmarked: true }));
    return { id: row.id, createdAt: row.created_at, updatedAt: row.updated_at };
  }

  async removeBookmark(centerId: number, userId: number) {
    await this.getActive(centerId);
    const { affected } = await this.dataSource
      .getRepository(MaToolDataServiceCenterBookmark)
      .delete({ center_id: centerId, user_id: userId });
    if (!affected) throw new NotFoundException('Bookmark not found');
  }

  // One row per user and center; opening the center again only moves it to the top of "recently used"
  async recordUse(centerId: number, userId: number) {
    await this.getActive(centerId);
    const repo = this.dataSource.getRepository(MaToolDataServiceCenterUserUse);
    const existing = await repo.findOne({ where: { center_id: centerId, user_id: userId } });
    const now = new Date();
    if (existing) {
      await repo.update(existing.id, {
        updated_at: now,
        usage_date: now,
        usage_count: () => 'COALESCE(usage_count, 0) + 1',
      });
    }
    const row =
      existing ?? (await repo.save({ center_id: centerId, user_id: userId, usage_date: now, usage_count: 1 }));
    return { id: row.id, createdAt: row.created_at, updatedAt: existing ? now : row.updated_at };
  }

  private async getActive(id: number) {
    const center = await this.activeQuery().andWhere('c.id = :id', { id }).getOne();
    if (!center) throw new NotFoundException('Data service center not found');
    return center;
  }

  // Adds the caller's bookmark flag and the number of people who opened the center
  private async format(rows: MaToolDataServiceCenter[], userId: number) {
    const stats: Array<{ id: number; is_bookmark: boolean; use_count: number }> = await this.dataSource.query(
      `SELECT c.id,
         EXISTS (SELECT 1 FROM ma_tool_data_service_center_bookmarks bm WHERE bm.center_id = c.id
           AND bm.user_id = $2 AND bm.deleted_at IS NULL AND bm.is_bookmarked IS NOT FALSE) AS is_bookmark,
         (SELECT COUNT(DISTINCT u.user_id)::int FROM ma_tool_data_service_center_user_uses u
           WHERE u.center_id = c.id AND u.deleted_at IS NULL) AS use_count
       FROM ma_tool_data_service_centers c WHERE c.id = ANY($1)`,
      [rows.map((row) => row.id), userId],
    );
    const statsById = new Map(stats.map((item) => [item.id, item]));
    return rows.map((row) => ({
      ...formatCenter(row),
      is_bookmark: statsById.get(row.id)?.is_bookmark ?? false,
      user_module_usage_count: statsById.get(row.id)?.use_count ?? 0,
    }));
  }
}
