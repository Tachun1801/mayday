# Health & Live OpenAPI Metadata

- `health.routes.js` & `health.controller.js`: khai báo `GET /health` trả `{ status: 'ok' }` công khai cho liveness HTTP (không truy vấn DB, không biểu thị readiness DB; kiểm thử ở `backend/tests/foundation.test.js`).
- `openapi.routes.js`: khai báo `GET /api/v1/openapi.json` (Bearer, chỉ nhân viên `req.auth.staff_id`) đọc và cache theo `mtimeMs` tài liệu hợp đồng `doc/openapi.json`, trả `{ info, total_paths, tags_summary, paths }` phục vụ trình tra cứu trực tiếp trên trang `/system`.
