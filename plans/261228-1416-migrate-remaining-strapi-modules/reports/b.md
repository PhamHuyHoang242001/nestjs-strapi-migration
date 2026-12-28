# Package B: Data Uploader document

All 13 routes of `routes/document.ts` run under `/ma-tool/document`. None left out.

| Route | Permission | Scope |
|---|---|---|
| `GET /`, `/:id`, `/stats`, `/upload-status`, `/users-created`, `/users-updated`, `/users-approval`, `/users-reject`, `/download/:id`, `/download-convert/:id` | `du_document_view` | workspace of the document |
| `POST /` | `du_document_upload` | workspace in the body, and the template must belong to it |
| `PATCH /:id` | `du_document_upload` | workspace of the document |
| `PATCH /update-status` | submit: `du_document_upload`; approval, rejected: `du_document_approve` | workspace of each document |

There is no delete route in Strapi, so none here.

## How access works

- Rules are read on `ma_tool_workspaces`, not on `ma_tool_documents`: `RULE_TARGET_TABLES` allows a rule on a workspace only.
  A rule stored directly on a template or a document has no effect on these routes.
- Super admin sees every workspace. The shared interceptor gives a super admin an empty scope, so the controller turns it into "no limit".
- A creator gets no personal grant on the document; access stays with the workspace.

## The lead must wire

1. `MaToolDocumentModule` (`src/modules/ma-tool-document/ma-tool-document.module.ts`) in `app.module.ts`.
2. Migrations 1500, 1510 and 1520. Approval reads `role_arn`, `prefix`, `description` of `ma_tool_s3` (package C, 1520).
3. **File worker** (outside this repo; it writes validation and upload results, not checked by me). Differences from the Strapi DB:
   `ma_tool_documents.document_name` = `name`, `notes` = `description`; users are plain id columns (`uploaded_by_id`,
   `document_updated_by_id`, `approved_by_id`, `rejected_by_id`); `s3_upload_*` instead of Strapi's `s_3_upload_*`;
   `ma_tool_validation_logs.document_id` instead of a link table. The worker must follow, or documents stay in `processing`.
4. Needs `KAFKA_BROKERS`, `AWS_BUCKET`, `AWS_REGION` and, for a non-AWS store, `AWS_ENDPOINT`.

## Differences from Strapi

Fixed on the way:
- `fileUrl` must be under `/uploads/` without `..`. Strapi accepted `/../..`, and the worker opens that path.
- `backDateFileId` could mark any document as replaced; now only one of the same template.
- Storage keys: slashes in names become `-`, and the portal key contains the document id (two uploads in one second overwrote each other).
- Two approvals at the same time: one wins, one storage job is sent.
- Missing document on download or missing `fileNameOriginal` gave 500; now 404 / 400. `rejectedByIds` filter works.
- `backDateMode` without type and date is a 400 (it produced "Invalid Date" in the file name).
- Event payloads carry id, email and username of a user, not the whole session user.

Behaviour that changed:
- Wrong verb for the status is a 403, not a 200 with every id in `idsError`. Out-of-scope ids are still in `idsError`.
- `PATCH /:id` needs the upload verb; in Strapi anyone who could see the document could edit it.
- `is_approver` means "holds `du_document_approve` on the workspace".
- Documents of a deleted template or workspace are hidden everywhere, so list and stats agree.
- Unknown sort field, broken id list or unknown status is a 400. Page size is capped at 100, as in the descriptive module.
- `/stats` counts are numbers (strings before). `PATCH /:id` returns `data: { id }` (a bare id before).
- Both `sucessfully` (what the old code compares) and `successfully` (the old schema) count as passed validation.

Left out:
- `SAVE_MA_TOOL_LOG`: audit-log is a non-goal and this repo has no table for it.
- `language` of notification recipients: `users` has no such column. The notification service must use a default.
- `transformMediaDocumentById` (no caller), the `sync*Permission` helpers, and columns `keyed_s3_destination_path` and
  `is_insert_unique_column` (used by BI Payment only).
- SFTP: Strapi only names it in the event for the worker; same here.

`ma_tool_log_download_files` needed no change.

## Checks

- Unit: `npx jest src/modules/ma-tool-document`: 31 passed.
- E2E: 42 passed on `scratch_perm_b` (dropped) with Kafka and S3 stubbed:
  `DB_NAME=... DB_SYNCHRONIZE=false REDIS_URI=redis://127.0.0.1:6399 REDIS_HOST=127.0.0.1 REDIS_PORT=6399 KAFKA_BROKERS= npx jest --config test/jest-e2e.json test/ma-tool-document --forceExit`
- Migration 1510: up, down, up, up again. `tsc`: no errors in these files. ESLint: no errors in the non-test sources.
- Not checked: a real Kafka, S3 or worker.

**Shared Redis:** permission cache keys hold only the user id, and cloned DBs hand out the same ids, so packages tested at the same
time can read each other's rights. It gave me false 403s. This spec now clears the cache of each user it creates; other specs may need the same.

## Unresolved questions

1. Who changes the file worker for the column names above?
2. Rows already in `ma_tool_documents` have types such as `report` or `payroll`, not `ma-tool`, so these routes do not show them
   (same rule as Strapi). They look like seed samples; confirm that nobody needs them.
