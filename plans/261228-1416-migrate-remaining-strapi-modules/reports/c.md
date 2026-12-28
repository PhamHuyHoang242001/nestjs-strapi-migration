# Package C: MA Tool config, data service center, SBV downloads

All listed routes are done. Nothing was run on the dev DB; `scratch_perm_c` is dropped.

## Lead must wire

1. Register `MaToolConfigModule` (`@modules/ma-tool-config/ma-tool-config.module`) and `MaToolDataServiceCenterModule` (`@modules/ma-tool-data-service-center/ma-tool-data-service-center.module`) in `app.module.ts`. The SBV routes need nothing: their module is already registered.
2. Add `MA_REPORT_NOTE_TEMPLATE` (S3 key of the explanation template) to `env.config.ts` and the environments. `sbv-note-report.service.ts` reads `process.env` directly until then. Without it `note-report` answers 500.
3. Run migration `2612281520-extend-ma-tool-config-tables` before deploying. `ma_tool_s3` and `ma_tool_data_service_centers` are also read by other modules, and those reads now name the new columns.

## Routes

| Area | Routes | Access |
|---|---|---|
| S3 `/admin/ma-tool/s3` | GET, GET :id, POST, PATCH :id, DELETE ?id, DELETE delete-many?ids | `perm_s3_*` |
| Service `/ma-tool/service` | GET, GET :id, POST, PATCH :id, DELETE delete-many?ids | `perm_service_config_*` |
| Branch `/ma-tool/branch` | GET, all/branches, all/download, primary-user/:id, cross-user/:id, download-primary/:id, download-cross/:id, :id | `perm_branch_config_view` |
| Own branches | GET `/ma-tool/branch/user/branches` | signed in, caller's rows only |
| User branches `/ma-tool/mapping-branch` | GET, primary, all/download-user, :id/mapping, POST, PATCH :userId/edit, DELETE delete-many?ids; GET `/ma-tool/user-branch-history` | `perm_branch_config_*` |
| Report config `/ma-tool/reports` | GET, all/rpt-codes, :id; GET `/ma-tool/report-config-history` | `perm_report_config_view` |
| Report config update | PATCH `/ma-tool/reports/:id` | super admin |
| Own report codes | GET `/ma-tool/reports/user/report-codes` | signed in, data_access scope |
| Data service center `/admin/ma-tool/data-service-center` | GET, GET :id, POST, PATCH :id, DELETE ?ids, DELETE :id | `data_service_center_*` |
| Portal `/ma-tool/data-service-center` | GET, module-type, recently-used, :id, POST bookmark, DELETE :id/bookmark, POST :id/view | signed in |
| SBV `/ma-tool` | POST request-download-reports, GET download-reports-status/:id, POST download-reports/note-report | `perm_report_view` + data_access scope + own branches |

Not done, as the plan says: both `create-admin-data-permission` routes.

## Secrets

- **Service token**: returned by list, detail, create and update of `/ma-tool/service`, as Strapi did. So `perm_service_config_view` is enough to read every token. The entity column is `select: false`; without that the existing SBV search, which joins the whole service row, would have sent the token to every report user.
- **S3 `role_arn` and `endpoint`**: returned by the S3 routes, as Strapi did. `role_arn` is `select: false`. It cannot be set through the API (Strapi neither).
- Nothing in these modules logs them. LoggerMiddleware logs request bodies, which carry no token.

## Behaviour differences from Strapi

All areas
- Envelope is `{ data }` and `{ data, meta: standardizePagination(...) }`. The `status`/`message` wrapper and the old meta names are gone.
- Page size is capped at 200 (branch lists: a larger limit is cut, not refused). An unknown sort field gives 400.
- Deletes are soft.
- Groups (`groupIds`, `groupAdmins`) are now **role ids**, because the old group tables do not exist here. Stored and shown only; they give no access.

S3 and service
- An S3 used by a workspace cannot be deleted. `s3Type` is accepted and ignored.
- Deleting a service also revokes its token in `jwt_tokens` (Strapi left it valid). Sorting services by name or code works (it crashed).

Branches
- The primary/cross user downloads export only users of that branch (Strapi could export any user) and 404 on an unknown branch.
- `mapping-branch/primary` always crashed in Strapi. It now takes `?userId=` and returns the user with the primary branch.
- Assign and edit run in one transaction with a lock on the users.

Report config
- The history is written only when `groupIds` is sent.

Data service center
- Inactive or deleted centers are hidden from the portal, including recently-used. `link_cms`, groups and authors are not returned there.
- `center_status` holds the Strapi `module_status`.

SBV
- A report or branch outside the caller's scope gives 403 (note-report gave 400). Malformed `NIL|...` ids and missing mappings give 400 (they crashed).
- The zip event is sent once; Strapi registered the listener twice. The log and the event keep only the user's id and email.
- `submissionType` in lower case is treated like upper case; Strapi accepted it but built a wrong name.
- Dates are read as text, so the server time zone cannot shift the period.
- A file name with fewer than 6 parts only gets the version; Strapi wrote "undefinedT" into it.

## Database

Migration `2612281520`: nullable columns on 9 tables, new link tables `ma_tool_cstb_rpt_property_groups` and `ma_tool_data_service_center_group_admins`, and `NOT NULL` dropped from `ma_tool_mapping_user_branch_histories.mapping_id` (one history row now covers all branches of a user). `down` does not restore that `NOT NULL`, because newer rows may hold nulls.

## Checks

| Check | Result |
|---|---|
| `npx jest src/modules/ma-tool-config src/modules/ma-tool-data-service-center src/modules/sbv-rpt-cvt-output src/modules/ma-tool-report src/modules/data-self-serve src/modules/data-access src/modules/service-token src/common/authorization` | 44 suites, 455 tests pass (35 are new) |
| `DB_NAME=scratch_perm_c ... npx jest --config test/jest-e2e.json test/ma-tool-config.e2e-spec.ts --forceExit` | 32 pass, run twice, about 8 s |
| `npx tsc --noEmit -p tsconfig.json` | 0 errors in the whole repo |
| Migration up, down, up on an empty and on a filled scratch DB | ok |
| eslint | new source files clean; the e2e spec has the same `any` errors as the other e2e specs |

Kafka and S3 are stubbed in the e2e, and BearerGuard is replaced to choose the caller. So a real zip run, the real S3 template and real sign-in were **not** tested. The spec clears cached permissions of its own users only.

## Concerns

1. Existing `GET /ma-tool/download-reports/search` reads `group_permissions`, `group_users` and link tables that are missing in the cloned dev DB, so by reading the code it will fail there. Left alone as instructed. The new SBV routes use data_access instead, so the two would not agree on who sees which report.
2. A caller with the whole-bank branch sees head-office rows in search, but can request them only when head office is also one of their branches. Same as Strapi.

## Open questions

1. Is it right that groups are roles? The front end must send role ids.
2. Should `search` move to the data_access rules too?
3. Should everyone with `perm_service_config_view` see service tokens?
