import { RequestInfo } from '@common/types/request-with-info';
import { standardizePagination } from '@common/utils';
import { containsPattern, liveRow, orderBy, pageOf } from '@modules/common-service/helpers/portal-list.helper';
import { News } from '@modules/databases/news.entity';
import { CustomUploadService, UploadedDiskFile } from '@modules/upload/custom-upload.service';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CreateNewsDto, SearchNewsDto } from './dto/news.dto';
import { areNewsFilesAllowed, sanitizeNewsContent } from './news-content.helper';

const NEWS_SORT = {
  id: 'n.id',
  createdAt: 'n.created_at',
  updatedAt: 'n.updated_at',
  title: 'n.title',
  type: 'n.type',
};
const NEWS_COLUMNS = `n.id, n.title, n.description, n.content, n.type, n.files,
  (SELECT COUNT(DISTINCT v.user_id)::int FROM news_viewers v WHERE v.news_id = n.id AND ${liveRow('v')}) AS viewer_news_count,
  n.created_at AS "createdAt", n.updated_at AS "updatedAt"`;

@Injectable()
export class NewsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly uploads: CustomUploadService,
  ) {}

  async findAll(query: SearchNewsDto) {
    const { page, limit, offset } = pageOf(query);
    const order = orderBy(query, NEWS_SORT, 'createdAt');
    const from = `FROM news n WHERE ${liveRow('n')}
      AND (COALESCE(n.title, '') ILIKE $1 OR COALESCE(n.description, '') ILIKE $1)`;
    const params = [containsPattern(query.keyword)];
    const [data, [{ count }]] = await Promise.all([
      this.dataSource.query(
        `SELECT ${NEWS_COLUMNS} ${from} ORDER BY ${order}, n.id DESC LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      this.dataSource.query(`SELECT COUNT(*)::int AS count ${from}`, params),
    ]);
    return { data, meta: standardizePagination(count, data.length, limit, page) };
  }

  /** Reading a news item also marks it as seen by the caller, once. */
  async findOne(id: number, userId: number) {
    await this.dataSource.query(
      `INSERT INTO news_viewers (news_id, user_id)
       SELECT n.id, $2::int FROM news n WHERE n.id = $1 AND ${liveRow('n')}
         AND NOT EXISTS (SELECT 1 FROM news_viewers v WHERE v.news_id = n.id AND v.user_id = $2::int)`,
      [id, userId],
    );
    return { data: await this.getRow(id) };
  }

  async create(dto: CreateNewsDto, files: UploadedDiskFile[], info: RequestInfo) {
    try {
      if (!(await areNewsFilesAllowed(files))) throw new BadRequestException('FILE_NOT_ALLOWED');

      // Files are published last: if that fails, the news row is rolled back too
      const id = await this.dataSource.transaction(async (manager) => {
        const news = await manager.save(News, {
          title: dto.title,
          description: dto.description,
          type: dto.type,
          content: sanitizeNewsContent(dto.content),
          files: [],
        });
        if (files.length) {
          const media = await this.uploads.moveAndCreateMedia(files, info);
          const stored = media.map((file) => ({
            id: file.id,
            name: file.name,
            size: file.size,
            type: file.ext,
            url: file.url,
            fileUrl: file.url,
          }));
          await manager.update(News, news.id, { files: stored });
        }
        return news.id;
      });
      return { data: await this.getRow(id) };
    } finally {
      await this.uploads.cleanupTempFiles(files);
    }
  }

  async remove(id: number) {
    const removed = await this.dataSource
      .createQueryBuilder()
      .update(News)
      .set({ is_deleted: true })
      .where('id = :id AND is_deleted IS NOT TRUE', { id })
      .execute();
    if (!removed.affected) throw new NotFoundException('News not found');
    return { data: null };
  }

  private async getRow(id: number) {
    const [news] = await this.dataSource.query(
      `SELECT ${NEWS_COLUMNS} FROM news n WHERE n.id = $1 AND ${liveRow('n')}`,
      [id],
    );
    if (!news) throw new NotFoundException('News not found');
    return news;
  }
}
