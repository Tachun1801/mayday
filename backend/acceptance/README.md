# PostgreSQL acceptance (opt-in)

Các harness gọi backend/SQL trên bản PostgreSQL riêng đã được owner cho phép ghi dữ liệu. Không thuộc `npm test` mặc định, không đổi schema/grants hoặc dùng DB chung; không đọc ambient DATABASE_URL/.env. Credentials/manifest/actors nằm ngoài Git. Guard trước socket và READ ONLY preflight phải xác minh đúng loopback/database/app role không elevated.

## Harness hiện có

- [api-contract/](api-contract/README.md): bộ chính 173 case chia sáu suite, real Express/PG, media provider giả, JSON/HTML reports, fixture mới có runId/IDs được giữ lại và fingerprint cấu trúc trước/sau. Từ backend: `npm run test:api -- --list`; chạy thật theo README suite.
- `verify-t09-1-pg.mjs`: regression chuyên biệt cho allowed_actions và scope cycle/assessment, dual identity, role không có grant, nhiều hồ sơ MAN/visit, cycle trải nhiều hồ sơ/legacy ngày không gắn record. Giữ vì kiểm các tổ hợp scope riêng; fixture transaction rollback, sequence có thể tăng theo cơ chế PG.

Harness lõi 47 case cũ đã được thay bởi api-contract, không duy trì hai bản cùng luồng. [Kết quả/phạm vi hiện hành](../../doc/testing.md).

## Chạy regression UAS riêng

Từ root repository:

```powershell
$env:MAYDAY_ISOLATED_PG_HARNESS = '1'
node backend/acceptance/verify-t09-1-pg.mjs --run-isolated-pg --scratch-dir '<absolute-private-directory>' --out '<output.json>'
```

Không reset/seed/drop hoặc thêm persistence để làm test đạt. Sai target/schema/role hoặc thiếu cấu hình phải dừng, không fallback. Report không chứa secrets, token, ảnh/private locator hay response bodies. Không coi PG riêng, provider giả hoặc unit PASS là group isolation/live production acceptance.
