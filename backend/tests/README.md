# Backend tests

Bộ 173 case HTTP→PG `test:api` (và `api-contract-runner.test.js`) đã được gỡ ngày 08/12/2026: nó khóa vào DB riêng đã bị bỏ và các kỳ vọng đã lỗi thời sau khi chuyển sang phiên/refresh token. Kiểm thử hiện hành là unit/integration test dùng DB giả trong thư mục này (`npm test`).

`write-policy.test.js` kiểm strict config và barrier mặc định trên các nhóm mutation, whitelist read POST, path/method variations và zero DB/provider calls khi bị chặn. HTTP fixtures cần ghi dùng fake pool và `databaseWriteEnabled:true`; không bật qua env thật. Service tests dùng doubles như trước; không chạy acceptance PG để thử flag.

Từ backend chạy `npm test` (node:test), `npm run lint`; chạy riêng bằng `node --test tests/<file>.test.js`. HTTP tests cần loopback port; không đọc `.env` thật hoặc gọi DB/provider remote.

- Foundation/config/lifecycle/transaction: bootstrap, lỗi, cleanup, BEGIN/COMMIT/ROLLBACK và timeout.
- Auth/signup/profile/patient-web: JWT, quyền reload, ownership, validation, hash invalidation, staff guard và đăng ký.
- Clinical/intake/first-contact/workflow/UAS/lesions: scope, allowlists theo DDL, subtype, duplicate, rollback và queued-lock race doubles.
- Administration/catalog: branch, subset grant, self-lockout và transaction.
- Media: ảnh tổng hợp, transport giả, private metadata/binary, compensation và ambiguous COMMIT.
- Adapter theo slide/Sheet (`sheet-admin`, `sheet-records`, `sheet-uas`, `sheet-prescriptions`, `sheet-media`, `sheet-media-upload`, `sheet-lesions`): pool và kho ảnh giả; mã lỗi theo bảng chi tiết, trường bị từ chối, quyền `3105`/`3106`, RESTRICT trả `409/2003`, multipart (`multer`) và giới hạn đồng thời dùng chung.
- DB check/verify/patient-access: CLI bằng fake pool; parser DDL không dùng phần dữ liệu dump.
- Deployment: production/local host/port, CORS allowlist/preflight (JSON/Bearer/media), auth401/error headers, proxy trust và IP login limiter bằng HTTP loopback; không DB/provider thật.

Mock lock/transaction không thay nghiệm thu PostgreSQL constraint/concurrency thật. Browser acceptance nằm ở frontend và dùng API tổng hợp.
