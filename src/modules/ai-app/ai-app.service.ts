import { standardizePagination } from '@common/utils';
import { PortalListQueryDto } from '@modules/common-service/dto/portal-list-query.dto';
import { containsPattern, liveRow, orderBy, pageOf } from '@modules/common-service/helpers/portal-list.helper';
import { buildPortalContentFileUrl, PortalContentFileModel } from '@modules/upload/portal-content-file-link.helper';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SearchAiAppDto } from './dto/ai-app.dto';

const APP_SORT = { created_at: 'ai.created_at', name: 'ai.name', total_like: 'total_like' };
const CATEGORY_SORT = { createdAt: 'c.created_at', name: 'c.name' };

@Injectable()
export class AiAppService {
  constructor(private readonly dataSource: DataSource) {}

  /** Apps that have a category and a configured AI service, with the caller's own like and bookmark. */
  async findAll(query: SearchAiAppDto, userId: number) {
    const { page, limit, offset } = pageOf(query);
    const order = orderBy(query, APP_SORT, 'created_at');
    const params: unknown[] = [userId, containsPattern(query.keyword)];
    let filter = '';
    if (query.categoryId) filter += ` AND ai.ai_app_category_id = $${params.push(query.categoryId)}`;
    if (query.isSaveBookmark === '1') filter += ' AND mine.is_save_bookmark';

    const from = `
      FROM ai_apps ai
      JOIN ai_app_categories category ON category.id = ai.ai_app_category_id AND ${liveRow('category')}
      LEFT JOIN LATERAL (
        SELECT bool_or(u.is_like) AS is_like, bool_or(u.is_save_bookmark) AS is_save_bookmark
        FROM user_ai_apps u WHERE u.ai_app_id = ai.id AND u.user_id = $1 AND ${liveRow('u')}
      ) mine ON TRUE
      WHERE ${liveRow('ai')} AND ai.name ILIKE $2 ${filter}
        AND EXISTS (SELECT 1 FROM ai_app_apis api WHERE api.ai_app_id = ai.id AND ${liveRow('api')})`;

    const [rows, [{ count }]] = await Promise.all([
      this.dataSource.query(
        `SELECT ai.id, ai.id::text AS document_id, ai.name, ai.short_desc, ai.scope, ai.po, ai.bu, ai.impact,
                ai.image_url AS url, ai.email, ai.total_quantity_used, ai.pdf_url, mine.is_like, mine.is_save_bookmark,
                (SELECT COUNT(DISTINCT l.user_id)::int FROM user_ai_apps l
                 WHERE l.ai_app_id = ai.id AND l.is_like AND ${liveRow('l')}) AS total_like,
                ai.updated_at, ai.created_at
         ${from} ORDER BY ${order}, ai.id DESC LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      this.dataSource.query(`SELECT COUNT(*)::int AS count ${from}`, params),
    ]);

    const data = rows.map((row: any) => ({
      ...row,
      pdf_url: buildPortalContentFileUrl(row.id, PortalContentFileModel.AI_APP, row.pdf_url),
      // The old backend took this from group policies; every signed-in user may open an app now
      is_enable: true,
    }));
    return { data, meta: standardizePagination(count, data.length, limit, page) };
  }

  async findOne(id: number) {
    const [app] = await this.dataSource.query(
      `SELECT ai.id, ai.id::text AS "documentId", ai.name, ai.short_desc, ai.bu, ai.scope, ai.po, ai.impact,
              ai.total_quantity_used, ai.email, ai.ref_key, ai.created_at AS "createdAt", ai.updated_at AS "updatedAt",
              ai.image_url, ai.pdf_url
       FROM ai_apps ai WHERE ai.id = $1 AND ${liveRow('ai')}`,
      [id],
    );
    if (!app) throw new NotFoundException('AI app not found');
    return { data: { ...app, pdf_url: buildPortalContentFileUrl(app.id, PortalContentFileModel.AI_APP, app.pdf_url) } };
  }

  async findCategories(query: PortalListQueryDto) {
    const { page, limit, offset } = pageOf(query);
    const order = orderBy(query, CATEGORY_SORT, 'createdAt');
    const from = `FROM ai_app_categories c WHERE ${liveRow('c')} AND c.name ILIKE $1`;
    const params = [containsPattern(query.keyword)];
    const [data, [{ count }]] = await Promise.all([
      this.dataSource.query(
        `SELECT c.id, c.id::text AS document_id, c.name, c.created_at AS "createdAt", c.updated_at AS "updatedAt",
                c.image_url AS url, c.image_url AS image
         ${from} ORDER BY ${order}, c.id DESC LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      this.dataSource.query(`SELECT COUNT(*)::int AS count ${from}`, params),
    ]);
    return { data, meta: standardizePagination(count, data.length, limit, page) };
  }
}
