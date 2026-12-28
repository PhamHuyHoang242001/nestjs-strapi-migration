import { MigrationInterface, QueryRunner } from 'typeorm';

// Columns the workspace and template APIs need on tables that already exist.
const NEW_COLUMNS: Record<string, Record<string, string>> = {
  ma_tool_sheet_templates: { name: 'VARCHAR' },
  ma_tool_sheet_columns: {
    name: 'VARCHAR',
    type: 'VARCHAR',
    order: 'INT',
    is_require: 'BOOLEAN',
    is_unique: 'BOOLEAN',
    is_composite_unique: 'BOOLEAN',
  },
  ma_tool_validation_configs: {
    name: 'VARCHAR',
    key: 'VARCHAR',
    short_desc: 'VARCHAR',
    default_value: 'VARCHAR',
    description: 'VARCHAR',
    input_type: 'VARCHAR',
    column_types: 'JSONB',
  },
  ma_tool_validation_rules: { rule_value: 'JSONB', sheet_column_id: 'INT', validation_rule_config_id: 'INT' },
  ma_tool_template_histories: {
    version: 'INT',
    change_log: 'JSONB',
    name: 'VARCHAR',
    description: 'TEXT',
    image_url: 'VARCHAR',
    upload_method: 'VARCHAR',
    upload_date_frequency: 'VARCHAR',
    exploit_frequency: 'VARCHAR',
    exploit_date: 'DATE',
    template_status: 'VARCHAR',
    request_active_at: 'DATE',
    approved_at: 'DATE',
    activated_at: 'DATE',
    inactivated_at: 'DATE',
    rejected_at: 'DATE',
    sending_date: 'DATE',
    ending_date: 'DATE',
    reason: 'TEXT',
    workspace: 'JSONB',
    exploit_workspaces: 'JSONB',
    owners: 'JSONB',
    uploaders: 'JSONB',
    approvers: 'JSONB',
    sheet_templates: 'JSONB',
    documents: 'JSONB',
    approved_by: 'JSONB',
    inactivated_by: 'JSONB',
    activated_by: 'JSONB',
    rejected_by: 'JSONB',
    ma_tool_template_history_created_by_id: 'INT',
    ma_tool_template_history_updated_by_id: 'INT',
  },
};

// People named on a workspace or template: link table -> column of the record it belongs to
const LINK_TABLES: Record<string, string> = {
  ma_tool_workspace_admins: 'workspace_id',
  ma_tool_workspace_allowed_users: 'workspace_id',
  ma_tool_workspace_approvers: 'workspace_id',
  ma_tool_template_owners: 'template_id',
  ma_tool_template_uploaders: 'template_id',
  ma_tool_template_approvers: 'template_id',
};

// Rule -> its column and its config. Names are the ones TypeORM derives from the entity.
const RULE_KEYS = {
  FK_1c81e2d5e6f2caee8831ab4d227: ['sheet_column_id', 'ma_tool_sheet_columns'],
  FK_77e2ea5923094b2f360f4f4a573: ['validation_rule_config_id', 'ma_tool_validation_configs'],
};

export class ExtendMaToolWorkspaceAndTemplateTables2612281500 implements MigrationInterface {
  name = 'ExtendMaToolWorkspaceAndTemplateTables2612281500';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, columns] of Object.entries(NEW_COLUMNS)) {
      for (const [column, type] of Object.entries(columns)) {
        await queryRunner.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS "${column}" ${type}`);
      }
    }
    for (const [name, [column, target]] of Object.entries(RULE_KEYS)) {
      await queryRunner.query(`ALTER TABLE ma_tool_validation_rules DROP CONSTRAINT IF EXISTS "${name}"`);
      await queryRunner.query(
        `ALTER TABLE ma_tool_validation_rules ADD CONSTRAINT "${name}" FOREIGN KEY (${column}) REFERENCES ${target}(id)`,
      );
    }
    for (const [table, parentColumn] of Object.entries(LINK_TABLES)) {
      await queryRunner.query(`CREATE TABLE IF NOT EXISTS ${table} (
        id SERIAL PRIMARY KEY,
        user_id INT NOT NULL,
        ${parentColumn} INT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        deleted_at TIMESTAMP NULL,
        is_deleted BOOLEAN DEFAULT false)`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of Object.keys(LINK_TABLES)) await queryRunner.query(`DROP TABLE IF EXISTS ${table}`);
    for (const [table, columns] of Object.entries(NEW_COLUMNS)) {
      for (const column of Object.keys(columns)) {
        await queryRunner.query(`ALTER TABLE ${table} DROP COLUMN IF EXISTS "${column}"`);
      }
    }
  }
}
