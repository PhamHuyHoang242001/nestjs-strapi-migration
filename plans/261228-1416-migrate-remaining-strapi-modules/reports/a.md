# Package A: Data Uploader workspace and template

All live routes of `routes/workspace.ts`, `routes/template.ts` and their admin versions run under the same paths.

| Route | Permission | Scope |
|---|---|---|
| `GET /admin/ma-tool/{workspace,workspace/:id,workspace-history,admin-workspace,approver-workspace,allow-user-workspace}` | `workspace_view` | reachable workspaces |
| `POST /admin/ma-tool/workspace` | `workspace_create` | none, no record yet |
| `PATCH /admin/ma-tool/workspace/:id` | `workspace_edit` | the workspace |
| `DELETE /admin/ma-tool/workspace/:id`, `/workspace/delete-many` | super admin | - |
| `GET /ma-tool/{workspace,workspace/:id,workspace/bookmark,allow-user-workspace}`, `POST /ma-tool/workspace/bookmark` | `workspace_view` | reachable, active workspaces |
| `GET /ma-tool/template`, `/template/{:id,:id/download,stats,user-create,user-update}`, `/template-history`, `/template-history/user-update`, `POST /ma-tool/template/bookmark` | `workspace_view` | workspace of the template |
| `GET /ma-tool/validation-config` | `workspace_view` | shared list |
| `DELETE /ma-tool/{workspace,template}/:id/bookmark` | `workspace_view` | the caller's own bookmark |
| `POST /ma-tool/template` | `du_template_create` | workspace in the body |
| `PATCH /ma-tool/template/:id` | `du_template_edit` | current and, when moved, new workspace |
| `PATCH /ma-tool/template/:id/update-status` | approval, rejected: `du_template_approve`; active, inactive: `du_template_edit` | workspace of the template |
| `PATCH /ma-tool/template/update-status` | `du_template_approve` | workspace of each template |
| `DELETE /ma-tool/template/:id`, `/template/delete-many` | `du_template_delete` | workspace of each template |

## Not done

- Sub-folder: `routes/sub-folder.ts` is `export default {}`, so no route is live. `sub-folder.entity.ts` is unchanged.
- `cronJobActiveTemplate`: not a route, and its scheduler is not in the source copy. A template approved with a future
  start day stays `approval` until someone sets it to active. See question 2.
- `SAVE_MA_TOOL_LOG`: audit-log is a non-goal.
- `language` of notification recipients: `users` has no such column.

## The lead must wire

1. `MaToolWorkspaceModule` and `MaToolTemplateModule` in `app.module.ts` (they were not there when I finished; the e2e spec imports them itself).
2. Migration `2612281500`. The entities of the shared tables also need 1510 (B) and 1520 (C).
3. Data copy, which this package does not do: `ma_tool_workspaces.status` holds Strapi's `workspace_status`. On the dev DB
   `status` and `storage_type` are NULL, so portal lists and all template routes show nothing until they are filled.
   People go to the new link tables `ma_tool_workspace_{admins,allowed_users,approvers}` and `ma_tool_template_{owners,uploaders,approvers}`.
   Sheet, column and rule data must be in the new columns (`name`, `type`, `rule_value`...); the old `sheet_name`, `column_name`, `rule_name` are not read.
4. `creator-access-grant.service.ts` (not changed): the creator of a workspace gets view and edit on it, but none of the
   `du_template_*` rights. Checked: a user with a role that has `du_template_create` creates a workspace, then gets 403 on creating a template in it.

## Differences from Strapi

Fixed on the way:
- `template-history/user-update` always failed (inverted number check). It works and lists only that template's history.
- Template update wrote the updater to a wrong key, so "updated by" never changed.
- Bulk approve stopped at the first bad template; now the others go on and the bad one is counted in `error`.
- S3 workspace without an S3 connection is a 400. Workspace name check no longer finds the workspace itself.
- Two submits at once cannot give the same version number (row lock).
- Bookmark list and delete touch the caller's own bookmarks only.
- Excel download survives sheet names Excel refuses. A dropdown longer than 255 characters is left out (Excel limit); the header stays.

Behaviour that changed:
- Admin routes list only reachable workspaces. `isIgnorePermission` is accepted and ignored (question 1).
- Access comes from permission + data access or Subject Owner. Being named admin, approver, owner or uploader gives no right by itself.
- `canUpdate`, `canDelete`, `canApproval` and `canViewDetail` follow those rights.
- User id filters (`adminIds`...) are `users` ids, not Strapi admin ids.
- An inactive or deleted workspace hides its templates, for writes too.
- Unknown sort field, status or broken id list is a 400. Page size is capped at 1000 because pickers load long lists.
- Updating with an empty body writes no history row.

## For package B

`MaToolTemplateLoaderService.load(id)` (exported by `MaToolTemplateModule`) returns sheets, columns and rules in one call; it checks no access.
`assertSheetRules` in `ma-tool-template-rules.helper.ts` validates a sheet definition. Neither validates uploaded files.

## Checks

E2e needs a scratch DB with the seeds and migrations 1000, 1400, 1500, 1510, 1520.

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | no errors |
| `npx jest src/modules/ma-tool-workspace src/modules/ma-tool-template` | 32 passed |
| `DB_NAME=scratch_perm_a ... npx jest --config test/jest-e2e.json test/ma-tool-workspace-template --forceExit` | 32 passed, about 4 s |
| Migration up, up again, down, up | ok |
| TypeORM schema diff on my tables | only `now()` against `CURRENT_TIMESTAMP`, same meaning |

- `--forceExit` is needed: without it Jest keeps running after the tests because the app leaves handles open.
- Kafka is stubbed. Event names and payloads were not checked against the notification service.
- ESLint is not clean: line-wrapping (`prettier`) and `any` findings remain. I did not auto-format.
- The spec clears the cached rights of its own users only. `scratch_perm_a` is dropped.

## Open questions

1. Strapi returned every workspace with `isIgnorePermission` (picker for "workspaces that may use the data"). Now a user can pick only reachable ones. Is an id-and-name list of all workspaces wanted?
2. Should a daily job activate approved templates when their start day comes?
3. Should a workspace creator also get the `du_template_*` rights on it (change in `creator-access-grant.service.ts`)?
