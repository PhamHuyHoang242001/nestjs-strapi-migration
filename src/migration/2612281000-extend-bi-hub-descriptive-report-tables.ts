import { MigrationInterface, QueryRunner } from 'typeorm';

const AUTHORS = { created_by_user_id: 'INT', updated_by_user_id: 'INT' };

// Columns the descriptive report APIs need on tables that already exist.
const NEW_COLUMNS: Record<string, Record<string, string>> = {
  bi_hub_reports: AUTHORS,
  bi_hub_divisions: { ...AUTHORS, description: 'VARCHAR(1000)' },
  bi_hub_centers: { ...AUTHORS, description: 'VARCHAR(1000)', division_id: 'INT' },
  bi_hub_departments: { ...AUTHORS, description: 'VARCHAR(1000)', division_id: 'INT', center_id: 'INT' },
  bi_hub_tags: { user_id: 'INT' },
  bi_hub_favourites: { type: 'VARCHAR(50)' },
  bi_hub_report_files: { type: 'VARCHAR', lastest_version: 'BOOLEAN DEFAULT false' },
  bi_hub_report_configs: { user_id: 'INT', adhoc: 'JSONB', regular: 'JSONB' },
  bi_hub_history_reports: {
    ...AUTHORS,
    name: 'VARCHAR(1000)',
    code: 'VARCHAR',
    requester: 'VARCHAR',
    report_type: 'VARCHAR(50)',
    regular_type: 'VARCHAR(50)',
    frequency_order_date: 'VARCHAR(50)',
    progress_status: 'VARCHAR(50)',
    report_status: 'VARCHAR(50)',
    report_status_active: 'VARCHAR(50)',
    order_date: 'TIMESTAMP',
    sending_date: 'TIMESTAMP',
    due_date: 'TIMESTAMP',
    ending_date: 'TIMESTAMP',
    description: 'TEXT',
    txt_dim: 'TEXT',
    txt_fact: 'TEXT',
    bu_name: 'VARCHAR(1000)',
    is_sensitive: 'BOOLEAN',
    bicc_department_id: 'INT',
    bicc_department_name: 'VARCHAR',
    bicc_department_code: 'VARCHAR',
    division_id: 'INT',
    division_name: 'VARCHAR',
    center_id: 'INT',
    center_name: 'VARCHAR',
    department_id: 'INT',
    department_name: 'VARCHAR',
    version: 'INT',
    original_report_id: 'INT',
    average_ratings: 'DECIMAL',
    is_change_link: 'BOOLEAN',
    report_files_id: 'INT',
    report_files_name: 'VARCHAR(1000)',
    report_files_url: 'TEXT',
    report_files_type: 'VARCHAR',
    change_log: 'JSONB',
    labels: 'JSONB',
    pic: 'JSONB',
    admins: 'JSONB',
  },
};

// Ad-hoc reports have no sending date and regular reports have no order/due date.
const NOW_NULLABLE: Array<[string, string]> = [
  ['bi_hub_reports', 'order_date'],
  ['bi_hub_reports', 'sending_date'],
  ['bi_hub_reports', 'due_date'],
  ['bi_hub_report_configs', 'config_key'],
];

const LINK_TABLES = ['bi_hub_report_pics', 'bi_hub_report_supporters'];
const LOG_TABLE = 'bi_descriptive_logs';

const BASE_COLUMNS = `
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL,
  is_deleted BOOLEAN DEFAULT false`;

export class ExtendBiHubDescriptiveReportTables2612281000 implements MigrationInterface {
  name = 'ExtendBiHubDescriptiveReportTables2612281000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, columns] of Object.entries(NEW_COLUMNS)) {
      for (const [column, type] of Object.entries(columns)) {
        await queryRunner.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS "${column}" ${type}`);
      }
    }
    for (const [table, column] of NOW_NULLABLE) {
      await queryRunner.query(`ALTER TABLE ${table} ALTER COLUMN ${column} DROP NOT NULL`);
    }
    for (const table of LINK_TABLES) {
      await queryRunner.query(`CREATE TABLE IF NOT EXISTS ${table} (
        id SERIAL PRIMARY KEY, user_id INT NOT NULL, bi_hub_report_id INT NOT NULL, ${BASE_COLUMNS})`);
    }
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS ${LOG_TABLE} (
      id SERIAL PRIMARY KEY, ip_address VARCHAR, uri VARCHAR, client_email VARCHAR, action VARCHAR(50),
      old_data JSON, new_data JSON, log_status VARCHAR(50), "table" VARCHAR(50), client_type VARCHAR(50),
      error_message TEXT, ${BASE_COLUMNS})`);
  }

  // The dropped NOT NULLs stay dropped: rows created since may hold nulls.
  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [LOG_TABLE, ...LINK_TABLES]) await queryRunner.query(`DROP TABLE IF EXISTS ${table}`);
    for (const [table, columns] of Object.entries(NEW_COLUMNS)) {
      for (const column of Object.keys(columns)) {
        await queryRunner.query(`ALTER TABLE ${table} DROP COLUMN IF EXISTS "${column}"`);
      }
    }
  }
}
