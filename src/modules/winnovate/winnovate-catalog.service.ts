import { PortalSearchQueryDto } from '@modules/common-service/dto/portal-list-query.dto';
import {
  allRows,
  containsPattern,
  liveRow,
  orderBy,
  publishedRow,
} from '@modules/common-service/helpers/portal-list.helper';
import { Config } from '@modules/databases/config.entity';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SearchWinnovateGroupDto, SearchWinnovateTopicDto } from './dto/winnovate.dto';

// Name, colour and icon of the "all groups" entry
const ALL_GROUP_CONFIG_KEY = 'winnovate_all_group';

const sortOf = (alias: string) => ({ created_at: `${alias}.created_at`, name: `${alias}.name` });

// Categories, groups and topics that ideas are filed under
@Injectable()
export class WinnovateCatalogService {
  constructor(private readonly dataSource: DataSource) {}

  async findCategories(query: PortalSearchQueryDto) {
    const order = orderBy(query, sortOf('c'), 'created_at');
    const rows = await this.dataSource.query(
      // The old backend took is_enable from group policies; every signed-in user may open a category now
      `SELECT c.id, c.id::text AS document_id, c.name, c.image_url AS url, TRUE AS is_enable
       FROM winnovate_categories c WHERE ${publishedRow('c')} AND c.name ILIKE $1 ORDER BY ${order}, c.id DESC`,
      [containsPattern(query.keyword)],
    );
    return allRows(rows);
  }

  async findCategory(id: number) {
    return this.one(
      `SELECT c.id, c.id::text AS document_id, c.name, c.image_url AS url
       FROM winnovate_categories c WHERE ${publishedRow('c')} AND c.id = $1`,
      id,
    );
  }

  /** The first entry stands for all groups together. */
  async findGroups(query: SearchWinnovateGroupDto) {
    const order = orderBy(query, sortOf('g'), 'created_at');
    const [rows, config] = await Promise.all([
      this.dataSource.query(
        `SELECT g.id, g.id::text AS document_id, g.name, g.color, g.priority, g.icon_url AS url,
                (SELECT COUNT(*)::int FROM winnovate_ideas i
                 WHERE i.winnovate_group_id = g.id AND ${publishedRow('i')}) AS total_idea
         FROM winnovate_groups g
         JOIN winnovate_categories c ON c.id = g.category_id AND ${publishedRow('c')}
         WHERE c.id = $1 AND ${publishedRow('g')} AND g.name ILIKE $2
         ORDER BY g.priority ASC, ${order}, g.id DESC`,
        [query.categoryId, containsPattern(query.keyword)],
      ),
      this.dataSource.manager.findOne(Config, {
        where: { key: ALL_GROUP_CONFIG_KEY },
        select: { id: true, value: true },
      }),
    ]);
    const allGroups = {
      ...((config?.value as unknown as object) ?? {}),
      total_idea: rows.reduce((sum: number, row: { total_idea: number }) => sum + row.total_idea, 0),
    };
    return { ...allRows(rows), data: [allGroups, ...rows] };
  }

  /** Here the ideas are counted through the topics of the group. */
  async findGroup(id: number) {
    return this.one(
      `SELECT g.id, g.id::text AS document_id, g.name, g.color, g.icon_url AS url,
              (SELECT COUNT(DISTINCT i.id)::int
               FROM winnovate_topics_groups link
               JOIN winnovate_topics t ON t.id = link.winnovate_topic_id AND ${publishedRow('t')}
               JOIN winnovate_ideas i ON i.winnovate_topic_id = t.id AND ${publishedRow('i')}
               WHERE link.winnovate_group_id = g.id AND ${liveRow('link')}) AS total_idea
       FROM winnovate_groups g WHERE ${publishedRow('g')} AND g.id = $1`,
      id,
    );
  }

  /** `idea_pct` is the topic's share of all ideas in the category, or in the group when one is given. */
  async findTopics(query: SearchWinnovateTopicDto) {
    const order = orderBy(query, sortOf('t'), 'created_at');
    const params: unknown[] = [query.categoryId, containsPattern(query.keyword)];
    const inGroup = query.groupId ? ` AND g.id = $${params.push(query.groupId)}` : '';
    const rows = await this.dataSource.query(
      `WITH idea AS (
         SELECT i.id, i.winnovate_topic_id AS topic_id
         FROM winnovate_ideas i
         JOIN winnovate_groups g ON g.id = i.winnovate_group_id AND ${publishedRow('g')}${inGroup}
         WHERE i.winnovate_category_id = $1 AND ${publishedRow('i')}
       ), counted AS (SELECT topic_id, COUNT(*)::int AS total_idea FROM idea GROUP BY topic_id)
       SELECT t.id, t.id::text AS document_id, t.name, t.color, counted.total_idea,
              ROUND(counted.total_idea * 100.0 / NULLIF((SELECT COUNT(*) FROM idea), 0), 2) AS idea_pct
       FROM winnovate_topics t
       JOIN winnovate_categories c ON c.id = t.category_id AND ${publishedRow('c')}
       LEFT JOIN counted ON counted.topic_id = t.id
       WHERE c.id = $1 AND ${publishedRow('t')} AND t.name ILIKE $2 AND EXISTS (
         SELECT 1 FROM winnovate_topics_groups link
         JOIN winnovate_groups g ON g.id = link.winnovate_group_id AND ${publishedRow('g')}${inGroup}
         WHERE link.winnovate_topic_id = t.id AND ${liveRow('link')})
       ORDER BY ${order}, t.id DESC`,
      params,
    );
    return allRows(rows);
  }

  async findTopic(id: number) {
    return this.one(
      `SELECT t.id, t.id::text AS document_id, t.name, t.color
       FROM winnovate_topics t WHERE ${publishedRow('t')} AND t.id = $1`,
      id,
    );
  }

  private async one(sql: string, id: number) {
    const [data] = await this.dataSource.query(sql, [id]);
    if (!data) throw new NotFoundException('Item not found');
    return { data };
  }
}
