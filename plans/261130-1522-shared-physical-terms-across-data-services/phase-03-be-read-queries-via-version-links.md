# Phase 3 — BE read qua link version + API active/inactive physical term

**Status:** completed · **Priority:** P1 · **Phụ thuộc:** phase 1

## Helper SQL dùng chung
Đặt trong `common/source-table-groups.util.ts`; `termOfActiveServiceSql` đổi theo mẫu này.
```sql
-- term p đang được service sống dùng qua version active
EXISTS (SELECT 1 FROM data_hub_data_service_version_physical_terms l
        JOIN data_hub_data_services s ON s.active_version_id = l.data_service_version_id AND <live s>
        WHERE l.physical_term_id = p.id [AND s.status = 'active'])
```
Cùng mẫu này, khi bỏ điều kiện `status`, dùng cho kiểm tra "term đang gắn với service" khi inactive.

## Query cần sửa
| File | Vị trí | Sửa |
|---|---|---|
| `common/source-table-groups.util.ts` | 131, 180-190, `termOfActiveServiceSql` | `sp.data_service_id = X` và join theo cột đổi thành EXISTS qua link version active |
| `dictionary/source-table-query.service.ts` | 19-20, 129, 138, `selectable`, `terms` | join qua link; `terms(id)` trả `status` và `data_services[]` của từng term |
| `dictionary/physical-term-query.service.ts` | 24-75 | `available`: `data_service` → `data_services[]` (json_agg); chỉ lấy term `active`; search `service_code` dùng EXISTS |
| `dictionary/physical-term-detail.service.ts` | 43-81 | trả `status`, `data_services[]` (kèm `service_type`, `status`); consumer gộp từ mọi service đang dùng |
| `dictionary/logical-term-query.service.ts` | 134-160 | physical con trả `data_services[]`, `status` |
| `common/data-hub-stats.service.ts` | 45 | tự đổi theo helper |
| `import/logical-term-import.service.ts` | 142 | tự đổi theo helper |

## API mới: active/inactive physical term
- Route: `PATCH /v1/data-hub/physical-terms/:id/status`, body `{ status: 'active' | 'inactive' }` (DTO mới, đặt cạnh DTO list).
- Code: thêm `updateStatus` vào service mới `dictionary/physical-term-status.service.ts`.
- Trình tự xử lý:
  1. Transaction, `SELECT ... FOR UPDATE` term. Không thấy term thì `PHYSICAL_TERM_NOT_FOUND` (404).
  2. Kiểm quyền: `dh_data_service_update` + quyền ghi phòng của `source_tables.department_id` (`access.assertDepartmentWrite`).
  3. Trạng thái không đổi thì `NO_CHANGES` (400).
  4. Khi `inactive`: nếu term đang có link từ version active của service chưa xoá thì `PHYSICAL_TERM_IN_USE` (409), trả kèm danh sách `service_code`.
  5. UPDATE `status`, `updated_by`, `updated_at`.
- Picker trong form service và `available` của logical term chỉ trả term active. Màn từ điển vẫn liệt kê cả term inactive, kèm filter `status`.

## Contract đổi (FE cần biết)
- `data_service` (object) đổi thành `data_services` (array), và thêm `status`, ở các chỗ:
  - `GET /v1/data-hub/physical-terms/available`
  - `GET /v1/data-hub/physical-terms/:id`
  - `GET /v1/data-hub/source-tables/:id/terms`
  - `GET /v1/data-hub/source-tables` (list có terms)
  - physical con trong logical term detail
- Route mới: `PATCH /v1/data-hub/physical-terms/:id/status`.
- Lỗi mới: `PHYSICAL_TERM_IN_USE`. Lỗi `INVALID_PHYSICAL_TERMS` nay áp dụng cả cho term inactive hoặc term ngoài phạm vi phòng.
- Cập nhật Swagger.

## Kiểm tra
- `grep -rnE "(p|sp|fp|pt)\.data_service_id" src/modules/data-hub` không còn kết quả.
- Gọi tay các route trên server local.
