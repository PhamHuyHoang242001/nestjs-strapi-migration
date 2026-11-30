# Phase 4 — Test BE

**Status:** completed · **Priority:** P1 · **Phụ thuộc:** phase 2, 3

## Sửa test hiện có
- `data-service/__tests__/data-service-source-tables.spec.ts`:
  - bỏ kỳ vọng xoá mềm term và `deleteEmptyTables`;
  - regex của `own`;
  - câu INSERT không còn `data_service_id`;
  - `assertCodesFree` chặn mọi term cùng bảng.
- `data-service/__tests__/data-service-write.service.spec.ts` và `data-service-query.spec.ts`.
- `dictionary/__tests__/*`: kỳ vọng `data_services[]`, `status`.
- `common/__tests__/data-hub-stats.spec.ts` và `import/__tests__/logical-term-import.spec.ts`.
- Test import service và import bảng nguồn có dùng code trùng.

## Test mới
1. Service B gửi `id` term active của A cùng phòng: hợp lệ, link version B chứa id đó, không INSERT term.
2. Service B gửi `id` term thuộc bảng phòng khác: trả `INVALID_PHYSICAL_TERMS`.
3. Service B gửi `id` term inactive: trả `INVALID_PHYSICAL_TERMS`.
4. Term mới trùng code term có sẵn trong bảng (active hoặc inactive): trả `PHYSICAL_CODE_EXISTS`.
5. A bỏ term X: không có UPDATE xoá mềm term hay bảng; version mới của A không link X.
6. `PATCH status`:
   - inactive term đang dùng thì `PHYSICAL_TERM_IN_USE`;
   - inactive term không dùng thì thành công;
   - active lại thì thành công;
   - trạng thái không đổi thì `NO_CHANGES`;
   - không có quyền phòng thì 403.
7. Physical term detail trả 2 service khi term dùng chung.
8. Picker và `available` không trả term inactive.

## Lệnh
```bash
npx jest src/modules/data-hub
```
```bash
npx tsc --noEmit -p tsconfig.json
```
```bash
npx eslint src/modules/data-hub
```
Không dùng `--fix` hay prettier.
