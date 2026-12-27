# Clinical, cơ sở và danh mục

Mount `/api/v1`; [current-api](../../../../doc/current-api.md) giữ routes/payload/actions. Module quản lý patient/record/visit, lịch sử, kê đơn/kết quả, UAS ngày, lesion graph và facility/catalog trên schema hiện có.

Tạo thuốc trùng khóa mã thuốc trả `409/9996`. Các xung đột danh mục khác giữ mã hiện hành.

| File/nhóm | Trách nhiệm |
|---|---|
| `clinical.routes/service/repository/validation.js` | Scoped reads (`T09-1` `uas-cycles` & `uas-assessments`, `K02` + `N02` `uas-cycles/:cycleId/summary` kèm tổng điểm + nhóm thuốc trong phạm vi hồ sơ, `N03` `proms`, `aas`, `provocation-tests`), DTO, phân trang và kiểm tra ID |
| `chronic-scales.*` | `N03a–N03d` + UAS7 assessment: nhập `ketquaproms`, đánh giá chính thức `danhgiamucdohoatdongbenh` (`POST .../visits/:visitId/uas-assessments`), phiên/chi tiết nghiệm pháp kích thích (`loainghiemphap` + `phiennghiemphapkichthich`/`chitietketquanghiemphap`), nhật ký `nhatkyaashangngay` hôm nay, sàng lọc `sanglocbaodongdo` của bệnh nhân |
| `clinical-fields.js`, `clinical-write.*` | Field allowlists theo DDL (giữ khóa chính sách `phienkhamman.diem_aas7`), ghi nội dung/phiên (hỗ trợ cả `CAP`, `MAN` và `TUY_CHINH` có `phienkham.ma_mau`)/tiền sử/sinh hiệu/tổn thương/đơn (kèm bậc phác đồ EAACI `chitietdonthuoc.ma_ke_hoach_dieu_tri` tùy chọn và đồng bộ `donthuoc.ngung_thuoc_lan_sau` / `thuoc_can_ngung_truoc_tai_kham` từ `stop_instructions`)/kết quả, hủy đơn thuốc đang điều trị (`N04` `DANG_DIEU_TRI → HUY`) và phát thông báo tự động qua `notifications/notifications.publisher.js` |
| `intake.*`, `first-contact.*` | Tiếp nhận mới, exact-match first-contact và chống tạo hồ sơ đầu trùng |
| `consultation.*` | Khai báo tự gửi của bệnh nhân (`POST/PATCH /patient-consultations`), hàng đợi chung (`GET /patient-consultations/queue`) và bác sĩ nhận ca 1 lần (`POST /patient-consultations/:id/accept`). Transaction nhận ca tạo phiên đầu, chuyển hồ sơ sang `in_progress` và ghi mốc khám lần đầu nếu chưa có. Các API đọc hồ sơ trả ngày của phiên số 1 riêng qua `ngay_kham_lan_dau`. |
| `record-workflow.*` | `draft → in_progress → completed` (ghi `thoi_diem_kham_lan_dau` nguyên tử khi bắt đầu khám lần đầu) |
| `uas.service/repository.js`, `uas-cycle.*` | Điểm ngày patient-owned/today-only (optional `ma_chu_ky` + server-derived day-index `1..7` và `K02` optional `trang_thai_dung_thuoc`), tạo chu kỳ 7 ngày chống overlap (`FOR NO KEY UPDATE OF p` → `FOR UPDATE OF h`), duplicate conflict |
| `catalog-write.*` | Tạo/sửa khoa, phòng, thuốc, đặc điểm sẩn phù; xóa an toàn thuốc và đặc điểm sẩn phù chưa bị tham chiếu (`DELETE /catalogs/drugs/:id`, `DELETE /catalogs/wheal-characteristics/:id`, `409/2003` nếu dính FK); sửa branch hiện tại |
| `lesion-write.*`, `record-access.js` | Đợt/vị trí/ảnh MAN; public scope contract cho clinical/media |
| `workstation-nav.*`, `workspace-snapshot.*`, `workspace-write.*`, `patient-dashboard.*` | Bàn khám EMR bác sĩ, điều hướng thông minh & Tổng quan hôm nay cho bệnh nhân: `GET /doctor/worklist`, `GET /workspace/counters`, `GET /workspace/search`, snapshot `READ ONLY` nguyên tử `GET /medical-records/:id/workspace` (kèm RBAC nhánh phụ, `cancellation_info`, `red_flag_screenings`, `provocation_catalog`, `lab_catalog`, `forms.pending_classifications`, `attachments[].diem_do_mo`, `active_template_structure`, `timeline[].treatment_steps`), lưu nháp/cập nhật đa bảng nguyên tử `PATCH /medical-records/:id/workspace` (tự xóa trường chi tiết khi cờ cha `false`/`null`, khóa quyền sở hữu phiên `lockVisit` kể cả trên `form_answers`, cập nhật `ketquacanlamsang` tại chỗ bảo toàn FK, khớp tự động chỉ định CLS đang chờ theo `danhmuccanlamsang.cot_ket_qua` → `fn_ghi_ket_qua_chi_dinh` khi `auto_fulfill_orders: true`, đính `chidanngungthuoc` vào `NHAC_TAI_KHAM`), `POST /medical-records/:id/remind-diary` (`NHAC_NHAT_KY`, chặn trùng trong ngày Việt Nam) và `GET /patient-portal/dashboard` (`READ ONLY`) |
| `analytics.{routes,service,repository}.js` | Thống kê lâm sàng & vận hành chi nhánh `GET /api/v1/analytics/overview` (`BEGIN TRANSACTION READ ONLY` → `ROLLBACK`, chỉ dành cho nhân viên): nhánh `clinical_cohort` (`records.read`, lọc theo bác sĩ phụ trách trên `v_hosobenhan_hieu_luc`, kiểm tra RBAC con `uas.read`/`prescriptions.read` và phạm vi nhật ký `P08` trên `v_chukytheodoiuas7`) và nhánh `branch_operations` (`facilities.read` hoặc `accounts.read`, lọc cứng `actor.ma_chi_nhanh` trên `v_hosobenhan_hieu_luc`, `v_chidinhcanlamsang_tong_quan` [cổng `labs.read`], `v_doi_chieu_phan_loai`, không trả PII bệnh nhân) |

Bảng chính: nguoi/benhnhan, hosobenhan + subtype, phienkham + subtype, các bảng tiền sử/sinh hiệu/tổn thương, donthuoc/chitietdonthuoc/chidanngungthuoc, ketquacanlamsang + subtype, nhatkyuashangngay, dottonthuongda/vitritonthuong/anhchuptonthuong và các danh mục. [Schema map](../../../../doc/project-schema-map.md) liệt kê đầy đủ.

Đọc cần capability + owner hoặc assignment đúng record; UAS staff không mở lịch sử ở record khác. Clinical writes cần assigned staff; visit writes cần doctor đúng phiên. Khóa hosobenhan trước ghi con/complete; cha/subtype và header/items cùng transaction. Completed/legacy không writable, không ghi generated/owner/type/status qua editor. First-contact dùng READ COMMITTED + khóa patient rồi kiểm tra occupancy lại.

UAS chỉ own active MAN, hôm nay Việt Nam, HSS sẩn phù/ISS ngứa 0..3; DB tính tổng. Lesion photo phải cùng record/episode/location/attachment, không nhận URL/AI/AUAS hoặc xóa vật lý. Media qua [module riêng](../media/README.md); biểu mẫu động qua [forms](../forms/README.md). Chưa tự suy quy tắc phân loại lâm sàng `CAP`/`MAN` (`medrec02`) khi chưa được bác sĩ phê duyệt.

Tests: clinical*, chronic-scales, intake, first-contact, record-workflow, uas-write, uas-cycle, catalog-write, lesion-write, patient-web. Chạy `npm test` từ backend; fake pool/lock doubles không chứng minh PostgreSQL concurrency thật.

## Slide 5 adapter (`sheet-records.routes.js`)
Route theo Sheet cho bệnh nhân và hồ sơ bệnh án: `/api/v1/doctor/patients` (`search`, tạo bệnh nhân) và `/api/v1/medical_records` (`all`, `:id`, `:id/summary`, `patients/:id/history`, `accept`, `PUT` chốt hồ sơ, `PATCH :id/status`, `DELETE`). Bảng dùng: `hosobenhan`, `phienkham`, `nguoi`, `benhnhan`, bảng con CAP/MAN. Ánh xạ trạng thái và cột thiếu ghi ở `doc/current-api.md` và `doc/slide-gaps.md`. Route `/medical-records` cũ vẫn là nguồn cho web hiện tại và dùng chung quy tắc phân công (`record-workflow`).

### Cấu trúc file của adapter slide 5 và 6
- `sheet-records.routes.js`: chỉ khai báo route và middleware. `sheet-records.controller.js`: đổi request/response, áp dụng mapper, gọi service.
- `sheet-records.service.js`: nghiệp vụ (xem, nhận ca, đóng/hủy, xóa, tạo bệnh nhân), transaction và đổi SQLSTATE thành lỗi HTTP. Tạo bệnh nhân giữ hai bộ ánh xạ lỗi riêng (23505 → `3006`, còn ghi hồ sơ 23505 → `2003`).
- `sheet-records.repository.js`: toàn bộ SQL trên hosobenhan/phienkham/nguoi/benhnhan, nhận pool hoặc client.
- `sheet-records.validation.js` và `sheet-records.mapper.js`: kiểm tra đầu vào và dạng response theo Sheet.
- `sheet-uas.routes.js`, `.controller.js`, `.service.js`, `.repository.js`, `.validation.js`, `.mapper.js`: `/uas7-scores` (`eligibility`, `POST`, `patient/:patient_id`, `week/:patient_id`). Ghi điểm dùng lại `lockPatientRecord` và `insertDailyScore` của `uas.repository.js`; ghép `iss7` → `diem_ngua_iss`, `hss7` → `diem_san_phu_hss`.
- Ngoại lệ ghi chú: `sheet-records.service.js` còn import repository và validation của `auth/` (signup, profile) vì service đăng ký của auth tự mở transaction riêng, không dùng chung transaction được. SQL của `accept`/đóng hồ sơ không trùng `record-workflow.repository.js` (cái đó chỉ khóa hồ sơ đã gán bác sĩ).

### Adapter slide 7 (`sheet-prescriptions.*` & `sheet-labs.*`)
- `POST /api/v1/prescriptions`: routes → controller → service → repository (+ validation, mapper). Ghi đơn thuốc dùng lại `insertPrescription` và `lockVisit` của `clinical-write.repository.js`; đơn gắn vào phiên khám mới nhất của bác sĩ trên hồ sơ.
- `sheet-labs.{routes,controller,service,repository,validation}.js`: quản lý danh mục & phiếu chỉ định cận lâm sàng (`/api/v1/lab-requests`, `/api/v1/lab-results/:record_id`) trên `danhmuccanlamsang`, `chidinhcanlamsang`, `chitietchidinhcanlamsang` qua các hàm `fn_*` của DB 62 bảng.

## Slide 9 (lesions)

`sheet-lesions.{routes,controller,service,repository,validation,mapper}.js` mounted at `/api/v1/lesion-episodes` (`POST`, `/my`, `/record/:medical_record_id`, `/:id`, `PATCH`, `DELETE`), `/lesion-locations`, `/lesion-photos`. The repository reuses `insert`, `location` and `attachment` from `lesion-write.repository.js`; the legacy routes stay. Photos are guarded by their attachment's record. See `doc/slide-gaps.md`.

## Phạm vi của điều dưỡng (dieu_duong)

Điều dưỡng là người quan sát chỉ đọc theo chi nhánh. Một bệnh nhân hoặc hồ sơ thuộc phạm vi của điều dưỡng khi có phiên khám của một bác sĩ **cùng chi nhánh** (`nhanvien.ma_chi_nhanh`) với điều dưỡng. Hồ sơ chưa có phiên khám chưa thuộc chi nhánh nào.
- Đường đọc (`recordScope`, `scope` của `clinical.repository`, `searchPatients`, `listRecords`, `recordsOfPatient`, đáp án và phân loại) được nới theo chi nhánh. Hàm dùng chung là `branchVisitExists` trong `record-access.js`.
- Đường ghi giữ phạm vi nghiêm: `findAccessibleRecord` (tải ảnh, tổn thương) luôn gọi `recordScope` với `forWrite: true`, nên điều dưỡng nhận 403/404 khi ghi vào hồ sơ không phải của mình.
- Tạo bệnh nhân (`POST /doctor/patients`) và sửa hồ sơ hành chính (`PATCH /patients/:id`) mở cho `bac_si` và `dieu_duong` (`assertPatientManagerRole`). Điều dưỡng sửa được bệnh nhân có phiên khám cùng chi nhánh (`lockBranchPatient`); bác sĩ vẫn cần hồ sơ đang mở của chính mình. Bệnh nhân điều dưỡng vừa tạo chưa có phiên khám nên chưa hiện trong danh sách cho tới khi bác sĩ tiếp nhận.
- Các thao tác lâm sàng (tiếp nhận hồ sơ, nhận ca, chốt, kê đơn, chỉ định) vẫn chỉ dành cho bác sĩ.
