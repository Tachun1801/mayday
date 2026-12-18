# Trạng thái HTTP & Live OpenAPI Explorer

- `system.api.js` gọi `/health`; `SystemStatus.jsx` hiển thị loading/success/error/retry, abort và aria-live. Health URL tách khỏi business prefix, hỗ trợ `VITE_HEALTH_URL` override (chỉ xác nhận process HTTP, không biểu thị DB/provider readiness; URL tests ở `frontend/tests/health-url.test.js`).
- `OpenApiExplorerPanel.jsx`: khi người dùng đang đăng nhập là nhân viên y tế (`session.user.staff_id`), `SystemStatus.jsx` hiển thị thêm Trình tra cứu trực tiếp hợp đồng OpenAPI 3.0 (`GET /api/v1/openapi.json`) có bộ lọc theo nhóm nghiệp vụ/Slide, HTTP method và từ khóa đường dẫn.
