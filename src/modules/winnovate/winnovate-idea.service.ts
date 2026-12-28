import { standardizePagination } from '@common/utils';
import {
  allRows,
  containsPattern,
  liveRow,
  orderBy,
  pageOf,
  publishedRow,
} from '@modules/common-service/helpers/portal-list.helper';
import { WinnovateIdeaBookmark } from '@modules/databases/winnovate-idea-bookmark.entity';
import { buildPortalContentFileUrl, PortalContentFileModel } from '@modules/upload/portal-content-file-link.helper';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CategoryGroupDto, SearchWinnovateIdeaDto } from './dto/winnovate.dto';

const IDEA_SORT = { created_at: 'i.created_at', name: 'i.name', priority: 'i.priority', score: 'i.score' };
const IDEA_COLUMNS = `i.id, i.id::text AS document_id, i.name, i.email, i.score, i.target_customer,
  i.desc_target_customer, i.problem_statement, i.idea_owner, i.pdf_url, i.solution, i.priority,
  i.created_at, i.updated_at`;

@Injectable()
export class WinnovateIdeaService {
  constructor(private readonly dataSource: DataSource) {}

  /** Ideas whose category, group and topic are all published. */
  async findAll(query: SearchWinnovateIdeaDto, userId: number) {
    const { page, limit, offset } = pageOf(query);
    const order = orderBy(query, IDEA_SORT, 'created_at');
    const params: unknown[] = [query.categoryId, containsPattern(query.keyword), userId];
    let filter = '';
    if (query.groupId) filter += ` AND g.id = $${params.push(query.groupId)}`;
    if (query.topicId) filter += ` AND t.id = $${params.push(query.topicId)}`;
    if (query.isSaveBookmark === '1') filter += ' AND mine.is_save';

    const from = `
      FROM winnovate_ideas i
      JOIN winnovate_categories c ON c.id = i.winnovate_category_id AND ${publishedRow('c')}
      JOIN winnovate_groups g ON g.id = i.winnovate_group_id AND ${publishedRow('g')}
      JOIN winnovate_topics t ON t.id = i.winnovate_topic_id AND ${publishedRow('t')}
      LEFT JOIN LATERAL (
        SELECT bool_or(b.is_save) AS is_save FROM winnovate_idea_bookmarks b
        WHERE b.winnovate_idea_id = i.id AND b.user_id = $3 AND ${liveRow('b')}
      ) mine ON TRUE
      WHERE c.id = $1 AND ${publishedRow('i')} AND COALESCE(i.name, '') ILIKE $2 ${filter}`;
    const [rows, [{ count }]] = await Promise.all([
      this.dataSource.query(
        `SELECT ${IDEA_COLUMNS}, mine.is_save AS is_save_bookmark, t.name AS topic
         ${from} ORDER BY ${order}, i.priority ASC, i.score DESC, i.id DESC LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      this.dataSource.query(`SELECT COUNT(*)::int AS count ${from}`, params),
    ]);
    const data = rows.map((row: any) => this.withFileLink(row));
    return { data, meta: standardizePagination(count, data.length, limit, page) };
  }

  /** Groups of a category, for the filter box. */
  async findGroups(categoryId: number) {
    return allRows(
      await this.dataSource.query(
        `SELECT g.id, g.id::text AS document_id, g.name FROM winnovate_groups g
         JOIN winnovate_categories c ON c.id = g.category_id AND ${publishedRow('c')}
         WHERE c.id = $1 AND ${publishedRow('g')} ORDER BY g.id`,
        [categoryId],
      ),
    );
  }

  /** Topics of a category (and group), for the filter box. */
  async findTopics({ categoryId, groupId }: CategoryGroupDto) {
    return allRows(
      await this.dataSource.query(
        `SELECT t.id, t.id::text AS document_id, t.name FROM winnovate_topics t
         JOIN winnovate_categories c ON c.id = t.category_id AND ${publishedRow('c')}
         WHERE c.id = $1 AND ${publishedRow('t')} AND EXISTS (
           SELECT 1 FROM winnovate_topics_groups link
           JOIN winnovate_groups g ON g.id = link.winnovate_group_id AND ${publishedRow('g')}
           WHERE link.winnovate_topic_id = t.id AND ${liveRow('link')} AND ($2::int IS NULL OR g.id = $2))
         ORDER BY t.id`,
        [categoryId, groupId ?? null],
      ),
    );
  }

  async findOne(id: number) {
    const [row] = await this.dataSource.query(
      `SELECT ${IDEA_COLUMNS} FROM winnovate_ideas i WHERE i.id = $1 AND ${publishedRow('i')}`,
      [id],
    );
    if (!row) throw new NotFoundException('Idea not found');
    return { data: this.withFileLink(row) };
  }

  async bookmark(id: number, saved: boolean | undefined, userId: number) {
    await this.dataSource.transaction(async (manager) => {
      // Locking the idea makes a double click wait, so it cannot insert a second bookmark
      const [idea] = await manager.query(
        `SELECT i.id FROM winnovate_ideas i WHERE i.id = $1 AND ${publishedRow('i')} FOR UPDATE`,
        [id],
      );
      if (!idea) throw new NotFoundException('Idea not found');
      const own = { winnovate_idea_id: id, user_id: userId };
      await manager.delete(WinnovateIdeaBookmark, own);
      if (saved) await manager.insert(WinnovateIdeaBookmark, { ...own, is_save: true });
    });
    return { data: { isSuccess: 1 } };
  }

  private withFileLink(row: any) {
    return { ...row, pdf_url: buildPortalContentFileUrl(row.id, PortalContentFileModel.WINNOVATE_IDEA, row.pdf_url) };
  }
}
