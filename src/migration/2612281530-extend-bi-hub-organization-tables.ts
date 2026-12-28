import { MigrationInterface, QueryRunner } from 'typeorm';

const UNIT_TABLES = ['bi_hub_divisions', 'bi_hub_centers', 'bi_hub_departments'];
const LABEL_USER_TABLE = 'bi_hub_label_users';

export class ExtendBiHubOrganizationTables2612281530 implements MigrationInterface {
  name = 'ExtendBiHubOrganizationTables2612281530';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of UNIT_TABLES) {
      await queryRunner.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'active'`);
    }
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS ${LABEL_USER_TABLE} (
      id SERIAL PRIMARY KEY, label_id INT NOT NULL, user_id INT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at TIMESTAMP NULL,
      is_deleted BOOLEAN DEFAULT false)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS ${LABEL_USER_TABLE}`);
    for (const table of UNIT_TABLES) await queryRunner.query(`ALTER TABLE ${table} DROP COLUMN IF EXISTS status`);
  }
}
