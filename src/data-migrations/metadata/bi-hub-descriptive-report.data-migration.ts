import { assertTablesExist, copyTable, SourceConnection, TableCopy, withConnections } from '../strapi-table-copy.helper';

const DATES = ['created_at', 'updated_at'];
const REPORT_FIELDS = [
  'name',
  'code',
  'requester',
  'order_date',
  'sending_date',
  'due_date',
  'ending_date',
  'report_type',
  'regular_type',
  'frequency_order_date',
  'description',
  'bu_name',
  'original_report_id',
];

// `lnk` tables hold every relation in the old database, named <owner table>_<field>_lnk.
// Order matters: a table is copied after the tables it points to.
// BICC departments are copied by their own script and must exist first.
export const DESCRIPTIVE_COPIES: TableCopy[] = [
  {
    table: 'bi_hub_divisions',
    columns: ['id', 'name', 'description', 'is_deleted', ...DATES],
    select: `SELECT id, name, description, false AS is_deleted, created_at, updated_at FROM bi_hub_divisions`,
  },
  {
    table: 'bi_hub_centers',
    columns: ['id', 'name', 'description', 'division_id', 'is_deleted', ...DATES],
    select: `SELECT c.id, c.name, c.description, d.bi_hub_division_id AS division_id, false AS is_deleted,
                    c.created_at, c.updated_at
             FROM bi_hub_centers c
             LEFT JOIN bi_hub_centers_bi_hub_division_lnk d ON d.bi_hub_center_id = c.id`,
  },
  {
    table: 'bi_hub_departments',
    columns: ['id', 'name', 'description', 'division_id', 'center_id', 'is_deleted', ...DATES],
    select: `SELECT p.id, p.name, p.description, d.bi_hub_division_id AS division_id, c.bi_hub_center_id AS center_id,
                    false AS is_deleted, p.created_at, p.updated_at
             FROM bi_hub_departments p
             LEFT JOIN bi_hub_departments_bi_hub_division_lnk d ON d.bi_hub_department_id = p.id
             LEFT JOIN bi_hub_departments_bi_hub_center_lnk c ON c.bi_hub_department_id = p.id`,
  },
  {
    table: 'bi_hub_labels',
    columns: ['id', 'name', 'status', ...DATES],
    select: `SELECT id, name, label_status AS status, created_at, updated_at FROM bi_hub_labels`,
  },
  {
    table: 'bi_hub_reports',
    columns: [
      'id',
      ...REPORT_FIELDS,
      'txt_dim',
      'txt_fact',
      'progress_status',
      'report_status',
      'report_status_active',
      'is_sensitive',
      'is_origin',
      'is_change_link',
      'is_deleted',
      'version',
      'total_view',
      'average_ratings',
      'bicc_department_id',
      'division_id',
      'center_id',
      'department_id',
      ...DATES,
    ],
    select: `SELECT r.id, ${REPORT_FIELDS.filter((f) => f !== 'requester')
      .map((field) => `r.${field}`)
      .join(', ')}, COALESCE(r.requester, '') AS requester, r.txt_dim, r.txt_fact,
                    COALESCE(r.progress_status, 'inprogress') AS progress_status,
                    COALESCE(r.report_status, 'ongoing') AS report_status,
                    COALESCE(r.report_status_active, 'active') AS report_status_active,
                    COALESCE(r.is_sensitive, false) AS is_sensitive, r.is_origin,
                    COALESCE(r.is_change_link, false) AS is_change_link,
                    COALESCE(r.is_deleted, false) AS is_deleted, COALESCE(r.version, 0) AS version,
                    COALESCE(r.total_view, 0) AS total_view, COALESCE(r.average_ratings, 0) AS average_ratings,
                    b.bi_hub_bicc_department_id AS bicc_department_id, d.bi_hub_division_id AS division_id,
                    c.bi_hub_center_id AS center_id, p.bi_hub_department_id AS department_id,
                    r.created_at, r.updated_at
             FROM bi_hub_reports r
             LEFT JOIN bi_hub_reports_bicc_department_lnk b ON b.bi_hub_report_id = r.id
             LEFT JOIN bi_hub_reports_division_lnk d ON d.bi_hub_report_id = r.id
             LEFT JOIN bi_hub_reports_center_lnk c ON c.bi_hub_report_id = r.id
             LEFT JOIN bi_hub_reports_department_lnk p ON p.bi_hub_report_id = r.id`,
  },
  {
    table: 'bi_hub_report_files',
    columns: ['id', 'file_name', 'file_url', 'type', 'lastest_version', 'bi_hub_report_id', ...DATES],
    select: `SELECT f.id, f.name AS file_name, f.file_url, f.type, COALESCE(f.lastest_version, false) AS lastest_version,
                    r.bi_hub_report_id, f.created_at, f.updated_at
             FROM bi_hub_report_files f
             JOIN bi_hub_report_files_bi_hub_report_lnk r ON r.bi_hub_report_file_id = f.id`,
    where: 'EXISTS (SELECT 1 FROM bi_hub_reports r WHERE r.id = x.bi_hub_report_id)',
  },
  {
    table: 'bi_hub_history_reports',
    columns: [
      'id',
      ...REPORT_FIELDS,
      'txt_dim',
      'txt_fact',
      'progress_status',
      'report_status',
      'report_status_active',
      'is_sensitive',
      'is_change_link',
      'is_deleted',
      'version',
      'average_ratings',
      'bicc_department_id',
      'bicc_department_name',
      'bicc_department_code',
      'division_id',
      'division_name',
      'center_id',
      'center_name',
      'department_id',
      'department_name',
      'report_files_id',
      'report_files_name',
      'report_files_url',
      'report_files_type',
      'change_log',
      'labels',
      'report_id',
      ...DATES,
    ],
    select: `SELECT h.id, ${REPORT_FIELDS.map((field) => `h.${field}`).join(', ')},
                    h.dim AS txt_dim, h.fact AS txt_fact, h.progress_status, h.report_status, h.report_status_active,
                    h.is_sensitive, COALESCE(h.is_change_link, false) AS is_change_link,
                    COALESCE(h.is_deleted, false) AS is_deleted, h.version, h.average_ratings,
                    h.bicc_department_id, h.bicc_department_name, h.bicc_department_code, h.division_id, h.division_name,
                    h.center_id, h.center_name, h.department_id, h.department_name, h.report_files_id,
                    h.report_files_name, h.report_files_url, h.report_files_type, h.change_log,
                    (SELECT json_agg(json_build_object('id', l.id, 'name', l.name) ORDER BY l.id)
                     FROM bi_hub_history_reports_labels_lnk k JOIN bi_hub_labels l ON l.id = k.bi_hub_label_id
                     WHERE k.bi_hub_history_report_id = h.id) AS labels,
                    r.bi_hub_report_id AS report_id, h.created_at, h.updated_at
             FROM bi_hub_history_reports h
             JOIN bi_hub_history_reports_report_lnk r ON r.bi_hub_history_report_id = h.id`,
    where: 'EXISTS (SELECT 1 FROM bi_hub_reports r WHERE r.id = x.report_id)',
  },
  {
    table: 'bi_hub_tags',
    columns: ['id', 'name', 'type', 'tag_status', ...DATES],
    select: `SELECT id, name, type, tag_status, created_at, updated_at FROM bi_hub_tags`,
  },
  {
    table: 'bi_hub_favourites',
    columns: ['id', 'type', 'bi_hub_report_id', ...DATES],
    select: `SELECT f.id, f.type, r.bi_hub_report_id, f.created_at, f.updated_at
             FROM bi_hub_favourites f JOIN bi_hub_favourites_bi_hub_report_lnk r ON r.bi_hub_favourite_id = f.id`,
    where: 'EXISTS (SELECT 1 FROM bi_hub_reports r WHERE r.id = x.bi_hub_report_id)',
  },
  {
    table: 'bi_hub_ratings',
    columns: ['id', 'rate', 'type', 'rating_status', 'bi_hub_report_id', ...DATES],
    select: `SELECT t.id, t.rate, t.type, t.rating_status, r.bi_hub_report_id, t.created_at, t.updated_at
             FROM bi_hub_ratings t JOIN bi_hub_ratings_bi_hub_report_lnk r ON r.bi_hub_rating_id = t.id`,
    where: 'EXISTS (SELECT 1 FROM bi_hub_reports r WHERE r.id = x.bi_hub_report_id)',
  },
  {
    table: 'bi_hub_report_configs',
    columns: ['id', 'adhoc', 'regular', ...DATES],
    select: `SELECT id, adhoc, regular, created_at, updated_at FROM bi_hub_report_configs`,
  },
  {
    table: 'bi_descriptive_logs',
    columns: [
      'id',
      'ip_address',
      'uri',
      'client_email',
      'action',
      'old_data',
      'new_data',
      'log_status',
      'table',
      'client_type',
      'error_message',
      ...DATES,
    ],
    select: `SELECT id, ip_address, uri, client_email, action, old_data, new_data, log_status, "table", client_type,
                    error_message, created_at, updated_at FROM bi_descriptive_logs`,
  },
];

export const sourceTablesOf = (selects: string[]): string[] => [
  ...new Set(selects.flatMap((sql) => [...sql.matchAll(/\b(?:FROM|JOIN)\s+([a-z_]+)/g)].map((match) => match[1]))),
];

export class BiHubDescriptiveReportDataMigration {
  constructor(private readonly connection: SourceConnection) {}

  async run() {
    await withConnections(this.connection, async (source, destination) => {
      await assertTablesExist(source, sourceTablesOf(DESCRIPTIVE_COPIES.map((copy) => copy.select)));
      for (const copy of DESCRIPTIVE_COPIES) await copyTable(source, destination, copy);
    });
    console.log('[DescriptiveReportDataMigration] Completed.');
  }
}
