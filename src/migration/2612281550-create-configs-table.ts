import { MigrationInterface, QueryRunner } from 'typeorm';

// The config APIs and the Winnovate group list read this table, but no migration created it.
export class CreateConfigsTable2612281550 implements MigrationInterface {
  name = 'CreateConfigsTable2612281550';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS configs (
      id SERIAL PRIMARY KEY, key VARCHAR NOT NULL UNIQUE, value JSONB NULL,
      created_by_user_id INT NULL, updated_by_user_id INT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at TIMESTAMP NULL,
      is_deleted BOOLEAN DEFAULT false)`);
  }

  // Kept on purpose: some databases had this table, with data, before the migration
  public async down(): Promise<void> {}
}
