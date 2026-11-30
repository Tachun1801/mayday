# Config

`env.js` kiểm tra `DATABASE_WRITE_ENABLED` chỉ nhận chuỗi `true`/`false`, mặc định false độc lập `DATABASE_ENABLED`. DB-enabled không tự cấp quyền ghi HTTP. Ví dụ public ở `.env.example` giữ false; không đổi env/secret live. Các test HTTP dùng fake pool phải opt-in `createApp({databaseWriteEnabled:true,...})` tường minh nếu kiểm luồng ghi.

Khi DB enabled + write enabled, chỉ cho bản sao `mayday_test_20261129_2238` tại loopback:5432 với app user `mayday_app_20261129_2238`; đích khác fail startup trước khi mở kết nối. Đây là chốt theo bản sao đã xác minh hiện tại, không cấp quyền DDL hoặc tự cho phép DB clone khác. Đổi về shared DB phải tắt cờ ghi; không fallback ngầm nếu local unavailable.

- `env.js`: đọc backend `.env` dạng KEY=value hoặc URI legacy; process env ưu tiên; validate host/port/DB/TLS mà không lộ giá trị trong lỗi.
- `auth.js`: JWT secret, optional patient signup role, action → permission mapping (`DEFAULT_ACTION_PERMISSIONS` / `RBAC_ACTION_PERMISSIONS`) và helpers `isActionAllowed`/`resolveAllowedActions` dùng chung cho middleware lẫn `user_info.allowed_actions`. Override thay toàn mapping; thiếu action bị từ chối.
- `cloudinary.js`: kiểm tra bộ cloud name/API key/secret phía backend, inject storage khi đủ; không gọi provider lúc import.

`env.js` mặc định HOST=0.0.0.0 trong production, loopback trong development; HOST override và PORT của platform được ưu tiên. CORS_ORIGINS là exact origins (production chỉ HTTPS, không wildcard/path/credentials); TRUST_PROXY_HOPS nhận 0..8, mặc định 0. Operator phải kiểm chứng số hop và việc ingress xử lý forwarded headers trước khi bật proxy trust.

Tên biến/placeholder tại [backend .env.example](../../.env.example); default permissions và quy trình audit tại [runbook](../../../doc/production-runbook.md). Không đưa secrets vào VITE hoặc log.
