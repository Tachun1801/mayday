# DrMayDay IT4409 — Danh sách tài khoản test

Nhận mật khẩu từ người phụ trách qua kênh riêng. Khi mở phiên khác vai trò, đăng xuất hoặc dùng hồ sơ trình duyệt riêng để tránh dùng nhầm phiên.

| Vai trò | Tên đăng nhập đã xác minh | Màn hình và mục đích |
|---|---|---|
| Admin | `uat_admin` | `/admin`, `/facilities`, `/drugs`, `/templates`, `/analytics`, `/system`. Kiểm chức năng quản trị trong tập quyền đang có. |
| Bác sĩ 1 | `uat_bs1` | `/emr`, `/consultations/queue`, khám `CAP`, `MAN`, `TUY_CHINH`, CLS, kê đơn và mẫu `BENH_AN`. |
| Bác sĩ 2 | `uat_bs2` | Thử tranh chấp nhận ca, phạm vi hồ sơ và sao chép mẫu công khai. |
| Điều dưỡng | `uat_dd` | `/patients`, `/consultations/queue`, `/medical-records`. Đối chiếu menu và thao tác theo quyền điều dưỡng. |
| Bệnh nhân 1 | `uat_bn1` | `/portal`, khai báo, sàng lọc, UAS7/AAS, theo dõi ảnh và thông báo, in đơn A4 khi có dữ liệu. |
| Bệnh nhân 2 | `uat_bn2` | Đối chiếu ca từ chối truy cập chéo hồ sơ, ảnh và UAS của Bệnh nhân 1 theo UAT. |

Các tài khoản A/B/C dùng để tạo bộ dữ liệu bổ sung và các ID hồ sơ tham khảo nằm ở mục 2.2 của [UAT Checklist](uat-checklist-it4409.md). Với ca nhận hồ sơ, tạo phiên hoặc ghi điểm trong ngày, đọc lại trạng thái trước khi tái sử dụng một fixture. Nếu trạng thái đã thay đổi sau lần chạy trước, dùng dữ liệu tổng hợp riêng của đợt theo mục 2.3.

Admin chi nhánh B, người cấp vai trò chuẩn và môi trường kiểm quyền lõi là điều kiện bổ sung của ba ca P0 còn BLOCKED. Xem [hướng dẫn bàn giao](ba-handoff-it4409.md#ba-ca-p0-còn-blocked).
