# Backend

**Quy tắc owner mới nhất 30/11:** DB riêng được dùng như DB phát triển/test bình thường, gồm thêm/sửa/xóa dữ liệu; tuyệt đối không đổi schema. DB chung vẫn cấm ghi dữ liệu và đổi schema. Mặc định write barrier vẫn tắt ghi; chỉ bật trên bản riêng đã xác minh, không fallback sang DB chung. Chỉ dẫn này thay lệnh cấm ghi DB riêng trước đó.

**Bộ test API luyện bảo vệ:** `npm run test:api -- --list` liệt kê case; chạy thật cần opt-in và cấu hình private. Sáu suite HTTP/PG có báo cáo JSON/HTML; [hướng dẫn](acceptance/api-contract/README.md). `npm test` vẫn chỉ unit/mock, không tự ghi DB.

Từ đợt review 30/11, HTTP API mặc định **chỉ đọc**: `DATABASE_WRITE_ENABLED=false`. Chỉ GET/HEAD/OPTIONS, POST login và POST first-contact lookup đi tiếp; các mutation trả `403/3101` trước DB/provider. Sau khi owner nhắc lại yêu cầu dùng DB riêng, cấu hình local riêng tư đã chuyển sang bản sao `mayday_test_20261129_2238` ở loopback, app role tương ứng, cho ghi dữ liệu để phát triển. Config từ chối startup nếu bật ghi trên đích khác bản sao đã xác minh; DB chung chỉ được đọc. Không đổi schema hoặc ghi DB chung. Cờ này không cách ly dữ liệu giữa các nhóm hoặc hạn chế SQL client khác.

Express 5/CommonJS, Node.js 24+, REST `/api/v1`. Một `pg.Pool` dùng chung; SQL tham số hóa nằm trong repository, nghiệp vụ/transaction trong service.

## Chạy và kiểm tra

Từ `backend/`: `npm ci`, `npm run dev` (hoặc `npm start`), `npm run lint`, `npm test`. Tests dùng mock/fake và HTTP loopback, không DB remote.

Cấu hình theo [.env.example](.env.example), không ghi đè `.env` riêng tư. `DATABASE_ENABLED=false` mặc định; business routes chỉ mount khi có pool và `JWT_SECRET` tối thiểu 32 bytes. `PATIENT_SIGNUP_ROLE_ID` bật signup/first-contact với role đã có. Cloudinary cần đủ ba biến cấu hình phía backend. `/health` không kiểm tra DB/provider.

## Cấu trúc

- [src/](src/README.md): app, config, database, modules và shared.
- [scripts/](scripts/README.md): công cụ DB opt-in; không tự chạy khi startup/test.
- [tests/](tests/README.md): kiểm thử API, nghiệp vụ, bảo mật và transaction bằng doubles.

Pool lazy, tối đa 10 kết nối, connect timeout 5s/query timeout 10s; shutdown đóng HTTP/pool trong giới hạn 10s. Chỉ DB endpoint hiện có được phép `sslmode=disable`; TLS endpoint khác phải xác minh certificate, không gửi startup `statement_timeout`.

## Triển khai và tài liệu

Root hosting `backend`, Node 24.x, build `npm ci --omit=dev`, start `npm start`, health `/health`. DB/JWT/CORS/proxy/provider phải cấu hình riêng tư theo [runbook](../doc/production-runbook.md), không tự mở ghi trên DB chung.

[API](../doc/current-api.md), [trạng thái](../doc/project-report.md), [kiểm thử](../doc/testing.md), [API suite](acceptance/api-contract/README.md). Không migration/seed/schema sync; nghiệm thu PG riêng không thay chứng nhận production hoặc provider thật.
