# Phase 5 — FE mock (Mock-EDA-Portal) theo BE hiện tại và chạy cho user xem

**Status:** completed · **Priority:** P2 · **Phụ thuộc:** contract ở phase 3

## Bối cảnh
- `/Users/phamhoang/Documents/project-1/Mock-EDA-Portal` là mockup HTML tĩnh: không build, không backend. Dữ liệu nằm ở `data-exchange/data/*.json`, thay đổi lưu localStorage (xem `docs/codebase-summary.md`).
- Mock chưa có bảng nguồn và term dùng chung. `data-services.json` nhúng `source_tables[]` hoặc `mapped_terms[]` riêng trong từng dịch vụ.
- Repo mock đang có file chưa commit (`.DS_Store`, xlsx backup, `docs/`). Không đụng tới các file đó.

## Files
- `data-exchange/data-exchange-create.html`: bước "Bảng nguồn dịch vụ" (khoảng dòng 1170-1215; state `sourceTables` từ khoảng dòng 3601)
- `data-exchange/data-exchange-store.js`: danh mục bảng nguồn và physical term dùng chung (có `status`), hàm tra từ term ra các dịch vụ đang dùng, hàm đổi status có kiểm tra "đang dùng"
- `data-exchange/data-exchange-detail.html`: phần bảng nguồn và term của dịch vụ
- `data-exchange/data-exchange-terms.html`, `data-exchange-term-detail.html`: tab thuật ngữ nghiệp vụ
- `data-exchange/data/source-tables.json` (mới): bảng nguồn và physical term mẫu, có term dùng chung giữa 2 dịch vụ và 1 term inactive
- `.claude/launch.json` (repo BE): cấu hình static server

## Thay đổi UI theo BE
1. **Form tạo/sửa dịch vụ, bước Bảng nguồn** (khớp body `source_tables[].terms[]` của `POST/PUT /v1/data-hub/data-services`):
   - Chọn bảng nguồn có sẵn của phòng (mô phỏng `GET /source-tables/selectable`).
   - Sau khi chọn bảng, hiện danh sách term **active** của bảng (mô phỏng `GET /source-tables/:id/terms`). Mỗi dòng có:
     - checkbox "Dùng term này";
     - badge "Đang dùng bởi N dịch vụ", tooltip liệt kê mã dịch vụ.
   - "Thêm term mới": term mới vào bảng và gắn vào dịch vụ. Nhập code trùng term có sẵn trong bảng thì báo lỗi "Code đã có trong bảng, hãy chọn term có sẵn" (`PHYSICAL_CODE_EXISTS`).
   - Sửa thuộc tính term dùng chung thì cảnh báo "Thay đổi áp dụng cho N dịch vụ khác".
   - Nút xoá trên dòng term đổi nghĩa thành "Bỏ liên kết". Tooltip: "Chỉ bỏ khỏi dịch vụ này, term vẫn còn trong bảng nguồn".
2. **Chi tiết dịch vụ**: term dùng chung có badge "Dùng chung" và link sang các dịch vụ khác.
3. **Từ điển, tab thuật ngữ nghiệp vụ**:
   - Cột "Dịch vụ" hiện danh sách (`data_services[]`). Thêm cột "Trạng thái" và filter active/inactive.
   - Không có nút xoá; chỉ có nút Active/Inactive (mô phỏng `PATCH /physical-terms/:id/status`).
   - Inactive term đang gắn dịch vụ thì hiện lỗi "Thuật ngữ đang được dùng bởi: …" (`PHYSICAL_TERM_IN_USE`).
   - Trang chi tiết physical term liệt kê mọi dịch vụ đang dùng và gộp đơn vị thụ hưởng.

Giữ style hiện có (Tailwind CDN, JS inline). Chỉ sửa phần liên quan, không format lại file.

## Chạy cho user xem
1. Thêm vào `.claude/launch.json`:
   ```json
   { "version": "0.0.1", "configurations": [
     { "name": "eda-mock", "runtimeExecutable": "python3",
       "runtimeArgs": ["-m", "http.server", "5510", "--directory", "/Users/phamhoang/Documents/project-1/Mock-EDA-Portal"],
       "port": 5510 } ] }
   ```
2. Gọi `preview_start {name: "eda-mock"}` và mở `/data-exchange/data-exchange-create.html`.
3. Đi các luồng sau:
   - tạo dịch vụ B, chọn term của A, thử thêm code trùng để thấy lỗi;
   - mở chi tiết term thấy 2 dịch vụ;
   - thử inactive term đang dùng (bị chặn) và term không dùng (thành công).
   - Chụp screenshot từng bước gửi user.
4. Console không có lỗi JS. Xong thì `preview_stop`.

## Kiểm tra
- Luồng tạo và sửa vẫn chạy với dữ liệu cũ, kể cả khi mở bằng `file://`.
- Có screenshot của 4 màn: chọn term, lỗi code trùng, chi tiết term, active/inactive.
