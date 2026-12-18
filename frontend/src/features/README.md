# Web features

- [auth/](auth/README.md): session, login/signup, profile/password.
- [patients/](patients/README.md): tìm kiếm, tiếp nhận mới/cũ/lần đầu.
- [emr/](emr/README.md): Bàn khám lâm sàng EMR 2 cột (`/emr`, `/emr/:id`), Stepper bệnh án `MAN`/`CAP`/`TUY_CHINH`, lưu nháp đa bảng `Ctrl+S`, đối chiếu dọc `ΔUAS7`/`ΔUCT` và bản in A4.
- [analytics/](analytics/README.md): Dashboard Phân tích Lâm sàng & Điều hành (`/analytics`) vẽ biểu đồ SVG thuần từ `GET /api/v1/analytics/overview` (`READ ONLY`).
- [medical-records/](medical-records/README.md): hồ sơ/phiên, editor, đơn/kết quả, tổn thương.
- [patient-portal/](patient-portal/README.md): own records, UAS và ảnh/tổn thương.
- [media/](media/README.md): attachment/upload/private viewer dùng lại giữa workspace.
- [admin/](admin/README.md), [facilities/](facilities/README.md), [catalogs/](catalogs/README.md): quản trị theo quyền.
- [notifications/](notifications/README.md): hộp thông báo trong ứng dụng dùng chung nhân viên & bệnh nhân.
- [forms/](forms/README.md): bộ tạo mẫu biểu động Slide 11 (`/templates`) và trả lời biểu mẫu gắn hồ sơ (`medrec01`/`08`/`10`).
- [system/](system/README.md): HTTP liveness.

Feature sở hữu fields/payload và màn hình; shared lo request/session/UI. [API contract](../../../doc/current-api.md) là nguồn route/policy hiện hành.
