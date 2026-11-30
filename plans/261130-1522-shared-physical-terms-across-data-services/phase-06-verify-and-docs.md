# Phase 6 — Kiểm tra cuối và docs

**Status:** completed · **Priority:** P2 · **Phụ thuộc:** phase 4, 5

## Các bước
1. Chạy lại toàn bộ test data-hub, tsc và eslint.
2. Build và chạy server BE local theo cách đang dùng, rồi thử qua Swagger:
   - tạo A, tạo B dùng chung term, xem physical term detail;
   - A bỏ term, kiểm tra B vẫn còn term đó;
   - import service và import bảng nguồn bằng file mẫu.
3. Cập nhật tài liệu:
   - ERD `plans/261022-data-exchange-db-schema/visuals/data-hub-erd.html`: bỏ cột, ghi chú quan hệ N-N qua link version;
   - `sql/data-service-schema-latest.sql`: dump lại;
   - `docs/data-hub-import/*` nếu quy tắc import code trùng thay đổi.
4. Báo user các thay đổi contract (`data_service` → `data_services`) để FE thật cập nhật.

Chỉ commit khi user yêu cầu.
