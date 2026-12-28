import { MigrationInterface, QueryRunner } from 'typeorm';

// Columns of the `media` entity that older databases do not have yet
const MEDIA_COLUMNS: Record<string, string> = {
  name: 'VARCHAR',
  alternative_text: 'TEXT',
  caption: 'TEXT',
  width: 'INT',
  height: 'INT',
  formats: 'JSONB',
  hash: 'VARCHAR',
  ext: 'VARCHAR',
  mime: 'VARCHAR',
  url: 'TEXT',
  preview_url: 'TEXT',
  provider: 'VARCHAR',
  provider_metadata: 'JSONB',
  folder_path: 'VARCHAR',
  created_by_id: 'INT',
  updated_by_id: 'INT',
  locale: 'VARCHAR',
  focal_point: 'JSONB',
};

export class ExtendPortalContentTables2612281540 implements MigrationInterface {
  name = 'ExtendPortalContentTables2612281540';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS winnovate_topics_groups (
      id SERIAL PRIMARY KEY,
      winnovate_topic_id INT NOT NULL,
      winnovate_group_id INT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at TIMESTAMP NULL,
      is_deleted BOOLEAN DEFAULT false)`);

    for (const [column, type] of Object.entries(MEDIA_COLUMNS)) {
      await queryRunner.query(`ALTER TABLE media ADD COLUMN IF NOT EXISTS "${column}" ${type}`);
    }
    // Sizes are kilobytes with two decimals
    await queryRunner.query('ALTER TABLE media ALTER COLUMN size TYPE NUMERIC');
    // The old `filename` column is not written any more, so it must accept empty values
    await queryRunner.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = current_schema() AND table_name = 'media' AND column_name = 'filename') THEN
        ALTER TABLE media ALTER COLUMN filename DROP NOT NULL;
      END IF;
    END $$`);
  }

  // The `media` changes stay: some databases had these columns before this migration, with data in them.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS winnovate_topics_groups');
  }
}
