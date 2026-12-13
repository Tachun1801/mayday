# Trạng thái dự án DrMayDay

Cập nhật 30/11/2026, dựa trên code, routes, DDL và kiểm thử thực chạy. Phần lõi trong phạm vi hiện tại đã hoàn thiện và nghiệm thu trên PostgreSQL riêng, giữ nguyên schema. Chưa tuyên bố toàn bộ yêu cầu nguồn, group isolation hoặc bản deploy live đã hoàn tất.

## Công nghệ và database

- Backend Express 5/CommonJS, frontend React 19/Vite/JSX, React Router/Axios; Node 24+, REST `/api/v1` và envelope `code/message/data`.
- Modular monolith, feature-first; controller → service → repository; một pg.Pool. Frontend chỉ gọi HTTP.
- DDL baseline 46 bảng (cập nhật 08/12: thêm `phiendangnhap`, `refreshtoken`) và view `v_chukytheodoiuas7`, `v_phiendangnhap_hieu_luc`, không có COPY data.
- Quyết định chủ dự án mới nhất (08/12 & 14/12): DB riêng đã được gỡ, backend trỏ trực tiếp DB chung; được phép ghi dữ liệu test (`INSERT`/`UPDATE`/`DELETE`) khi bật `DATABASE_WRITE_ENABLED=true`, nhưng **tuyệt đối cấm thay đổi cấu trúc/schema** (không DDL, migration, seed, `GRANT`/`REVOKE`). `DATABASE_WRITE_ENABLED=false` vẫn là mặc định trong source và `.env.example`.

## Chức năng đã triển khai

| Nhóm | Hành vi hiện có |
|---|---|
| Tài khoản | Signup bệnh nhân bằng username/password, login, profile, đổi mật khẩu bằng mật khẩu cũ; JWT HS256 15 phút, reload principal/quyền mỗi request; đổi password vô hiệu token cũ. Token Web chỉ trong memory. |
| Quyền | Role–permission theo DB, action mapping backend qua config, capability + resource scope. UI kiểm allowed_actions, assigned doctor và trạng thái; không coi ẩn nút là authorization. |
| Tự khai/tiếp nhận | Bệnh nhân chọn CAP/MAN, khai field được schema hỗ trợ và tiền sử theo cặp, upload ảnh trước nhận; queue chung, nhận ca nguyên tử, staff first-contact exact username+phone và tiếp nhận bệnh nhân đã có. |
| Hồ sơ/phiên | `draft → in_progress → completed`, ghi first-exam một lần khi bắt đầu, follow-up visit, nội dung/subtype CAP/MAN, tiền sử, sinh hiệu/tổn thương; completed chỉ đọc. |
| Đơn thuốc | Header/items/chỉ dẫn ngừng thuốc nguyên tử; patient đọc lại; assigned doctor hủy đơn DANG_DIEU_TRI → HUY trên hồ sơ active. |
| Kết quả CLS | Nhập/đọc kết quả cùng subtype CAP/MAN và các field thật; không đồng nghĩa phiếu chỉ định. |
| UAS7 | Tạo/chọn cycle 7 ngày, chống overlap, điểm ngày today-only 0..3/0..3, duplicate guard, thuốc tùy chọn, generated score; tổng tuần chỉ đọc theo đúng hồ sơ. |
| AAS/PROMs/nghiệm pháp/sàng lọc | Nhập/đọc trên bảng hiện hữu. AAS/nghiệm pháp kiểm bản đã có và khóa tạo lại sau lưu/mở trang; sàng lọc bốn boolean và UUID lượt; recovery theo snapshot, PROMs uncertain giữ khóa. |
| Media/lesion | Ảnh private JPEG/PNG/static WebP ≤5 MiB, UI tối đa 10 ảnh gửi tuần tự; authorized binary download, attachment cùng hồ sơ; episode/location/photo MAN, milestone/NRS/count và patch đã hỗ trợ. |
| Quản trị/cơ sở | Same-branch staff directory/create/update, role/permission đọc/tạo/thay tập quyền với subset/self-lockout guard; branch scoped facilities, tạo/sửa khoa/phòng, danh mục thuốc/đặc điểm sẩn phù. |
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
| B05 session | Logout thiết bị chưa revoke riêng JWT; thiếu session/blacklist, không tự dựng storage thay thế. |
| B06/B07 chỉ định và RBAC mở rộng | Thiếu phiếu lab-request header/items, DB endpoint mapping và role hierarchy như nguồn yêu cầu. |
| U05/E01/E05 | Thiếu assessment gắn nguồn cycle, durable idempotency và business audit; memory recovery/timestamps/ghi chú không thay thế. |
| Vòng đời mở rộng | Chuyển bác sĩ/chi nhánh, đổi CAP↔MAN, hủy/mở lại, version/ký kết quả và media retention cần chốt policy/mapping/khả năng lưu lịch sử; không tự kết luận mọi mục đều cần schema mới. |
| Phê duyệt lâm sàng | P05–P08 và policy mở rộng chưa có bằng chứng phê duyệt chuyên môn riêng, dù code đọc/ghi trên schema đã có và được kiểm thử. Không thêm ngưỡng hoặc quyết định điều trị tự động. |
| Group isolation | Owner/doctor/branch scope không chứng minh nhóm khác không đọc được cùng DB. Queue/catalog/roles và quyền SQL cần manager xác nhận; DB chung vẫn cấm ghi. |
| AI/mobile/live | AI ngoài phạm vi hiện tại, mobile là workstream riêng; bản live Render/Vercel chưa đối chiếu trong đợt nghiệm thu này. |

Xem [ranh giới DB](database-boundaries.md), [quy tắc nghiệp vụ](clinical-policy.md), [đối chiếu yêu cầu](requirements-traceability.md). Đây không phải danh sách chức năng chính làm được ngay mà đã bỏ sót; mỗi gap có dependency riêng và không được tự đổi schema để đóng.

## Bằng chứng nghiệm thu

- API thật → PostgreSQL riêng: **173/173** case thuộc sáu suite; 0 FAIL/BLOCKED/SKIP. Covers CAP/MAN, auth, quyền, transaction rollback, duplicates/concurrency, UAS/N03 và media metadata. Provider ảnh giả, không gọi Cloudinary thật trong lượt này.
- Backend unit **204/204**, frontend unit/render **66/66**, hai lint và frontend build đạt; năm browser workflow synthetic đạt. Build có cảnh báo chunk >500 kB.
- Preflight READ ONLY đúng private loopback/app role không elevated; 44 bảng/507 cột khớp DDL, fingerprint cấu trúc trước/sau không đổi. Không kết nối DB chung.
- Chưa nghiệm thu toàn bộ admin/facility/catalog writes bằng suite API mới; unit hiện hữu và bằng chứng lịch sử được phân biệt rõ. Test PASS không tự chứng minh clinical approval, provider thật hoặc production-ready.

[Kiểm thử](testing.md) ghi phạm vi, runId và cách chạy. [Runbook](production-runbook.md) giữ cấu hình hosting và rủi ro lịch sử Git cần xử lý trước chia sẻ; việc dọn working tree không xóa lịch sử commit.
