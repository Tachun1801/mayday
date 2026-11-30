# App

`write-policy.js` là middleware trên `/api/v1` trước các business router; chỉ literal `databaseWriteEnabled: true` cho phép mutation đi tiếp qua auth/RBAC. Mặc định cho đọc và POST chính xác `/auth/login`, `/patients/first-contact/lookup`; mutation khác `403/3101` với `data:null`, không gọi service/provider. `server.js` truyền cờ từ config; guard không thay quyền PostgreSQL hoặc xác nhận tenant isolation. Tests: `backend/tests/write-policy.test.js` dùng doubles.

`app.js` tạo Express app, gắn request ID nội bộ (`shared/request-log.js`) và inject dependencies; import không mở port hoặc truy vấn DB. Mount `/health`, auth, administration, clinical và media khi có cấu hình; media mount trước clinical để giữ record ID và giới hạn body riêng.

`server.js` đọc config, tạo pool lazy, mở HTTP và đóng HTTP/pool khi SIGINT/SIGTERM hoặc startup lỗi. JSON tối đa 100 KiB; ảnh raw dùng giới hạn 5 MiB riêng. Không gọi provider/DB khi startup. Kiểm tra qua `tests/foundation.test.js`, `server-lifecycle.test.js` và các HTTP tests.

`cors.js` dùng exact-origin allowlist từ config, chạy trước JSON/auth để cả lỗi và preflight có headers phù hợp. Cho phép Bearer, Content-Type, X-File-Name; expose Retry-After, không credentials cookies/wildcard. Origin ngoài danh sách không được cấp browser access; CORS không phải resource authorization. `app.js` chỉ trust số proxy hop được cấu hình; default 0. `tests/deployment.test.js` kiểm tra preflight, auth còn nguyên, lỗi JSON và limiter sau proxy.
