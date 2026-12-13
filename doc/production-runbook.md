# Chạy, cấu hình và vận hành

## Database và secrets

Quyết định chủ dự án mới nhất (08/12 & 14/12): bản DB riêng đã gỡ khỏi dự án; backend kết nối trực tiếp DB chung và được phép ghi dữ liệu phục vụ phát triển/kiểm thử khi bật `DATABASE_WRITE_ENABLED=true`, nhưng **tuyệt đối cấm thay đổi cấu trúc/schema** (không DDL, migration, seed/reset, `GRANT`/`REVOKE` hay import `mayday.sql`). Lấy cấu hình private từ người phụ trách; không đưa `.env`, credentials, dữ liệu y tế hoặc private locators vào Git.

Backend cần `DATABASE_ENABLED=true`, private `DATABASE_URL`, `JWT_SECRET` ≥32 byte và existing `PATIENT_SIGNUP_ROLE_ID` để bật business/signup/first-contact. Thiếu DB/JWT chỉ có health. `DATABASE_WRITE_ENABLED=false` mặc định (khi tắt, chỉ cho đọc và 3 route phiên `login`/`refresh-token`/`logout`). Restart backend đang chạy khi đổi env; `/health` không chứng minh DB/provider ready.

`RBAC_ACTION_PERMISSIONS` override toàn mapping; action/grant thiếu phải deny. Admin thường dùng `manage_users_v2`, facilities/catalog `manage_clinical`, clinical/UAS/media `manage_medical_records`. Không tự cấp lại grants khi login/startup. Global catalog/role không phải dataset của riêng nhóm.

Cloudinary dùng private CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET và authenticated assets. Frontend không chứa DB/provider secrets. Chỉ endpoint DB hiện hữu có ngoại lệ owner-approved sslmode=disable; TLS endpoint khác vẫn phải verify certificate. Không gửi startup statement_timeout, dùng query timeout phía client.

## Local và kiểm tra

Node 24+, `npm ci` theo lockfile riêng ở backend/frontend; giữ dependencies local nhưng không commit. `npm run dev` mở backend 127.0.0.1:3000, frontend 127.0.0.1:5173. Frontend VITE_API_BASE_URL=/ dùng Vite proxy `/api`, `/health`; không dùng biến VITE_API_URL hoặc public DB URI.

Từ backend, `npm run db:check` và `npm run db:verify` chỉ READ ONLY metadata/catalog, không clinical/account rows. Verify đối chiếu columns/RBAC, không tự sửa drift/quyền hoặc chứng minh mọi constraint/runtime write. Sai đích/drift phải dừng; không dùng DB chung để thay thế bản riêng bị lỗi. `db:patient-access` mặc định preview READ ONLY; `--apply` là utility operator lịch sử, không phải bước startup/test và không được chạy vào shared DB. Không dùng INSERT authorization năm cũ để mở lại quyền ghi shared.

Checks thường ngày và bộ API opt-in được mô tả trong [kiểm thử](testing.md). Bộ API tự mở Express thật/PG riêng đã guard, provider giả, fixture mới có IDs trong report, không sửa schema hoặc DELETE cleanup dữ liệu cũ. Browser synthetic tách khỏi PG/provider evidence.

## Render/Vercel

| Thành phần | Cấu hình |
|---|---|
| Render | Root `backend`, Node 24.x; Build `npm ci --omit=dev`, Start `npm start`, health `/health`; NODE_ENV=production, HOST=0.0.0.0, PORT do Render cấp. Không có bước transpile backend. |
| Vercel | Root `frontend`, preset Vite, Node 24.x; Install `npm ci`, Build `npm run build`, Output `dist`. VITE_API_BASE_URL là HTTPS origin backend tại build time. `vercel.json` có SPA fallback, không proxy API production. |
| CORS/proxy | CORS_ORIGINS chứa exact HTTPS origins đã duyệt, không wildcard/slash cuối; JSON/Bearer/X-File-Name. TRUST_PROXY_HOPS chỉ đặt sau kiểm chứng ingress, không trust mọi forwarded header. |

Frontend build độc lập backend; đổi VITE env phải build/deploy lại. Same-origin hosting cần route `/api/v1` và `/health` tới backend trước SPA fallback. Health chỉ liveness; cấu hình đúng không đồng nghĩa đã nghiệm thu bản live. Trong quy tắc hiện tại, nếu target là DB chung thì giữ writes false, chỉ đọc.

## Trước chia sẻ hoặc phát hành

Working tree `doc/mayday.sql` hiện không có COPY data. Tuy nhiên **commit `4b4bef9` trong lịch sử vẫn chứa 65 dòng COPY**, trong đó audit trước đã xác định dữ liệu định danh và hash tài khoản. Dọn/xóa file hiện tại hoặc thêm .gitignore không xóa lịch sử. Chưa tự rewrite history, force push hoặc đổi mật khẩu DB chung; việc làm sạch lịch sử và xử lý tài khoản liên quan cần owner/người quản lý DB thực hiện theo phạm vi được phép.

Trước khi đưa lên remote chung: kiểm diff và secrets của toàn bộ phần định đưa lên, không stage .env/node_modules/dist/report local; bảo toàn thay đổi của người khác. Lockfiles và .env.example phải được giữ. Không công bố production-ready khi chưa đối chiếu live, private media, group isolation, TLS/config và scope còn thiếu trong [báo cáo](project-report.md).

## Lỗi và phục hồi

- Mutation timeout có thể xảy ra sau COMMIT: đọc lại đúng ID/trạng thái/payload trước retry. Không tự gửi lại POST. PROMs thiếu operation key thì giữ khóa để đối soát; signup uncertain thử login/liên hệ trước đăng ký lại.
- Media upload trước DB: lỗi trước COMMIT bù trừ asset mới; outcome COMMIT mơ hồ phải giữ asset có thể đã referenced, đối soát bằng quyền được phép. Unlink không tự destroy object, retention chưa mở.
- Transaction luôn rollback/release; rollback lỗi loại connection khỏi pool. SIGINT/SIGTERM đóng HTTP/pool trong giới hạn hiện có. Rollback application theo artifact đã duyệt, không reset schema/data.
- Không log body/token/password/SQL/raw provider errors hoặc ảnh để debug. Bằng chứng mock/clock/fake provider phải có nhãn, không gọi chúng là runtime PG/provider acceptance.
