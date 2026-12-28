# Codebase Summary

**Source snapshot:** repository scan  
**Date:** 2026-07-23

## Overview

This repository is a NestJS backend with authorization, data access, BI Payment, user/role management, reporting, and seeder/migration support. The current work centers on the BI Payment permission rebuild and the shared authorization layer that gates program, template, document, checklist, comment, and other-file flows.

## AI Hub version edit (PUT `versions/:vid`)

Submitter/creator/supporter with `*_upload` resubmits only the latest **rejected** version (state flips back to pending). Approver **cannot** bump or edit pending. **Workspace SO** (`rootId===0` on that WS table) may edit pending in place. Four workspaces: skill, prompt, api-catalog, coworker. Each keeps 2 codes (`*_upload` + `*_approve`). Supporter field: `ai_hub_supporters`. List `status=inactive` and GET `items/:id` / download on inactive: SO sees all; everyone else sees own/supporter only (approve does not widen). GET `versions` (My Version): `submitted_by` or package `created_by` only. GET `versions/:vid` / diff: same plus `*_approve` (review). Supporter does not widen read.

Coworker module: `src/modules/coworker/` mounted at `/v1/ai-hub/coworker`. Clone of prompt without download/usage_guide/tags/category. User-provided unique `code`, one link per channel (`coworker_version_channels.link`, origin validated against `ai_hub_coworker_channels.domain`, comma-separated list), channel/model lookups.

Prompt / skill / api-catalog version M2M no longer uses `ai_hub_tags`. Write field `coworker_package_ids` replaces `tag_ids`. Read field `coworkers: {id,code,name}[]` replaces `tags`. Join tables: `skill_version_coworkers`, `prompt_version_coworkers`, `api_catalog_version_coworkers`. Search matches coworker `code` or live version `name`. GET `/v1/asset-hub/tags` and old `*_version_tags` stay for backfill; `ai_hub_tags` is not dropped. Markdown export still emits YAML `tags:` as coworker display names.

Coworker list returns `skill_count`; detail returns `skills: [{id, code, name, version_no, publisher, owning_unit_name}]` — skills = live active skill packages whose **active version** links the coworker in `skill_version_coworkers` (same rule as reuse-matrix).

`GET /v1/ai-hub/coworker/reuse-matrix` (`ai_hub_coworker_upload`): columns = active coworker packages `{id,code,name}`; rows = paged active skills `{id,name,publisher}`; `cells[i]` ticks when the skill **active version** has a live `skill_version_coworkers` row for that column. Rows are ordered by the number of ticked coworkers (desc), then skill name, before paging.

## Data Hub schema (`data_hub_*`)

Migration `src/migration/2610221500-create-data-hub-tables.ts`; entities `src/modules/databases/data-hub-*.entity.ts`; enums `data-hub-enums.ts`. ERD: `plans/261022-data-exchange-db-schema/visuals/data-hub-erd.html`.
- Data services: `data_hub_data_services` (shared fields) + 1-1 `..._api_specs` / `..._sftp_specs`; edit log `..._histories` (JSONB `changes`, changed fields only).
- Dictionary: `data_hub_logical_terms` 1-N `data_hub_physical_terms` (`logical_term_id` nullable); `data_hub_logical_term_histories` (JSONB snapshot incl. physicals).
- Source tables (migration `2610271000-create-data-hub-source-tables.ts`): `data_hub_source_tables` (Bảng nguồn dịch vụ; name unique system-wide, `department_id` = creating service's department, `link` unused) 1-N physical terms. A physical term belongs to one data service (`data_service_id`) and one table; `code` unique per table; no status, delete = soft delete. Terms/tables are written only by the data-service create/edit body `source_tables` (`data-service/data-service-source-tables.util.ts`); dictionary/consumer/service term tabs read grouped by table (`common/source-table-groups.util.ts`).
- Consumers: `data_hub_consumers` + `data_hub_consumer_histories`.
- Org: `data_hub_divisions`, `data_hub_departments` (independent), `data_hub_request_units`.
- Link tables (hard delete, extend `BaseColumn`): `..._requesters`, `..._it_supporters`, `..._data_service_consumers`, `..._data_service_physical_terms` (a version keeps links to terms deleted later).
- `liveSql` is written exactly like the partial-index WHERE (`deleted_at IS NULL AND is_deleted IS NOT TRUE`) so the existing partial indexes stay usable; keep the two in sync.
- Conventions: user ids are plain INT (no FK to `users`); technical lists are VARCHAR + CHECK (TS enum must match the migration); codes unique among live rows only; generous VARCHAR sizes, form limits belong in DTOs.
- Consumers' business contacts (Đầu mối liên hệ nghiệp vụ) live in `data_hub_consumer_business_contacts` (Tech/Biz SO removed).
- API module `src/modules/data-hub` (common, data-service, dictionary, consumer, department); contract `plans/261023-data-hub-api/api-contract.md`.

### Data Hub permissions
- 10 codes `dh_*` (the 3 physical-term codes were dropped by `2610271000`) (migration `2610261000-add-data-hub-permissions.ts`; department config codes are now `config_dh_department_config_*`, consumer codes `dh_app_consumer_*`); consts in `data-hub/common/data-hub-permission-codes.ts`.
- The shared `PermissionGuard` + `@RequirePermission(DH_PERMISSIONS.*)` gate every write (one code per route); `DataHubAccessService` answers the same codes for `GET /v1/data-hub/my-permissions`, `is_update` on details and the department-membership check of data service writes. `common/__tests__/data-hub-write-route-permissions.spec.ts` fails on any ungated write route.
- Data services are scoped by department (Đơn vị phát hành): writes need the code AND membership in `data_hub_department_members` (migration `2610261100-create-data-hub-department-members.ts`), checked inside the write transaction with the department row FOR SHARE (department delete takes FOR UPDATE). `GET /v1/data-hub/departments/writable?action=` feeds the form.
- Department config API `/v1/data-hub/department-configs` (CRUD + members + candidates with current rights).
- Excel imports (`src/modules/data-hub/import/`): App thụ hưởng, logical terms, API / SFTP services and source tables + physical terms; every import route (templates and uploads) is for super_admin only (`IsSuperAdminGuard`). Row 1 of each template holds exactly the agreed column names (`import-layouts.ts`, STT column ignored); required columns follow the create APIs. Consumer, logical term and service imports create or update by code (`import-upsert.util.ts`; for now updates are switched off by `IMPORT_OPTIONS.allowUpdate = false`, so a row whose code already exists fails with CODE_EXISTS): an existing code updates that record (an update with no change is reported as unchanged), a service update keeps its source tables. A service imported with a new code keeps exactly that code; service codes are never rebuilt on edit. Exports of App thụ hưởng, logical terms and API / SFTP services use the same layouts (`layout-export.util.ts`: same sheet, column names and value forms), so an exported file imports back; the data service export writes DICH_VU_API and/or DICH_VU_SFTP by `service_type` (none = both).
- Local test accounts: `src/scripts/seed-data-hub-permission-test-users.ts` (dev-only, password from `DH_TEST_USER_PASSWORD`).

## AI Hub read micro-cache

`src/common/micro-cache/` — in-process cache (TTL 10s, single-flight, max 500 keys, no invalidation; staleness ≤10s accepted; single instance). Used by: `GET items` of skill / prompt / api-catalog when `status` ≠ `inactive` (inactive list is per-caller, never cached); `GET /v1/asset-hub/latest` (per limit); `GET /v1/asset-hub/stats` shared counts (`my_versions` is a separate per-user query, never cached). Cached values are shared — never mutate them.

## Permission seed and module codes

- `src/seeders/permission.seeder.ts` is the source of truth for permission codes. Each entry names a `module_code`, resolved through `modules.code` (`src/seeders/module-seed-data.ts`). Seeders insert missing codes only.
- Migration `2612281400-align-permissions-with-module-codes.ts` adds `modules.code`, moves the module tree to the seeded paths, renames old permission codes in place (role and user grants keep working), inserts missing codes and switches off codes no API checks.
- `modules.path` = `/` + code. SO implied verbs follow the path prefix, so BI Payment project/program (now under `bi-hub/bicc-department`) are implied for the BICC department SO.
- `src/seeders/__tests__/permission-seed.spec.ts` fails when a `@RequirePermission` uses a code that is not in the seed.
- Writing module or permission definitions (`v1/module`, `v1/permission`) is super admin only; `v1/permission-matrix` needs `perm_role_view` / `perm_role_update`.

## Modules migrated from Strapi (Data Uploader, BI Hub config, portal content)

| Module | Paths (under `/api`) | Permission |
| --- | --- | --- |
| `ma-tool-workspace`, `ma-tool-template`, `ma-tool-document` | `/ma-tool/{workspace,template,document}*`, `/admin/ma-tool/workspace*` | `workspace_*`, `du_template_*`, `du_document_*`, limited to reachable workspaces |
| `ma-tool-config` | `/admin/ma-tool/s3`, `/ma-tool/{service,branch,mapping-branch,reports}` | `perm_s3_*`, `perm_service_config_*`, `perm_branch_config_*`, `perm_report_config_view` |
| `ma-tool-data-service-center` | `/ma-tool/data-service-center`, `/admin/ma-tool/data-service-center` | signed in; `data_service_center_*` for admin |
| `bi-hub-organization` | `/admin/bi-hub/{bicc-department,division,center,department,bu-info}`, `/bi-hub/**/bicc-department` | `bh_bicc_dept_config_*`, `bh_bicc_dept_view` |
| `ai-app`, `ai-catalog`, `winnovate`, `news`, `data-contract`, `feedback-user` | same paths as Strapi | signed in; ODE app `ai_app_ode_upload`; news writes super admin; VOC webhook service token |

- Data-access rules are set on a workspace only; its templates and documents follow it.
- Lists answer `{ data, meta: standardizePagination(...) }`, not the Strapi `{ status, message, data }` wrapper.
- File validation and storage of uploaded documents run in an external worker fed through Kafka.
- Environment: `MA_REPORT_NOTE_TEMPLATE`, `BACKEND_URL`, `DATABRICK_*`.

## Major Areas

| Area | Notes |
| --- | --- |
| `src/common/authorization/` | Permission guard, data access interceptor, cache, owner-scope helpers, and query services. |
| `src/modules/bi-payment/` | Program, template, document, checklist, comment, other-file, history, report, and shared step-scope logic. |
| `src/modules/data-access/` | Record-level data access APIs and helpers used by program-scoped authorization. |
| `src/modules/auth/` | User/admin login plus ADFS/OIDC SSO: `GET custom-auth/login-sso/oidc` (alias `oidc/authorize`) and `GET custom-auth/oidc/callback` (redirect FE with Nest `accessToken`). |
| `src/modules/role/` and `src/modules/users/` | Role/permission management, user role assignment, and related queries. |
| `src/migration/` and `src/deferred-migrations/` | TypeORM migrations, including the BI Payment permission addition and deferred cleanup. |
| `src/seeders/` | Permission and role seeds used to bootstrap module IDs and relationships. |
| `plans/` | Implementation plans, rollout notes, and review reports. |

## Current BI Payment Authorization Shape

| Topic | Current behavior |
| --- | --- |
| Program permissions | 8-code matrix: view, create, edit, delete, upload, upload_recon, approve, confirm. |
| Template access | `bp_template_create` and `bp_template_delete` stay separate from content-view. |
| Document access | Full upload covers all worksteps; recon upload is own-only on the recon workstep. |
| Checklist access | CRUD uses upload; approval uses approve. |
| Confirm flow | `bp_program_confirm` gates `pic-confirm-final-link`. |

## Operational Notes

- Run `repomix` before major docs audits so the summary reflects the current tree.
- Keep docs concise and source-backed; avoid inventing APIs or routes not present in code.
- Prefer parent-scope permission models for child records under `bi_payment_programs`.

## References

- [Authorization system overview](../AUTHORIZATION_SYSTEM_VI.md)
- [BI Payment rollout checklist](../plans/260723-1600-bi-payment-program-permission-rebuild/reports/rollout-checklist.md)
