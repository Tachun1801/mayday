# Auth và tài khoản cá nhân

Mount `/api/v1/auth`: POST login/signup/refresh-token/logout, POST & PUT change-password, GET/PUT me (kèm alias `POST /api/v1/auth/admin/create-staff` trỏ sang module `administration`). Signup chỉ bật khi cấu hình patient role đã có; tạo mới nguoi → benhnhan → taikhoan trong transaction, không link theo phone hoặc xác minh OTP. Payload/response tại [current-api](../../../../doc/current-api.md).

- `auth.js`: router, authentication, action authorization (dùng `isActionAllowed` chung từ `config/auth.js`) và IP limiter có thông báo riêng cho login/signup/change-password.
- `auth.service.js`: bcrypt (dùng chung `BCRYPT_COST = 12` và dummy hash cost 12 từ `shared/password-policy.js`), JWT, profile/password allowlists (cấm NUL byte) và principal an toàn (`user_info` giữ `permissions` và bổ sung `allowed_actions` tính từ `actionPermissions`).
- `auth.repository.js`: query tham số trên taikhoan/nguoi/nhanvien/benhnhan và vaitro/quyenhan/vaitroquyenhan.
- `signup.validation/service/repository.js`: kiểm tra input, `BCRYPT_COST = 12`, transaction đăng ký; role từ config, không client.
- `profile.{routes,service,repository}.js`: `GET/PUT /api/v1/profile` theo Sheet v2 (`user_type`, `role_name`, `is_active`, `has_avatar`, `avatar_url`, `patient_info`, `staff_info` kèm khoa/phòng).
- `avatar.{routes,service}.js`: `GET/PUT/POST/DELETE /api/v1/profile/avatar` và `GET /api/v1/users/:id/avatar` lưu khóa tương đối `mayday/<uuid>.<ext>` vào `nguoi.duong_dan_anh_dai_dien` (thỏa `ck_nguoi_anh_dai_dien`), kiểm tra JPEG/PNG/WebP ≤ 5 MiB qua `media/media.validation.js` và stream binary riêng tư qua Cloudinary authenticated storage.
- `own-sessions.service.js`: tự quản lý phiên đăng nhập cá nhân tại `GET /api/v1/auth/sessions` (đọc `v_phiendangnhap_hieu_luc`, gắn `is_current` theo `req.sessionId`) và `DELETE /api/v1/auth/sessions/:sessionId` (gọi `fn_thu_hoi_phien` với lý do `'MAT_THIET_BI'`, trả `{ revoked: true, signed_out_current }`).

JWT HS256, issuer mayday, audience mayday-clients, TTL 900s; mỗi request reload active/hash version/quyền. Đổi password dùng conditional update và vô hiệu JWT cũ qua HMAC credential_version. Password mới 6..72 UTF-8 bytes; phone 10 chữ số nhưng không unique. Không trả hash hoặc suy quyền từ role name.

Từ 08/12 có phiên + refresh token (login/refresh-token/logout trên `phiendangnhap`/`refreshtoken`, mọi thay đổi qua hàm `fn_*` của DB). Từ 14/12 bổ sung luồng quên mật khẩu (`POST /forgot-password`, `POST /verify-otp`, `POST /reset-password`) trên `makhoiphuc` (`fn_tao_ma_khoi_phuc`, `fn_kiem_tra_ma_khoi_phuc`, `fn_dat_lai_mat_khau`) và gửi mã OTP qua Telegram Bot (`telegram.client.js`, `config/sms.js`; trả `503/9903` khi chưa cấu hình Telegram hoặc SĐT chưa map `chat_id`). Web tự refresh trước khi hết hạn và gọi logout khi người dùng bấm đăng xuất. Tests: auth, auth-config, auth-profile, signup, recovery và patient-web trong `backend/tests/`; chạy `npm test` từ backend, dùng fake pool.
