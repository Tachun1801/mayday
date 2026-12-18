# Notifications UI

Hộp thông báo trong ứng dụng dùng chung cho nhân viên (`/notifications`) và bệnh nhân (`/portal/notifications`), gọi `/api/v1/notifications` (`GET /`, `PUT /:id/read`, `PUT /read-all`, `DELETE /:id`) cùng nhóm API quản lý thiết bị nhận thông báo đẩy (`GET /devices`, `POST /register_token`, `DELETE /devices/:deviceId`).

- `notifications.js`: tạo URL truy vấn phân trang/lọc và ánh xạ nhãn tiếng Việt cho 5 mã trong `danhmucloaithongbao`.
- `NotificationsPage.jsx`: hiển thị danh sách thông báo theo tài khoản đang đăng nhập, lọc chưa đọc / theo loại, đánh dấu đã đọc, đọc tất cả, xóa mềm, đồng bộ tức thì bộ đếm `dispatchCountersRefresh()`, tạo liên kết hành động sâu theo ngữ cảnh (`/emr/:id` cho bác sĩ/nhân viên, `/portal/records/:id` hoặc `/portal/uas?record=:id` cho bệnh nhân) và làm nổi bật hộp cảnh báo ngừng thuốc (`data.stop_instructions`). Khối quản lý thiết bị Push/FCM/Web Push được tắt mặc định trên Web (`showPushDevices = false`) để giao diện gọn gàng với người dùng cuối.
