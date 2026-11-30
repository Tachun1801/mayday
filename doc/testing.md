# Kiểm thử và kết quả nghiệm thu

## Bộ kiểm thử dùng trong dự án

| Bộ | Lệnh (trong thư mục tương ứng) | Môi trường |
|---|---|---|
| Backend unit/integration với doubles | `cd backend`, `npm test`, `npm run lint` | Không kết nối DB thật |
| Frontend unit/render/build | `cd frontend`, `npm test`, `npm run lint`, `npm run build` | Không kết nối DB/provider |
| Browser workflow | Từ frontend: `npm run test:browser -- CAP` (hoặc MAN/PATIENT/CONSULTATION/RECOVERY) | HTTP/Chrome thật với API tổng hợp |
| API contract | Từ backend: `npm run test:api -- --list`; chạy thật cần opt-in | Express và PostgreSQL riêng thật, media provider giả |
| Regression UAS chuyên biệt | `backend/acceptance/verify-t09-1-pg.mjs`, opt-in | PG riêng, transaction rollback; kiểm scope/dual identity/role không có grant |

Hướng dẫn chi tiết: [backend tests](../backend/tests/README.md), [API suite](../backend/acceptance/api-contract/README.md), [PG acceptance](../backend/acceptance/README.md), [frontend tests](../frontend/tests/README.md), [browser](../frontend/scripts/README.md). Không cần thêm framework test.

## Kết quả đã xác minh ngày 30/11/2026

| API suite | PASS / tổng |
|---|---:|
| auth: signup, login, profile, password và token | 22/22 |
| access: capability, ownership, admin/catalog reads, validation và write barrier | 28/28 |
| records: tự khai, queue, nhận ca, bắt đầu/tái khám/hoàn tất CAP/MAN | 40/40 |
| clinical: subtype, sinh hiệu, tiền sử, đơn/rollback/hủy và kết quả CLS | 32/32 |
| tracking: UAS7, AAS, PROMs, nghiệm pháp, sàng lọc, concurrency | 31/31 |
| media: private bytes, validation/provider failure, episode/location/photo | 20/20 |
| **Tổng API thật → DB riêng** | **173/173** |

Backend unit **204/204**, frontend unit/render **66/66**, hai lint và frontend build đạt; browser CAP/MAN/PATIENT/CONSULTATION/RECOVERY đạt. Build 146 modules có cảnh báo chunk khoảng 552 kB, chưa tối ưu bundle ngoài phạm vi.

PG preflight READ ONLY xác minh đúng loopback, database/app role riêng không elevated, 44 bảng/507 cột khớp DDL. Fingerprint columns/constraints/indexes/triggers/views/functions trước/sau không đổi. Không kết nối hoặc ghi DB chung; không DDL/migration/reset/SQL GRANT. Trước bộ 173 case đã có probe 47 kiểm tra lõi trên PG riêng; không còn giữ harness/báo cáo trùng vì bộ hiện tại bao phủ các luồng đó.

Run API đã nghiệm thu: `e6eb56f0-cef8-4185-a881-9883ac54cc90`. JSON và HTML local nằm ở `backend/acceptance-results/<runId>.*` (Git ignored). Fixture mới được giữ để tái hiện và có IDs trong report; provider ảnh in-memory mất khi tiến trình test kết thúc. Artifact không chứa token/password/URI/hash/locator hoặc response body.

Lịch sử nghiệm thu 29/11 ghi nhận 60 nhóm case hỗn hợp trên PG riêng 17.9 và Cloudinary thật (55 trực tiếp, 5 có synthetic clock/stub/loopback fault). Đây là bằng chứng lịch sử của checkpoint đó, không phải xác nhận provider/live deployment trong lượt test 173 case hiện tại. Bản riêng là bản sao cấu trúc cùng fixture tổng hợp, không phải bản sao toàn bộ dữ liệu bệnh nhân/tài khoản DB chung.

## Chạy API local

Từ `backend`:

```powershell
npm run test:api -- --list
$env:MAYDAY_ISOLATED_PG_HARNESS = '1'
npm run test:api -- --run-isolated-pg --scratch-dir '<absolute-private-directory>' --out-dir acceptance-results
# Chọn một hoặc nhiều suite:
npm run test:api -- --run-isolated-pg --scratch-dir '<absolute-private-directory>' --suite auth,records --out-dir acceptance-results
```

Các file credentials/manifest/actors nằm ngoài Git, lấy qua kênh riêng của nhóm. Runner tự mở Express loopback/port ngẫu nhiên và đóng cuối lượt, không dùng `.env` hoặc ambient DATABASE_URL, không dừng backend dev và không nhận target URL tùy ý. Guard khóa đúng bản riêng đã xác minh; không nới guard hoặc đổi đích sang DB chung nếu thiếu cấu hình. [README suite](../backend/acceptance/api-contract/README.md) ghi format private config, fixture và report.

## Cách đọc kết quả và giới hạn

- Mỗi case có ID, suite, expected/actual HTTP/code, duration và fixture IDs. FAIL là lỗi assertion/request; thiếu fixture tiên quyết là BLOCKED, không tính PASS. Sai preflight chặn toàn bộ suite trước khi ghi; bất kỳ FAIL/BLOCKED/schema drift/output error đều trả exit code khác 0.
- Bảy nhóm `unsupported` là nhóm khả năng chưa hỗ trợ, không phải test giả PASS hoặc case bị skip: dynamic forms; tự khai/draft đầy đủ; OTP/FCM; per-token logout; phiếu chỉ định/DB mapping; assessment/audit/idempotency; group isolation/live/provider thật/AI. Xem [trạng thái](project-report.md) và [ranh giới DB](database-boundaries.md).
- Suite mới kiểm admin/facility/catalog reads và denial; chưa nghiệm thu toàn bộ route quản trị ghi. Browser synthetic không thay API/PG acceptance; media provider giả không thay Cloudinary thật. Không coi test PASS là phê duyệt chuyên môn hoặc production-ready.
- Ngoại lệ contract hiện hữu: patient-not-found trả HTTP 404 không có business code; record-not-found có `4001`. Test xác minh sự vắng mặt của code, không tự sửa backend hoặc bỏ kiểm tra để làm xanh.
- Khi đổi code, chạy lại checks phù hợp và cập nhật kết quả thực tế; các số ở trên là bằng chứng của checkpoint đã chạy, không tự bảo đảm mọi commit tương lai.
