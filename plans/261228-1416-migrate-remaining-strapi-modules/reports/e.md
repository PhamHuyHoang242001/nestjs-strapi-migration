# Package E: portal content

All routes need a signed-in user (BearerGuard + IsMaintenanceGuard) unless noted. Same paths as Strapi.
Answers are `{ data }`, lists `{ data, meta: standardizePagination(...) }`.

## Routes done

| Module | Routes | Extra rule |
|---|---|---|
| `ai-app` | `GET /ai-app/all`, `/ai-app/:id`, `/ai-app-category/all`; `POST /ai-app/:id/{like,bookmark}` | |
| | `POST /ai-app/:id/{ode-extract,generate,cavet-extract,custom-profile/invocation}` | the ODE app needs `ai_app_ode_upload` on all four |
| | `POST /ai-app/voc/webhook` | service token (`ServiceTokenGuard`), no user |
| | `GET /voc-history/detail` | |
| `ai-catalog` | `GET /ai-generative/{all,:id}`, `/ai-model/{all,:id}`, `/ai-usecase/{:ai_model_id/all,:id}` | |
| `winnovate` | `GET /winnovate-{category,group,topic}/{all,:id}`, `/winnovate-idea/{all,group,topic,:id}`; `POST /winnovate-idea/:id/bookmark` | |
| `news` | `GET /news`, `/news/:id`; `POST /news`, `DELETE /news/:id` | writes: super admin |
| `data-contract` | `GET /data-contracts/{list,contract/:id,sample/:id,result/:id}`; `POST /data-contracts/subscriptions` | result: approved subscription |
| `feedback-user` | `POST /feedback` | |
| `common-service` | `POST /common-service/generate-media-hash`, `POST /admin/common-service/generate-media-hash` | |

## Not done

- `/admin/custom-upload`: an earlier plan (260922-1519) records that it is dropped; `POST /v1/custom-upload` exists.
- `GET /ai-app/ode/example-file`: the front end calls it, but neither Strapi nor NestJS has it.
- Strapi's news audit log, the subscription socket event and the metadata check on saving a data contract.

## The lead must do

1. `app.module.ts` imports: `AiAppModule`, `AiCatalogModule`, `WinnovateModule`, `NewsModule`, `DataContractModule`,
   `FeedbackUserModule`. Until then these routes do not exist in the app. The e2e spec imports them itself; that can
   stay or go. The media-hash routes are already live through `CommonServiceModule`.
2. `TransformFileModule.register`: add `PortalContentTransformFileResolver`
   (`@modules/upload/portal-content-transform-file.resolver`) to `resolvers`. Until then the `pdf_url` links of AI apps,
   use cases and ideas do not open. It needs `view_portal` or a super admin.
3. Create the `configs` table. The entity exists, no migration creates it, and `GET /winnovate-group/all` fails without
   it. It reads key `winnovate_all_group` (name, colour, icon of the "all groups" entry).
4. Environment variables, read through `ConfigService`:

| Name | Meaning |
|---|---|
| `BACKEND_URL` (or `BACKEND_BASE_URL`) | public address of this backend; without it every extract call answers 400 |
| `DATABRICK_TOKEN_ENDPOINT`, `DATABRICK_GRANT_TYPE`, `DATABRICK_SCOPE`, `DATABRICK_CLIENT_ID`, `DATABRICK_SECRET_KEY` | renew the key of the profile model; missing = 503 on that route |
| `DATABRICK_TLS_INSECURE` | turns off the certificate check for that service. Strapi always had it off; default is now on |
| `REDIS_REPORT_EXPIRE_TIME` | life of a media hash in seconds; 300 when missing |

## Data copy

- `is_published` must be set on `ai_models`, `winnovate_{categories,groups,topics,ideas}` and `data_contracts`;
  anything else than TRUE is hidden.
- `winnovate_topics_groups` (new) must be filled, or topic lists are empty and `winnovate-group/:id` counts 0.
- Media goes into the existing flat columns (`image_url`, `pdf_url`, `icon_url`, ...).
- The ODE app is recognised by name or ref_key `ODE`. Renaming it removes the permission check.

## Migration `2612281540-extend-portal-content-tables.ts`

- Creates `winnovate_topics_groups`.
- Adds the `media` columns the entity has but the table lacks; `size` becomes NUMERIC; the old `filename` accepts NULL.
  Without this, saving a news file fails on the schema cloned from dev.
- `down` drops only the link table. The `media` changes stay, because some databases may have had them before.

## Differences from Strapi

Security
- The ODE permission could be avoided by calling another extract route on the ODE app. Closed.
- Extract calls accept only links to files uploaded to this backend, and forward only the known fields.
- Redirects from the AI service are refused. Request bodies and keys are not logged.
- Upstream failure answers 502 or 504 with a general message. Strapi answered 200 with the error body.
- `GET /winnovate-idea/:id` gave the raw file address; it now gives the protected link.
- News files need an allowed type and extension, archives are scanned, content keeps simple formatting tags only.
- Group policies are not ported, so every signed-in user sees every published AI app, category, group, topic and idea.
  `is_enable` is always true. **This is wider access than Strapi wherever a policy restricted an item.**

Behaviour
- Missing record: 404 (Strapi: 400 or a crash). Unknown sort field: 400. Page size is at most 100.
- `document_id` is the id as text; path ids are numbers. `published_at`, `locale` and image `formats` are not returned.
- Like and bookmark always answer `{ id }`, and a double click no longer creates two rows.
- `DELETE /news/:id` crashed in Strapi; it is now a soft delete. News `fileUrl` equals `url` (the old link was dead).
- Data contract detail: when S3 fails, `preview_data` is empty and the rest is returned.
- Feedback: rating 1 to 5, description at most 5000 characters.

## Checks

| Check | Result |
|---|---|
| migration up, down, up on `scratch_perm_e` | ok |
| `tsc --noEmit` | 0 errors in the whole project |
| unit: `jest src/modules/{ai-app,news,data-contract,common-service,upload}` | 73 passed (9 suites, includes older upload specs) |
| e2e: `test/portal-content.e2e-spec.ts` | 56 passed, about 5 s |
| eslint | only `no-unsafe-*` (`any`) findings, as in the committed descriptive module |

e2e command, on a clone with the permission seeds and this migration:

```
DB_NAME=<clone> DB_SYNCHRONIZE=false REDIS_URI=redis://127.0.0.1:6399 REDIS_HOST=127.0.0.1 REDIS_PORT=6399 \
KAFKA_BROKERS= npx jest --config test/jest-e2e.json --testTimeout=30000 --forceExit test/portal-content.e2e-spec.ts
```

The spec clears the cached permissions of each user it creates (by user id), before and after the run.

Not tested
- The real AI service, Databricks and S3. The spec uses a local HTTP server and replaces the S3 download.
- BearerGuard itself: the spec replaces it to choose the caller. The service token check of the webhook is real.
- `pdf_url` through the media route: the resolver was called directly, because it is not registered yet.

## Notes

- Changed existing files: `common-service.module.ts` (one controller) and `custom-upload.controller.ts` (`tempStorage` is
  now exported).
- The privacy hook blocked one early command because the source text read environment values directly. It was not worked
  around; the code uses `ConfigService`.
- Nothing in NestJS reads the media hash yet. Any signed-in user can call the admin variant; it only stores
  `client_type: admin`.

## Open questions

1. Is it fine that group policy limits are gone for AI apps and Winnovate, or must some items stay restricted?
2. Does the front end still need `GET /ai-app/ode/example-file`?
3. Is the certificate of the Databricks token service trusted from the servers? If not, `DATABRICK_TLS_INSECURE` is needed.
