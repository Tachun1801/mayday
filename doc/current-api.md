# API hiện hành — 30/11/2026

Contract dưới đây lấy theo routes/service/DDL hiện tại. Test riêng của dự án bám contract này, không sửa endpoint/policy để khớp workbook hoặc repo test khác. [Trạng thái](project-report.md), [quy tắc](clinical-policy.md), [kiểm thử](testing.md).

## Quy ước chung

Prefix `/api/v1`. Bearer JWT. Thành công `{code:"1000",message:"OK",data:...}`; create HTTP201, update/read HTTP200. Không tự chuyển sang code1001. Bigint ID là string; numeric là decimal string khi ghi và theo parser mặc định pg khi đọc; boolean là boolean; date YYYY-MM-DD. Không blanket-stringify. PATCH chỉ đổi field có gửi; null xóa field nullable. Generated/identity/owner/doctor/type/status không thuộc writable fields trừ trường được chỉ ra rõ bên dưới. Status chỉ qua endpoint workflow đã có.

Phản hồi `user_info` tại `POST /auth/login`, `GET /auth/me` và `PUT /auth/me` giữ nguyên `permissions: string[]` để tương thích ngược và bổ sung additive **`allowed_actions: string[]`** (tính trên server bằng cùng logic đánh giá với `authorize(action)` theo `DEFAULT_ACTION_PERMISSIONS` hoặc override `RBAC_ACTION_PERMISSIONS`). Menu workspace và catalog pickers phía Web đọc theo `allowed_actions` và fail-closed khi thiếu trường này; backend vẫn kiểm tra `authorize(action)` + resource scope ở mọi request.

## Web bệnh nhân — owner yêu cầu 2026-11-07

Patient role activation đã hoàn tất theo owner INSERT-only approval: thêm đúng1existing role4→manage_medical_records link, không schema/UPDATE/DELETE. Independent audit sau COMMIT đủ9patient actions; route/payload/envelope và ownership/staff/assignment checks giữ nguyên. Operator tool không là HTTP endpoint mới hoặc quyền admin bypass.

Frontend mở public `/register` và protected `/portal`, `/portal/records`, `/portal/records/:id`, `/portal/uas`, `/portal/profile`. Shared `/login` nhận staff hoặc patient subtype, default staff cho dual identity và có link đổi workspace. Staff routes giữ nguyên, patient-only không vào staff workspace; staff-only không vào portal. JWT/expiry/memory-only transport và backend authorization không đổi. Không thêm endpoint BE hay schema để phục vụ UI này.

Patient ID lấy từ authenticated user_info.patient_id để gọi existing `/patients/:id/medical-records` và `/patients/:id/uas`. Detail kiểm tra ma_benh_nhan khớp patient ID trước child reads, kể cả dual staff/patient. Các API sẵn có vẫn enforce capability/resource scope phía server. Patient views chỉ đọc record/visit/RX/lab; own-account PUT/password và daily UAS/private media/lesion writes giữ nguyên policy đã duyệt. Không patient clinical editor/status transition/intake/admin hoặc tự cấp grants.

Prescription items thêm field **ten_thuoc** từ COALESCE(current thuoc.ten_thuoc, stored ten_thuoc_bo_sung), LEFT JOIN theo ma_thuoc. Additive DTO, giữ các field cũ/items/liều/thời gian/precision và record scope. Đây là tên catalogue hiện tại, không snapshot lịch sử mới hoặc schema change. UI hiển thị tên thay vì buộc bệnh nhân giải mã mã thuốc.

Signup giữ contract bên dưới, có client confirmation không gửi server; successful IDs cần positive bigint strings, không auto-login/OTP claim. Network/5xx/malformed success có thể sau COMMIT nên khóa form và hướng dẫn thử login/liên hệ trước đăng ký lại. UAS UI chỉ today Asia/Ho_Chi_Minh,0..3; tổng hiển thị từ server. Patient lesion photo UI chọn attachments cùng record/locations cùng episode qua phân trang, không nhập raw IDs/URLs. Completed chỉ đọc. Trạng thái/kiểm chứng: [báo cáo](project-report.md).

Lỗi validation/constraint: HTTP400/code2003; capability: 403/3101; resource ngoài scope cùng response với không tồn tại (404, code4001 cho clinical record/visit); completed: 409/4003, legacy trạng thái không writable: 409/4009. UNIQUE/new write conflict thông thường: 409/2003, duplicate UAS: 409/5002. Lỗi SQL/stack/private paths không ra client. Ràng buộc cặp flag/detail, quan hệ ngày và CHECK còn lại do PostgreSQL xác minh và dịch lỗi có kiểm soát; UI phải nhập/xóa chi tiết phù hợp khi đổi cờ.

## Đọc bổ sung

| Method/path | Action | Data |
|---|---|---|
| GET /patients/:id/medical-records | records.read | `{items,total,page,limit}`; exact-record scope, không mở tất cả hồ sơ cùng bệnh nhân |
| GET /medical-records/:id/visits/:visitId | records.read | Visit + `chi_tiet` đúng CAP/MAN; bind cả hai ID |
| GET /medical-records/:id/clinical/:section | records.read | List phân trang: personal-history, previous-episodes, allergy-context, infections, vitals, acute-lesions, chronic-lesions |
| GET /medical-records/:id/lesions | records.read | Đợt gắn hồ sơ mạn, phân trang |
| GET /medical-records/:id/lesions/:episodeId/locations | records.read | Vị trí trong đúng đợt/hồ sơ, phân trang |
| GET /medical-records/:id/lesions/:episodeId/photos | records.read | Metadata ảnh/điểm, phân trang; không url_anh hoặc storage paths |
| GET /catalogs/wheal-characteristics | catalogs.read | Danh mục đặc điểm sẩn phù, phân trang |
| GET /admin/roles/:id/permissions | permissions.read | `{items}`; tối đa1000 mapping, lớn hơn báo lỗi thay vì truncate |

Các list clinical dùng page/limit hiện hành (default1/20, max100). GET record và GET `/patients/:id/medical-records` thêm `has_visit` boolean (tính bằng `EXISTS (SELECT 1 FROM public.phienkham ...)` để phân biệt hồ sơ `draft` chờ tiếp nhận với hồ sơ `draft` đã được bác sĩ nhận ca). GET record thêm `assigned_to_current_doctor` boolean để UI biết assignment; không thay backend capability enforcement. GET prescriptions giữ items và thêm `stop_instructions` theo chidanngungthuoc, date cast text. Auth/read APIs cũ giữ nguyên.

GET `/patients/:id/uas` giữ envelope/phân trang/field types. Bệnh nhân đọc lịch sử của mình kể cả legacy row chưa gắn hồ sơ; staff chỉ đọc row gắn `ma_ho_so_man` thuộc đúng hồ sơ mình được phân công. Có assignment trên một hồ sơ không mở UAS ở hồ sơ khác của cùng bệnh nhân. Row không gắn hồ sơ không hiện cho staff.

Bổ sung đọc-chỉ (`T09-1`, action `uas.read`, chưa tính tổng tuần hoặc diễn giải lâm sàng):

| Method/path | Action | Scope & Data |
|---|---|---|
| GET /patients/:id/uas-cycles | uas.read | Từ `v_chukytheodoiuas7`. Bệnh nhân đọc mọi chu kỳ của mình; staff chỉ đọc chu kỳ có ít nhất một nhật ký gắn hồ sơ `MAN` mà mình được phân công, và `so_ngay_hop_le` chỉ đếm ngày `HOP_LE` thuộc hồ sơ được phân công |
| GET /medical-records/:id/uas-cycles | uas.read | Chỉ chu kỳ có nhật ký thuộc đúng hồ sơ `MAN` `:id` qua `recordScope`; `so_ngay_hop_le` chỉ đếm ngày `HOP_LE` gắn hồ sơ `:id` |
| GET /medical-records/:id/uas-assessments | uas.read | Các bản ghi đã lưu từ `danhgiamucdohoatdongbenh` + `ngay_kham`/`lan_kham_thu` qua `recordScope` trên hồ sơ `MAN` `:id`; không tự tính hay suy diễn |

## Đăng ký bệnh nhân và tiếp nhận lần đầu

Hai luồng chỉ bật khi backend cấu hình `PATIENT_SIGNUP_ROLE_ID` là existing patient role đã được owner duyệt. Không role ID từ client, không tạo role/grants/schema tự động.

- POST `/auth/signup` public, body `{username,password,full_name,phone,birth_date?,gender?}`. Username trim≤100, full_name trim≤150, phone đúng10 chữ số, password12..72 UTF-8 bytes không NUL và có ít nhất 1 ký tự không phải khoảng trắng (không trim password trước bcrypt); ngày sinh hợp lệ không sau hôm nay UTC; gender Nam/Nu/null. Strict allowlist. Transaction tạo mới nguoi→benhnhan→taikhoan, bcrypt12, role từ config. HTTP201/code1000/data`{account_id,patient_id}` string. Không token tự động, OTP/phone verification hoặc link existing patient theo số điện thoại dùng chung. Conflict409/2003; limiter5 attempts/IP/minute, tối đa1000 nguồn/process.
- POST `/patients/first-contact/lookup` cần staff + patients.write + records.write, body đúng `{username,phone}`. Username khớp không phân biệt hoa thường, phone khớp nguyên10 chữ số; chỉ active account có configured patient role và chưa có bất kỳ hồ sơ. HTTP200/data`{patient_id,full_name,birth_date,gender}`; không khớp/đã tiếp nhận dùng cùng404, không directory, không clinical data.
- POST `/patients/:id/first-contact`, cùng hai capabilities và staff guard; body `{username,phone,record:{loai_benh_an:"CAP|MAN"},visit:{ngay_kham,ma_phong_kham?}}`. READ COMMITTED transaction khóa patient/account/person rồi SELECT occupancy mới; tạo đúng một record/subtype/visit/subtype, doctor từ caller, room cùng branch. HTTP201/data`{patient_id,record_id,visit_id,status:"draft"}`. Không tạo lại identity/account; concurrent winner nhận201, request sau409. Identity/role/active phải còn khớp lúc khóa.

Lookup/intake chung limiter10 attempts/account/minute, tối đa1000 accounts/process,429 + Retry-After. Không phải distributed quota/persistent store. Web `/patients/first-contact` dành staff; signup API dùng cho Web `/register` và client bệnh nhân khác, không mobile app implementation. Sau phản hồi intake không rõ outcome, đọc danh sách hồ sơ được phân công trước khi thử tiếp; không tự tạo danh tính mới.

## Bệnh nhân tự khai báo và hàng đợi bác sĩ tiếp nhận (`patient-consultations`)

Luồng đề bài hỗ trợ trên schema hiện tại mà không tạo bảng mới hay tự tạo phiên khám giả trước khi bác sĩ nhận ca:

| Method/path | Action | Body / data |
|---|---|---|
| POST /patient-consultations | records.write (patient principal) | `{record:{loai_benh_an:"CAP\|MAN",thoi_gian_khoi_phat_tuan?,tien_su_gia_dinh?,tien_su_gia_dinh_ghi_ro?,da_dieu_tri_truoc_kham?},personal_history?:{...pairedAllowlist}}` → 201 `{record_id,status:"draft"}` |
| PATCH /patient-consultations/:id | records.write (owner patient) | `{record?:{...commonFields},personal_history?:{...pairedAllowlist}}` → 200 `{record_id}`; chỉ khi `trang_thai = 'draft'` và `has_visit = false` (409 nếu bác sĩ đã nhận ca) |
| GET /patient-consultations/queue | patients.write + records.write (staff) | `{items:[{record_id,patient_id,full_name,loai_benh_an,status}],total,page,limit}` |
| POST /patient-consultations/:id/accept | patients.write + records.write (staff) | `{visit:{ngay_kham,ma_phong_kham?}}` → 201 `{patient_id,record_id,visit_id,status:"draft"}` |

- `POST /patient-consultations` và `PATCH /patient-consultations/:id` áp dụng ngữ nghĩa **PATCH một phần theo từng cặp** cho `personal_history` (`tiensubanthan`) và cặp `tien_su_gia_dinh` + `tien_su_gia_dinh_ghi_ro`: cặp không gửi giữ nguyên; cặp muốn sửa bắt buộc gửi đủ cả 2 trường (`true` hoặc `Co` đòi hỏi `_ghi_ro` có nội dung; `false`/`null` hoặc `Khong`/`Khong ro`/`null` đòi hỏi `_ghi_ro` là `null`; gửi thiếu 1 trường trong cặp trả `400` trước SQL). Xem ánh xạ cột chi tiết tại [Bản đồ trường tự khai](self-report-field-map.md); các trường triệu chứng/thuốc tự khai tổng quát chưa có cột tương ứng thuộc `B02` và không nhận giả.
- `GET /patient-consultations/queue` liệt kê mọi hồ sơ `draft` chưa có bất kỳ `phienkham` trên database dùng chung với projection tối thiểu, không lộ thông tin lâm sàng/ảnh trước khi nhận ca.
- `POST /patient-consultations/:id/accept` khóa `hosobenhan`, kiểm tra `draft` và `NOT EXISTS` phiên khám, xác minh phòng khám thuộc cùng chi nhánh của bác sĩ, rồi tạo phiên khám đầu tiên (`so_lan_kham = 1`) + subtype tương ứng trong cùng giao dịch. Hai bác sĩ bấm nhận cùng lúc: một người nhận `201`, người còn lại nhận `409`.
- Khi bác sĩ chuyển trạng thái hồ sơ từ `draft` sang `in_progress` bằng `PATCH /medical-records/:id/status` với body `{status:"in_progress"}`, server ghi nguyên tử `thoi_diem_kham_lan_dau = COALESCE(thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP)` mà không ghi đè mốc đã có. Hoàn tất dùng cùng endpoint với `{status:"completed"}`.

## Patient, hồ sơ và phiên khám

Owner chốt: bác sĩ chỉ tạo tái khám trên hồ sơ đã được phân công; phiên mới gán chính bác sĩ đó. Chỉ sửa phiên mình phụ trách khi hồ sơ draft/in_progress; completed giữ nguyên, không mở lại. Existing-patient intake chỉ cho bác sĩ đã có phiên trên hồ sơ của bệnh nhân đó; không dùng patient ownership của dual identity để tự gán ca.

| Method/path | Action | Body / data |
|---|---|---|
| POST /patients/:id/intakes | patients.write + records.write | `{record:{loai_benh_an:"CAP\|MAN"},visit:{ngay_kham,ma_phong_kham?}}` → `{patient_id,record_id,visit_id,status:"draft"}` |
| PATCH /patients/:id | patients.write | `{person:{...},patient:{...}}` → `{patient_id}`; phải có hồ sơ active được phân công |
| POST /medical-records/:id/visits | records.write | `{ngay_kham,ma_phong_kham?}` → `{record_id,visit_id}` |
| PATCH /medical-records/:id/content | records.write | `{record:{...},detail:{...}}` → `{id}` |
| PATCH /medical-records/:id/visits/:visitId | records.write | `{visit:{...},detail:{...}}` → `{id,record_id}` |
| PATCH /medical-records/:id/clinical/:section | records.write | Field patch của một trong bốn bảng tiền sử/hoàn cảnh/nhiễm trùng → `{record_id}` |
| POST /medical-records/:id/visits/:visitId/details/:kind | records.write | Field object cho vitals/acute-lesions/chronic-lesions → `{record_id,visit_id}`; thêm lần ghi nhận, không thay/xóa lịch sử |

Writable allowlists/type/enum/bounds chính xác: backend `src/modules/clinical/clinical-fields.js`. Được cố định từ DDL local, không schema discovery/runtime form engine. Tiền sử bản thân (`personal-history` / `tiensubanthan`) và hoàn cảnh dị ứng (`allergy-context`) hỗ trợ cả CAP và MAN theo FK `hosobenhan`; các đợt trước (`previous-episodes`) chỉ MAN; nhiễm trùng (`infections`) chỉ CAP. Loại hồ sơ/visit/subtype lấy từ DB. Không nhận `diem_aas7` khi scope/thang AAS chưa chốt. Personal identity và patient subtype giữ riêng; ma_his là text unique, không phải ID số hoặc foreign key. Phone không unique.

Mọi write record/child khóa hosobenhan trước, cùng thứ tự với workflow complete. Visit-specific writes còn khóa và xác minh ma_bac_si của đúng visit. Cấp số lần khám dưới parent lock và existing UNIQUE. Tạo cha/subtype trong cùng transaction với deferred FK. Không sửa ngày điều trị khi complete, không invent completed_at. Date visit và doctor của phiên hiện hữu không đổi qua editor.

Row locks tuần tự hóa ghi; không có optimistic edit version hoặc tự merge đồng thời. PATCH giữ field không gửi. Create không có idempotency persistence; UI chặn double submit và yêu cầu đọc lại sau lỗi có thể đã COMMIT, không retry POST tự động.

## Đơn thuốc và kết quả

POST `/medical-records/:id/visits/:visitId/prescriptions`, action records.write, đúng assigned doctor của visit và active record:

- Body `{ngay_ke_don,ghi_chu_dieu_tri?,items:[{ma_thuoc?,ten_thuoc_bo_sung?,lieu_dung,thoi_gian_dung}],stop_instructions?:[{thuoc_can_ngung,ngung_tu_ngay?,thoi_gian_ngung_ngay?,muc_dich?,muc_dich_khac_ghi_ro?}]}`.
- 1..50 items; đúng một trong ma_thuoc/ten_thuoc_bo_sung. Liều/thời gian nonblank, max100; mã max50, tên bổ sung max255. Stop instructions tối đa50, mục đích enum DDL; Khac bắt buộc detail và các mục đích khác không nhận detail. Days integer >=0.
- Response `{prescription_id,record_id}`. Header + items + stop instructions atomic. Không tự cấp thuốc/liều, tách/ghép field clinical âm thầm hoặc áp một đơn/hồ sơ. Trạng thái mới dùng default DDL (`DANG_DIEU_TRI`).
- **Hủy đơn thuốc đang điều trị (`PATCH /medical-records/:id/visits/:visitId/prescriptions/:prescriptionId/cancel`, action `records.write`, `N04`):** đúng bác sĩ phụ trách phiên khám trên hồ sơ còn `draft`/`in_progress`, body `{}` (từ chối field lạ; schema không có cột lý do hủy hay bảng lịch sử sửa đơn), khóa `hosobenhan (FOR UPDATE) → phienkham (FOR UPDATE) → donthuoc (FOR UPDATE)`, chỉ chuyển `trang_thai_don` từ `'DANG_DIEU_TRI'` sang `'HUY'` (`409/4009` nếu đơn đã `'HUY'` hoặc `'HOAN_THANH'`). Response `200`: `{prescription_id, record_id, visit_id, status: "HUY"}`.

POST `/medical-records/:id/visits/:visitId/labs`, action records.write, cùng assignment/state policy: body `{result:{...},detail:{...}}`, response `{result_id,record_id}`. Loại CAP/MAN suy từ visit đã khóa; header/subtype atomic. Numeric(12,4) giữ precision; NLR/PLR/generated không writable. Đây là nhập kết quả, **không phải lab ordering**; chưa sửa kết quả đã lưu, duyệt/ký hoặc nghiệm pháp mở rộng.

## Thang đo lâm sàng mạn tính & Sàng lọc báo động đỏ (`N03a–N03d`)

Trên hồ sơ `MAN` thuộc phạm vi `recordScope` (bệnh nhân sở hữu hoặc bác sĩ được phân công), action `records.read`:

- `GET /medical-records/:id/proms`: đọc `ketquaproms` gắn `phienkhamman` (`uct_diem`, `aect_diem`, `act_diem_legacy`, `dlqi_diem`, `cu_q2ol_diem`).
- `GET /medical-records/:id/aas`: đọc `nhatkyaashangngay` gắn đúng `ma_ho_so_man = :id` (`co_dot_sung_phu`, 4 điểm thành phần `0..3` và `diem_aas_ngay` sinh sẵn; không lộ dòng `ma_ho_so_man IS NULL` hoặc thuộc hồ sơ khác, không tự suy `diem_aas7` `0..105`).
- `GET /medical-records/:id/provocation-tests`: đọc `phiennghiemphapkichthich` gắn `phienkhamman` kèm danh sách con `items` từ `chitietketquanghiemphap` + `loainghiemphap`.
- **`N03a` Nhập PROMs (`POST /medical-records/:id/visits/:visitId/proms`, action `records.write`):** bác sĩ phụ trách phiên khám `MAN` đang `draft`/`in_progress`; ít nhất 1 trong 5 thang điểm (`uct_diem` `0..16`, `aect_diem` `0..16`, `act_diem_legacy` `0..16`, `dlqi_diem` `0..30`, `cu_q2ol_diem` decimal `(5,2) >= 0`). Response `201`: `{prom_id, visit_id}`.
- **`N03b` Ghi nhật ký AAS hàng ngày (`POST /aas/daily`, action `uas.write`):** chỉ bệnh nhân sở hữu hồ sơ `MAN` đang `draft`/`in_progress`; `ngay_theo_doi` chỉ **hôm nay (`Asia/Ho_Chi_Minh`)**; khi `co_dot_sung_phu = true` bắt buộc đủ 4 điểm integer `0..3` (`muc_kho_chiu`, `han_che_hoat_dong`, `anh_huong_ngoai_hinh`, `do_nang_tong_the`), khi `false` bắt buộc cả 4 là `null`; unique `(ma_benh_nhan, ngay_theo_doi)` → `409/2003`; DB sinh `diem_aas_ngay` (không tính `diem_aas7`). Response `201`: `{id, ngay_theo_doi, co_dot_sung_phu, diem_aas_ngay}`.
- **`N03c` Danh mục & phiên nghiệm pháp kích thích:**
  - `GET /catalogs/provocation-types` (action `catalogs.read`, phân trang): đọc `loainghiemphap` (`ma_nghiem_phap`, `ten_nghiem_phap`, `phuong_phap_thuc_hien`, `thoi_gian_chuan`, `la_can_nguyen_khac`).
  - `POST /medical-records/:id/visits/:visitId/provocation-tests` (action `records.write`): bác sĩ phụ trách phiên khám `MAN` đang `draft`/`in_progress`; 1 phiên/1 lần khám (`uq_phien_nghiem_phap_phien_kham` → `409/2003`), khóa danh mục `loainghiemphap (FOR SHARE)` để suy `la_can_nguyen_khac` server-side và lưu `phiennghiemphapkichthich` + `1..50` dòng `chitietketquanghiemphap` trong 1 transaction (`ket_qua` `'Duong tinh' | 'Am tinh'`, không cho nhập đồng thời ngưỡng số và ngưỡng chữ, bắt buộc `don_vi_do` khi có ngưỡng, NRS `0..10`). Response `201`: `{provocation_id}`.
- **`N03d` Sàng lọc báo động đỏ (`POST /red-flag-screenings`, action `records.write`; `GET /red-flag-screenings/me`, action `records.read`):** chỉ mở cho bệnh nhân (`principal.patient_id`, từ chối staff-only và không mở toàn bộ bảng cho bác sĩ vì `sanglocbaodongdo` không có FK hồ sơ/phiên khám). Gồm 4 cờ `boolean`, tùy chọn UUID `ma_phien_ung_dung`, kiểm `ck_sanglocbaodongdo_xac_nhan` và `ck_sanglocbaodongdo_goi_cap_cuu`, DB sinh `co_nguy_co_phan_ve` và `ket_qua_dieu_huong` (`'NGUY_CO_PHAN_VE' | 'CHUYEN_BUOC_1'`). Không hardcode số điện thoại hay lời khuyên điều trị.

## Daily UAS và Chu kỳ UAS7 (`T09-1` + `T09-2` + `K02` + `N02` preview phạm vi hồ sơ)

- **Tạo chu kỳ 7 ngày (`POST /medical-records/:id/uas-cycles`, action `uas.write`):** principal phải có `patient_id` và sở hữu hồ sơ `MAN` đang `draft`/`in_progress`. Body `{"ngay_bat_dau":"YYYY-MM-DD"}` (phải đúng **hôm nay theo `Asia/Ho_Chi_Minh`**); server tự tính `ngay_ket_thuc = ngay_bat_dau + 6`, khóa `benhnhan (FOR NO KEY UPDATE)` → `hosobenhan (FOR UPDATE)` để chống chồng lấn khoảng ngày cùng bệnh nhân (`409/2003`) và chống đua với `completed` (`409/4003`). Response `201`: `{cycle_id, ngay_bat_dau, ngay_ket_thuc, trang_thai_chu_ky}`.
- **Ghi điểm UAS hàng ngày (`POST /uas/daily`, action `uas.write`):** principal phải có `patient_id`. Body `{ma_ho_so_man, ngay_cham_diem, diem_san_phu_hss, diem_ngua_iss, ma_chu_ky?, trang_thai_dung_thuoc?}`. Chỉ **hôm nay theo `Asia/Ho_Chi_Minh`**, integer `0..3`; hồ sơ `MAN` của chính bệnh nhân còn `draft`/`in_progress`; khóa parent chống completion race. `ma_chu_ky` là tùy chọn (`null`/bỏ qua giữ nguyên hành vi lưu độc lập); khi gửi `ma_chu_ky` thì phải thuộc chính bệnh nhân (`404/4001` nếu không sở hữu), `trang_thai_chu_ky = 'DANG_THEO_DOI'` và `ngay_cham_diem` nằm trong `[ngay_bat_dau, ngay_ket_thuc]` (`409/2003` nếu ngoài khoảng/không hoạt động), server tự tính `ngay_thu_may_trong_chu_ky` (`1..7`). `trang_thai_dung_thuoc` tùy chọn (`null` hoặc `'KHONG_DUNG_THUOC' | 'DUNG_THUOC_DEU' | 'DUNG_THUOC_KHONG_DEU'`). Không nhận ghi chú, total hoặc status do client gửi. DB tính `diem_uas_ngay`; response `201`: `{id, ngay_cham_diem, diem_san_phu_hss, diem_ngua_iss, diem_uas_ngay, ma_chu_ky, ngay_thu_may_trong_chu_ky, trang_thai_dung_thuoc}`.
- **Tổng hợp chỉ đọc chu kỳ theo phạm vi hồ sơ (`GET /medical-records/:id/uas-cycles/:cycleId/summary`, action `uas.read`, `N02` + `K02`):** chỉ đọc dữ liệu thực từ `chukytheodoiuas7` + `nhatkyuashangngay` gắn với `ma_ho_so_man = :id` (không JOIN `phienkham`, không truy vấn hay báo có nhật ký ở hồ sơ khác ngoài phạm vi); với nhân viên y tế, yêu cầu chu kỳ có ít nhất 1 nhật ký gắn với hồ sơ được phân công đó (`404/4001` nếu ngoài phạm vi). Trả `{cycle_id, record_id, ngay_bat_dau, ngay_ket_thuc, trang_thai_chu_ky, so_ngay_ghi_nhan_trong_ho_so, so_ngay_hop_le_trong_ho_so, so_ngay_khong_hop_le_trong_ho_so, so_ngay_thieu_trong_ho_so, du_7_ngay_hop_le_trong_ho_so, tong_hss_hop_le, tong_iss_hop_le, tong_uas_hop_le, uas7_chinh_thuc_trong_ho_so, theo_nhom_thuoc, days}` — cộng tổng riêng ngày `HOP_LE` thuộc đúng hồ sơ `:id` (`uas7_chinh_thuc_trong_ho_so = tong_uas_hop_le` chỉ khi đủ 7 ngày `HOP_LE`, ngược lại `null`), tách 4 nhóm (`KHONG_DUNG_THUOC`, `DUNG_THUOC_DEU`, `DUNG_THUOC_KHONG_DEU`, `chua_ghi_nhan_thuoc`), không tự điền `0` cho ngày thiếu và không thêm ngưỡng phân loại lâm sàng chưa duyệt.
- Unique bệnh nhân/ngày xử lý tại DB → `409/5002`. Không nhập bù/sửa/xóa, không đóng chu kỳ, không tự tổng hợp hoặc lưu đánh giá tuần (`U04`/`U05` đang chờ policy lâm sàng / schema nguồn). Web `/portal/uas` dùng contract này. Default action mapping dùng quyền `manage_medical_records` đã có; deployment phải cấu hình `RBAC_ACTION_PERMISSIONS` phù hợp quyền patient thực tế, không mặc định mọi patient đều có capability chỉ vì là owner.

## Administration

Owner duyệt: chỉ quản lý staff cùng branch; role/quyền được grant không vượt quyền caller; không tự đổi role/active của mình hoặc sửa mapping role mình dùng; không hard-delete. Capability vẫn qua mapping hiện hành, không role-name bypass. Service reload actor/role/permissions trong transaction, khóa role để tránh race với thay mapping qua các API này.

Mọi admin route yêu cầu staff subtype. GET `/admin/accounts` chỉ liệt kê staff cùng branch được lấy từ nhanvien theo authenticated staff ID, không nhận branch từ query để mở phạm vi; không patient-only accounts. DTO và pagination giữ nguyên. Role/permission catalogue reads không chứa danh tính bệnh nhân. Default accounts.read/write và permissions.read/write map `manage_users_v2` theo catalogue đã xác minh; không `manage_users` cũ.

| Method/path | Action | Body → data |
|---|---|---|
| POST /admin/staff | accounts.write | `{username,password,full_name,phone,role_id}` → `{account_id,person_id}`; branch từ actor, bcrypt12, 12..72 bytes |
| PATCH /admin/accounts/:id | accounts.write | `{full_name?,gender?,role_id?,is_active?}` → `{account_id}`; bool is_active; không nhận patient-only target |
| POST /admin/roles | permissions.write | `{ten_vai_tro,ten_hien_thi,mo_ta_vai_tro?}` → `{role_id}`; ban đầu không có quyền |
| PUT /admin/roles/:id/permissions | permissions.write | `{permission_ids:["..."]}` → `{role_id}`; replace tập quyền atomic, tối đa1000, không trùng |

Target role hiện tại và role mới đều phải có permission subset caller. Role mapping đang ảnh hưởng staff ngoài branch hoặc patient-only account không được sửa; own role cũng bị từ chối. Thay mapping xóa/tạo quan hệ vaitroquyenhan trong transaction, không xóa role/account/clinical history; grantor là person_id server. Account bị khóa/quyền đổi có hiệu lực qua principal reload. Chưa hỗ trợ chuyển branch, reset mật khẩu cho người khác hoặc quản trị patient accounts.

## Facilities/catalog management

Actions facilities.write/catalogs.write mặc định map manage_clinical. Chỉ staff. POST departments/rooms tự lấy branch từ DB, PATCH branch/department/room có branch condition phía SQL. Không tạo branch mới, chuyển branch hoặc dựng FK phòng→khoa. Giữ mọi tham chiếu, không DELETE API.

- PATCH `/facilities/branches/:id`: ten_chi_nhanh, dia_chi, so_dien_thoai, trang_thai.
- POST `/facilities/departments`, PATCH `/:id`: ten_khoa_phong, loai_khoa, mo_ta.
- POST `/facilities/rooms`, PATCH `/:id`: ten_phong_kham.
- POST `/catalogs/drugs`, PATCH `/:id`: ten_thuoc, hoat_chat, nhom_dieu_tri; create thêm ma_thuoc text max50, update không đổi mã. Nhóm thuốc theo CHECK DDL, không tự tạo nhóm.
- POST `/catalogs/wheal-characteristics`, PATCH `/:id`: ten_dac_diem, mo_ta.

Response `{id}` string (mã thuốc có thể không phải số). Global clinical catalog được quản lý theo capability; không suy từ quyền đó thành quyền đọc bệnh án mọi bệnh nhân.

## Media riêng tư và tổn thương

GET/POST `/medical-records/:id/attachments` và GET `/:attachmentId/content` theo actions media.read/media.write; scoped owner hoặc assigned staff. Upload chỉ draft/in_progress, completed chỉ đọc. Cloudinary authenticated assets, private backend credentials; không public URLs/locators trong JSON hoặc redirect. POST nhận raw JPEG/PNG/static WebP≤5MiB, Content-Type đúng MIME, optional `X-File-Name=encodeURIComponent(filename)`;201/data`{id,record_id}`. UI chọn≤10 ảnh, gửi từng ảnh tuần tự, từng request độc lập; không batch atomic. GET metadata phân trang; content trả bytes private/no-store để browser Blob view/revoke. Signature/content/dimension checks và process-local capacity1 operation/account,4/process;429/Retry-After khi đầy. Oversize413/6003, format415/6002, invalid image400/6001 hoặc6002, provider503/9903.

Upload provider trước, sau đó khóa/recheck record trong DB transaction rồi lưu tepdinhkem. Pre-COMMIT failure compensate asset mới; ambiguous COMMIT đọc lại theo record/account/locator, chỉ trả success nếu xác minh metadata. Nếu không rõ, giữ private asset + warning chung cho operator reconciliation; không phá object có thể đã referenced. Không delete ảnh cũ hay tạo orphan store thay thế. Legacy locators ngoài adapter không được chuyển public tự động.

Action lesions.write: POST `/medical-records/:id/lesions` tạo đợt; POST `/:episodeId/locations`; POST `/:episodeId/photos`; PATCH `/:episodeId/photos/:photoId`. Chỉ scoped active MAN; khóa parent và kiểm tra same-record attachment/same-episode location. Episode bắt buộc `ten_dot_ton_thuong_da`; location bắt buộc `vi_tri_co_the`. Context optional theo [validator](../backend/src/modules/clinical/lesion-write.validation.js). Photo create nhận `ma_tep_dinh_kem`, optional `ma_vi_tri_ton_thuong`, `thoi_diem_chup` có timezone, `moc_tien_trien` start/peak/normal; optional NRS ngứa/đau/bỏng rát0..10 và `so_luong_not_san`≥0. PATCH chỉ milestone và các chỉ số trên; không thay linkage/URL/AI/AUAS/owner. Không hard-delete. Payload/metadata keys giữ tên DDL, bigint string.

## Phần chưa hỗ trợ và kiểm chứng

Form động/answers, OTP/FCM/history, per-token session revoke, phiếu chỉ định riêng và durable audit/idempotency chưa có persistence/provider đầy đủ. U05 thiếu provenance cycle; không backfill/edit/delete ngày, đóng/hủy cycle hoặc mở AI tự ý. Field tự khai hiện có đã làm, phần nháp/snapshot và triệu chứng/thuốc đầy đủ xem [field map](self-report-field-map.md).

API/N03/K02 đã chạy qua PG riêng thật trong bộ 173 case; fingerprint schema trước/sau không đổi. Provider ảnh của suite là giả, không phải provider/live acceptance. DB chung tuyệt đối cấm ghi/DDL. Group isolation chưa chứng minh; [ranh giới DB](database-boundaries.md) và [quy tắc nghiệp vụ](clinical-policy.md) giữ các gate còn mở.
