# Backend

**Quy tắc owner hiện hành (cập nhật 16/12/2026):** Bản DB riêng đã được gỡ khỏi dự án; backend kết nối trực tiếp PostgreSQL dùng chung (**`62` bảng / `671` cột / `6` view** khớp `100%` với [mayday.sql](../doc/mayday.sql) qua `npm run db:verify`). Được phép ghi dữ liệu nghiệp vụ/test khi bật tường minh `DATABASE_WRITE_ENABLED=true`, nhưng **tuyệt đối không thay đổi cấu trúc/schema** (không DDL, migration, seed, `GRANT`/`REVOKE` hay dựng DB thay thế).

Cấu hình mẫu `.env.example` bật tường minh `DATABASE_WRITE_ENABLED=true` cho phát triển/demo để lưu nghiệp vụ, bao gồm phân công Khoa/Phòng. Với `.env` hiện có hoặc biến môi trường trên hosting, đặt cờ này thành `true` rồi khởi động lại backend; cập nhật Git không tự thay cấu hình hosting. Mã nguồn vẫn mặc định **chỉ đọc** khi thiếu cờ hoặc đặt `DATABASE_WRITE_ENABLED=false`: chỉ GET/HEAD/OPTIONS, `POST /api/v1/patients/first-contact/lookup` và 3 route phiên `/auth/login`, `/auth/refresh-token`, `/auth/logout` (chỉ ghi bảng phiên qua hàm DB) đi tiếp; mọi mutation nghiệp vụ khác bị chặn `403` (`1009`) trước khi chạm DB/provider. Cờ này chỉ là lớp chắn tầng HTTP, không cách ly dữ liệu giữa các nhóm hoặc hạn chế SQL client khác.

Express 5/CommonJS, Node.js 24+, REST `/api/v1`. Một `pg.Pool` dùng chung; SQL tham số hóa nằm trong repository, nghiệp vụ/transaction trong service.

## Chạy và kiểm tra

Từ `backend/`: `npm ci`, `npm run dev` (hoặc `npm start`), `npm run lint`, `npm test`. Tests dùng mock/fake và HTTP loopback, không chạm DB thật. Kiểm tra kết nối và đối chiếu cấu trúc DB dùng chung ở chế độ chỉ đọc (`BEGIN TRANSACTION READ ONLY`): `npm run db:check` và `npm run db:verify`.

Cấu hình theo [.env.example](.env.example), không ghi đè `.env` riêng tư. `DATABASE_ENABLED=false` mặc định; business routes chỉ mount khi có pool và `JWT_SECRET` tối thiểu 32 bytes. `PATIENT_SIGNUP_ROLE_ID` bật signup/first-contact với role đã có. Cloudinary cần đủ ba biến cấu hình phía backend. `/health` không kiểm tra DB/provider.

## Cấu trúc

- [src/](src/README.md): app, config, database, modules và shared.
- [scripts/](scripts/README.md): công cụ DB opt-in; không tự chạy khi startup/test.
- [tests/](tests/README.md): kiểm thử API, nghiệp vụ, bảo mật và transaction bằng doubles.

Pool lazy, tối đa 10 kết nối, connect timeout 5s/query timeout 10s; shutdown đóng HTTP/pool trong giới hạn 10s. Chỉ DB endpoint hiện có được phép `sslmode=disable`; TLS endpoint khác phải xác minh certificate, không gửi startup `statement_timeout`.

## Triển khai và tài liệu

Root hosting `backend`, Node 24.x, build `npm ci --omit=dev`, start `npm start`, health `/health`. DB/JWT/CORS/proxy/provider phải cấu hình riêng tư theo [runbook](../doc/production-runbook.md); chỉ bật `DATABASE_WRITE_ENABLED=true` khi chủ đích cho phép ghi dữ liệu.

[API](../doc/current-api.md), [trạng thái](../doc/project-report.md), [kiểm thử](../doc/testing.md). Không migration/seed/schema sync; unit test với doubles không thay thế kiểm thử live trên DB và Cloudinary thật.
