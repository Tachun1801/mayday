# 11 — Quyết định hiện hành và điểm còn thiếu

## Database và phạm vi owner đã chốt

Quyết định mới nhất của owner (08/12 & 14/12/2026): bản DB riêng đã được gỡ khỏi dự án; backend trỏ trực tiếp DB chung và được phép ghi dữ liệu test/tổng hợp khi bật `DATABASE_WRITE_ENABLED=true`, nhưng **tuyệt đối cấm thay đổi cấu trúc/schema** (không DDL, migration, seed/reset, `GRANT`/`REVOKE` hay import dump). `DATABASE_WRITE_ENABLED=false` vẫn là mặc định trong mã nguồn và `.env.example` (khi tắt, chỉ cho đọc và 3 route phiên `login`/`refresh-token`/`logout`).

Baseline 46 bảng/527 cột (08/12; trước đó 44/507) và view `v_chukytheodoiuas7`. Bản riêng là copy cấu trúc với fixture tổng hợp, không phải copy toàn bộ PII/account dữ liệu chung. Quyền SQL nhóm khác và mapping tenant chưa được xác minh; ownership/doctor/branch không đồng nghĩa group isolation. [Ranh giới DB](../database-boundaries.md) giữ inventory và câu hỏi cho manager.

## Contract đang dùng

- Express/CommonJS, React/Vite/JSX, một pg.Pool; `/api/v1`, envelope code/message/data, success `1000` kể cả create; bigint ID chuỗi, decimal giữ precision. Patient-not-found và record-not-found đều trả `404/4001` (bảng mã chi tiết không có mã riêng cho bệnh nhân).
- Username/SĐT + bcrypt, JWT HS256 15 phút kèm `sid` và `refresh_token` (`phiendangnhap`/`refreshtoken`), token Web trong memory. Reload principal/quyền mỗi request; đổi mật khẩu hoặc thu hồi phiên qua API (`sessions.revoke`) vô hiệu phiên/token. Logout thu hồi phiên trên máy chủ.
- DB role–permission + backend action mapping. Capability luôn đi cùng resource scope; admin không tự được đọc tất cả bệnh án. Admin staff same-branch, subset grants, chặn self role/active, self-delete và own-role mapping; `DELETE /admin/users/:id` cho phép xóa tài khoản trong phạm vi khi không còn bản ghi phụ thuộc (chặn FK `409`), không cho chuyển chi nhánh hay reset mật khẩu người khác.
- Self-report dùng field thật cho CAP/MAN và tiền sử theo cặp, queue chung; patient sửa khi draft chưa visit. Accept nguyên tử tạo initial visit, record `draft → in_progress → completed`, first-exam ghi một lần khi bắt đầu; follow-up trên assigned record.
- Staff visit ghi đúng caller doctor; khóa parent trước child/complete và transaction cha/subtype. Khoa và phòng đều thuộc branch, không có FK phòng→khoa; không dựng hierarchy giả.
- UAS daily today-only Asia/Ho_Chi_Minh, HSS sẩn phù/ISS ngứa 0..3, duplicate denied, generated score do DB tính. Có cycle/link, thuốc tùy chọn và weekly read theo record. N03 nhập/đọc trên bảng thật; AAS/nghiệm pháp không mời tạo lại sau lưu.
- Media private JPEG/PNG/static WebP ≤5 MiB, UI mặc định ≤10 ảnh tuần tự kèm tùy chọn gửi gộp atomic (`POST /image-attachments/upload-multiple`); owner/assigned staff, same-record refs, active recheck dưới lock; binary authorized no-store, không public locator.
- Lost-response readback phải đúng snapshot/ID/owner, không auto retry. PROMs không có operation key bền vững nên uncertain giữ khóa và đối soát thủ công.

[API hiện hành](../current-api.md), [quy tắc nghiệp vụ](../clinical-policy.md) và README module giữ contract cụ thể, trạng thái approved/pending và lock ordering.

## Cập nhật 08/12/2026: adapter theo slide/Sheet

- DB riêng là bản local tạm thời của owner; khi xong owner trỏ lại DB chung và xóa mọi code/cấu hình liên quan DB riêng. Trong lúc đó backend khởi động với `CLOUDINARY_*` để trống để các dòng `tepdinhkem` sao chép không xóa được ảnh thật.
- Slide 1–9 được làm thành adapter mỏng bọc service cũ, dùng mã nội bộ của bảng chi tiết, trả ra bằng bảng gộp từ 08/12 (`1000` kể cả HTTP 201, `3007`/`3008`, `3103`–`3106`, `4xxx`–`8xxx`). Trường Sheet không có cột hoặc trái chính sách bị từ chối `2003`. Xung đột hoặc thiếu chỗ lưu thì không làm, chỉ ghi vào [slide-gaps](../slide-gaps.md).
- Slide 10 (thông báo, 4 API) và slide 11 (biểu mẫu động, 11 API) không làm: DB không có bảng; trùng gap B01/B03/B04 bên dưới.
- Thư viện mới: `multer@2.5.0` cho `POST /image-attachments/upload`.
- Kiểm chứng hiện tại (14/12/2026): **284/284** unit test backend, **83/83** unit/render test frontend, hai lint sạch, `vite build` sạch (đã code-splitting không còn cảnh báo `> 500 kB`), 5 luồng browser synthetic PASS; `db:check` và `db:verify` chỉ đọc trên DB chung đạt (`46` bảng / `527` cột khớp baseline). Lịch sử trước khi gỡ DB riêng (`08/12`): `223` kiểm tra chạy thật (0 lỗi).

## Những gap chưa được tự đóng

| Phần | Tình trạng |
|---|---|
| B01/B02/E02 | Form động, tự khai đầy đủ, draft/snapshot độc lập thiếu persistence/contract phù hợp. Field tự khai hiện có đã làm; xem [field map](../self-report-field-map.md). |
| B03/B04/B05 | Chỉ riêng **B05** (session revocation / refresh token / logout) đã làm 08/12 qua `phiendangnhap`/`refreshtoken`; **B03** (OTP) và **B04** (FCM/notification history) vẫn bị chặn vì DB không có bảng và chưa có provider. |
| B06/B07 | Phiếu chỉ định riêng, DB endpoint mapping và hierarchy theo nguồn chưa có persistence. |
| U05/E01/E05 | Assessment có provenance cycle, durable idempotency/audit chưa đủ schema. |
| Chuyên môn | P05–P08 và các vòng đời mở rộng vẫn cần xác nhận riêng; không coi code/test PASS là clinical approval. |
| Lifecycle/AI | Transfer/reopen/reclassify, version/sign/retention cần policy/mapping; AI ngoài phạm vi. |
| Vận hành | Group isolation/live deployment chưa chứng minh; lịch sử Git còn payload SQL cũ, xem [runbook](../production-runbook.md). |

Các ví dụ slide/workbook về table count, prefix, code1001, ISS/HSS, items/medicines, size upload và status không được dùng để đổi contract im lặng. DDL/code thực tế xác lập hiện trạng, owner xác lập ý định mới; [nguồn](13_SOURCES.md) giữ provenance. Thiếu persistence, policy, provider và kiểm chứng là các loại gap khác nhau, không gộp thành “DB không làm được”.

## Kiểm chứng

Checkpoint lịch sử `30/11` (173 API HTTP→PG riêng, 204 backend unit, 66 frontend unit) đã được cập nhật bởi các đợt kiểm chứng `08/12` và `14/12` ở mục trên. [Kiểm thử](../testing.md) phân biệt evidence PG thật, provider giả và giới hạn hiện có; không tuyên bố toàn bộ yêu cầu nguồn hoặc production hoàn tất.
