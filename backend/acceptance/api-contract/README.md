# API contract integration suite

Bộ test dành cho contract hiện tại của Mayday: Express/CommonJS, `/api/v1`, username/password, ID chuỗi, decimal chuỗi, CAP/MAN cố định và schema PostgreSQL hiện hữu. Dùng Node 24 `node:test` + `fetch`, không thêm Jest/Supertest hoặc dependency. Các case gọi HTTP vào **backend Express thật**, dùng repository/service/pool thật; chỉ provider ảnh là adapter giả trong memory.

## Phạm vi

| Suite | Mã case | Nội dung |
|---|---|---|
| auth | AUTH-* | Signup fixture, login, token, profile, password validation/invalidation, lỗi input, chống mass assignment và signup limiter |
| access | ACCESS-* | RBAC, ownership, doctor assignment, admin/facility/catalog reads, pagination/IDs, HTTP write barrier và capability override |
| records | REC-CAP-*, REC-MAN-* | Tự khai/tiền sử, queue, race nhận ca, bắt đầu/tái khám/hoàn tất, first-exam timestamp, completed và patient readback |
| clinical | CLIN-CAP-*, CLIN-MAN-* | Nội dung/subtype, false/zero/decimal, sinh hiệu/tiền sử, đơn/items/stop instructions/hủy/rollback và kết quả CLS |
| tracking | TRACK-* | Cycle/daily concurrent duplicates, thuốc/generated score, tổng tuần đủ/thiếu ngày/scope, AAS/PROMs/nghiệm pháp/sàng lọc và race complete/child |
| media | MEDIA-* | Upload/private bytes/IDOR, validation/size/provider failure, episode/location/photo/patch và completed |

`--list` là nguồn số lượng và danh mục hiện tại. Một case có thể có nhiều HTTP assertion khi cần chứng minh một invariant (ví dụ rollback cần kiểm trước/sau). Không coi số case là thước đo đầy đủ tính năng. Admin/facility/catalog **writes** vẫn do bộ unit hiện có kiểm; suite này chưa nghiệm thu toàn bộ các route quản trị ghi. Trình duyệt/UI dùng bộ `frontend/scripts/browser-workflow.js` riêng.

Các chức năng thiếu schema/provider được ghi trong mục `unsupported` của JSON/HTML, **không tạo test giả PASS**: dynamic forms, OTP/FCM, per-token logout, phiếu chỉ định riêng, audit/idempotency bền vững, assessment tuần có cycle provenance. Không test việc cô lập nhóm qua shared DB hoặc live deployment.

## Chạy local

Từ thư mục `backend`:

```powershell
# Chỉ liệt kê; không đọc credentials, kết nối DB hoặc tạo fixture.
npm run test:api -- --list
npm run test:api -- --list --suite auth,records

# Thư mục private đã có local_secrets.json, manifest.json và test_actors.json.
# Không đặt DATABASE_URL trên dòng lệnh hoặc copy secrets vào repo.
$env:MAYDAY_ISOLATED_PG_HARNESS = '1'
npm run test:api -- --run-isolated-pg --scratch-dir '<absolute-private-directory>' --out-dir acceptance-results

# Chọn một hoặc nhiều suite; mỗi lần tự tạo patient/record tổng hợp mới.
npm run test:api -- --run-isolated-pg --scratch-dir '<absolute-private-directory>' --suite tracking,media --out-dir acceptance-results
```

Runner khởi động Express trên loopback/port ngẫu nhiên rồi đóng server/pool cuối lượt. Không cần dừng backend dev; **không nhận URL tùy ý** vì không thể xác minh DB của một server ngoài. Không dùng `.env`, ambient `DATABASE_URL`, DB chung hoặc auto fallback. Mỗi suite có instance Express riêng để reset limiter trong memory; không reset DB. JWT được xác minh thật bằng secret private hiện hữu, role/permissions có sẵn và được reload từ DB. Case ACCESS-062 cố ý override một capability trong config của instance kiểm thử riêng, không sửa grants trong DB.

Đích được khóa vào bản riêng đã nghiệm thu `127.0.0.1:5432`, database `mayday_test_20261129_2238`, app role `mayday_app_20261129_2238`, cùng manifest. URL chỉ cho phép query `sslmode=disable` hiện có. Trước mọi ghi: READ ONLY xác minh DB/user/address/port và role không elevated, 44 bảng/507 cột khớp DDL. Sau test so fingerprint columns/constraints/indexes/triggers/views/functions. Không chạy DDL/migration/reset/SQL GRANT hoặc nạp dump. Đổi bản riêng cần sửa guard/test và xác minh lại rõ ràng; không nới guard chỉ để chạy được.

Các file cấu hình chỉ đặt ngoài repo. Adapter dùng đúng format private đã có, tối thiểu:

```text
local_secrets.json:
  databaseUrl: URI bản riêng (giữ bí mật, password phải được URL-encode)
  jwtSecret: secret tối thiểu 32 byte, dùng cho tiến trình test tự khởi động
  appPassword: password app role, dùng bổ sung cho secret scan
manifest.json:
  target: { dbName: "mayday_test_20261129_2238", appUser: "mayday_app_20261129_2238", port: 5432 }
test_actors.json:
  password: mật khẩu riêng của các actor fixture hiện hữu
  staff: { DOCTOR_A1: { username: ... }, DOCTOR_A2: { username: ... }, ADMIN_A: { username: ... } }
```

Các actor này phải là tài khoản fixture trên bản riêng: doctor A1 có quyền lâm sàng/catalog cần thiết, doctor A2 là bác sĩ khác chưa được gán các ca mới, admin A có quyền đọc account/role/permission/facility/catalog. Adapter hiện dùng một password chung cho bộ actor fixture lịch sử; không áp đặt quy tắc này lên tài khoản ứng dụng. Patient signup role hiện là ID `4`, phải có grants hiện hữu phù hợp; harness không tự cấp lại quyền. Thiếu actor/grant báo FAIL/BLOCKED để xử lý cấu hình, không sửa schema.

## Fixtures, báo cáo và lỗi

- Tạo hai bệnh nhân tổng hợp qua signup API; dùng actor doctor A1/A2 và admin A đã có trong cấu hình private. Không promote tài khoản hoặc sửa role/grants cũ. Chỉ test ghi vào dữ liệu do lượt chạy tạo.
- Chỉ riêng case tuần UAS đủ 7 ngày dùng INSERT fixture lịch sử trong transaction, gắn patient/record/cycle mới; đây không phải API backfill. Luồng còn lại gọi HTTP. Fixture **giữ lại** để tái hiện, không DELETE cleanup/reset; report lưu runId và IDs. Provider giả bị hủy khi tiến trình kết thúc nên ảnh fixture không phải asset Cloudinary thật để xem lại sau lượt chạy.
- `<runId>.json` và `<runId>.html` trong thư mục output ignored. Có case ID/suite/title/status/duration/HTTP actual+expected/fixture IDs, preflight/schema fingerprints và unsupported. Không ghi token/password/DB URI/hash/locator/response body. HTML chỉ có text đã escape, không script.
- Case lỗi là FAIL; case không có fixture tiên quyết là BLOCKED (Node hiện SKIP nhưng report không tính PASS). Runner tiếp tục các case độc lập. Sai preflight/actors làm toàn bộ case BLOCKED. Bất kỳ FAIL/BLOCKED/schema drift/output error trả exit code khác 0.
- Contract lỗi hiện hữu có ngoại lệ: patient-not-found trả 404 nhưng không có business `code`; test xác minh **code vắng mặt**, không tự gán `4001`. Record-not-found có `4001`. Route chưa có không được dùng như một chức năng đã hỗ trợ.

## File và kiểm tra runner

- `helpers.mjs`: CLI/target guard, secret scan và report HTML.
- `environment.mjs`: preflight, real Express/PG/media adapter, HTTP assertions và fixtures.
- `auth/access/records/clinical/tracking/media.mjs`: định nghĩa case, không chạy DB khi import/list.
- `run.mjs`: chọn suite, Node test runner, xử lý FAIL/BLOCKED và artifacts.
- `backend/tests/api-contract-runner.test.js`: regression guard/CLI/escaping/redaction, chạy với npm test mặc định và không cần DB.

Từ `backend`: `node --test tests/api-contract-runner.test.js`, `npm run lint`. Bộ PG opt-in không thuộc `npm test`; không đổi test expectation để che lỗi backend. Nếu khác contract, đọc nguồn/API trước rồi ghi rõ lý do sửa test hoặc lỗi ứng dụng.
