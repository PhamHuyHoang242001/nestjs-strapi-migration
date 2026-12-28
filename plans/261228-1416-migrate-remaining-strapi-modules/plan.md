---
title: "Migrate the remaining Strapi modules and apply the new permission seed"
status: completed
created: 2026-12-28
---

# Migrate the remaining Strapi modules

Source: `/Users/phamhoang/Documents/project-1/strapiv5-old/src` (read only). Target: this repo.

## Contract

**Outcome:** every live Strapi API that has no NestJS counterpart runs here, guarded by the codes in
`src/seeders/permission.seeder.ts`.

**Constraints**
- Same HTTP method, path (no `v1`; the global prefix is added by `main.ts`), query/body names and field names inside `data` as Strapi.
- Envelope as in the modules migrated before: `{ data }`, and `{ data, meta: standardizePagination(...) }` for lists. The Strapi
  `{ status, message, data }` wrapper and its `page/limit/totalItem/pageCount` meta are not used.
- Old access rules (group_permission, user_screen, cms_role, per-workspace admins/approvers/allowed users,
  per-template owners/uploaders/approvers, group admins) are NOT ported. The matrix below replaces them. Person lists that
  are part of the API body are still stored and returned as information.
- Only permission codes that exist in the seed may be used. No new code. When the seed has none for an action, see the matrix.
- Existing tables keep their name and columns. Missing columns are added with `ADD COLUMN IF NOT EXISTS`, nullable or with a
  default. No indexes. User references are plain INT without FK. Entity and migration must agree.
- No change to the dev database.

**Non-goals:** front end; copying Strapi data (code only); Strapi modules replaced by the new auth/permission system
(`admin`, `admin-screen`, `user-screen`, `group-permission`, `group-admin-permission`, `group-policy`, `users`, `seed`,
`audit-log`, every `sync-*-permission` / `create-admin-data-permission` / `sync-group-manager` route); `mail-service` and
`notification` (generic Strapi CRUD without own logic); diagnostic categories (retired by the seed).

**Acceptance:** route diff empty except non-goals; unit tests for rules; e2e against a scratch DB for guards and main flows;
`tsc` clean; whole suite passes.

## Permission matrix for the new routes

| Area | View | Create | Update | Delete | Other |
|---|---|---|---|---|---|
| Workspace (user + `/admin`) | `workspace_view` | `workspace_create` | `workspace_edit` | super admin only | bookmark: `workspace_view` |
| Template | `workspace_view` | `du_template_create` | `du_template_edit` | `du_template_delete` | approve/reject: `du_template_approve`; bookmark: `workspace_view` |
| Document | `du_document_view` | `du_document_upload` | `du_document_upload` | super admin only | approve/reject: `du_document_approve` |
| Data service center (`/admin`) | `data_service_center_view` | `_create` | `_edit` | `_delete` | portal-side reads, bookmark, view counter: any signed-in user |
| S3 | `perm_s3_view` | `perm_s3_create` | `perm_s3_update` | `perm_s3_delete` | |
| Service config | `perm_service_config_view` | `_create` | `_update` | `_delete` | |
| Branch and user-branch mapping | `perm_branch_config_view` | `_create` | `_update` | `_delete` | a user's own branches: any signed-in user |
| Report config (`/ma-tool/reports`) | `perm_report_config_view` | | super admin only | | own report codes: any signed-in user |
| SBV report files | `perm_report_view` for the remaining download routes | | | | |
| BICC department config, division, center, department (`/admin/bi-hub/*`) | `bh_bicc_dept_config_view` | `_create` | `_edit` | `_delete` | |
| Descriptive labels (`/admin/bi-hub/label/*`) | `bh_report_view` | | `bh_report_edit` | | |
| ODE extract | | | | | `ai_app_ode_upload` |
| AI app, AI model, generative AI, use case, winnovate, news, data contract, feedback | any signed-in user | | | | news write: super admin only |

"Super admin only" = `users.type = 'super_admin'`; there is no code for it in the seed.
Workspace is a Subject Owner root: template and document reads and writes are limited to records of workspaces the caller can
reach (role verb + data_access rules, or SO), exactly like diagnostic reports under a BICC department.

## Work packages (file ownership)

| Package | Owns | Migration file |
|---|---|---|
| A workspace + template | `src/modules/ma-tool-workspace/**`, `src/modules/ma-tool-template/**`, `ma-tool-{workspace*,template*,sheet-*,validation-config,validation-rule}.entity.ts`, `sub-folder.entity.ts` | `2612281500-extend-ma-tool-workspace-and-template-tables.ts` |
| B document | `src/modules/ma-tool-document/**`, `ma-tool-{document,validation-log,log-download-file}.entity.ts` | `2612281510-extend-ma-tool-document-tables.ts` |
| C ma-tool config | `src/modules/ma-tool-config/**`, `src/modules/ma-tool-data-service-center/**`, `src/modules/sbv-rpt-cvt-output/**`, `ma-tool-{s3,service-config,branch-config,mapping-user-branch*,report-adtl-config,rpt-history,cstb-*,data-service-center*,sbv-*}.entity.ts` | `2612281520-extend-ma-tool-config-tables.ts` |
| D bi-hub admin | `src/modules/bi-hub-organization/**`, `src/modules/bicc-department/**`, `src/modules/bi-hub-descriptive-report/**`, `bi-hub-{bicc-department,division,center,department,label}.entity.ts` | `2612281530-extend-bi-hub-organization-tables.ts` |
| E portal content | `src/modules/{ai-app,ai-catalog,winnovate,news,data-contract,feedback-user,common-service,upload}/**`, entities of those tables | `2612281540-extend-portal-content-tables.ts` |
| Lead | `app.module.ts`, seeds, `configs`, `data-self-serve`, `skill-package`, docs, plan | |

## Working rules

- Read first: `src/modules/bi-hub-descriptive-report/**` and `test/bi-hub-descriptive-report.e2e-spec.ts` (the reference
  migration), `src/common/authorization/**`, `src/modules/bicc-department/bicc-department.controller.ts`.
- Do NOT edit files of another package, `app.module.ts`, `package.json` or the seeds. Need something? Say so in the report.
- Files under 200 lines, kebab-case. DTOs with class-validator. No interpolation of user input into SQL.
- Select only the columns a response needs. A user reference in a response is `{ id, email }` unless Strapi returned more.
- Never run `eslint --fix` or `prettier --write`. Never commit. No plan ids in code, tests or migration names.
- `import * as dayjs from 'dayjs'` (the default import is undefined at runtime).
- Strapi bugs found on the way: do not copy a security hole or a crash; list each difference in the report.
- Do not read dotenv files. Do not print credentials. If a hook blocks a command, do not work around it.
- Scratch DB helper: `. /private/tmp/claude-501/s/078937701218/scratchpad/it/env.sh`, then
  `sql clone scratch_perm_PKG` (copy of dev), `mig scratch_perm_PKG FILE_WITHOUT_TS up|down`,
  `sql scratch_perm_PKG "select ..."`, `sql drop scratch_perm_PKG`. Run `2612281000-extend-bi-hub-descriptive-report-tables`
  and `2612281400-align-permissions-with-module-codes` first. Never write to the dev DB.
- E2E: one spec per package in `test/`. Register your own modules in the test module (`imports: [AppModule, YourModule]`)
  because the lead wires `app.module.ts` at the end. Point it at your scratch DB and the temporary Redis on
  127.0.0.1:6399 through process environment variables (names in `src/configuration/env.config.ts`). The lead runs that Redis;
  do not stop it. Stub Kafka, S3 and every other outside service; never call a real one.
- Finish by dropping your scratch DB and writing `reports/PKG.md` next to this plan: routes done, routes not done and why,
  behaviour differences, anything the lead must wire, test commands and results.
