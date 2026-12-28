import { MigrationInterface, QueryRunner } from 'typeorm';

// Columns the Data Uploader document APIs need on tables that already exist.
const NEW_COLUMNS: Record<string, Record<string, string>> = {
  ma_tool_documents: {
    portal_file_url: 'VARCHAR(1000)',
    file_size: 'VARCHAR(50)',
    exploit_file_urls: 'JSONB',
    validate_mode: 'VARCHAR(50)',
    processor_mode: 'VARCHAR(50)',
    validation_status: 'VARCHAR(50)',
    convert_status: 'VARCHAR(50)',
    convert_time: 'INT',
    logs: 'JSONB',
    rows: 'JSONB',
    back_date_mode: 'BOOLEAN',
    back_date_type: 'VARCHAR(50)',
    back_date_file_id: 'INT',
    back_date_time: 'DATE',
    is_reuploaded: 'BOOLEAN DEFAULT false',
    s3_destination_path: 'VARCHAR(2000)',
    s3_portal_destination_path: 'VARCHAR(2000)',
    converted_s3_destination_path: 'VARCHAR(2000)',
    s3_upload_status: 'VARCHAR(50)',
    s3_upload_success: 'JSONB',
    s3_upload_failed: 'JSONB',
    sftp_upload_status: 'VARCHAR(50)',
    document_updated_by_id: 'INT',
    approved_by_id: 'INT',
    approved_at: 'TIMESTAMP',
    rejected_by_id: 'INT',
    rejected_at: 'TIMESTAMP',
    rejection_reason: 'VARCHAR(2000)',
  },
  ma_tool_validation_logs: {
    document_id: 'INT',
    sheet_name: 'VARCHAR',
    order: 'INT',
    total_row: 'INT',
    total_column: 'INT',
    logs: 'JSONB',
  },
};

export class ExtendMaToolDocumentTables2612281510 implements MigrationInterface {
  name = 'ExtendMaToolDocumentTables2612281510';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, columns] of Object.entries(NEW_COLUMNS)) {
      for (const [column, type] of Object.entries(columns)) {
        await queryRunner.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS "${column}" ${type}`);
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [table, columns] of Object.entries(NEW_COLUMNS)) {
      for (const column of Object.keys(columns)) {
        await queryRunner.query(`ALTER TABLE ${table} DROP COLUMN IF EXISTS "${column}"`);
      }
    }
  }
}
