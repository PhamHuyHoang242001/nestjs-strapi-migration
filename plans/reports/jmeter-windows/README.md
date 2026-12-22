# Test tải website bất kỳ bằng JMeter (Windows)

Giả lập nhiều người dùng cùng mở một website. Không gắn với tính năng hay dự án nào: chỉ cần danh sách link.
Công cụ chỉ **mở link (GET)**, không gửi form hay ghi dữ liệu. Cần Java 8 trở lên và JMeter 5.6.3.

## 1. Chuẩn bị (làm 1 lần)

Tải `load-test.jmx`, `chay-test.bat`, `cau-hinh.properties` vào `C:\jmeter-test`, rồi giải nén `apache-jmeter-5.6.3.zip` vào cùng thư mục:

    C:\jmeter-test
    ├── apache-jmeter-5.6.3\
    ├── load-test.jmx
    ├── chay-test.bat
    ├── cau-hinh.properties
    ├── links.txt      (tự tạo, bước 2)
    └── tokens.txt     (tự tạo, chỉ khi web cần đăng nhập)

## 2. Lấy link của website vào `links.txt`

1. Mở Chrome, nhấn **F12**, chọn tab **Network**, tick **Preserve log**, chọn loại **Fetch/XHR**.
2. Gõ `method:GET` vào ô **Filter**.
3. Đăng nhập rồi bấm qua các màn muốn test.
4. Bấm chuột phải vào một request bất kỳ, chọn **Copy > Copy all listed URLs** (bản Chrome cũ: *Copy all URLs*).
5. Dán vào `links.txt`, mỗi dòng 1 link. Thêm địa chỉ trang chủ ở dòng đầu để test cả việc tải trang.

## 3. Điền tên miền

Mở `cau-hinh.properties`, sửa dòng `domain=`. Link ngoài tên miền này sẽ bị bỏ qua. Nếu web và API khác tên miền thì ghi cả hai, cách nhau bằng dấu phẩy.

## 4. Đăng nhập (bỏ qua nếu web công khai)

Trong tab Network, bấm vào một request, xem **Request Headers**, tạo `tokens.txt`, mỗi dòng 1 tài khoản:

- Có dòng `Authorization: Bearer xxx`: dán phần `xxx`.
- Không có, chỉ có `Cookie: ...`: dán nguyên cả dòng, bắt đầu bằng `Cookie:`.

Nên có vài tài khoản. Test xong thì xoá file này.

## 5. Chạy (PowerShell)

    cd C:\jmeter-test
    .\chay-test.bat kiem-tra             # mở thử từng link 1 lần, luôn làm trước
    .\chay-test.bat                      # chạy theo users, duration trong cau-hinh.properties
    .\chay-test.bat 50 300               # 50 user trong 300 giây
    .\chay-test.bat 500 600 tang-dan     # tăng dần tới 500 user để tìm giới hạn

Chạy xong báo cáo tự mở.

## 6. Đọc kết quả

- Lệnh `kiem-tra`: dòng `OK` là được, `LOI` thì xoá link đó khỏi `links.txt`, `CHUYEN` là link bị chuyển hướng (thường do chưa đăng nhập).
- **Error %**: nên dưới 1%.
- **95th pct**: 95% lượt mở nhanh hơn số này. Nên dưới 1000 ms.
- Với `tang-dan`, xem **Charts > Over Time**: thời điểm thời gian phản hồi vọt lên là lúc hệ thống tới giới hạn. **Active Threads Over Time** cho biết lúc đó có bao nhiêu user.

| Mã lỗi | Nguyên nhân thường gặp |
|---|---|
| 401, 403 | Token sai, hết hạn, thiếu quyền, hoặc bị firewall chặn |
| 404 | Link không còn tồn tại |
| 429 | Bị giới hạn số request (rate limit) |
| 5xx | Lỗi phía server |

## Lưu ý

- Chỉ test website mình được phép test. Nên chạy trên staging và báo hạ tầng trước.
- Tự dừng khi lỗi vượt 10% (`dungKhiLoi`). Muốn dừng ngay thì nhấn `Ctrl + C`.
- Link chứa `logout`, `delete`, `export`, `download`... tự bị bỏ qua (`boQua`).
- Công cụ đo server và tốc độ tải file, không chạy JavaScript của trang. Muốn đo tốc độ hiển thị trên trình duyệt thì dùng Lighthouse trong Chrome.
