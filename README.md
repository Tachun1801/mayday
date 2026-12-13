# DrMayDay / Mayday

Quản lý khám và theo dõi mề đay cấp/mạn: Web cho bác sĩ/nhân viên/quản trị và cổng bệnh nhân. Backend Node.js/Express, frontend React/Vite; database-first trên PostgreSQL hiện hữu.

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

**Database:** theo xác nhận mới nhất của chủ dự án, backend kết nối trực tiếp PostgreSQL dùng chung; được phép thêm/sửa/xóa dữ liệu (khi bật `DATABASE_WRITE_ENABLED=true`) để phát triển và kiểm thử, nhưng **tuyệt đối cấm thay đổi cấu trúc/schema** (không tự tạo DB, import dump, seed, migration, DDL hay `GRANT/REVOKE`). `DATABASE_WRITE_ENABLED=false` mặc định ở `.env.example`.

## Đọc dự án

| Cần tìm | Tài liệu |
|---|---|
| Chức năng đã có, phần thiếu | [Trạng thái dự án](doc/project-report.md) |
| Cấu trúc và cách chạy từng app | [Backend](backend/README.md), [frontend](frontend/README.md) |
| Endpoint, DTO và quyền | [API hiện hành](doc/current-api.md) |
| Schema, ownership và giới hạn DB | [Schema map](doc/project-schema-map.md), [ranh giới DB](doc/database-boundaries.md) |
| Quy tắc lâm sàng và phần cần chốt | [Nghiệp vụ](doc/clinical-policy.md), [bản đồ tự khai](doc/self-report-field-map.md) |
| Test và báo cáo | [Kiểm thử](doc/testing.md) |
| Cấu hình hosting, an toàn trước chia sẻ | [Runbook](doc/production-runbook.md) |
| Context, yêu cầu và nguồn đề bài | [Tài liệu kỹ thuật](doc/README.md), [context](doc/context/README.md) |

Kiểm tra thường ngày: backend `npm test`, `npm run lint`; frontend `npm test`, `npm run lint`, `npm run build`. Bộ `test:api` đã được gỡ (08/12/2026). Không đưa secrets, dữ liệu y tế, `.env`, `node_modules`, build hoặc report local vào Git. Quy tắc cho agent nằm ở [AGENTS.md](AGENTS.md).
