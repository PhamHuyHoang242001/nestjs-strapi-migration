---
title: "Dùng chung physical term giữa nhiều data service"
description: "Bỏ physical_terms.data_service_id, thêm status active/inactive; service dùng term qua link version active; cập nhật FE mock theo BE"
status: completed
priority: P2
effort: 2.5d
branch: main
tags: [backend, database, data-hub, frontend-mock]
blockedBy: []
blocks: []
created: 2026-11-30
---

# Dùng chung physical term giữa nhiều data service

## Mục tiêu
Một bảng nguồn và các physical term của nó dùng chung được cho nhiều API/SFTP. Ví dụ bảng có 10 term: API A dùng 6, API B dùng 6, chung 1 term X.

Luồng tạo/sửa data service:
1. Chọn bảng nguồn.
2. Hiện danh sách physical term đang **active** của bảng.
3. Chọn term có sẵn, hoặc thêm term mới (term mới được thêm vào bảng nguồn và gắn luôn vào service).
4. Bỏ term trên form chỉ là bỏ liên kết: version mới không link term đó, term vẫn còn nguyên.

Màn thuật ngữ nghiệp vụ:
- Physical term chỉ có active/inactive, không xoá.
- Chỉ inactive được khi term không gắn với data service nào.
- Term inactive không được gắn vào data service.

## Hướng giải
- Bỏ cột `data_hub_physical_terms.data_service_id`.
- Thêm cột `status` (`active` | `inactive`, mặc định `active`).
- Term thuộc phòng nào: theo `source_tables.department_id`.
- Service dùng term nào: theo `data_services.active_version_id`, nối qua `data_hub_data_service_version_physical_terms`.
- Không thêm bảng mới, không thêm index.

## Quyết định đã chốt (30/11/2026)
1. Bỏ term trên form service: chỉ bỏ liên kết ở version mới, **không xoá term**. Physical term không bao giờ bị xoá qua service.
2. Sửa thuộc tính term dùng chung: service đang dùng term và có quyền ghi phòng của bảng nguồn được sửa; thay đổi áp dụng cho mọi service đang dùng.
3. Code trùng trong cùng bảng: **báo lỗi** `PHYSICAL_CODE_EXISTS`. Code đã có thì người dùng phải chọn term có sẵn; chỉ code chưa có mới được tạo mới. Import cũng vậy.
4. Không snapshot thuộc tính term theo version.
5. Inactive physical term:
   - chỉ được inactive khi không có service sống (chưa xoá) nào có version active link tới term;
   - term inactive không được gắn vào service (`INVALID_PHYSICAL_TERMS`).

## Phases
| # | Phase | Status | Phụ thuộc |
|---|---|---|---|
| 1 | [DB migration + entity](phase-01-db-migration-drop-term-service-column.md) | completed | – |
| 2 | [BE write: sync source tables dùng chung term](phase-02-be-write-shared-terms-sync.md) | completed | 1 |
| 3 | [BE read + API active/inactive physical term](phase-03-be-read-queries-via-version-links.md) | completed | 1 |
| 4 | [Test BE](phase-04-be-tests.md) | completed | 2, 3 |
| 5 | [FE mock (Mock-EDA-Portal) theo BE + chạy cho user xem](phase-05-fe-mock-shared-terms-and-run.md) | completed | 3 (contract) |
| 6 | [Kiểm tra cuối + docs](phase-06-verify-and-docs.md) | completed | 4, 5 |

## Acceptance criteria
- [ ] Migration chạy được trên DB đã backup. Không mất hàng nào; mọi term cũ có `status = 'active'`.
- [ ] Tạo hoặc sửa service B chọn được term active của bảng cùng phòng mà A đang dùng. Version mới của B link đúng term đó, không sinh term mới.
- [ ] Gửi term mới (không `id`) có code trùng term có sẵn trong bảng thì trả `PHYSICAL_CODE_EXISTS`.
- [ ] A bỏ term X: version mới của A không link X; X không bị xoá; B vẫn dùng X.
- [ ] Không còn đường nào xoá mềm physical term hay bảng nguồn qua form service.
- [ ] `PATCH /physical-terms/:id/status`:
  - inactive term đang gắn với service thì trả lỗi `PHYSICAL_TERM_IN_USE`;
  - inactive term không gắn service thì thành công;
  - chọn term inactive trong form service thì trả `INVALID_PHYSICAL_TERMS`.
- [ ] Các API từ điển trả `data_services[]` và `status` của term. Picker chỉ hiện term active.
- [ ] Import service và import bảng nguồn tuân theo các quy tắc trên.
- [ ] Toàn bộ test data-hub pass; tsc và eslint sạch (không auto-format).
- [ ] FE mock thể hiện đủ luồng trên, chạy bằng static server cho user xem, có screenshot.

## Non-goals
- Không thêm index, không thêm permission code mới.
- Không snapshot term theo version.
- Không đổi luồng phê duyệt hay version.

## Câu hỏi còn mở
- "Không gắn với data service nào" khi inactive term: đề xuất chỉ xét version active của service **chưa xoá**, kể cả service đang inactive. Version cũ không tính.
- Quyền active/inactive term: đề xuất dùng `dh_data_service_update` kèm quyền ghi phòng của bảng nguồn, giống quy tắc ghi bảng nguồn hiện tại.

## Kết quả triển khai (30/11/2026)
- Phase 5 sửa bản FE gọi BE thật `/Users/phamhoang/Documents/project-1/Mock-EDA-Portal-api-test` (launch `data-hub-fe`, cổng 3001) thay vì bản mock tĩnh. Bản này lệch DTO hiện tại (IT hỗ trợ, domain, mã hoá, hướng dẫn bắt buộc) nên form dịch vụ được căn lại theo BE. Backup: `nestjs-new/fe-backups/261130-data-exchange`.
- Import: dòng có code đã có trong bảng = chọn term có sẵn (warning `PHYSICAL_TERM_REUSED`); term inactive = lỗi `PHYSICAL_TERM_INACTIVE`; bảng của dịch vụ khác dùng được (không còn `SOURCE_TABLE_NAME_EXISTS`).
- Dịch vụ inactive không còn ẩn term: hiển thị / chọn term theo `status` của chính term.
- DB local đã áp schema (backup `nestjs-new/db-backups/261130-before-shared-physical-terms.dump`).
