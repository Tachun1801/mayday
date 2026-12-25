# Config

`env.js` kiểm tra `DATABASE_WRITE_ENABLED` chỉ nhận chuỗi `true`/`false`, mặc định false độc lập `DATABASE_ENABLED`. DB-enabled không tự cấp quyền ghi HTTP. Ví dụ public ở `.env.example` bật true cho phát triển/demo (owner yêu cầu 26/12/2026 để lưu phân công Khoa/Phòng); môi trường chỉ đọc cần đặt false. Thay đổi file mẫu không ghi đè `.env` hoặc biến môi trường hosting. Các test HTTP dùng fake pool phải opt-in `createApp({databaseWriteEnabled:true,...})` tường minh nếu kiểm luồng ghi.

Từ 08/12/2026 DB riêng đã được bỏ: backend trỏ DB chung và không còn khóa theo đích kết nối. Ghi dữ liệu (không đổi cấu trúc) vẫn cần bật `DATABASE_WRITE_ENABLED=true` tường minh; Cấu hình demo dùng `true`; sau khi đổi cờ cần khởi động lại backend. `SESSION_CLEANUP_INTERVAL_MINUTES` (0 = tắt, tối đa 1440) và `SESSION_CLEANUP_RETAIN_DAYS` (mặc định 7) điều khiển job dọn refresh token chết.

- `env.js`: đọc backend `.env` dạng KEY=value hoặc URI legacy; process env ưu tiên; validate host/port/DB/TLS mà không lộ giá trị trong lỗi.
- `auth.js`: JWT secret, optional patient signup role, action → permission mapping (`DEFAULT_ACTION_PERMISSIONS` / `RBAC_ACTION_PERMISSIONS`) và helpers `isActionAllowed`/`resolveAllowedActions` dùng chung cho middleware lẫn `user_info.allowed_actions`. Override thay toàn mapping; thiếu action bị từ chối.
- `cloudinary.js`: kiểm tra bộ cloud name/API key/secret phía backend, inject storage khi đủ; không gọi provider lúc import.
- `env.js` (`readAiConfig`): đọc cấu hình tích hợp AI ngoài tùy chọn (`AI_PREDICT_URL` HTTPS hoặc HTTP loopback khi dev, `AI_PREDICT_TIMEOUT_MS` mặc định 5000 ms) để inject vào `integrations/ai-predict.routes.js`.

`env.js` mặc định HOST=0.0.0.0 trong production, loopback trong development; HOST override và PORT của platform được ưu tiên. CORS_ORIGINS là exact origins (production chỉ HTTPS, không wildcard/path/credentials); TRUST_PROXY_HOPS nhận 0..8, mặc định 0. Operator phải kiểm chứng số hop và việc ingress xử lý forwarded headers trước khi bật proxy trust.

Tên biến/placeholder tại [backend .env.example](../../.env.example); default permissions và quy trình audit tại [runbook](../../../doc/production-runbook.md). Không đưa secrets vào VITE hoặc log.
