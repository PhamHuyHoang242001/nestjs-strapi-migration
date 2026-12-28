import type { DataScope } from '@common/authorization/types/data-scope.types';
import { BiHubReportFrequency, BiHubReportProgressStatus, BiHubReportRegularType } from '@common/enums';
import { BiHubDescriptiveReport } from '@modules/databases/bi-hub-descriptive-report.entity';
import { BiHubFavourite } from '@modules/databases/bi-hub-favourite.entity';
import { BiHubRating } from '@modules/databases/bi-hub-rating.entity';
import { BiHubReportConfig } from '@modules/databases/bi-hub-report-config.entity';
import { BiHubTag } from '@modules/databases/bi-hub-tag.entity';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BiHubDescriptiveReportService } from './bi-hub-descriptive-report.service';
import { MAX_TAGS_PER_TYPE } from './descriptive-report.constants';
import { CreateTagDto, SaveReportConfigDto } from './dto';

// Things each user keeps for themself: favourites, own rating, tags and list-column settings
@Injectable()
export class BiHubDescriptiveReportPersonalService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly readService: BiHubDescriptiveReportService,
  ) {}

  async toggleFavourite(reportId: number, userId: number, scope: DataScope | null) {
    const report = await this.getReport(reportId, scope);
    const { manager } = this.dataSource;
    const removed = await manager.delete(BiHubFavourite, { user_id: userId, bi_hub_report_id: reportId });
    if (!removed.affected) {
      await manager.insert(BiHubFavourite, { user_id: userId, bi_hub_report_id: reportId, type: report.report_type });
    }
    return { reportId, is_favourite: !removed.affected };
  }

  async rate(reportId: number, rate: number, userId: number, scope: DataScope | null) {
    const report = await this.getReport(reportId, scope);
    return this.dataSource.transaction(async (manager) => {
      const updated = await manager.update(BiHubRating, { user_id: userId, bi_hub_report_id: reportId }, { rate });
      if (!updated.affected) {
        await manager.insert(BiHubRating, {
          user_id: userId,
          bi_hub_report_id: reportId,
          type: report.report_type as any,
          rate,
        });
      }
      // Raw SQL on purpose: a rating must not move the report's `updated_at`
      const [rows] = await manager.query(
        `UPDATE bi_hub_reports SET average_ratings = (
           SELECT COALESCE(ROUND(AVG(rate), 2), 0) FROM bi_hub_ratings
           WHERE bi_hub_report_id = $1 AND deleted_at IS NULL
         ) WHERE id = $1 RETURNING average_ratings`,
        [reportId],
      );
      return { reportId, rate, average_ratings: Number(rows[0]?.average_ratings ?? 0) };
    });
  }

  async findFilterOptions(userId: number, type = 'adhoc') {
    const tags = await this.dataSource.manager.find(BiHubTag, {
      where: { user_id: userId, type: type as any },
      select: { id: true, name: true },
      order: { id: 'ASC' },
    });
    return {
      tags,
      regularType: Object.values(BiHubReportRegularType),
      frequencies: Object.values(BiHubReportFrequency),
      progressStatus: Object.values(BiHubReportProgressStatus),
    };
  }

  async createTag(dto: CreateTagDto, userId: number) {
    const { manager } = this.dataSource;
    const owned = await manager.count(BiHubTag, { where: { user_id: userId, type: dto.reportType as any } });
    if (owned >= MAX_TAGS_PER_TYPE) throw new BadRequestException(`At most ${MAX_TAGS_PER_TYPE} tags per report type`);
    const tag = await manager.save(
      manager.create(BiHubTag, { name: dto.tagName.trim(), type: dto.reportType as any, user_id: userId }),
    );
    return { id: tag.id, name: tag.name, type: tag.type };
  }

  async deleteTag(id: number, userId: number) {
    await this.getOwnTag(id, userId);
    await this.dataSource.transaction(async (manager) => {
      await manager.query('DELETE FROM bi_hub_reports_tags WHERE "biHubTagsId" = $1', [id]);
      await manager.delete(BiHubTag, id);
    });
    return null;
  }

  async setTagOnReport(id: number, reportId: number, userId: number, scope: DataScope | null, attached: boolean) {
    await this.getReport(reportId, scope);
    const tag = await this.getOwnTag(id, userId);
    const relation = this.dataSource.createQueryBuilder().relation(BiHubDescriptiveReport, 'tags').of(reportId);
    // Removing first makes adding the same tag twice harmless
    await relation.remove(id);
    if (attached) await relation.add(id);
    return { id: tag.id, name: tag.name };
  }

  async saveConfig(dto: SaveReportConfigDto, userId: number) {
    const { manager } = this.dataSource;
    const value = { [dto.type]: dto.value } as any;
    const updated = await manager.update(BiHubReportConfig, { user_id: userId }, value);
    if (!updated.affected) await manager.insert(BiHubReportConfig, { user_id: userId, ...value });
    return this.findConfig(userId);
  }

  findConfig(userId: number) {
    return this.dataSource.manager.findOne(BiHubReportConfig, {
      where: { user_id: userId },
      select: { id: true, adhoc: true, regular: true } as any,
    });
  }

  private async getReport(id: number, scope: DataScope | null): Promise<BiHubDescriptiveReport> {
    await this.readService.assertAccessible(id, scope);
    return this.dataSource.manager.findOneOrFail(BiHubDescriptiveReport, {
      where: { id },
      select: { id: true, report_type: true },
    });
  }

  // 404 for someone else's tag too, so ids of other users are not revealed
  private async getOwnTag(id: number, userId: number): Promise<BiHubTag> {
    const tag = await this.dataSource.manager.findOne(BiHubTag, { where: { id, user_id: userId } });
    if (!tag) throw new NotFoundException('Tag not found');
    return tag;
  }
}
