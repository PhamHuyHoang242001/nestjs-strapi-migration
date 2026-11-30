# Phase 1 — DB migration: bỏ `data_service_id`, thêm `status`

**Status:** completed · **Priority:** P1 · **Phụ thuộc:** –

## Bối cảnh
- Hiện `data_hub_physical_terms.data_service_id` là NOT NULL, FK tới `data_hub_data_services`, có index `ix_data_hub_physical_terms_data_service`.
- Mọi đường tạo term (`insertTerms` ← `syncSourceTables` ← `applyTerms`, và seed script) đều link term vào version ngay trong cùng transaction, nên bỏ cột không mất quan hệ.
- DB local: 0 term sống không có link version.
- Chưa có cột trạng thái cho physical term.

## Files
- Tạo mới: `src/migration/<timestamp>-shared-data-hub-physical-terms.ts`
- Sửa: `src/modules/databases/data-hub-physical-term.entity.ts`: bỏ `data_service_id` (dòng 32), thêm `status`
- Sửa: `src/scripts/seed-data-hub-source-tables.ts`: dòng 111 check theo cột này, dòng 136 INSERT có cột này

## Các bước
1. **Backup DB local** trước khi chạy:
   ```bash
   pg_dump -h localhost -U postgres -Fc nestjs_strapi_migration -f backups/261130-before-shared-physical-terms.dump
   ```
2. Câu kiểm tra (chỉ đọc): term sống chưa có link version nào.
   ```sql
   SELECT p.id, p.code FROM data_hub_physical_terms p
   WHERE p.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM data_hub_data_service_version_physical_terms l WHERE l.physical_term_id = p.id);
   ```
   Nếu có kết quả thì dừng, báo user.
3. Migration `up`:
   ```sql
   ALTER TABLE data_hub_physical_terms DROP COLUMN data_service_id;
   ALTER TABLE data_hub_physical_terms ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'active';
   ```
   Bỏ cột thì FK và index `ix_data_hub_physical_terms_data_service` tự mất theo. Không thêm index mới.
4. Migration `down`:
   - bỏ `status`;
   - thêm lại `data_service_id` dạng nullable, điền từ version sớm nhất có link;
   - `SET NOT NULL`, tạo lại FK và index cũ.
   - Term dùng chung sẽ nhận service đầu tiên; ghi rõ điều này trong comment.
5. Sửa entity (thêm `status`, có thể dùng enum `active|inactive` giống `data_services.status`) và seed script.

## Kiểm tra
- Build, chạy migration, rồi `\d data_hub_physical_terms`: không còn `data_service_id`, có `status`.
- Số hàng `physical_terms` và bảng link trước/sau migration bằng nhau.

## Rủi ro / rollback
- Code cũ đọc cột bị bỏ, nên phải deploy chung với phase 2 và 3.
- Rollback bằng `down` hoặc restore từ dump.
