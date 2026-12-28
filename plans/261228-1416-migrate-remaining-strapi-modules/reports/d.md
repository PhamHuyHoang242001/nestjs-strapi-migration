# Package D: BI Hub admin

## Routes done

| Route | Code | Record rule |
|---|---|---|
| `GET /admin/bi-hub/bicc-department`, `/:id` | `bh_bicc_dept_config_view` | all departments; `is_enable` = in the caller's `bh_bicc_dept_view` scope |
| `POST /admin/bi-hub/bicc-department` (multipart, image field `files`) | `_create` | creator gets view/edit/delete, like `v1/bicc-department/create` |
| `PATCH /admin/bi-hub/bicc-department/:id` (multipart) | `_edit` | none |
| `DELETE /admin/bi-hub/bicc-department?ids=` | `_delete` | creator or super admin; `{ error, success }` |
| `GET/POST/PATCH/DELETE /admin/bi-hub/{division,center,department}` | `bh_bicc_dept_config_*` (was `bh_report_*`) | change/delete: creator or super admin |
| `GET /admin/bi-hub/bu-info` | `bh_report_view` or `bh_bicc_dept_config_view` | |
| `DELETE /admin/bi-hub/bu-info` | `bh_bicc_dept_config_delete` (was `bh_report_delete`) | creator or super admin |
| `PATCH /admin/bi-hub/label/approval/:id` | `bh_report_edit` | |
| `GET /admin/bi-hub/label/users-count`, `/label/download/:id` | `bh_report_view` | |
| `GET /bi-hub/bicc-department` | `bh_bicc_dept_view` | see "Portal list" |
| `GET /bi-hub/{descriptive,diagnostic,kpi-incentive}/bicc-department/:id` | `bh_bicc_dept_view` | 403 outside scope, 404 if missing |

## Diagnostic routes: same function under another path (documented only, nothing changed)

| Strapi | NestJS | Difference for the front end |
|---|---|---|
| `GET /admin/diagnostic/report` | `GET /bi-hub/diagnostic-report` | no `isDeleted`; `category` filter is now `reportCategoryId` (a department id); no `createdBy`/`updatedBy`; `file` is `{ url, type }`, no file name |
| `GET /admin/diagnostic/report/:id` | `GET /bi-hub/diagnostic-report/:id` | flags are `isUpdate`/`isDelete`, not `isAllowUpdate`/`isAllowUpdateFile`/`isAllowDelete`; no division/center/department objects |
| `GET /admin/diagnostic/history-report` | `GET /bi-hub/diagnostic-report/history` | no `pic`; sorts only by createdAt, updatedAt, name |
| `POST /admin/diagnostic-report/view` | `POST /bi-hub/diagnostic-report/view` | limited to 5 calls a minute |

From reading the code: these reads have no super admin bypass. A super admin without a data_access rule or ownership
sees no diagnostic report, while Strapi showed all. `v1/bicc-department` and the descriptive reads behave the same.
The new portal routes do bypass for a super admin.

## Not done, on purpose

- `POST/PUT /admin/bi-hub/config`: broken in Strapi (request context saved as data). Covered by `GET config` + `POST save-config`.
- Diagnostic category routes: retired. The diagnostic department response never contained categories, so nothing is missing from it.
- `sync-*` routes: non-goal. Data copy scripts were not touched: `status` of divisions/centers/departments and
  the label users are not copied yet (`src/data-migrations` is outside this package).

## Decisions to confirm

1. **Portal list.** It lists every department (name, code, image) and marks the closed ones `is_enable: false`; `isEnable=true`
   returns only the open ones. The current front end draws closed departments as grey cards, so a filtered list would remove
   them. To hide them, always apply the scope in `findPortalList`.
2. **`dataType`** is accepted and ignored: access to a department now has one code. A person with access to a single report but not
   to its department sees that department closed.
3. **Label approval.** Strapi had the route but no code behind it (always an error) and no caller was found in the CMS sources. Here it sets
   the label status: body `{ status?: 'active' | 'inactive' }`, default `active`. This contract is new, not copied.
4. **Label users.** Nothing in Strapi writes them. The new table `bi_hub_label_users` starts empty, so users-count returns `[0]`
   and the download has only the header until something fills it.
5. **Report editors lose the division/center/department lists** unless they get the config view code. The report form can
   use `GET bu-info`, which stays open to `bh_report_view`.
6. **Envelope.** New single-record routes return `{ data }`. Label and unit routes that already existed still return the bare
   object, because the existing descriptive e2e checks it that way.

## Other differences from Strapi

- A department is also kept when a diagnostic report or a payment project uses it (Strapi checked descriptive reports only).
- Delete is soft; S3 links of the deleted department are removed.
- Saving a department with its own unchanged name works (Strapi refused it, and crashed when name or code was missing).
- `s3Ids` must exist. `code` max 10 on update too. An empty name is a 400 instead of being ignored.
- Image: extension must be jpg/jpeg/png as well as the MIME type, because uploads are served publicly. Max 5 MB (413 above).
- `folderId`, `publicPermision`, `documentId`, `publishedAt` are gone. Label routes take the numeric id.
- Label download: Strapi read a `code` column that labels do not have, so it could not work; the file is now named after the label.
- An unknown `/admin/bi-hub/xyz` is now 404 (was 400).

## For the lead

- **No wiring needed.** `BiHubDescriptiveReportModule` imports `BiHubOrganizationModule`. If you also list it in `app.module.ts`, put it
  after `BiHubDescriptiveReportModule`; otherwise `/admin/bi-hub/bicc-department/:id` takes `/bicc-department/pic`. The e2e covers this.
- Migration `2612281530`: `status` on the three unit tables, new table `bi_hub_label_users`. Ran up, down, up on scratch.
- `bicc_departments_s3s` already existed and is used by id. `description` of a bucket is null until package C adds that column.
- Depends on `CustomUploadService.moveAndCreateMedia` (package E's `upload` module) keeping its signature.
- Roles that manage divisions/centers/departments today need the `bh_bicc_dept_config_*` codes.
- `test/bi-hub-descriptive-report.e2e-spec.ts` was edited: its two editors get the config codes, and the unknown path expects 404.

## Checks (scratch_perm_d, dropped afterwards)

| Command | Result |
|---|---|
| `npx jest --config test/jest-e2e.json --runInBand test/bi-hub-organization` | 18 passed |
| `npx jest --config test/jest-e2e.json --runInBand test/bi-hub-descriptive` | 43 passed |
| `npx jest src/modules/bi-hub src/modules/bicc` | 87 passed |
| `npx tsc --noEmit` | no error in package D files |

The upload service is stubbed in the e2e, so moving a real image into `public/uploads` was not exercised.
ESLint reports `no-unsafe-*` errors on raw query results and Prettier line-wrap warnings in the new files; not auto-formatted.
