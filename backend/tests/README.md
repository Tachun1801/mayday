# Backend tests

Bộ 173 case HTTP→PG `test:api` (và `api-contract-runner.test.js`) đã được gỡ ngày 08/12/2026: nó khóa vào DB riêng đã bị bỏ và các kỳ vọng đã lỗi thời sau khi chuyển sang phiên/refresh token. Kiểm thử hiện hành là unit/integration test dùng DB giả trong thư mục này (`npm test`).

`write-policy.test.js` kiểm cấu hình mẫu bật ghi demo nhưng chưa bật kết nối DB, route phân công vẫn cần xác thực khi bật ghi và bị chặn khi chỉ đọc, strict config và barrier mặc định trên các nhóm mutation, whitelist read POST, path/method variations và zero DB/provider calls khi bị chặn. HTTP fixtures cần ghi dùng fake pool và `databaseWriteEnabled:true`; không bật qua env thật. Service tests dùng doubles như trước; không chạy acceptance PG để thử flag.

Từ backend chạy `npm test` (node:test), `npm run lint`; chạy riêng bằng `node --test tests/<file>.test.js`. HTTP tests cần loopback port; không đọc `.env` thật hoặc gọi DB/provider remote.

- Foundation/config/lifecycle/transaction: bootstrap, lỗi, cleanup, BEGIN/COMMIT/ROLLBACK và timeout.
- Auth/signup/profile/patient-web: JWT, quyền reload, ownership, validation, hash invalidation, staff guard và đăng ký.
- Clinical/intake/first-contact/workflow/UAS/lesions: scope, allowlists theo DDL, subtype, duplicate, rollback và queued-lock race doubles.
- Administration/catalog: branch, subset grant, self-lockout và transaction. Regression admin same-branch kiểm cả danh sách/count/phân trang, chi tiết và scope phiên; query chi nhánh không mở rộng phạm vi.
- Media: ảnh tổng hợp, transport giả, private metadata/binary, compensation và ambiguous COMMIT.
- Adapter theo slide/Sheet (`sheet-admin`, `sheet-records`, `sheet-uas`, `sheet-prescriptions`, `sheet-media`, `sheet-media-upload`, `sheet-lesions`, `sheet-labs`): pool và kho ảnh giả; mã lỗi theo bảng chi tiết, trường bị từ chối, quyền `3105`/`3106`, RESTRICT trả `409/2003`, multipart (`multer`) và giới hạn đồng thời dùng chung.
- Mở rộng 62 bảng / 671 cột (`otp-password-recovery`, `notifications`, `forms`, `forms-benh-an`, `custom-records-classify`, `topology-assign`, `profile-avatar`, `clinical-extras-ai`): OTP Telegram, thông báo & tự sinh thông báo, biểu mẫu động `PHAN_LOAI`/`KHAO_SAT`/`BENH_AN` (`RIENG_TU`/`CONG_KHAI` + `copy`), phân loại `medrec01`/`02` & bệnh án `TUY_CHINH` theo `visit_id`, phân công khoa/phòng, avatar nhị phân, đánh giá UAS7 bác sĩ và proxy AI `/ai/predict/image`.
- DB check/verify/patient-access: CLI bằng fake pool; parser DDL khớp 62 bảng / 671 cột, không dùng phần dữ liệu dump.
- Deployment: production/local host/port, CORS allowlist/preflight (JSON/Bearer/media), auth401/error headers, proxy trust và IP login limiter bằng HTTP loopback; không DB/provider thật.

Mock lock/transaction không thay nghiệm thu PostgreSQL constraint/concurrency thật. Browser acceptance nằm ở frontend và dùng API tổng hợp.

- E2E toàn hệ thống (`tests/e2e/`): 6 bộ HTTP E2E chạy qua Express `createApp()` thật kết hợp kho PostgreSQL in-memory có trạng thái (`tests/e2e/helpers/`), kiểm phủ toàn bộ module, quy trình nghiệp vụ đa vai trò, điều kiện biên, race đồng thời và 31 test case tái hiện lỗi thực tế (`[BUG-XX]`). Chạy bằng `node --test tests/e2e/*.e2e.test.js` (không đọc `.env` hay chạm PostgreSQL dùng chung). Xem `tests/e2e/README.md`.

- `nurse-branch-scope.test.js`: phạm vi đọc theo chi nhánh của điều dưỡng (`recordScope`, tìm bệnh nhân, danh sách, lịch sử), đường ghi vẫn nghiêm (`findAccessibleRecord`), vai trò được tạo/sửa bệnh nhân và khóa sửa theo chi nhánh.
