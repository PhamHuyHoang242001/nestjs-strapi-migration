# Test tải AI-HUB bằng JMeter (Windows)

Chỉ gọi API đọc (GET), không tạo hay sửa dữ liệu. Cần Java 8 trở lên và JMeter 5.6.3.

## Chuẩn bị

1. Chép `ai-hub-load-test.jmx`, `chay-test.bat`, `may-chu.properties` vào `C:\jmeter-test`.
2. Giải nén `apache-jmeter-5.6.3.zip` vào cùng thư mục, để có `C:\jmeter-test\apache-jmeter-5.6.3\bin`.
3. Mở website bằng Chrome, đăng nhập, nhấn F12, chọn Network > Fetch/XHR, bấm vào một request có `/v1/`:
   - Request URL: phần tên miền là `host`, phần đứng trước `/v1/` là `basePath`.
   - Request Headers > Authorization: chép phần sau chữ `Bearer`, đó là token.
4. Sửa `host`, `port`, `basePath` trong `may-chu.properties`.
5. Tạo file `tokens.txt` cùng thư mục, mỗi dòng một token, không để dòng trống. Test xong thì xoá file này.

## Chạy (PowerShell)

    cd C:\jmeter-test
    .\chay-test.bat 1 30      # 1 user, 30 giây: kiểm tra trước
    .\chay-test.bat 50 300    # 50 user, 300 giây

Chạy xong báo cáo tự mở. Kết quả nằm trong thư mục `ket-qua-...`.

Dòng `summary =` có `Err: 0 (0.00%)` là thành công. Kịch bản tự dừng khi lỗi vượt 10%.

| Mã lỗi | Nguyên nhân thường gặp |
|---|---|
| 401, 403 | Token sai, hết hạn hoặc tài khoản thiếu quyền |
| 404 | Sai `basePath` |
| 429 | Bị giới hạn số request (rate limit) |
| 500 | Lỗi phía server |

Chỉ chạy nhiều user trên môi trường staging và khi hạ tầng đã đồng ý.
