# Module `notifications`

Quản lý hộp thông báo trong ứng dụng (`thongbao`, `danhmucloaithongbao`) và đăng ký token thiết bị nhận thông báo (`thietbinhanthongbao`, gắn phiên đăng nhập) cho Slide 10.

## Cấu trúc
- `notifications.routes.js` — khai báo route `/api/v1/notifications/*`, gắn `authenticate` (đăng ký `/devices` và `/devices/:deviceId` trước `/:id`).
- `notifications.controller.js` — ánh xạ HTTP request/response (envelope `code/message/data`).
- `notifications.mapper.js` — đổi một dòng `thongbao` sang dạng Sheet `61` (`body`, `is_read` "0"/"1", `updated_at`; `avatar`/`reference_id` = null vì bảng không có cột). `GET /notifications` trả `data` là mảng, còn tổng/chưa đọc/trang nằm ở `meta`.
- `notifications.service.js` — kiểm tra quyền sở hữu tài khoản (`3106`), tồn tại (`9102`), che giấu token thiết bị thành `token_preview` (`maskPushToken`, không lộ raw push token) và gọi repository.
- `notifications.repository.js` — truy vấn tham số hóa vào `thongbao`, view `v_thietbinhanthongbao_hieu_luc`, vô hiệu thiết bị `thietbinhanthongbao` (`ly_do_vo_hieu = 'NGUOI_DUNG_TAT'`) và các hàm DB `fn_dang_ky_thiet_bi`, `fn_danh_dau_da_doc`, `fn_danh_dau_doc_tat_ca`, `fn_xoa_thong_bao`.
- `notifications.validation.js` — kiểm tra đầu vào (token, provider, platform, app_code, phân trang).
- `notifications.publisher.js` — helper cross-module `publishPatientNotification(db, { patientId, type, title, content, data, appCode })` ghi thông báo trong ứng dụng vào `thongbao` theo allowlist 5 mã `danhmucloaithongbao` (`HE_THONG`, `DON_THUOC`, `KET_QUA_CAN_LAM_SANG`, `NHAC_TAI_KHAM`, `NHAC_NHAT_KY`); tự bỏ qua an toàn khi bệnh nhân chưa có tài khoản hoạt động.
