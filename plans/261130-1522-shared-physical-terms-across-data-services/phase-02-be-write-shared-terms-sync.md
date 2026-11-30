# Phase 2 — BE write: `syncSourceTables` dùng chung term

**Status:** completed · **Priority:** P1 · **Phụ thuộc:** phase 1

## Files
- `src/modules/data-hub/data-service/data-service-source-tables.util.ts` (file chính)
- `src/modules/data-hub/data-service/data-service-term-insert.util.ts`: bỏ tham số và cột `data_service_id`
- `src/modules/data-hub/data-service/data-service-source-table-resolve.util.ts`: `deleteEmptyTables` không còn được gọi từ form service
- `src/modules/data-hub/data-service/data-hub-data-service-write.service.ts`: `applyTerms` truyền version active hiện tại (null khi tạo mới)
- `src/modules/data-hub/import/` (import bảng nguồn, import service): term có `id` hoặc code trùng xử lý theo cùng quy tắc

## Thay đổi trong `syncSourceTables`
| Hiện tại | Sau khi sửa |
|---|---|
| `previous` = bảng có term `p.data_service_id = $1` | bỏ: không còn xoá bảng nên không cần |
| `own` = term `p.data_service_id = $1` (FOR UPDATE) | `current` = term link với version active của service (dùng để biết term nào đang dùng) |
| `id` không thuộc `own` thì `INVALID_PHYSICAL_TERMS` | `id` hợp lệ khi term còn sống, đang `active`, và bảng của nó là bảng trong body thuộc phạm vi phòng (`scopeDepartmentIds`). Term đang có trong `current` mà đã inactive vẫn giữ được, vì quy tắc chặn inactive khi đang dùng đảm bảo trường hợp này không xảy ra |
| `assertCodesFree` chỉ chặn code của service khác | chặn **mọi** term sống cùng bảng trùng code (kể cả inactive): trả `PHYSICAL_CODE_EXISTS` |
| term bị bỏ khỏi body thì xoá mềm | **bỏ đoạn xoá mềm.** Term chỉ không có trong `termIds`, nên version mới không link |
| `deleteEmptyTables` các bảng service bỏ | **bỏ lời gọi**, vì term không bị xoá nên bảng không bao giờ rỗng |

Thêm:
- Sửa thuộc tính term (code, mô tả, kiểu, required, example, logical) áp dụng cho mọi service đang dùng term đó. Người sửa phải có quyền ghi phòng của bảng nguồn; quyền này đã được kiểm qua `scopeDepartmentIds`.
- Không cần snapshot; `affectedLogicalIds` giữ cách tính hiện tại.
- Lock theo thứ tự id (bảng trong body, rồi các term được chọn), FOR UPDATE, để tránh race với `PATCH status` và với service khác đang sửa cùng term.
- Logic đậu code tạm `~moving~` giữ nguyên.

## Import
- Import bảng nguồn và import service đi qua `syncSourceTables`, nên kế thừa quy tắc.
- Dòng import có code trùng term có sẵn mà không chỉ ra term đó: báo lỗi trên dòng.
- Nếu template import đang không có cách tham chiếu term có sẵn: thêm quy tắc "khớp (bảng, code) với term active có sẵn" thành **chọn** term đó.
  - Phải xác nhận lại với user, vì quyết định 3 là báo lỗi khi tạo mới trùng code. Chọn term theo code thì không phải tạo mới trùng.
