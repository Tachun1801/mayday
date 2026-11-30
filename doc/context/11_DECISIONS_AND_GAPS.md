# 11 — Quyết định hiện hành và điểm còn thiếu

## Database và phạm vi owner đã chốt

Quyết định cuối 30/11/2026 thay chỉ dẫn READ ONLY DB riêng trước đó: DB riêng dùng như DB phát triển/test bình thường, được thêm/sửa/xóa dữ liệu; **cả hai DB không thay cấu trúc**, DB chung vẫn tuyệt đối cấm ghi dữ liệu. Không tự tạo DB, thêm migration/storage, GRANT/REVOKE/RLS hoặc import dump. `.env` phát triển riêng đã trỏ bản sao và bật HTTP writes sau xác minh target; source/example mặc định false, shared-readonly config giữ nguyên. Không tự deploy hoặc chuyển sang DB chung.

Baseline 44 bảng/507 cột và view `v_chukytheodoiuas7`. Bản riêng là copy cấu trúc với fixture tổng hợp, không phải copy toàn bộ PII/account dữ liệu chung. Quyền SQL nhóm khác và mapping tenant chưa được xác minh; ownership/doctor/branch không đồng nghĩa group isolation. [Ranh giới DB](../database-boundaries.md) giữ inventory và câu hỏi cho manager.

## Contract đang dùng

- Express/CommonJS, React/Vite/JSX, một pg.Pool; `/api/v1`, envelope code/message/data, success `1000` kể cả create; bigint ID chuỗi, decimal giữ precision. Ngoại lệ patient-not-found hiện không có code, record-not-found có `4001`.
- Username/bcrypt, JWT HS256 15 phút, token Web trong memory. Reload principal/quyền mỗi request; password đổi vô hiệu JWT qua credential version. Logout thiết bị không revoke từng token.
- DB role–permission + backend action mapping. Capability luôn đi cùng resource scope; admin không tự được đọc tất cả bệnh án. Admin staff same-branch, subset grants, chặn self role/active và own-role mapping; không hard-delete/branch transfer/reset người khác.
- Self-report dùng field thật cho CAP/MAN và tiền sử theo cặp, queue chung; patient sửa khi draft chưa visit. Accept nguyên tử tạo initial visit, record `draft → in_progress → completed`, first-exam ghi một lần khi bắt đầu; follow-up trên assigned record.
- Staff visit ghi đúng caller doctor; khóa parent trước child/complete và transaction cha/subtype. Khoa và phòng đều thuộc branch, không có FK phòng→khoa; không dựng hierarchy giả.
- UAS daily today-only Asia/Ho_Chi_Minh, HSS sẩn phù/ISS ngứa 0..3, duplicate denied, generated score do DB tính. Có cycle/link, thuốc tùy chọn và weekly read theo record. N03 nhập/đọc trên bảng thật; AAS/nghiệm pháp không mời tạo lại sau lưu.
- Media private JPEG/PNG/static WebP ≤5 MiB, UI ≤10 ảnh tuần tự; owner/assigned staff, same-record refs, active recheck dưới lock; binary authorized no-store, không public locator.
- Lost-response readback phải đúng snapshot/ID/owner, không auto retry. PROMs không có operation key bền vững nên uncertain giữ khóa và đối soát thủ công.

[API hiện hành](../current-api.md), [quy tắc nghiệp vụ](../clinical-policy.md) và README module giữ contract cụ thể, trạng thái approved/pending và lock ordering.

## Những gap chưa được tự đóng

| Phần | Tình trạng |
|---|---|
| B01/B02/E02 | Form động, tự khai đầy đủ, draft/snapshot độc lập thiếu persistence/contract phù hợp. Field tự khai hiện có đã làm; xem [field map](../self-report-field-map.md). |
| B03/B04/B05 | OTP/FCM/provider/history/session-revocation bền vững còn thiếu; không thay bằng storage tự chế. |
| B06/B07 | Phiếu chỉ định riêng, DB endpoint mapping và hierarchy theo nguồn chưa có persistence. |
| U05/E01/E05 | Assessment có provenance cycle, durable idempotency/audit chưa đủ schema. |
| Chuyên môn | P05–P08 và các vòng đời mở rộng vẫn cần xác nhận riêng; không coi code/test PASS là clinical approval. |
| Lifecycle/AI | Transfer/reopen/reclassify, version/sign/retention cần policy/mapping; AI ngoài phạm vi. |
| Vận hành | Group isolation/live deployment chưa chứng minh; lịch sử Git còn payload SQL cũ, xem [runbook](../production-runbook.md). |

Các ví dụ slide/workbook về table count, prefix, code1001, ISS/HSS, items/medicines, size upload và status không được dùng để đổi contract im lặng. DDL/code thực tế xác lập hiện trạng, owner xác lập ý định mới; [nguồn](13_SOURCES.md) giữ provenance. Thiếu persistence, policy, provider và kiểm chứng là các loại gap khác nhau, không gộp thành “DB không làm được”.

## Kiểm chứng

Checkpoint 30/11: 173 API HTTP→PG riêng, 204 backend unit, 66 frontend unit/render, năm browser synthetic và lint/build đạt. Schema fingerprint trước/sau không đổi; không kết nối DB chung. [Kiểm thử](../testing.md) phân biệt evidence PG thật, provider giả và checkpoint provider thật lịch sử; không tuyên bố toàn bộ yêu cầu nguồn hoặc production hoàn tất.
