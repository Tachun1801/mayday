# Notifications UI

Hộp thông báo trong ứng dụng dùng chung cho nhân viên (`/notifications`) và bệnh nhân (`/portal/notifications`), gọi `/api/v1/notifications` (`GET /`, `PUT /:id/read`, `PUT /read-all`, `DELETE /:id`).

- `notifications.js`: tạo URL truy vấn phân trang/lọc và ánh xạ nhãn tiếng Việt cho 5 mã trong `danhmucloaithongbao`.
- `NotificationsPage.jsx`: hiển thị danh sách thông báo theo tài khoản đang đăng nhập, lọc chưa đọc / theo loại, đánh dấu đã đọc, đọc tất cả và xóa mềm.
