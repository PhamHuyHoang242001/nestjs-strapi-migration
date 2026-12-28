import { MigrationInterface, QueryRunner } from 'typeorm';

const AUTHORS = { created_by_user_id: 'INT', updated_by_user_id: 'INT' };

// Columns the MA Tool config APIs need on tables that already exist.
const NEW_COLUMNS: Record<string, Record<string, string>> = {
  ma_tool_s3: { description: 'VARCHAR', prefix: 'VARCHAR', role_arn: 'VARCHAR', ...AUTHORS },
  ma_tool_service_configs: {
    service_description: 'TEXT',
    service_token: 'TEXT',
    input_type: 'VARCHAR(20)',
    input_s3_id: 'INT',
    output_type: 'VARCHAR(20)',
    output_s3_id: 'INT',
    ...AUTHORS,
  },
  ma_tool_branch_configs: { data_service_center_id: 'INT' },
  ma_tool_mapping_user_branches: AUTHORS,
  ma_tool_mapping_user_branch_histories: { user_id: 'INT', change_log: 'JSONB', ...AUTHORS },
  ma_tool_cstb_rpt_properties: AUTHORS,
  ma_tool_rpt_histories: AUTHORS,
  ma_tool_report_adtl_configs: {
    rpt_code: 'VARCHAR',
    department: 'VARCHAR',
    approver_phone: 'VARCHAR',
    approver_id: 'VARCHAR',
    status: `VARCHAR(20) DEFAULT 'active'`,
  },
  ma_tool_data_service_centers: {
    data_type: 'VARCHAR(50)',
    call_to_action_text: 'VARCHAR',
    image_url: 'TEXT',
    link_portal: 'TEXT',
    link_cms: 'TEXT',
    ...AUTHORS,
  },
};

const LINK_TABLES: Record<string, string> = {
  ma_tool_cstb_rpt_property_groups: 'report_id',
  ma_tool_data_service_center_group_admins: 'center_id',
};

export class ExtendMaToolConfigTables2612281520 implements MigrationInterface {
  name = 'ExtendMaToolConfigTables2612281520';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, columns] of Object.entries(NEW_COLUMNS)) {
      for (const [column, type] of Object.entries(columns)) {
        await queryRunner.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS "${column}" ${type}`);
      }
    }
    // One history row now covers all branches of a user, so it no longer points at one mapping
    await queryRunner.query(`ALTER TABLE ma_tool_mapping_user_branch_histories ALTER COLUMN mapping_id DROP NOT NULL`);
    for (const [table, ownerColumn] of Object.entries(LINK_TABLES)) {
      await queryRunner.query(`CREATE TABLE IF NOT EXISTS ${table} (
        id SERIAL PRIMARY KEY, ${ownerColumn} INT NOT NULL, role_id INT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        deleted_at TIMESTAMP NULL,
        is_deleted BOOLEAN DEFAULT false)`);
    }
  }

  // The dropped NOT NULL stays dropped: rows created since may hold nulls.
  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of Object.keys(LINK_TABLES)) await queryRunner.query(`DROP TABLE IF EXISTS ${table}`);
    for (const [table, columns] of Object.entries(NEW_COLUMNS)) {
      for (const column of Object.keys(columns)) {
        await queryRunner.query(`ALTER TABLE ${table} DROP COLUMN IF EXISTS "${column}"`);
      }
    }
  }
}
