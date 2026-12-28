import { MigrationInterface, QueryRunner } from 'typeorm';
import { dataModules } from '../seeders/module-seed-data';
import { dataPermissions } from '../seeders/permission.seeder';

// Gives every module a stable `code` and brings the module tree and permission codes in line with the seed.
// Existing rows are renamed in place, so role grants and data-access exceptions keep working.

/** Paths older environments used for a module, first match wins. The current path is always tried first. */
const LEGACY_PATHS: Record<string, string[]> = {
  'view-portal': ['/portal'],
  permission: ['/permission-management'],
  'config/service-token': ['/permission/service-token'],
  'bi-hub/bicc-department/bi-diagnostic-report': [
    '/bi-hub/bicc-department/bi-hub-diagnostic-report',
    '/bi-hub/bicc-department/bi-diagnostic-category/bi-diagnostic-report',
  ],
  'ai-asset-hub': ['/asset-hub'],
  'ai-asset-hub/skill-package': ['/asset-hub/skill'],
  'ai-asset-hub/prompt-library': ['/asset-hub/prompt'],
  'ai-asset-hub/api-catalog': ['/asset-hub/api-catalog'],
  'ai-asset-hub/ai-coworker': ['/asset-hub/coworker'],
};
const OLD_PROJECT_PATH = '/bi-payment/bicc-department/project';
const PROJECT_CODE = 'bi-hub/bicc-department/project';

const RENAMED_CODES: Array<[oldCode: string, newCode: string]> = [
  ['bp_project_edit', 'bp_project_update'],
  ['bp_program_edit', 'bp_program_update'],
  ['bp_program_upload', 'bp_program_upload_all'],
  ['ma_tool_report_view', 'perm_report_view'],
  ['service_token_view', 'perm_service_token_config_view'],
  ['service_token_create', 'perm_service_token_config_create'],
  ['service_token_edit', 'perm_service_token_config_update'],
  ['service_token_delete', 'perm_service_token_config_delete'],
  ['skill_upload', 'ai_hub_skill_package_upload'],
  ['skill_approve', 'ai_hub_skill_package_approve'],
  ['prompt_upload', 'ai_hub_prompt_library_upload'],
  ['prompt_approve', 'ai_hub_prompt_library_approve'],
  ['api_upload', 'ai_hub_api_catalog_upload'],
  ['api_approve', 'ai_hub_api_catalog_approve'],
  ['coworker_upload', 'ai_hub_coworker_upload'],
  ['coworker_approve', 'ai_hub_coworker_approve'],
  ['dh_consumer_create', 'dh_app_consumer_create'],
  ['dh_consumer_update', 'dh_app_consumer_update'],
  ['dh_department_view', 'config_dh_department_config_view'],
  ['dh_department_create', 'config_dh_department_config_create'],
  ['dh_department_update', 'config_dh_department_config_edit'],
  ['dh_department_delete', 'config_dh_department_config_delete'],
];

/** Codes no API checks any more. They are switched off, not deleted, so nothing assigned to a role is lost. */
const RETIRED_CODES = [
  'workspace_delete',
  'du_template_view',
  'du_template_copy',
  'du_template_active',
  'du_document_download',
  'du_document_delete',
  'bh_diag_cat_view',
  'bh_diag_cat_create',
  'bh_diag_cat_edit',
  'bh_diag_cat_delete',
];

export class AlignPermissionsWithModuleCodes2612281400 implements MigrationInterface {
  name = 'AlignPermissionsWithModuleCodes2612281400';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE modules ADD COLUMN IF NOT EXISTS code varchar`);
    const moduleIds = await this.alignModules(queryRunner);
    await this.renameCodes(queryRunner);
    await this.syncPermissions(queryRunner, moduleIds);
    await queryRunner.query(`UPDATE permission SET is_active = false, updated_at = NOW() WHERE code = ANY($1)`, [
      RETIRED_CODES,
    ]);
  }

  /** Restores the old codes. The module tree and the added rows stay: the previous code does not depend on them. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [oldCode, newCode] of RENAMED_CODES) {
      await queryRunner.query(`UPDATE permission SET code = $1, updated_at = NOW() WHERE code = $2 AND deleted_at IS NULL`, [
        oldCode,
        newCode,
      ]);
    }
    await queryRunner.query(`UPDATE permission SET is_active = true, updated_at = NOW() WHERE code = ANY($1)`, [
      RETIRED_CODES,
    ]);
    await queryRunner.query(`ALTER TABLE modules DROP COLUMN IF EXISTS code`);
  }

  private async alignModules(queryRunner: QueryRunner): Promise<Map<string, number>> {
    await this.advanceIdSequence(queryRunner, 'modules');
    // Children of the BI Payment project follow it to its new parent path.
    await queryRunner.query(
      `UPDATE modules SET path = $1 || substr(path, $2::int), updated_at = NOW()
       WHERE (path = $3 OR path LIKE $3 || '/%') AND deleted_at IS NULL`,
      [`/${PROJECT_CODE}`, OLD_PROJECT_PATH.length + 1, OLD_PROJECT_PATH],
    );

    const ids = new Map<string, number>();
    for (const item of dataModules) {
      const path = `/${item.code}`;
      const parentId = item.parent_code ? ids.get(item.parent_code) : null;
      const candidates = [path, ...(LEGACY_PATHS[item.code] ?? [])];
      let [row] = (await queryRunner.query(
        `SELECT id FROM modules WHERE deleted_at IS NULL AND (code = $1 OR path = ANY($2))
         ORDER BY (code IS NOT DISTINCT FROM $1) DESC, array_position($2::text[], path::text), id LIMIT 1`,
        [item.code, candidates],
      )) as Array<{ id: number }>;
      if (row) {
        await queryRunner.query(
          `UPDATE modules SET code = $2, path = $3, table_name = $4, "parentId" = $5, updated_at = NOW() WHERE id = $1`,
          [row.id, item.code, path, item.table_name, parentId],
        );
      } else {
        [row] = (await queryRunner.query(
          `INSERT INTO modules (code, path, name, table_name, is_active, "parentId", created_at, updated_at)
           VALUES ($1, $2, $3, $4, true, $5, NOW(), NOW()) RETURNING id`,
          [item.code, path, item.name, item.table_name, parentId],
        )) as Array<{ id: number }>;
      }
      ids.set(item.code, Number(row.id));
    }

    // Modules outside the seed keep their place and get a code from their path.
    await queryRunner.query(`UPDATE modules SET code = ltrim(path, '/') WHERE code IS NULL AND path IS NOT NULL`);
    await queryRunner.query(`
      WITH RECURSIVE tree AS (
        SELECT id, id || '.' AS mpath FROM modules WHERE "parentId" IS NULL
        UNION ALL
        SELECT m.id, tree.mpath || m.id || '.' FROM modules m INNER JOIN tree ON m."parentId" = tree.id
      )
      UPDATE modules m SET mpath = tree.mpath FROM tree WHERE tree.id = m.id AND m.mpath IS DISTINCT FROM tree.mpath
    `);
    return ids;
  }

  private async renameCodes(queryRunner: QueryRunner): Promise<void> {
    for (const [oldCode, newCode] of RENAMED_CODES) {
      const [target] = (await queryRunner.query(
        `SELECT id FROM permission WHERE code = $1 AND deleted_at IS NULL ORDER BY id LIMIT 1`,
        [newCode],
      )) as Array<{ id: number }>;
      if (!target) {
        await queryRunner.query(`UPDATE permission SET code = $2, updated_at = NOW() WHERE code = $1`, [oldCode, newCode]);
        continue;
      }
      // The new code was already seeded: move the grants over, then retire the old row.
      const old = `(SELECT id FROM permission WHERE code = $1)`;
      await queryRunner.query(
        `INSERT INTO roles_permissions (role_id, permission_id)
         SELECT DISTINCT rp.role_id, $2::int FROM roles_permissions rp
         WHERE rp.permission_id IN ${old} AND rp.deleted_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM roles_permissions x WHERE x.role_id = rp.role_id AND x.permission_id = $2::int)`,
        [oldCode, target.id],
      );
      await queryRunner.query(
        `UPDATE data_access_users SET permission_id = $2, updated_at = NOW() WHERE permission_id IN ${old}`,
        [oldCode, target.id],
      );
      await queryRunner.query(
        `UPDATE permission SET deleted_at = NOW(), is_deleted = true, is_active = false WHERE code = $1`,
        [oldCode],
      );
    }
  }

  private async syncPermissions(queryRunner: QueryRunner, moduleIds: Map<string, number>): Promise<void> {
    await this.advanceIdSequence(queryRunner, 'permission');
    for (const item of dataPermissions) {
      const params = [item.code, item.name, item.method, item.action, moduleIds.get(item.module_code)];
      const [existing] = (await queryRunner.query(`SELECT id FROM permission WHERE code = $1 LIMIT 1`, [
        item.code,
      ])) as Array<{ id: number }>;
      await queryRunner.query(
        existing
          ? `UPDATE permission SET name = $2, method = $3, action = $4, module_id = $5, updated_at = NOW() WHERE code = $1`
          : `INSERT INTO permission (code, name, method, action, is_active, module_id) VALUES ($1, $2, $3, $4, true, $5)`,
        params,
      );
    }
  }

  // Older migrations inserted explicit ids, so the sequence can be behind the highest id.
  private async advanceIdSequence(queryRunner: QueryRunner, table: 'modules' | 'permission'): Promise<void> {
    const [row] = (await queryRunner.query(`SELECT pg_get_serial_sequence($1, 'id') AS name`, [table])) as Array<{
      name: string | null;
    }>;
    if (!row?.name) return;
    await queryRunner.query(`SELECT setval($1::regclass, (SELECT COALESCE(MAX(id), 1) FROM ${table}), true)`, [row.name]);
  }
}
