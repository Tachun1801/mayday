# 09 — Xác thực, phân quyền và riêng tư

Review 30/11 cấm ghi shared DB; owner thay đổi 08/12: được ghi DỮ LIỆU vào shared DB, vẫn cấm đổi cấu trúc (DDL/bảng/cột/grant), và khóa mã chỉ cho phép ghi trên bản riêng đã bị gỡ. HTTP barrier mặc định từ chối mutation (`DATABASE_WRITE_ENABLED=false`, 403/3101), whitelist gồm POST first-contact lookup và 3 route phiên login/refresh-token/logout (owner chọn 08/12; dữ liệu nghiệp vụ vẫn khóa ghi); bật cờ không cấp RBAC hoặc scope. Không sửa env thật. Scope cá nhân/bác sĩ/chi nhánh chưa phải group isolation; không thể ngăn ứng dụng khác SELECT cùng bảng bằng filter trong backend này. `ReadbackPanel` kiểm live token sau matcher async; PROMs uncertain không xác nhận saved từ candidate trùng điểm.

Policy hiện hành theo owner và code, không theo ví dụ English-schema nguồn. [Contract](../current-api.md), [decisions](11_DECISIONS_AND_GAPS.md), [báo cáo kiểm chứng](../project-report.md).

## Authentication/session

- Username/bcrypt; mật khẩu mới 6..72 UTF-8 bytes (owner hạ mức tối thiểu từ 12 xuống 6, `shared/password-policy.js`), bcrypt cost 12; không link existing identity theo phone hoặc claim đã xác minh điện thoại. Role signup từ backend config.
- JWT HS256, TTL 900s, issuer/audience/subject kiểm tra; secret backend ≥32 bytes, không frontend/log. Mỗi request reload active, credential version và quyền; inactive/hash thay đổi/quyền rút có hiệu lực qua cơ chế đó.
- JavaScript Web chỉ giữ access token ngắn hạn trong bộ nhớ; `refresh_token` của phiên Web ở hẳn trong cookie `HttpOnly; SameSite=Strict; Path=/api/v1/auth` (không trả ra JSON của `/login`, `/refresh-token` hay `/web-session` khi bật `X-Mayday-Web-Session: 1`, thay bằng `can_refresh: true`). Web khôi phục access token còn hiệu lực khi tải lại trang qua `GET /auth/web-session` và xoay vòng bằng cookie qua `POST /auth/refresh-token`. API nghiệp vụ yêu cầu Bearer. JWT mang `sid` và mỗi request kiểm phiên còn hiệu lực. Logout thu hồi phiên và xóa cookie theo `sid`, refresh token xoay vòng và DB chỉ lưu hash của refresh token. Đổi mật khẩu xác minh mật khẩu cũ, kiểm tra cập nhật đồng thời và vô hiệu phiên cũ.
- Limiter login/signup theo IP và first-contact theo account là process-local; không tuyên bố distributed/persistent quota. Generic controlled auth errors, không lộ hash/token/SQL hoặc thông tin account vượt contract.

- Adapter admin/bác sĩ theo Sheet (owner duyệt): số điện thoại là tên đăng nhập; mã lỗi nội bộ theo bảng chi tiết, trả ra bằng bảng gộp (`3103` cần bác sĩ, `3104` cần bệnh nhân, `3105` bác sĩ không phụ trách, `3106` truy cập dữ liệu người khác).

## Capability và resource scope

- Action → permission mapping động, thiếu action/grant phải deny; không bypass theo role name. Phản hồi `user_info` (`login`, `GET/PUT /me`) giữ `permissions` tương thích và trả thêm `allowed_actions` được tính cùng evaluator với `authorize(action)` (tính động theo `RBAC_ACTION_PERMISSIONS`); UI menu/pickers đọc `allowed_actions` và fail-closed khi thiếu trường này. Patient grants đã kích hoạt bằng một INSERT existing link được phép; audit sau COMMIT đủ 9 portal actions, không tự grant khi startup/login.
- Patient chỉ own records/UAS/media/lesion/profile; patient-only không gọi staff/admin/intake/editor/status. Dual identity trong portal vẫn phải đúng own-record, ownership không tự cho physician writes.
- Staff reads scoped exact assigned record; staff UAS không mở các hồ sơ khác cùng patient hoặc legacy row chưa gắn record. Clinical write cần assigned active parent, visit write đúng ma_bac_si; khóa parent trước child/complete, completed không sửa/reopen.
- First-contact cần staff + patients.write + records.write, exact username+phone và chưa có hồ sơ; minimal lookup, lock/recheck occupancy trong READ COMMITTED; không global directory/duplicate identity.
- Admin cần staff và same-branch; account directory/count/page cùng scope. Reload actor/quyền trong transaction; role/grant subset caller, chặn self role/active/own-role mapping và role ảnh hưởng patient-only/out-of-branch staff. Không hard-delete/branch transfer/reset password người khác.
- Facilities branch từ DB theo staff; không tin branch/owner/doctor do client gửi. Global catalog capability không mở dữ liệu lâm sàng toàn cục.

## Dữ liệu và transport

- Validate allowlists/path/query/ID/pagination/date/type/size; SQL tham số, identifiers cố định; DB constraints/transactions và authorization backend là thẩm quyền cuối.
- Ảnh private Cloudinary, JPEG/PNG/static WebP ≤5 MiB, UI ≤10 ảnh tuần tự; auth + scope trước download, active recheck dưới parent lock trước metadata write. Binary no-store, không public URLs/private locator trong response; Blob revoke khi hide/unmount.
- Ambiguous COMMIT phải readback; chưa rõ giữ asset có thể referenced, không destroy/xóa lịch sử để cleanup. Unlink không tự xóa attachment/object dùng chung; Delete theo Sheet có quy tắc riêng: `DELETE /image-attachments/:id` chỉ người tải lên, hồ sơ còn ghi được, ảnh không còn được tham chiếu (FK RESTRICT trả `409/2003`), kho ảnh phải quản lý đúng đường dẫn rồi mới xóa tệp thật; xóa đợt/vị trí/ảnh tổn thương cũng theo RESTRICT, không cascade.
- Secrets chỉ backend env, placeholders trong .env.example; không passwords/hash/OTP/Bearer/FCM keys/private paths/clinical data trong log, test fixture, screenshot hoặc docs. Dùng dữ liệu kiểm thử tổng hợp.
- HTTPS/TLS cho remote sensitive transports; ngoại lệ DB sslmode=disable chỉ endpoint hiện có được owner duyệt, không tắt verification cho TLS endpoint khác.
- Operator scope hiện hành: cấm mọi ghi dữ liệu/schema/grant lên shared DB; discovery chỉ metadata READ ONLY khi cần và được phép, tests mocked/synthetic. Các API ghi chỉ chạy ở môi trường writable được cấp phép riêng, không seed hoặc dùng shared data làm test disposable.

Kiểm thử security phải có 401/403/wrong owner/unassigned doctor/wrong branch/completed/duplicate/rollback và current grant reload. Mocks/browser fake API không thay PostgreSQL/provider E2E; nghiệm thu theo [runbook](../production-runbook.md).
