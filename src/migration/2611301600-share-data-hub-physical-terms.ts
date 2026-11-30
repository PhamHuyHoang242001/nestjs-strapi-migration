import { MigrationInterface, QueryRunner } from 'typeorm';

const TERMS = 'data_hub_physical_terms';
const LINKS = 'data_hub_data_service_version_physical_terms';

// A physical term belongs to its source table only and is shared by every service whose active version links it,
// so the owning-service column goes. Terms are never deleted from a service form any more; the dictionary
// switches them active / inactive instead (inactive terms cannot be put on a service).
export class ShareDataHubPhysicalTerms2611301600 implements MigrationInterface {
  name = 'ShareDataHubPhysicalTerms2611301600';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Every live term must keep a service through a version link before the column goes.
    const orphans = (await queryRunner.query(
      `SELECT p.id FROM ${TERMS} p
       WHERE p.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM ${LINKS} l WHERE l.physical_term_id = p.id)`,
    )) as Array<{ id: number }>;
    if (orphans.length > 0) {
      throw new Error(`Physical terms with no version link: ${orphans.map((o) => o.id).join(', ')}`);
    }
    await queryRunner.query(`ALTER TABLE ${TERMS} DROP COLUMN data_service_id`);
    await queryRunner.query(`ALTER TABLE ${TERMS} ADD COLUMN status VARCHAR(50) NOT NULL DEFAULT 'active'`);
    await queryRunner.query(
      `ALTER TABLE ${TERMS} ADD CONSTRAINT ck_${TERMS}_status CHECK (status IN ('active', 'inactive'))`,
    );
  }

  // A shared term goes back to the first service (lowest version id) that linked it.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE ${TERMS} DROP CONSTRAINT IF EXISTS ck_${TERMS}_status`);
    await queryRunner.query(`ALTER TABLE ${TERMS} DROP COLUMN status`);
    await queryRunner.query(`ALTER TABLE ${TERMS} ADD COLUMN data_service_id INT`);
    await queryRunner.query(
      `UPDATE ${TERMS} p SET data_service_id = f.data_service_id
       FROM (SELECT DISTINCT ON (l.physical_term_id) l.physical_term_id, v.data_service_id
             FROM ${LINKS} l JOIN data_hub_data_service_versions v ON v.id = l.data_service_version_id
             ORDER BY l.physical_term_id, v.id) f
       WHERE f.physical_term_id = p.id`,
    );
    await queryRunner.query(`ALTER TABLE ${TERMS} ALTER COLUMN data_service_id SET NOT NULL`);
    await queryRunner.query(
      `ALTER TABLE ${TERMS} ADD CONSTRAINT data_hub_physical_terms_data_service_id_fkey
       FOREIGN KEY (data_service_id) REFERENCES data_hub_data_services(id) ON DELETE RESTRICT`,
    );
    await queryRunner.query(`CREATE INDEX ix_data_hub_physical_terms_data_service ON ${TERMS} (data_service_id)`);
  }
}
