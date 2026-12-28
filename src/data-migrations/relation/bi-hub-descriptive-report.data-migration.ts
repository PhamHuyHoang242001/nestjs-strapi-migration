import { DataSource } from 'typeorm';
import { sourceTablesOf } from '../metadata/bi-hub-descriptive-report.data-migration';
import {
  assertTablesExist,
  copyTable,
  forEachPage,
  SourceConnection,
  TableCopy,
  withConnections,
} from '../strapi-table-copy.helper';

const AUTHORED_TABLES = [
  'bi_hub_divisions',
  'bi_hub_centers',
  'bi_hub_departments',
  'bi_hub_labels',
  'bi_hub_reports',
  'bi_hub_history_reports',
];

const authorsOf = (table: string) => `
  SELECT t.id, creator.email AS created_by, updater.email AS updated_by
  FROM ${table} t
  LEFT JOIN admin_users creator ON creator.id = t.created_by_id
  LEFT JOIN admin_users updater ON updater.id = t.updated_by_id
  WHERE t.created_by_id IS NOT NULL OR t.updated_by_id IS NOT NULL`;

// Rows that belong to one portal user
const ownersOf = (table: string, column: string) => `
  SELECT t.id, u.email FROM ${table} t
  JOIN ${table}_user_lnk k ON k.${column} = t.id
  JOIN up_users u ON u.id = k.user_id`;
const OWNED: Array<[string, string]> = [
  ['bi_hub_tags', ownersOf('bi_hub_tags', 'bi_hub_tag_id')],
  ['bi_hub_favourites', ownersOf('bi_hub_favourites', 'bi_hub_favourite_id')],
  ['bi_hub_ratings', ownersOf('bi_hub_ratings', 'bi_hub_rating_id')],
  [
    'bi_hub_report_configs',
    `${ownersOf('bi_hub_report_configs', 'bi_hub_report_config_id')}
     UNION
     SELECT t.id, u.email FROM bi_hub_report_configs t
     JOIN bi_hub_report_configs_admin_user_lnk k ON k.bi_hub_report_config_id = t.id
     JOIN admin_users u ON u.id = k.user_id`,
  ],
];

// PIC and supporters point to `admins`, which points to the login row in `admin_users`
const peopleOf = (link: string, record: string) => `
  SELECT DISTINCT k.${record} AS record_id, u.email FROM ${link} k
  JOIN admins_admin_lnk a ON a.admin_id = k.admin_id
  JOIN admin_users u ON u.id = a.user_id`;
const REPORT_PEOPLE: Array<[string, string]> = [
  ['bi_hub_report_pics', peopleOf('bi_hub_reports_pic_lnk', 'bi_hub_report_id')],
  ['bi_hub_report_supporters', peopleOf('admins_bi_hub_reports_lnk', 'bi_hub_report_id')],
];
const HISTORY_PEOPLE: Array<[string, string]> = [
  ['pic', peopleOf('bi_hub_history_reports_pic_lnk', 'bi_hub_history_report_id')],
  ['admins', peopleOf('bi_hub_history_reports_admins_lnk', 'bi_hub_history_report_id')],
];

const REPORT_LINKS: TableCopy[] = [
  {
    table: 'bi_hub_reports_labels',
    columns: ['biHubReportsId', 'biHubLabelsId'],
    select: `SELECT bi_hub_report_id AS "biHubReportsId", bi_hub_label_id AS "biHubLabelsId"
             FROM bi_hub_labels_bi_hub_reports_lnk`,
    orderBy: '"biHubReportsId", "biHubLabelsId"',
    where: `EXISTS (SELECT 1 FROM bi_hub_reports r WHERE r.id = x."biHubReportsId")
            AND EXISTS (SELECT 1 FROM bi_hub_labels l WHERE l.id = x."biHubLabelsId")`,
    onConflict: 'skip',
  },
  {
    table: 'bi_hub_reports_tags',
    columns: ['biHubReportsId', 'biHubTagsId'],
    select: `SELECT bi_hub_report_id AS "biHubReportsId", bi_hub_tag_id AS "biHubTagsId"
             FROM bi_hub_tags_bi_hub_reports_lnk`,
    orderBy: '"biHubReportsId", "biHubTagsId"',
    where: `EXISTS (SELECT 1 FROM bi_hub_reports r WHERE r.id = x."biHubReportsId")
            AND EXISTS (SELECT 1 FROM bi_hub_tags t WHERE t.id = x."biHubTagsId")`,
    onConflict: 'skip',
  },
];

// Second step, after the metadata script and after users exist: people are matched by email.
// Emails without a user here are left empty and counted.
export class BiHubDescriptiveReportRelationDataMigration {
  private readonly unknownEmails = new Set<string>();

  constructor(private readonly connection: SourceConnection) {}

  async run() {
    await withConnections(this.connection, async (source, destination) => {
      const people = [...OWNED, ...REPORT_PEOPLE, ...HISTORY_PEOPLE].map(([, select]) => select);
      const selects = [...AUTHORED_TABLES.map(authorsOf), ...people, ...REPORT_LINKS.map((copy) => copy.select)];
      await assertTablesExist(source, sourceTablesOf(selects));

      for (const table of AUTHORED_TABLES) await this.setAuthors(source, destination, table);
      for (const [table, select] of OWNED) await this.setOwner(source, destination, table, select);
      for (const [table, select] of REPORT_PEOPLE) await this.linkReportPeople(source, destination, table, select);
      for (const [column, select] of HISTORY_PEOPLE) await this.setHistoryPeople(source, destination, column, select);
      for (const copy of REPORT_LINKS) await copyTable(source, destination, copy);
    });
    console.log(`[DescriptiveReportRelation] Completed. Emails without a user: ${this.unknownEmails.size}`);
  }

  private async setAuthors(source: DataSource, destination: DataSource, table: string) {
    await forEachPage<{ id: number; created_by: string; updated_by: string }>(
      source,
      authorsOf(table),
      'id',
      async (rows) => {
        const users = await this.findUsers(destination, rows.flatMap((row) => [row.created_by, row.updated_by]));
        await destination.query(
          `UPDATE ${table} t SET created_by_user_id = x.creator, updated_by_user_id = x.updater
           FROM json_to_recordset($1::json) AS x(id INT, creator INT, updater INT) WHERE t.id = x.id`,
          [
            JSON.stringify(
              rows.map((row) => ({ id: row.id, creator: users(row.created_by), updater: users(row.updated_by) })),
            ),
          ],
        );
      },
    );
  }

  private async setOwner(source: DataSource, destination: DataSource, table: string, select: string) {
    await forEachPage<{ id: number; email: string }>(source, select, 'id, email', async (rows) => {
      const users = await this.findUsers(destination, rows.map((row) => row.email));
      await destination.query(
        `UPDATE ${table} t SET user_id = x.user_id
         FROM json_to_recordset($1::json) AS x(id INT, user_id INT) WHERE t.id = x.id`,
        [JSON.stringify(rows.map((row) => ({ id: row.id, user_id: users(row.email) })))],
      );
    });
  }

  private async linkReportPeople(source: DataSource, destination: DataSource, table: string, select: string) {
    await forEachPage<{ record_id: number; email: string }>(source, select, 'record_id, email', async (rows) => {
      const users = await this.findUsers(destination, rows.map((row) => row.email));
      await destination.query(
        `INSERT INTO ${table} (user_id, bi_hub_report_id)
         SELECT DISTINCT x.user_id, x.report_id FROM json_to_recordset($1::json) AS x(user_id INT, report_id INT)
         WHERE x.user_id IS NOT NULL
           AND EXISTS (SELECT 1 FROM bi_hub_reports r WHERE r.id = x.report_id)
           AND NOT EXISTS (SELECT 1 FROM ${table} l WHERE l.user_id = x.user_id AND l.bi_hub_report_id = x.report_id)`,
        [JSON.stringify(rows.map((row) => ({ user_id: users(row.email), report_id: row.record_id })))],
      );
    });
  }

  // One source row per history row, so a page never splits the people of one entry
  private async setHistoryPeople(source: DataSource, destination: DataSource, column: string, select: string) {
    const grouped = `SELECT record_id, json_agg(email ORDER BY email) AS emails FROM (${select}) p GROUP BY record_id`;
    await forEachPage<{ record_id: number; emails: string[] }>(source, grouped, 'record_id', async (rows) => {
      const users = await this.findUsers(destination, rows.flatMap((row) => row.emails));
      const values = rows.map((row) => ({
        id: row.record_id,
        people: row.emails.map((email) => ({ id: users(email), email })).filter((person) => person.id),
      }));
      await destination.query(
        `UPDATE bi_hub_history_reports t SET "${column}" = x.people
         FROM json_to_recordset($1::json) AS x(id INT, people JSONB) WHERE t.id = x.id`,
        [JSON.stringify(values)],
      );
    });
  }

  private async findUsers(destination: DataSource, emails: Array<string | null>) {
    const wanted = [...new Set(emails.filter(Boolean).map((email) => email.toLowerCase()))];
    const rows: { id: number; email: string }[] = await destination.query(
      `SELECT id, LOWER(email) AS email FROM users WHERE LOWER(email) = ANY($1) AND deleted_at IS NULL`,
      [wanted],
    );
    const ids = new Map(rows.map((row) => [row.email, row.id]));
    wanted.filter((email) => !ids.has(email)).forEach((email) => this.unknownEmails.add(email));
    return (email: string | null): number | null => (email ? (ids.get(email.toLowerCase()) ?? null) : null);
  }
}
