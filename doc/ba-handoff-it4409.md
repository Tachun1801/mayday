# DrMayDay IT4409 — Hướng dẫn bàn giao cho BA

## Bắt đầu kiểm thử

1. Đọc [BRD](brd-it4409.md) mục 3.5 để đối chiếu yêu cầu gốc, phần mở rộng và mã ca. Đọc mục 6.4 để biết các điểm lệch đã ghi nhận.
2. Mở [UAT Checklist](uat-checklist-it4409.md) mục 2 để chuẩn bị môi trường và dữ liệu. Nhận mật khẩu qua kênh nội bộ, rồi dùng [danh sách tài khoản test](ba-test-accounts-it4409.md) để chọn đúng vai trò.
3. Kiểm tra `/health`, đăng nhập và mở màn hình đúng quyền. Nếu chạy ca ghi dữ liệu, xác nhận người phụ trách đã bật ghi trên tiến trình UAT. Gắn mã đợt vào dữ liệu tổng hợp mới và ghi ID vào biên bản.
4. Chạy P0 trước. Ghi vai trò, phiên bản, ID dữ liệu, kết quả thực tế và liên kết bằng chứng cho từng ca. Đối chiếu P1 riêng. Với ca API, nhập [Postman Collection](postman-collection.json), đặt `baseUrl` bằng API origin đã cấp và dùng token của đúng vai trò trong môi trường Postman cá nhân. Collection đã gắn tiền tố `/api/v1` cho từng request. [Hợp đồng API](current-api.md) · [OpenAPI](openapi.json)

## Cách mở môi trường UAT

### Dùng máy đang chạy dự án

Trên máy UAT đã cấu hình, mở Chrome tại `http://127.0.0.1:5174` và kiểm tra `http://127.0.0.1:3100/health`. Nếu cần khởi động lại, người phụ trách môi trường chạy từ thư mục gốc của repo trên hai terminal PowerShell. Cần Node.js 24 trở lên. Nếu chưa có dependencies, chạy `npm ci` trong từng thư mục trước khi khởi động.

**Kiểm tra local ngày 21/12/2026.** Web và API `/health` trả 200. Chrome đăng nhập bằng `uat_bn1`, vào `/portal`, tải lại vẫn giữ phiên và đăng xuất thành công.

Terminal API

```powershell
Set-Location backend
$env:HOST = '127.0.0.1'
$env:PORT = '3100'
$env:CORS_ORIGINS = 'http://127.0.0.1:5174'
$env:SESSION_CLEANUP_INTERVAL_MINUTES = '0'
npm start
```

Terminal Web

```powershell
Set-Location frontend
$env:VITE_API_BASE_URL = 'http://127.0.0.1:3100'
npm run dev -- --host 127.0.0.1 --port 5174
```

Người phụ trách cấu hình backend riêng với `DATABASE_ENABLED=true`, kết nối PostgreSQL và bí mật phiên theo môi trường UAT đã phê duyệt. Với lượt chỉ đọc đặt `DATABASE_WRITE_ENABLED=false`. Với ca ghi dữ liệu tổng hợp đã được cấp phạm vi, người phụ trách đặt `DATABASE_WRITE_ENABLED=true` trên tiến trình UAT trước khi khởi động. `/health` chỉ xác nhận HTTP. Dùng một lượt đăng nhập và mở màn hình đọc để kiểm tra phiên cùng kết nối dữ liệu. Các ca cần ảnh dùng kho ảnh thử đã cấu hình.

### Dùng máy BA khác máy chạy dự án

**Kết quả kiểm tra 21/12/2026 — BLOCKED.** Máy BA ở mạng khác và chưa có VPN nội bộ. Web `5174` và API `3100` hiện chạy trên localhost của máy UAT. HTTPS nội bộ cần máy BA vào được mạng UAT, hoặc cần một điểm HTTPS riêng mà máy BA được cấp quyền truy cập. Khi có đường mạng, người phụ trách cấu hình HTTPS và BA kiểm lại mở Web, đăng nhập, tải lại trang và đăng xuất. Kết quả đăng nhập local không xác nhận truy cập từ máy BA.

**Có URL HTTPS nội bộ.** Người phụ trách cung cấp Web origin, API origin và quyền vào mạng nội bộ/VPN nếu cần. Kiểm tra `<API origin>/health`, mở Web origin, rồi đăng nhập và tải lại trang để xác nhận phiên hoạt động. Khi Web và API khác origin, phiên bản Web phải được build với `VITE_API_BASE_URL` trỏ đúng HTTPS origin của API. API cần cấu hình `CORS_ORIGINS` chứa đúng Web origin. Môi trường HTTPS từ xa chưa được xác minh trong lượt UAT ghi ở biên bản.

**Chỉ có Web/API local, máy UAT đã cấp SSH.** Trên máy BA, mở PowerShell và giữ lệnh dưới đây chạy trong lúc test. Thay `BA_USER@UAT_HOST` bằng tài khoản và tên máy SSH do người phụ trách cấp. Hai cổng 5174 và 3100 phải còn trống trên máy BA.

```powershell
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:5174:127.0.0.1:5174 -L 127.0.0.1:3100:127.0.0.1:3100 BA_USER@UAT_HOST
```

Trên Chrome của máy BA, mở `http://127.0.0.1:5174`, kiểm tra `http://127.0.0.1:3100/health` rồi đăng nhập. SSH chuyển cả hai cổng về đúng máy UAT, nên backend vẫn chỉ lắng nghe localhost. Nếu chưa có URL nội bộ hoặc quyền SSH, BA dùng máy UAT trực tiếp trong lúc người phụ trách cấp đường truy cập. Bộ bàn giao chỉ mô tả cách truy cập và chưa xác nhận quyền SSH hay URL bên ngoài máy chạy dự án.

## Ba ca P0 còn BLOCKED

Kết quả ghi trong UAT ngày 21/12/2026 là **60/63 P0 PASS, 0 FAIL, 3 BLOCKED**. **32 ca P1 chưa chạy**. Biên bản đang chờ kiểm chứng.

| Ca | Lý do | Điều kiện và cách chạy lại |
|---|---|---|
| `UAT-ADM-01` | Các tài khoản nhân viên UAT hiện có cùng chi nhánh. API tạo hoặc cập nhật nhân viên ràng buộc chi nhánh theo người gọi. | Người phụ trách cấp một Admin UAT hợp lệ ở chi nhánh B để tạo nhân viên tổng hợp đối chứng qua luồng cấp tài khoản. BA dùng Admin A lọc, phân trang, xem chi tiết và xác nhận nhân viên B vắng mặt. Dùng Admin B xác nhận bản ghi đối chứng tồn tại. |
| `UAT-ADM-02` | `uat_admin` bị subset guard từ chối khi cấp vai trò Bác sĩ và Điều dưỡng chuẩn. | Người phụ trách bàn giao tài khoản cấp nhân sự đã có đủ quyền hợp lệ cho từng vai trò đích. BA tạo một tài khoản tổng hợp cho mỗi vai trò, kiểm tra kết quả `201/1000`, đúng chi nhánh, rồi đăng nhập để xác nhận màn hình đích. |
| `UAT-ADM-08` | Đã kiểm một phần các khóa RBAC trên môi trường UAT. Nhánh đổi tên và xóa quyền lõi mới có bằng chứng từ unit test dùng DB giả. | Người phụ trách chuẩn bị môi trường tích hợp cô lập có dữ liệu RBAC tổng hợp. BA chạy đủ bốn khóa trong UAT, gồm nhánh đổi tên và xóa quyền lõi, kiểm `403/1009` và đọc lại quyền. Trên DB dùng chung, tiếp tục ghi BLOCKED cho nhánh quyền lõi. |

Chỉ thao tác dữ liệu tổng hợp của đợt test. Giữ nguyên schema và quyền các vai trò dùng chung. Mật khẩu, token, cấu hình riêng và log cục bộ nhận qua kênh nội bộ phù hợp với từng loại dữ liệu.
