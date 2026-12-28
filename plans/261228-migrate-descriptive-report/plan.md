---
title: "Migrate Descriptive Report from Strapi to NestJS"
status: done, not deployed
branch: feat/bi-hub-descriptive-report
created: 2026-12-28
---

# Migrate descriptive report

Source: `strapiv5-old/src/api/bi-hub-report/services/bi-hub-report-{user,admin}.ts`
Pattern: `src/modules/bi-hub-diagnostic-report/`, `plans/260508-1121-migrate-diagnostic-report-api/`

## Contract

**Outcome:** every live descriptive API of Strapi runs in NestJS, guarded by role + data_access like diagnostic.

**Constraints**
- Paths and query/body names follow Strapi. No FE change in this work.
- Old group permission fields are dropped (`group_permissions`, `group_admin_permissions`, `groupPermissionIds`, `publishedAt`).
- User refs returned as `{ id, email }`; user columns are plain INT without FK; no new index.
- PIC / supporter are metadata only, same as diagnostic today. They grant nothing.

**Non-goals**
- PIC / supporter permissions (next work, shared with diagnostic).
- BICC department CRUD: already served by `v1/bicc-department`.

**Acceptance**
- Type check and unit tests pass; the migration runs up and down.
- Record outside the caller's scope: 403 on read, update, delete, rate, tag, favourite.
- Create outside a permitted department: 403. Creator gets view/edit/delete on the new report.

## Routes and permission

| Group | Routes | Verb |
|---|---|---|
| Report read | `GET /bi-hub/report`, `/:id`, `/updated-user`, `/bi-hub/history-report`, `/bi-hub/report-filter`, and the `/admin/bi-hub/...` versions | `bh_report_view` + scope |
| View count | `POST /bi-hub/report/view`, `/admin/bi-hub/report/view` | `bh_report_view` + scope |
| Report write | `POST/PATCH/DELETE /admin/bi-hub/report`, `DELETE /admin/bi-hub/report-many` | create / edit / delete |
| Export | `GET /admin/bi-hub/report/download` | `bh_report_download` + scope |
| PIC list | `GET /bi-hub/bicc-department/pic`, `/admin/bi-hub/bicc-department/pic` | `bh_report_view` + scope |
| Personal | favourite, rate, tag, untag, config, save-config | `bh_report_view` + scope when a report is named |
| Labels | `/bi-hub/label`, `/admin/bi-hub/label` | view / create / edit / delete |
| BU info | `/admin/bi-hub/{division,center,department,bu-info}` | view / create / edit / delete, edit and delete only by creator or super admin |
| File | `media/transform-file/:id?model=bi_descriptive_report` and `bi_descriptive_history_report` | `bh_report_view` + scope |

No new permission code: labels and BU info reuse `bh_report_*`.

## Not migrated, and why

| Strapi item | Reason |
|---|---|
| `generateScheduledReports`, `createManualReportRegular` | nothing calls them |
| `label/approval` | the route has no service method behind it |
| `label/users-count`, `label/download` | nothing writes the label-user link; no such table here |
| dim / fact routes | commented out in Strapi |
| `sync-group-manager`, `sync-data-admin-permission` | only fill the old group permission tables |
| `POST/PUT /admin/bi-hub/config` | broken in Strapi (the request context was saved as data); `GET config` + `POST save-config` cover it |
| `{descriptive,diagnostic,kpi-incentive}/bicc-department/:id` | served by `v1/bicc-department` |
| Report comments | no descriptive route uses them |

## Deliberate differences

- Tags can be changed only by their owner (Strapi let anyone delete any tag by id).
- Favourite and rate check the report scope and exclude deleted reports.
- PowerBI / Superset link prefixes come from env `BI_REPORT_URL_PREFIXES`, not source: the repo is public.

## Phases

1. Schema: entities + `2612281000` migration
2. Read, history, PIC lists
3. Write, history record, export
4. Personal features, labels, BU info
5. File resolver + download log
6. Data migration (metadata, then relation by email)
7. Tests, docs

## Going live

1. Back up the database, then run migration `2612281000`.
2. Set env `BI_REPORT_URL_PREFIXES` (allowed start of PowerBI / Superset links, comma-separated).
   Empty means any http(s) link is accepted.
3. Copy data in this order: BICC departments (metadata), users, then
   `start:data-migration` and `start:relation-migration` with `--table_name=bi_hub_descriptive_report`.
   Run them before anyone creates data in the new tables: rows are matched by id and overwritten.
4. Old creators get no grant from the copy. Until a backfill, only department owners and people
   with a data_access rule see the copied reports.

Link table names in the copy scripts were derived from the old schema files, not checked on a real
Strapi database. The scripts stop before writing if a table is missing.
