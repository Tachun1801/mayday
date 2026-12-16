# Trạng thái dự án DrMayDay

Cập nhật **16/12/2026**, dựa trên code, routes, DDL và kiểm thử thực chạy. Toàn bộ phần lõi + các adapter theo Google Sheet (Slide 1–11, 104 tab) + giao diện Web **Clinical Precision** đã hoàn thiện và khai thác trọn vẹn cấu trúc PostgreSQL dùng chung (**62 bảng / 671 cột / 6 view**). Các khoảng trống còn lại chỉ gồm vài trường phụ không có cột trong DB (`ansimg*`, `parent_role_id`, `work_place`, `description` phòng, `context_tags`), thông tin kết nối dịch vụ ngoài (Firebase FCM thật, server AI `AI_PREDICT_URL`), client Mobile (workstream riêng) và kiểm toán hosting live.

## Công nghệ và database

- Backend Express 5/CommonJS, frontend React 19/Vite/JSX, React Router/Axios; Node 24+, REST `/api/v1` và envelope `code/message/data`.
- Modular monolith, feature-first; controller → service → repository; một `pg.Pool`. Frontend chỉ gọi HTTP.
- DDL baseline **62 bảng / 671 cột** và **6 view** (`v_chukytheodoiuas7`, `v_phiendangnhap_hieu_luc`, `v_hosobenhan_hieu_luc`, `v_doi_chieu_phan_loai`, `v_thietbinhanthongbao_hieu_luc`, `v_chidinhcanlamsang_tong_quan`), không có COPY data.
- Quyết định chủ dự án mới nhất (08/12, 14/12 & 16/12): DB riêng đã được gỡ, backend trỏ trực tiếp DB chung; được phép ghi dữ liệu test (`INSERT`/`UPDATE`/`DELETE`) khi bật `DATABASE_WRITE_ENABLED=true`, nhưng **tuyệt đối cấm thay đổi cấu trúc/schema** (không DDL, migration, seed, `GRANT`/`REVOKE`). `DATABASE_WRITE_ENABLED=false` vẫn là mặc định trong source và `.env.example`.

## Chức năng đã triển khai

| Nhóm | Hành vi hiện có |
|---|---|
| Tài khoản, OTP & Avatar | Signup bệnh nhân bằng username/SĐT/password, login 1 thiết bị (`phiendangnhap` + `refreshtoken`), refresh xoay vòng, logout thu hồi phiên; quên mật khẩu OTP qua Telegram Bot (`makhoiphuc`: `forgot-password` / `verify-otp` / `reset-password`); hồ sơ `/auth/me`, hồ sơ mở rộng `/profile` v2 (`user_type`, `role_name`, `is_active`, `has_avatar`, `avatar_url`, `patient_info`, `staff_info`) và tải/xem/xóa ảnh đại diện (`GET/PUT/POST/DELETE /profile/avatar`, `GET /users/:id/avatar` trên `nguoi.duong_dan_anh_dai_dien`). Token Web chỉ trong memory. |
| Quyền | Role–permission theo DB (`vaitro`, `quyenhan`, `vaitroquyenhan`), action mapping backend qua config, capability + resource scope + GUC phiên `mayday.ma_nguoi` cho các hàm PL/pgSQL bảo mật. UI kiểm `allowed_actions`, assigned doctor và trạng thái; không coi ẩn nút là authorization. |
| Tự khai, Phân loại & Tiếp nhận | Bệnh nhân tự khai `CAP`/`MAN`, tiền sử theo cặp, upload ảnh trước nhận, hủy mềm hồ sơ qua `fn_huy_ho_so` (`medrec14`); hàng đợi chung, nhận ca nguyên tử (`accept` tự sinh thông báo cho bệnh nhân), first-contact exact `username+phone`, tìm kiếm nâng cao (`/doctor/patients/search`), tạo bệnh nhân tại quầy (`/doctor/patients`), chạy phân loại sơ bộ `POST /medical_records/classify` (`medrec01` trên `phieuphanloai`) và bác sĩ chốt phân loại `POST /medical_records/:id/confirm-classification` (`medrec02`, đối chiếu qua `v_doi_chieu_phan_loai`). |
| Hồ sơ `CAP`/`MAN`/`TUY_CHINH` & Phiên khám | `draft → in_progress → completed` (và hủy mềm `cancelled`), hỗ trợ cả hồ sơ cố định `CAP`/`MAN` lẫn bệnh án biểu mẫu động `TUY_CHINH` (`hosobenhan.ma_mau_ban_dau`, `phienkham.ma_mau`, `phieutraloi.ma_phien_kham`); nhập/lưu nháp/gửi phiếu trả lời theo phiên khám (`PUT/POST /medical_records/:id/answers`, `POST .../forms/:formId/submit`); ghi first-exam một lần khi bắt đầu, follow-up visit, tiền sử, sinh hiệu/tổn thương; `completed`/`cancelled` chỉ đọc. |
| Biểu mẫu động (Slide 11) | Quản trị/bác sĩ tạo, sửa, công bố, ngừng dùng và lưu trữ `maubieu` (`PHAN_LOAI`, `KHAO_SAT`, `BENH_AN`) với `phanmau` → `cauhoi` → `luachon` và điều kiện hiển thị `dieu_kien_hien_thi`; bác sĩ đặt chế độ `RIENG_TU` / `CONG_KHAI` (`PATCH /templates/:id/visibility`) và sao chép mẫu công khai (`POST /templates/:id/copy` qua `fn_sao_chep_mau_cong_khai`). |
| Đơn thuốc | Header/items/chỉ dẫn ngừng thuốc nguyên tử (tự sinh thông báo `DON_THUOC_MOI`); patient đọc lại; assigned doctor hủy đơn `DANG_DIEU_TRI → HUY` trên hồ sơ active. |
| Chỉ định & Kết quả CLS (Slide 7) | Danh mục xét nghiệm `GET /lab-requests/catalog?scope=CAP|MAN|CA_HAI|TUY_CHINH`, lập/đọc phiếu chỉ định `chidinhcanlamsang` + `chitietchidinhcanlamsang` (`lab01`/`lab02`, tự sinh thông báo `CHI_DINH_CLS`), nhập/đọc kết quả `ketquacanlamsang*` (`lab03`–`lab06`). |
| UAS7 | Tạo/chọn cycle 7 ngày, chống overlap, điểm ngày today-only 0..3/0..3, duplicate guard, thuốc tùy chọn, generated score; tổng tuần theo hồ sơ (`N02`), mức độ nặng `severity_label` từ `/uas7-scores/week/:patientId`, biểu đồ xu hướng SVG (`ScoreTrendChart`) và bác sĩ lưu đánh giá chính thức `POST /medical-records/:id/visits/:visitId/uas-assessments` (`danhgiamucdohoatdongbenh`). |
| AAS/PROMs/nghiệm pháp/sàng lọc | Nhập/đọc trên bảng hiện hữu. AAS/nghiệm pháp kiểm bản đã có và khóa tạo lại sau lưu/mở trang; sàng lọc bốn boolean và UUID lượt; recovery theo snapshot, PROMs uncertain giữ khóa. |
| Media, Lesion & AI Proxy | Ảnh private JPEG/PNG/static WebP ≤5 MiB kèm `category`/`description` (`tepdinhkem.phan_loai_tep`, `mo_ta`), tải đơn hoặc gộp ≤10 ảnh (`upload-multiple`), xóa ảnh; episode/location/photo `MAN` 3 mốc `start`/`peak`/`normal`; adapter gọi dịch vụ AI ngoài `POST /ai/predict/image` (timeout & `503/5103` an toàn khi chưa cấu hình `AI_PREDICT_URL`). |
| Thông báo (Slide 10) | Danh sách, đếm chưa đọc, đánh dấu đã đọc 1/tất cả, xóa thông báo (`thongbao`, `danhmucloaithongbao`), đăng ký/cập nhật/gỡ thiết bị nhận push (`thietbinhanthongbao`, `v_thietbinhanthongbao_hieu_luc`) và tự động bắn thông báo nội bộ trên 4 sự kiện lâm sàng chính. |
| Quản trị & Cơ sở | Quản lý nhân sự cùng chi nhánh, phân công khoa/phòng (`PUT /admin/users/:id/assign` trên `nhanvien.ma_khoa_phong`/`ma_phong_kham`), gắn phòng khám vào khoa (`phongkham.ma_khoa_phong`, lọc `?department_id=`); xem/thu hồi phiên (`sessions.revoke`), CRUD role/permission với subset/self-lockout guard; CRUD chi nhánh/khoa/phòng và danh mục thuốc/đặc điểm sẩn phù. |
| Giao diện Web & Hạ tầng | Hệ giao diện **Clinical Precision** đồng bộ toàn bộ trang công khai, bác sĩ/nhân viên, quản trị và cổng bệnh nhân; Health, CORS allowlist, rate limits, safe errors, shutdown pool, READ ONLY DB diagnostics, frontend recovery và draft isolation. |

[API](current-api.md), [khác biệt Slide/Sheet](slide-gaps.md), [cấu trúc backend](../backend/src/README.md), [frontend](../frontend/src/README.md) và README module giữ chi tiết triển khai.

## Phần chưa hoàn tất / Ranh giới ngoài phạm vi

| Phần | Giới hạn / điều kiện |
|---|---|
| Trường lẻ không có cột DB | Bảng `answer_images` (`ansimg01`–`04`), `vaitro.parent_role_id`, `nhanvien.work_place`, `phongkham.description`, `nhatkyuashangngay.context_tags` và bảng mapping quyền–endpoint trong DB chưa có trong schema 62 bảng; API từ chối rõ (`400/2003`) thay vì nhét giả vào cột khác. Xem [slide-gaps](slide-gaps.md). |
| Dịch vụ hạ tầng bên ngoài | Đã có đủ bảng & API lưu thiết bị FCM (`thietbinhanthongbao`) và proxy AI (`POST /ai/predict/image`), nhưng việc bắn push FCM thật và suy luận ảnh AI phụ thuộc credentials Firebase / dịch vụ `AI_PREDICT_URL` của nhóm AI & vận hành. |
| Vòng đời & Audit mở rộng | Bảng `idempotency_keys`, `audit_logs` nghiệp vụ append-only, `danhgiamucdohoatdongbenh.ma_chu_ky`, đổi `CAP↔MAN` sau khi tạo và lịch sử phiên bản đơn thuốc/kết quả CLS chưa có trong DDL hiện tại. |
| Phê duyệt lâm sàng | P05–P08 và policy mở rộng chưa có văn bản phê duyệt y khoa riêng; hệ thống không tự động chẩn đoán hay ra quyết định điều trị. |
| Group isolation | Owner/doctor/branch scope cô lập theo tài khoản & chi nhánh nghiệp vụ, không ngăn các nhóm khác có quyền SQL trực tiếp trên cùng DB dùng chung. Xem [ranh giới DB](database-boundaries.md). |
| Mobile & Live hosting | Ứng dụng Mobile bệnh nhân là workstream riêng (backend đã mở đủ REST API cho Mobile); bản deploy Render/Vercel cần đối chiếu biến môi trường theo [runbook](production-runbook.md). |

Xem [ranh giới DB](database-boundaries.md), [quy tắc nghiệp vụ](clinical-policy.md), [đối chiếu yêu cầu](requirements-traceability.md).

## Bằng chứng nghiệm thu (16/12/2026)

- Backend unit/integration với doubles: **318/318** pass (`npm test`), `npm run lint` sạch (`0` lỗi).
- Frontend unit/render/build: **105/105** pass (`npm test`), `npm run lint` sạch (`0` lỗi), Vite production build sạch (**173 modules**, tách chunk bằng `React.lazy`, không cảnh báo chunk `> 500 kB`).
- Headless Chrome workflows: **5/5** luồng (`CAP`, `MAN`, `PATIENT`, `RECOVERY`, `CONSULTATION`) đều PASS.
- Luồng E2E HTTP thật trên PostgreSQL dùng chung (bọc savepoint/rollback không để lại dữ liệu rác): **82/82 bước PASS** (`zeroResidualRowsVerified: true` trên 14 bảng lõi) + **4 pha chạy trực tiếp trên trình duyệt** (`admin_demo` → `bn_hoa_demo` → `bs_bao_demo` → `bn_hoa_demo`).
- PostgreSQL dùng chung (`npm run db:check`, `npm run db:verify`, strictly READ ONLY): `ok: true`, `columnsMatch: true`, **62 bảng / 671 cột** khớp 100% [mayday.sql](mayday.sql), `unmappedActions: []`, `missingPermissions: []`.
- Tài liệu hợp đồng máy đọc được đồng bộ: [OpenAPI 3.0](openapi.json) và [Postman Collection](postman-collection.json).

[Kiểm thử](testing.md) ghi phạm vi và cách chạy. [Runbook](production-runbook.md) giữ cấu hình hosting và lưu ý bảo mật khi vận hành.
