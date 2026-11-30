# Backend tests

`api-contract-runner.test.js` kiểm CLI opt-in/target guard, HTML escaping và secret scan (kể cả tránh false positive từ tiêu đề “Bearer token”), không mở socket DB. Bộ 173 case HTTP→PG opt-in tách riêng ở [acceptance/api-contract](../acceptance/api-contract/README.md), chạy bằng `npm run test:api`, không thuộc npm test mặc định.

`write-policy.test.js` kiểm strict config và barrier mặc định trên các nhóm mutation, whitelist read POST, path/method variations và zero DB/provider calls khi bị chặn. HTTP fixtures cần ghi dùng fake pool và `databaseWriteEnabled:true`; không bật qua env thật. Service tests dùng doubles như trước; không chạy acceptance PG để thử flag.

Từ backend chạy `npm test` (node:test), `npm run lint`; chạy riêng bằng `node --test tests/<file>.test.js`. HTTP tests cần loopback port; không đọc `.env` thật hoặc gọi DB/provider remote.

- Foundation/config/lifecycle/transaction: bootstrap, lỗi, cleanup, BEGIN/COMMIT/ROLLBACK và timeout.
- Auth/signup/profile/patient-web: JWT, quyền reload, ownership, validation, hash invalidation, staff guard và đăng ký.
- Clinical/intake/first-contact/workflow/UAS/lesions: scope, allowlists theo DDL, subtype, duplicate, rollback và queued-lock race doubles.
- Administration/catalog: branch, subset grant, self-lockout và transaction.
- Media: ảnh tổng hợp, transport giả, private metadata/binary, compensation và ambiguous COMMIT.
- DB check/verify/patient-access: CLI bằng fake pool; parser DDL không dùng phần dữ liệu dump.
- Deployment: production/local host/port, CORS allowlist/preflight (JSON/Bearer/media), auth401/error headers, proxy trust và IP login limiter bằng HTTP loopback; không DB/provider thật.

Mock lock/transaction không thay nghiệm thu PostgreSQL constraint/concurrency thật. Browser acceptance nằm ở frontend và dùng API tổng hợp.
