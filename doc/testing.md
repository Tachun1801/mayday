# Kiểm thử và kết quả nghiệm thu

## Bộ kiểm thử dùng trong dự án

| Bộ | Lệnh (trong thư mục tương ứng) | Môi trường |
|---|---|---|
| Backend unit/integration với doubles | `cd backend`, `npm test`, `npm run lint` | Không kết nối DB thật |
| Frontend unit/render/build | `cd frontend`, `npm test`, `npm run lint`, `npm run build` | Không kết nối DB/provider |
| Browser workflow | Từ frontend: `npm run test:browser -- CAP` (hoặc MAN/PATIENT/CONSULTATION/RECOVERY) | HTTP/Chrome thật với API tổng hợp |

Hướng dẫn chi tiết: [backend tests](../backend/tests/README.md), [frontend tests](../frontend/tests/README.md), [browser](../frontend/scripts/README.md). Không cần thêm framework test.

## Cập nhật 08/12/2026: adapter theo slide/Sheet

- Backend unit **261/261** và lint sạch (gồm `sheet-*.test.js`, pool và kho ảnh giả).
- Từng chạy thật script kiểm sống vào backend trên DB riêng: **223 đạt, 0 lỗi**, 1 cảnh báo đã biết (tên chi nhánh không có UNIQUE). Script và cấu hình DB riêng đã gỡ ngày 08/12; kết quả này không còn tái hiện được trong repo.
- DB chung chỉ được đọc sau mỗi đợt; số đếm các bảng chính khớp baseline (tài khoản 40, hồ sơ 12, `tepdinhkem` 5, đợt tổn thương 4...).
- Lần chạy đầu bị chặn vì `doc/mayday.sql` (44 bảng) lệch DB thật (đã thêm `phiendangnhap`, `refreshtoken`, 2 cột `vaitro`); đã cập nhật dump thành 46 bảng/527 cột rồi mới chạy được.
- 8 case phải sửa kỳ vọng (AUTH-003, 005, 006, 015, 017, 018, 020 và TRACK-010; AUTH-004 chỉ đổi tên mô tả) vì theo quyết định của owner đã đổi hợp đồng: đăng nhập sai tên `3007` (trước `3008`), thiếu/sai kiểu trường đăng nhập `2001`/`2002`, mật khẩu tối thiểu 6 byte (trước 12), username mặc định là số điện thoại, trùng tài khoản `3006`, bệnh nhân không tồn tại `4001`. Ngoài ra fixture đăng ký đổi số điện thoại giả `0000000000` thành số di động hợp lệ vì đăng ký nay kiểm đúng đầu số Việt Nam.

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

Bộ `test:api` (173 case HTTP→PG) đã được gỡ ngày 08/12/2026, cùng thư mục cấu hình ngoài repo. Lý do: nó khóa vào DB riêng đã bỏ, ghi hàng loạt vào dữ liệu nếu trỏ sang DB chung, và nhiều kỳ vọng đã lỗi thời (đăng nhập có `refresh_token`, token cần `sid`). Muốn có lại bộ kiểm HTTP→PG thì phải dựng DB riêng mới và viết lại theo hợp đồng hiện hành.

## Cách đọc kết quả và giới hạn

- Mỗi case có ID, suite, expected/actual HTTP/code, duration và fixture IDs. FAIL là lỗi assertion/request; thiếu fixture tiên quyết là BLOCKED, không tính PASS. Sai preflight chặn toàn bộ suite trước khi ghi; bất kỳ FAIL/BLOCKED/schema drift/output error đều trả exit code khác 0.
- Bảy nhóm `unsupported` là nhóm khả năng chưa hỗ trợ, không phải test giả PASS hoặc case bị skip: dynamic forms; tự khai/draft đầy đủ; OTP/FCM; per-token logout; phiếu chỉ định/DB mapping; assessment/audit/idempotency; group isolation/live/provider thật/AI. Xem [trạng thái](project-report.md) và [ranh giới DB](database-boundaries.md).
- Suite mới kiểm admin/facility/catalog reads và denial; chưa nghiệm thu toàn bộ route quản trị ghi. Browser synthetic không thay API/PG acceptance; media provider giả không thay Cloudinary thật. Không coi test PASS là phê duyệt chuyên môn hoặc production-ready.
- Ngoại lệ contract hiện hữu: patient-not-found trả HTTP 404 không có business code; record-not-found có `4001`. Test xác minh sự vắng mặt của code, không tự sửa backend hoặc bỏ kiểm tra để làm xanh.
- Khi đổi code, chạy lại checks phù hợp và cập nhật kết quả thực tế; các số ở trên là bằng chứng của checkpoint đã chạy, không tự bảo đảm mọi commit tương lai.


## Dọn DB riêng (08/12/2026)

Đã gỡ `slide-live/`, các file `.env` phụ và thư mục cấu hình harness. DB riêng trong Postgres cục bộ chưa bị xóa.

- Khi chạy backend trên DB riêng, đặt `CLOUDINARY_CLOUD_NAME= CLOUDINARY_API_KEY= CLOUDINARY_API_SECRET=` để không đẩy ảnh thử lên Cloudinary thật.
- `frontend/env.example` trùng nội dung `frontend/.env.example`, có thể xóa.

## Việc owner còn phải quyết định

- Slide 10 (thông báo đẩy) và 11 (biểu mẫu động): cần nhóm thêm bảng vào DB chung, hoặc cho phép tạo bảng trên DB riêng.
- ~~Logout/thu hồi phiên: có chuyển sang `phiendangnhap`/`refreshtoken` hay không.~~ *(Đã chốt và hoàn tất từ 08/12/2026.)*
- Đổi mật khẩu Postgres đã lộ; xử lý cảnh báo `npm audit` ở dev dependencies (không dùng `--force` khi chưa hỏi).

- Số test sau khi chuyển sang phiên/refresh token (08/12): backend 270/270, frontend 67/67. Kết quả `test:api` 173/173 ở trên có trước thay đổi này (token không có `sid` và đăng nhập trả thêm `refresh_token`), nên chưa còn đúng; phải sửa lại bộ đó và chạy lại trước khi dùng làm bằng chứng. Luồng phiên đã được chạy thật trên DB chung bằng một tài khoản tổng hợp (login, refresh xoay vòng, dùng lại token cũ bị thu hồi phiên, logout).
- Sau khi thêm job dọn và API thu hồi phiên: backend 274/274. Hai phần này mới có unit test với DB giả; chưa chạy thật trên DB chung vì không có tài khoản admin và job chưa được bật.
- Sau khi chuyển sang bảng response gộp và gỡ `test:api` (08/12): backend 274/274, frontend 67/67, lint backend/frontend sạch, build web đạt. Test mức HTTP kiểm mã công khai qua `publicCode` (`tests/response-codes.test.js` kiểm bảng đổi và mã dự phòng theo status).
- Checkpoint hiện tại (14/12/2026): sau khi hoàn thiện toàn bộ nâng cấp không sửa DB + đợt siết chặt kiểm toán Phase 3 (siết subset quyền `role_permissions`, sửa toàn bộ nhãn đơn vị lâm sàng `editor-fields.js`, quản trị tài khoản bệnh nhân lọc `user_type=patient` phía server & khoa/phòng đa chi nhánh, lọc/chốt kèm lời dặn/xóa hồ sơ `medrec04/12/14`, kiểm tra điều kiện UAS7 `uas701` + lọc `HOP_LE`, gom ảnh 3 mốc + đổi mốc nhanh tổn thương da, lịch sử cờ đỏ phía bác sĩ, cập nhật `doc/openapi.json` & `doc/postman-collection.json`): backend **284/284**, frontend **83/83**, lint backend/frontend sạch, `vite build` sạch không còn cảnh báo chunk `> 500 kB`, 5 luồng browser synthetic (`CAP`, `MAN`, `PATIENT`, `RECOVERY`, `CONSULTATION`) PASS, và `db:check` / `db:verify` chỉ đọc trên DB chung đạt (`46` bảng, `527` cột).
