# Trạng thái dự án DrMayDay

Cập nhật 14/12/2026, dựa trên code, routes, DDL và kiểm thử thực chạy. Phần lõi + các adapter theo Google Sheet (Slide 1–11) + giao diện Web tương ứng đã hoàn thiện theo cấu trúc PostgreSQL dùng chung mới (**62 bảng / 663 cột / 6 view**). Chưa tuyên bố toàn bộ yêu cầu nguồn (`medrec02` chờ quy tắc lâm sàng bác sĩ, `ansimg*`/`assign_user` chưa có bảng/cột), group isolation hoặc bản deploy live đã hoàn tất.

## Công nghệ và database

- Backend Express 5/CommonJS, frontend React 19/Vite/JSX, React Router/Axios; Node 24+, REST `/api/v1` và envelope `code/message/data`.
- Modular monolith, feature-first; controller → service → repository; một pg.Pool. Frontend chỉ gọi HTTP.
- DDL baseline **62 bảng / 663 cột** và **6 view** (`v_chukytheodoiuas7`, `v_phiendangnhap_hieu_luc`, `v_hosobenhan_hieu_luc`, `v_doi_chieu_phan_loai`, `v_thietbinhanthongbao_hieu_luc`, `v_chidinhcanlamsang_tong_quan`), không có COPY data.
- Quyết định chủ dự án mới nhất (08/12 & 14/12): DB riêng đã được gỡ, backend trỏ trực tiếp DB chung; được phép ghi dữ liệu test (`INSERT`/`UPDATE`/`DELETE`) khi bật `DATABASE_WRITE_ENABLED=true`, nhưng **tuyệt đối cấm thay đổi cấu trúc/schema** (không DDL, migration, seed, `GRANT`/`REVOKE`). `DATABASE_WRITE_ENABLED=false` vẫn là mặc định trong source và `.env.example`.

## Chức năng đã triển khai

| Nhóm | Hành vi hiện có |
|---|---|
| Tài khoản | Signup bệnh nhân bằng username/SĐT/password, login 1 thiết bị (tạo phiên `phiendangnhap` + `refreshtoken`), refresh xoay vòng, logout thu hồi phiên, hồ sơ `/auth/me` & hồ sơ mở rộng `/profile`, đổi mật khẩu làm mất hiệu lực phiên cũ. Token Web chỉ trong memory. |
| Quyền | Role–permission theo DB, action mapping backend qua config, capability + resource scope. UI kiểm allowed_actions, assigned doctor và trạng thái; không coi ẩn nút là authorization. |
| Tự khai/tiếp nhận | Bệnh nhân chọn CAP/MAN, khai field được schema hỗ trợ và tiền sử theo cặp, upload ảnh trước nhận, hủy hồ sơ khi còn `draft` chưa có phiên; queue chung, nhận ca nguyên tử, staff first-contact exact username+phone, tiếp nhận bệnh nhân đã có, tìm kiếm nâng cao (`/doctor/patients/search` theo giới tính/năm sinh) và tạo tài khoản bệnh nhân tại quầy (`/doctor/patients`). |
| Hồ sơ/phiên | `draft → in_progress → completed` (và hủy `cancelled` cho bác sĩ phụ trách/bệnh nhân khi còn `draft` chưa có phiên), ghi first-exam một lần khi bắt đầu, follow-up visit, nội dung/subtype CAP/MAN, tiền sử, sinh hiệu/tổn thương; completed/cancelled chỉ đọc. |
| Đơn thuốc | Header/items/chỉ dẫn ngừng thuốc nguyên tử; patient đọc lại; assigned doctor hủy đơn DANG_DIEU_TRI → HUY trên hồ sơ active. |
| Kết quả CLS | Nhập/đọc kết quả cùng subtype CAP/MAN và các field thật; không đồng nghĩa phiếu chỉ định. |
| UAS7 | Tạo/chọn cycle 7 ngày, chống overlap, điểm ngày today-only 0..3/0..3, duplicate guard, thuốc tùy chọn, generated score; tổng tuần theo hồ sơ (`N02`), hiển thị tổng 7 ngày kèm mức độ nặng `severity_label` từ `/uas7-scores/week/:patientId`, và biểu đồ xu hướng SVG thuần (`ScoreTrendChart`). |
| AAS/PROMs/nghiệm pháp/sàng lọc | Nhập/đọc trên bảng hiện hữu. AAS/nghiệm pháp kiểm bản đã có và khóa tạo lại sau lưu/mở trang; sàng lọc bốn boolean và UUID lượt; recovery theo snapshot, PROMs uncertain giữ khóa. |
| Media/lesion | Ảnh private JPEG/PNG/static WebP ≤5 MiB, UI hỗ trợ cả tải tuần tự tối đa 10 ảnh lẫn tùy chọn gửi gộp 1 request (`upload-multiple`), hỗ trợ xóa ảnh (`DELETE /image-attachments/:id`); authorized binary download, attachment cùng hồ sơ; episode/location/photo MAN (tạo/sửa/xóa qua `/lesion-*`), milestone/NRS/count. |
| Quản trị/cơ sở | Same-branch staff directory/create/update/delete (`DELETE /admin/users/:id`), xem/thu hồi phiên đăng nhập (`sessions.revoke`), CRUD quyền (`permissions.write`), role/permission đọc/tạo/thay/cấp-gỡ từng quyền với subset/self-lockout guard; quản lý/tạo/xóa chi nhánh, khoa, phòng (`POST/DELETE /branches|departments|rooms`), danh mục thuốc/đặc điểm sẩn phù. |
| Hạ tầng | Health, CORS allowlist, rate limits, safe errors, shutdown pool, READ ONLY DB diagnostics, frontend recovery và draft isolation. |

[API](current-api.md), [cấu trúc backend](../backend/src/README.md), [frontend](../frontend/src/README.md), [tự khai](self-report-field-map.md) và README module giữ chi tiết triển khai.

## Cập nhật 08/12/2026: API theo slide/Sheet

Slide 1–9 đã làm thành adapter mỏng bọc service cũ (admin, cơ sở, bệnh nhân/hồ sơ, UAS7, đơn thuốc, ảnh/tệp, theo dõi tổn thương); route web cũ giữ nguyên. Slide 10 (thông báo) và 11 (biểu mẫu động) không làm vì DB không có chỗ lưu. Các API lẻ không làm, trường bị từ chối và khác biệt với Sheet nằm trong [slide-gaps](slide-gaps.md). Kiểm chứng: unit 261/261, chạy thật 223/0 trên DB riêng (xem [testing](testing.md)); bộ `test:api` đã được gỡ ngày 08/12. DB riêng là bản local tạm của owner.

## Phần chưa hoàn tất

| Phần | Giới hạn / điều kiện |
|---|---|
| B01 form động | Thiếu template/version/question/answer/answer-image persistence; CAP/MAN hiện là form cố định. |
| B02/E02 tự khai đầy đủ | Field hiện có đã làm; triệu chứng/thuốc chung cho CAP/MAN, nháp độc lập và snapshot gốc thiếu persistence/contract phù hợp. |
| B03/B04 OTP, notification/FCM | Thiếu persistence, provider và policy gửi/xác minh/rate-limit bền vững. |
| B05 session (mở rộng) | Đã triển khai phiên/refresh token/logout qua `phiendangnhap`/`refreshtoken` và UI thu hồi phiên (`sessions.revoke`); cần chạy kiểm sống trên DB chung với tài khoản admin thật và cấu hình job dọn token chết khi vận hành. |
| B06/B07 chỉ định và RBAC mở rộng | Thiếu phiếu lab-request header/items, DB endpoint mapping và role hierarchy như nguồn yêu cầu. |
| U05/E01/E05 | Thiếu assessment gắn nguồn cycle, durable idempotency và business audit; memory recovery/timestamps/ghi chú không thay thế. |
| Vòng đời mở rộng | Chuyển bác sĩ/chi nhánh, đổi CAP↔MAN, hủy/mở lại, version/ký kết quả và media retention cần chốt policy/mapping/khả năng lưu lịch sử; không tự kết luận mọi mục đều cần schema mới. |
| Phê duyệt lâm sàng | P05–P08 và policy mở rộng chưa có bằng chứng phê duyệt chuyên môn riêng, dù code đọc/ghi trên schema đã có và được kiểm thử. Không thêm ngưỡng hoặc quyết định điều trị tự động. |
| Group isolation | Owner/doctor/branch scope không chứng minh nhóm khác không đọc được cùng DB. Queue/catalog/roles và quyền SQL cần manager xác nhận; DB chung cho phép ghi dữ liệu test/tổng hợp khi bật `DATABASE_WRITE_ENABLED=true`, tuyệt đối cấm thay đổi cấu trúc/DDL. |
| AI/mobile/live | AI ngoài phạm vi hiện tại, mobile là workstream riêng; bản live Render/Vercel chưa đối chiếu trong đợt nghiệm thu này. |

Xem [ranh giới DB](database-boundaries.md), [quy tắc nghiệp vụ](clinical-policy.md), [đối chiếu yêu cầu](requirements-traceability.md). Đây không phải danh sách chức năng chính làm được ngay mà đã bỏ sót; mỗi gap có dependency riêng và không được tự đổi schema để đóng.

## Bằng chứng nghiệm thu

- Backend unit/integration với doubles: **300/300** pass (`npm test`), `npm run lint` sạch.
- Frontend unit/render/build: **98/98** pass (`npm test`), `npm run lint` sạch, Vite production build sạch và đã tách chunk theo route bằng `React.lazy` (không còn cảnh báo chunk `> 500 kB`, gồm thêm `/forgot-password`, `/notifications`, `/portal/notifications`, `/templates`, `LabRequestsPanel`, `RecordAnswersPanel`); 5 luồng browser synthetic (`CAP`, `MAN`, `PATIENT`, `RECOVERY`, `CONSULTATION`) đều PASS; có đặc tả [OpenAPI 3.0](openapi.json) và [Postman Collection](postman-collection.json).
- PostgreSQL dùng chung (`npm run db:check`, `npm run db:verify`, strictly READ ONLY): `ok: true`, PostgreSQL `17.10`, **62 bảng / 663 cột** khớp [mayday.sql](mayday.sql), đủ mapping quyền/role.
- Bằng chứng lịch sử trên DB riêng (đã gỡ ngày `08/12`): `173/173` case bộ lõi (`30/11`) và `223/0` script kiểm sống adapter Sheet (`08/12`). Chưa chạy lại bộ HTTP→PG mới và chưa test live Cloudinary/admin revoke thật trên DB chung; test PASS không tự chứng minh clinical approval hoặc production-ready.

[Kiểm thử](testing.md) ghi phạm vi, runId và cách chạy. [Runbook](production-runbook.md) giữ cấu hình hosting và rủi ro lịch sử Git cần xử lý trước chia sẻ; việc dọn working tree không xóa lịch sử commit.
