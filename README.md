# DrMayDay / Mayday

Hệ thống quản lý khám chữa bệnh và theo dõi mề đay cấp tính (`CAP`), mạn tính (`MAN`) và bệnh án biểu mẫu động tùy chỉnh (`TUY_CHINH` / `BENH_AN`): ứng dụng Web giao diện **Clinical Precision** cho bác sĩ/nhân viên y tế/quản trị viên và cổng bệnh nhân `/portal`, đồng thời cung cấp đầy đủ REST API `/api/v1` cho ứng dụng Mobile và cổng proxy tích hợp AI phân tích ảnh tổn thương. Backend Node.js/Express 5, Frontend React 19/Vite; kiến trúc *database-first* trên PostgreSQL dùng chung (**62 bảng / 671 cột / 6 view**).

## Bắt đầu

Yêu cầu Node.js 24+ và npm. Cài theo lockfile, không commit dependencies:

```powershell
cd backend
npm ci
npm run dev
```

Mở terminal khác:

```powershell
cd frontend
npm ci
npm run dev
```

Backend mặc định `http://127.0.0.1:3000`, frontend `http://127.0.0.1:5173`. Lấy cấu hình private từ người phụ trách nhóm; các file `.env.example` chỉ mô tả biến, không có credentials. Giữ `.env` hiện có riêng tư. Business API `/api/v1` cần bật DB và cấu hình JWT; `/health` chỉ xác nhận HTTP hoạt động.

**Database:** theo xác nhận mới nhất của chủ dự án, backend kết nối trực tiếp PostgreSQL dùng chung; được phép thêm/sửa/xóa dữ liệu (khi bật `DATABASE_WRITE_ENABLED=true`) để phát triển và kiểm thử, nhưng **tuyệt đối cấm thay đổi cấu trúc/schema** (không tự tạo DB, import dump, seed, migration, DDL hay `GRANT/REVOKE`). `.env.example` bật `DATABASE_WRITE_ENABLED=true` cho phát triển/demo; mã nguồn vẫn mặc định chỉ đọc nếu thiếu cờ.

## Đọc dự án

| Cần tìm | Tài liệu |
|---|---|
| Chức năng đã có, phần thiếu | [Trạng thái dự án](doc/project-report.md) |
| Cấu trúc và cách chạy từng app | [Backend](backend/README.md), [frontend](frontend/README.md) |
| Endpoint, DTO và quyền | [API hiện hành](doc/current-api.md), [OpenAPI 3.0](doc/openapi.json), [Postman Collection](doc/postman-collection.json) |
| Phần khác biệt / ngoài biên DB của Slide & Sheet | [Đối chiếu Slide/Sheet](doc/slide-gaps.md) |
| Schema, ownership và giới hạn DB | [Schema map 62 bảng](doc/project-schema-map.md), [ranh giới DB](doc/database-boundaries.md) |
| Quy tắc lâm sàng và phần cần chốt | [Nghiệp vụ](doc/clinical-policy.md), [bản đồ tự khai](doc/self-report-field-map.md) |
| Test và báo cáo | [Kiểm thử](doc/testing.md) |
| Cấu hình hosting, an toàn trước chia sẻ | [Runbook](doc/production-runbook.md) |
| Context, yêu cầu và nguồn đề bài | [Tài liệu kỹ thuật](doc/README.md), [context](doc/context/README.md) |

Kiểm tra thường ngày: backend `npm test`, `npm run lint`; frontend `npm test`, `npm run lint`, `npm run build`. Bộ `test:api` đã được gỡ (08/12/2026). Không đưa secrets, dữ liệu y tế, `.env`, `node_modules`, build hoặc report local vào Git. Quy tắc cho agent nằm ở [AGENTS.md](AGENTS.md).
