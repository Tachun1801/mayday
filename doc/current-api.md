# API hiện hành — 30/11/2026

> **Bảng mã response (đổi ngày 08/12/2026, theo thầy):** API trả ra ngoài dùng **bảng gộp** của tab `3. response code` (cột G–L). Các mã 4 chữ số chi tiết còn xuất hiện trong tài liệu này (`3106`, `4001`, `2001`...) là **mã nội bộ** (service, log, unit test); khi trả HTTP chúng được đổi một lần ở `backend/src/shared/response-codes.js`. Bảng đổi: `9992` (không tồn tại) ← 3007, 4001, 4008, 4101, 4103, 4104, 6005, 7001–7003, 8103, 9102 · `9993` ← 3004, 3005 · `9994` (không có dữ liệu) ← 4002, 5001 · `9995` (chưa xác thực người dùng) ← 3008, 3009 · `9996` (đã tồn tại) ← 3006, 4102 · `9998` (token sai) ← 3001, 3002, 3003 · `9999` (exception) ← 9001, 9002, 9901, 9903 · `1001` (lỗi DB) ← 9902 · `1002` (thiếu tham số) ← 2001, 4006, 4007, 5005, 6001, 7004, 7005, 8001, 8002, 8101, 8102, 9101 · `1003` (sai kiểu) ← 2002, 2007, 6002 · `1004` (sai giá trị) ← 2003–2006, 4004, 4009, 5003, 5004, 7006, 7007, 9003 · `1006` ← 6003 · `1007` ← 6007 · `1008` ← 6004 · `1009` (không có quyền truy cập) ← 3101–3106 · `1010` (đã thực hiện trước đó) ← 4003, 4005, 4105, 5002, 6006, 8003. Route lạ có token hợp lệ trả `9992` (chưa có token thì `9998` vì xác thực chạy trước), thân quá lớn `1004`, quá giới hạn tốc độ và CORS `1009`; lỗi 4xx/5xx không có mã nghiệp vụ lấy mã theo HTTP status (415→`1003`, 409→`1010`, 5xx→`9999`). Mất độ chi tiết ở phía client: `3105`/`3106` đều thành `1009`, `3007`/`3008` thành `9992`/`9995`; thông điệp (`message`) vẫn giữ nội dung chi tiết.

Contract dưới đây lấy theo routes/service/DDL hiện tại. Test riêng của dự án bám contract này, không sửa endpoint/policy để khớp workbook hoặc repo test khác. [Trạng thái](project-report.md), [quy tắc](clinical-policy.md), [kiểm thử](testing.md).

## Quy ước chung

Web có thể gửi `X-Mayday-Web-Session: 1` ở `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh-token` và `POST /api/v1/auth/logout` để quản lý cookie phiên `HttpOnly; SameSite=Strict; Path=/api/v1/auth` (`mayday_web_access`, `mayday_web_refresh`). Với phiên Web, `refresh_token` chỉ nằm trong cookie `HttpOnly` (không trả ra JSON, thay bằng `can_refresh: true`); `POST /api/v1/auth/refresh-token` đọc `mayday_web_refresh` từ cookie khi body không gửi `refresh_token`, và `GET /api/v1/auth/web-session` yêu cầu cùng header + cookie để trả `200/1000` gồm `token`, `expires_in` (`> 0`), `user_info`, `web_session_id` và `can_refresh: true` sau khi kiểm phiên máy chủ. Phiên hết hạn hoặc bị thu hồi trả `401/9998`. Các phản hồi mang phiên dùng `Cache-Control: no-store`. Luồng Bearer và payload đầy đủ `{token, refresh_token, ...}` của client không gửi header web (Mobile/Postman) giữ nguyên như hiện tại.

Prefix `/api/v1`. Bearer JWT. Thành công `{code:"1000",message:"OK",data:...}`; create HTTP201, update/read HTTP200. Không tự chuyển sang code1001. Bigint ID là string; numeric là decimal string khi ghi và theo parser mặc định pg khi đọc; boolean là boolean; date YYYY-MM-DD. Không blanket-stringify. PATCH chỉ đổi field có gửi; null xóa field nullable. Generated/identity/owner/doctor/type/status không thuộc writable fields trừ trường được chỉ ra rõ bên dưới. Status chỉ qua endpoint workflow đã có.

Phản hồi `user_info` tại `POST /auth/login`, `GET /auth/me` và `PUT /auth/me` giữ nguyên `permissions: string[]` để tương thích ngược và bổ sung additive **`allowed_actions: string[]`** (tính trên server bằng cùng logic đánh giá với `authorize(action)` theo `DEFAULT_ACTION_PERMISSIONS` hoặc override `RBAC_ACTION_PERMISSIONS`). Menu workspace và catalog pickers phía Web đọc theo `allowed_actions` và fail-closed khi thiếu trường này; backend vẫn kiểm tra `authorize(action)` + resource scope ở mọi request.

## Web bệnh nhân — owner yêu cầu 2026-11-07

Patient role activation đã hoàn tất theo owner INSERT-only approval: thêm đúng1existing role4→manage_medical_records link, không schema/UPDATE/DELETE. Independent audit sau COMMIT đủ9patient actions; route/payload/envelope và ownership/staff/assignment checks giữ nguyên. Operator tool không là HTTP endpoint mới hoặc quyền admin bypass.

Frontend mở public `/register` và protected `/portal`, `/portal/records`, `/portal/records/:id`, `/portal/uas`, `/portal/profile`. Shared `/login` nhận staff hoặc patient subtype, default staff cho dual identity và có link đổi workspace. Staff routes giữ nguyên, patient-only không vào staff workspace; staff-only không vào portal. JWT/expiry/memory-only transport và backend authorization không đổi. Không thêm endpoint BE hay schema để phục vụ UI này.

Patient ID lấy từ authenticated user_info.patient_id để gọi existing `/patients/:id/medical-records` và `/patients/:id/uas`. Detail kiểm tra ma_benh_nhan khớp patient ID trước child reads, kể cả dual staff/patient. Các API sẵn có vẫn enforce capability/resource scope phía server. Patient views chỉ đọc record/visit/RX/lab; own-account PUT/password và daily UAS/private media/lesion writes giữ nguyên policy đã duyệt. Không patient clinical editor/status transition/intake/admin hoặc tự cấp grants.

Prescription items thêm field **ten_thuoc** từ COALESCE(current thuoc.ten_thuoc, stored ten_thuoc_bo_sung), LEFT JOIN theo ma_thuoc. Additive DTO, giữ các field cũ/items/liều/thời gian/precision và record scope. Đây là tên catalogue hiện tại, không snapshot lịch sử mới hoặc schema change. UI hiển thị tên thay vì buộc bệnh nhân giải mã mã thuốc.

Signup giữ contract bên dưới, có client confirmation không gửi server; successful IDs cần positive bigint strings, không auto-login/OTP claim. Network/5xx/malformed success có thể sau COMMIT nên khóa form và hướng dẫn thử login/liên hệ trước đăng ký lại. UAS UI chỉ today Asia/Ho_Chi_Minh,0..3; tổng hiển thị từ server. Patient lesion photo UI chọn attachments cùng record/locations cùng episode qua phân trang, không nhập raw IDs/URLs. Completed chỉ đọc. Trạng thái/kiểm chứng: [báo cáo](project-report.md).

Lỗi validation/constraint: HTTP400/code2003; capability: 403/3101; resource ngoài scope cùng response với không tồn tại (404, code4001 cho clinical record/visit và patient; 3007 cho tài khoản nhân viên không tìm thấy khi quản trị; còn lại role, danh mục và first-contact lookup chưa có mã chuẩn nên không kèm `code`); completed: 409/4003, legacy trạng thái không writable: 409/4009. UNIQUE/new write conflict thông thường: 409/2003, duplicate UAS: 409/5002. Lỗi SQL/stack/private paths không ra client. Ràng buộc cặp flag/detail, quan hệ ngày và CHECK còn lại do PostgreSQL xác minh và dịch lỗi có kiểm soát; UI phải nhập/xóa chi tiết phù hợp khi đổi cờ.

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

- POST `/auth/signup` public, body `{username,password,full_name,phone,birth_date?,gender?}`. Username trim≤100, full_name trim≤150, phone đúng10 chữ số, password 6..72 UTF-8 bytes không NUL và có ít nhất 1 ký tự không phải khoảng trắng (không trim password trước bcrypt); ngày sinh hợp lệ không sau hôm nay UTC; gender Nam/Nu/null. Strict allowlist. Transaction tạo mới nguoi→benhnhan→taikhoan, bcrypt12, role từ config. HTTP201/code1000/data`{account_id,patient_id}` string. Không token tự động, OTP/phone verification hoặc link existing patient theo số điện thoại dùng chung. Conflict409/2003; limiter5 attempts/IP/minute, tối đa1000 nguồn/process.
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
- **`N03a` Nhập PROMs (`POST /medical-records/:id/visits/:visitId/proms`, action `records.write`):** bác sĩ phụ trách phiên khám `MAN` đang `draft`/`in_progress`; ít nhất 1 trong 5 thang điểm (`uct_diem` `0..16`, `aect_diem` `0..16`, `act_diem_legacy` `0..16`, `dlqi_diem` `0..30`, `cu_q2ol_diem` decimal `(5,2) >= 0`). Response `201`: `{prom_id, record_id, visit_id}`.
- **`N03b` Ghi nhật ký AAS hàng ngày (`POST /aas/daily`, action `uas.write`):** chỉ bệnh nhân sở hữu hồ sơ `MAN` đang `draft`/`in_progress`; `ngay_theo_doi` chỉ **hôm nay (`Asia/Ho_Chi_Minh`)**; khi `co_dot_sung_phu = true` bắt buộc đủ 4 điểm integer `0..3` (`muc_kho_chiu`, `han_che_hoat_dong`, `anh_huong_ngoai_hinh`, `do_nang_tong_the`), khi `false` bắt buộc cả 4 là `null`; unique `(ma_benh_nhan, ngay_theo_doi)` → `409/2003`; DB sinh `diem_aas_ngay` (không tính `diem_aas7`). Response `201`: `{id, ngay_theo_doi, co_dot_sung_phu, diem_aas_ngay}`.
- **`N03c` Danh mục & phiên nghiệm pháp kích thích:**
  - `GET /catalogs/provocation-types` (action `catalogs.read`, phân trang): đọc `loainghiemphap` (`ma_nghiem_phap`, `ten_nghiem_phap`, `phuong_phap_thuc_hien`, `thoi_gian_chuan`, `la_can_nguyen_khac`).
  - `POST /medical-records/:id/visits/:visitId/provocation-tests` (action `records.write`): bác sĩ phụ trách phiên khám `MAN` đang `draft`/`in_progress`; 1 phiên/1 lần khám (`uq_phien_nghiem_phap_phien_kham` → `409/2003`), khóa danh mục `loainghiemphap (FOR SHARE)` để suy `la_can_nguyen_khac` server-side và lưu `phiennghiemphapkichthich` + `1..50` dòng `chitietketquanghiemphap` trong 1 transaction (`ket_qua` `'Duong tinh' | 'Am tinh'`, không cho nhập đồng thời ngưỡng số và ngưỡng chữ, bắt buộc `don_vi_do` khi có ngưỡng, NRS `0..10`). Response `201`: `{provocation_id, record_id, visit_id}`.
- **`N03d` Sàng lọc báo động đỏ (`POST /red-flag-screenings`, action `records.write`; `GET /red-flag-screenings/me` và `GET /patients/:id/red-flag-screenings`, action `records.read`):** ghi chỉ mở cho bệnh nhân (`principal.patient_id`); đọc theo `GET /red-flag-screenings/me` cho bệnh nhân và `GET /patients/:id/red-flag-screenings` theo `scope()` (chủ sở hữu hoặc bác sĩ phụ trách ít nhất 1 phiên khám của bệnh nhân đó). Gồm 4 cờ `boolean`, tùy chọn UUID `ma_phien_ung_dung`, kiểm `ck_sanglocbaodongdo_xac_nhan` và `ck_sanglocbaodongdo_goi_cap_cuu`, DB sinh `co_nguy_co_phan_ve` và `ket_qua_dieu_huong` (`'NGUY_CO_PHAN_VE' | 'CHUYEN_BUOC_1'`). Không hardcode số điện thoại hay lời khuyên điều trị.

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
| POST /admin/staff | accounts.write | `{username,password,full_name,phone,role_id}` → `{account_id,person_id}`; branch từ actor, bcrypt12, 6..72 bytes |
| PATCH /admin/accounts/:id | accounts.write | `{full_name?,gender?,role_id?,is_active?}` → `{account_id}`; bool is_active; không nhận patient-only target |
| POST /admin/roles | permissions.write | `{ten_vai_tro,ten_hien_thi,mo_ta_vai_tro?}` → `{role_id}`; ban đầu không có quyền |
| PUT /admin/roles/:id/permissions | permissions.write | `{permission_ids:["..."]}` → `{role_id}`; replace tập quyền atomic, tối đa1000, không trùng |

Target role hiện tại và role mới đều phải có permission subset caller. Role mapping đang ảnh hưởng staff ngoài branch hoặc patient-only account không được sửa; own role cũng bị từ chối. Thay mapping xóa/tạo quan hệ vaitroquyenhan trong transaction, không xóa role/account/clinical history; grantor là person_id server. Account bị khóa/quyền đổi có hiệu lực qua principal reload. Chưa hỗ trợ chuyển branch, reset mật khẩu cho người khác hoặc quản trị patient accounts.

## Facilities/catalog management

Actions `facilities.read`, `catalogs.read` và `catalogs.write` mặc định map `manage_clinical`; `facilities.write` mặc định map `manage_users_v2` (chỉ Quản trị viên mới thêm/sửa cơ sở y tế). Chỉ staff. POST departments/rooms tự lấy branch từ DB, PATCH branch/department/room có branch condition phía SQL. Không chuyển branch.

- PATCH `/facilities/branches/:id`: ten_chi_nhanh, dia_chi, so_dien_thoai, trang_thai.
- POST `/facilities/departments`, PATCH `/:id`: ten_khoa_phong, loai_khoa, mo_ta.
- POST `/facilities/rooms`, PATCH `/:id`: ten_phong_kham.
- POST `/catalogs/drugs`, PATCH `/:id`: ten_thuoc, hoat_chat, nhom_dieu_tri; create thêm ma_thuoc text max50, update không đổi mã. Nhóm thuốc theo CHECK DDL, không tự tạo nhóm.
- POST `/catalogs/wheal-characteristics`, PATCH `/:id`: ten_dac_diem, mo_ta.

Response `{id}` string (mã thuốc có thể không phải số). Global clinical catalog được quản lý theo capability; không suy từ quyền đó thành quyền đọc bệnh án mọi bệnh nhân.

## Media riêng tư và tổn thương

GET/POST `/medical-records/:id/attachments` và GET `/:attachmentId/content` theo actions media.read/media.write; scoped owner hoặc assigned staff. Upload chỉ draft/in_progress, completed chỉ đọc. Cloudinary authenticated assets, private backend credentials; không public URLs/locators trong JSON hoặc redirect. POST nhận raw JPEG/PNG/static WebP≤5MiB, Content-Type đúng MIME, optional `X-File-Name=encodeURIComponent(filename)`; 201/data `{id,record_id}`. UI mặc định chọn ≤10 ảnh gửi từng ảnh tuần tự (và có tùy chọn gửi gộp atomic qua `POST /image-attachments/upload-multiple`). GET metadata phân trang; content trả bytes private/no-store để browser Blob view/revoke. Signature/content/dimension checks và process-local capacity 1 operation/account, 4/process; 429/Retry-After khi đầy. Oversize 413/6003, format 415/6002, invalid image 400/6001 hoặc 6002, provider 503/9903.

Upload provider trước, sau đó khóa/recheck record trong DB transaction rồi lưu tepdinhkem. Pre-COMMIT failure compensate asset mới; ambiguous COMMIT đọc lại theo record/account/locator, chỉ trả success nếu xác minh metadata. Nếu không rõ, giữ private asset + warning chung cho operator reconciliation; không phá object có thể đã referenced. Không delete ảnh cũ hay tạo orphan store thay thế. Legacy locators ngoài adapter không được chuyển public tự động.

Action lesions.write: POST `/medical-records/:id/lesions` tạo đợt; POST `/:episodeId/locations`; POST `/:episodeId/photos`; PATCH `/:episodeId/photos/:photoId`. Chỉ scoped active MAN; khóa parent và kiểm tra same-record attachment/same-episode location. Episode bắt buộc `ten_dot_ton_thuong_da`; location bắt buộc `vi_tri_co_the`. Context optional theo [validator](../backend/src/modules/clinical/lesion-write.validation.js). Photo create nhận `ma_tep_dinh_kem`, optional `ma_vi_tri_ton_thuong`, `thoi_diem_chup` có timezone, `moc_tien_trien` start/peak/normal; optional NRS ngứa/đau/bỏng rát0..10 và `so_luong_not_san`≥0. PATCH chỉ milestone và các chỉ số trên; không thay linkage/URL/AI/AUAS/owner. Không hard-delete. Payload/metadata keys giữ tên DDL, bigint string.

## Phần chưa hỗ trợ và kiểm chứng

Form động/answers, OTP/FCM/history, per-token session revoke, phiếu chỉ định riêng và durable audit/idempotency chưa có persistence/provider đầy đủ. U05 thiếu provenance cycle; không backfill/edit/delete ngày, đóng/hủy cycle hoặc mở AI tự ý. Field tự khai hiện có đã làm, phần nháp/snapshot và triệu chứng/thuốc đầy đủ xem [field map](self-report-field-map.md).

API/N03/K02 đã chạy qua PG riêng thật trong bộ 173 case; fingerprint schema trước/sau không đổi. Provider ảnh của suite là giả, không phải provider/live acceptance. DB chung cho phép ghi dữ liệu test/tổng hợp khi bật `DATABASE_WRITE_ENABLED=true`, tuyệt đối cấm thay đổi cấu trúc/DDL. Group isolation chưa chứng minh; [ranh giới DB](database-boundaries.md) và [quy tắc nghiệp vụ](clinical-policy.md) giữ các gate còn mở.

## Cập nhật theo slide 2 (auth) — 2026-12-06
Thực hiện theo quyết định của owner: lớp adapter trên service hiện có, bảng mã chi tiết của Sheet (nội bộ; từ 08/12 trả ra ngoài bằng bảng gộp, xem ghi chú đầu file), tách 3007/3008 (nội bộ), SĐT làm tên đăng nhập. Các phần dưới **thay thế** mô tả cũ tương ứng ở trên khi mâu thuẫn.
- **`POST /auth/signup`:** nhận `{full_name, phone, password, gender?, birth_date?, username?, confirm_password?}`. `phone` bắt buộc, đúng số di động VN (`03/05/07/08/09` + 8 số, mã `2004`); thiếu field `2001`, sai kiểu `2002`, ngày sai `2006`. `username` không bắt buộc: bỏ trống thì `ten_dang_nhap = phone` (cột đã UNIQUE). Username dạng 10 chữ số phải bằng chính `phone` (chặn chiếm số của người khác). `gender` nhận `male|female|other` hoặc `Nam|Nu`; `other` lưu NULL vì CHECK `ck_nguoi_gioi_tinh` chỉ cho `Nam/Nu`. Trùng tên đăng nhập: 409/`3006`. Trả `201` + `1000` với `{account_id, patient_id, user_id, full_name, phone, gender, role_id, is_active, created_at}`. Mật khẩu 6..72 byte theo Sheet (đã hạ từ 12 theo yêu cầu owner; áp dụng chung cho signup, change-password và admin/staff).
- **`POST /auth/login`:** nhận `{phone, password}` hoặc `{username, password}`. Tìm theo `ten_dang_nhap` rồi theo `nguoi.so_dien_thoai` của tài khoản đang hoạt động; nếu nhiều tài khoản cùng khớp mà không có đúng một tài khoản có cả username lẫn phone bằng số đó thì 400/`2003` (đăng nhập bằng username). Lỗi: thiếu field `2001`, sai kiểu `2002`, phone sai `2004`, tài khoản không tồn tại hoặc bị khóa 401/`3007`, sai mật khẩu 401/`3008` (**không còn gộp chung**, đổi theo yêu cầu slide; hệ quả là có thể dò tài khoản tồn tại). `user_info` thêm `user_id` và `display_name` ("Nguyễn Văn A" → "Nguyễn A") bên cạnh các field cũ.
- **`POST` / `PUT /auth/change-password`:** chấp nhận cả `POST` (web cũ) và `PUT` (Slide 2), nhận `old_password`, `new_password` và tùy chọn `confirm_password` (nếu có phải bằng `new_password`, sai thì `2003`).
- **`POST /admin/staff` và alias `POST /auth/admin/create-staff`:** `username` không bắt buộc (mặc định `phone`), nhận thêm `gender`, `branch_id` (chỉ chấp nhận bằng chi nhánh của người gọi, khác thì 403/`3101`). `department_id`/`room_id` bị từ chối 400/`2003` vì `nhanvien` không có cột khoa/phòng. Trùng tên đăng nhập: 409/`3006` (`9996`). Alias `/auth/admin/create-staff` trả chi tiết staff theo dạng Sheet (`user_id, full_name, phone, role_id, branch_id...`).
- **Chưa làm (bị chặn schema):** `forgot_password`/`reset_password` (OTP). `logout` và `refresh-token` đã làm 08/12 (xem mục dưới).
- **`GET /profile` và `PUT /profile`** (Sheet `GET/PUT /api/profile`; cần đăng nhập): trả `{user_id, full_name, phone, role_id, gender(male|female|null), year_of_birth, hamlet_address, commune_address, city_address}` và, với bệnh nhân, thêm `career, ethnic, health_insurance_number, health_insurance_validate, next_of_kin_name, next_of_kin_phone, first_visit`. Map cột: `dia_chi_so_nha_thon_pho`, `dia_chi_xa_phuong`, `dia_chi_tinh_tp`, `nghe_nghiep`, `dan_toc`, `bhyt_so_the`, `bhyt_gia_tri_den`, `nguoi_nha_ho_ten_dia_chi`, `nguoi_nha_so_dien_thoai`; `first_visit` là `min(hosobenhan.thoi_diem_kham_lan_dau)`. PUT nhận ít nhất một field trong `full_name, gender, career, ethnic, hamlet_address, commune_address, city_address, health_insurance_number, health_insurance_validate, next_of_kin_name, next_of_kin_phone` (null để xóa, trừ `full_name`), ghi `nguoi` và `benhnhan` trong một transaction. Mã lỗi: `2001` rỗng, `2002` sai kiểu, `2004` SĐT người nhà, `2006` ngày, `2003` giá trị/field lạ, `3104` (403) nhân viên gửi field của bệnh nhân. `work_place` và `year_of_birth` không có cột: bị 400/`2003`. Danh sách phần bỏ lại: [slide-gaps.md](slide-gaps.md).

## Cập nhật theo slide 3 (admin: users, roles, permissions, role_permissions) — 2026-12-06
Thêm các route đúng đường dẫn và field của Sheet, đặt trước router `/admin` cũ (các route cũ `/admin/accounts`, `/admin/staff`, `/admin/roles`, `/admin/permissions`, `PUT /admin/roles/:id/permissions` giữ nguyên cho frontend). Tất cả cần đăng nhập bằng tài khoản **nhân viên** và đúng capability; bệnh nhân bị 403/`3101`. Mã thành công `1000` (tạo: HTTP 201).
- **Users** (`accounts.read|write`, nhân viên cùng chi nhánh **và mọi tài khoản bệnh nhân**, vì bệnh nhân không có chi nhánh; nhân viên chi nhánh khác không thấy được): `GET /admin/users?page&limit&role_id` → `data:[{user_id,full_name,phone,role_id,is_active(1|0),user_type(staff|patient)}]` kèm `total` ngoài `data`; `GET /admin/users/:id` → nhân viên: thêm `username, gender(male|female|null), year_of_birth, branch_id`; bệnh nhân: đầy đủ hồ sơ như `GET /profile` (`career, ethnic, địa chỉ, BHYT, người nhà, first_visit`) kèm `username, is_active`; không có → 404/`3007`; `POST /admin/users` nhận `full_name, phone, password, gender?, role_id, is_active?`: nếu `role_id` bằng `PATIENT_SIGNUP_ROLE_ID` thì tạo `nguoi`+`benhnhan`+`taikhoan` (như đăng ký công khai), ngược lại tạo nhân viên ở chi nhánh người gọi; trả chi tiết user; `PUT /admin/users/:id` nhận `full_name, gender, role_id, is_active(0|1|boolean)`, trả chi tiết sau cập nhật (bệnh nhân không đổi được `role_id`: 400/`2003`); `DELETE /admin/users/:id` xóa thật `taikhoan` → `nhanvien` (hoặc `benhnhan`) → `nguoi` trong một transaction, trả `{}`. Cấm tự xóa; tài khoản còn bị tham chiếu (hồ sơ bệnh án, phiên khám, người gán quyền…) bị 409/`2003` vì các FK là RESTRICT, nên quy tắc "xóa bác sĩ vẫn giữ bệnh án với created_by = NULL" của slide không thực hiện được.
- **Roles** (`permissions.read|write`): `GET /roles` → mảng `{id,name,description,display_name}`; `POST /roles` `{name, description?}` → `{id,name,description}`; `name` ghi cả vào `ten_vai_tro` và `ten_hien_thi`; `parent_role_id` bị 400/`2003` (không có cột). Trùng tên: 409/`3006` (`9996`).
- **Permissions** (`permissions.read|write`): `GET /permissions` → `{id,name,description,created_at,updated_at}`; `POST /permissions` `{name, description?}`; `PUT /permissions/:id`; `DELETE /permissions/:id` (FK `ON DELETE CASCADE` gỡ quyền khỏi mọi vai trò ở **mọi chi nhánh**). **Khóa an toàn:** không đổi tên, đổi thành tên, hay xóa các quyền mà RBAC dùng để quyết định action (giá trị của `RBAC_ACTION_PERMISSIONS`/mặc định: `manage_users_v2`, `manage_clinical`, `manage_medical_records`). Vi phạm 403/`3101`; trùng tên 409/`3006` (`9996`); không tồn tại 404 → `9992`.
- **Role permissions** (`permissions.read|write`): `POST /role_permissions` `{role_id, permissions:[id]}` thêm dần, bỏ qua quyền đã có (`ON CONFLICT DO NOTHING`); `GET /role_permissions/role/:role_id` → `{permission_id,name,description,assigned_at}` (không có `role_permission_id` vì `vaitroquyenhan` dùng khóa ghép); `DELETE /role_permissions/:role_id/:permission_id`. Cùng bộ guard với `PUT /admin/roles/:id/permissions`: không đổi vai trò của chính mình, vai trò không có nhân viên ngoài chi nhánh. Không tồn tại vai trò/quyền/liên kết: 404 → `9992`.
- Id nhận số nguyên hoặc chuỗi (số lớn hơn 2^53 phải gửi dạng chuỗi); id trong phản hồi luôn là chuỗi.

## Cập nhật theo slide 4 (chi nhánh, khoa, phòng) — 2026-12-06
Route mới `/api/v1/branches`, `/departments`, `/rooms` đúng field của Sheet, chỉ cho tài khoản nhân viên có capability admin (`accounts.read` cho GET, `accounts.write` cho ghi) và **không giới hạn theo chi nhánh của người gọi**. Route cũ `/facilities/*` (phạm vi chi nhánh của nhân viên lâm sàng, PATCH, không DELETE) giữ nguyên. Thành công `1000` (tạo: HTTP 201). Không có `created_at`/`updated_at` vì bảng không có cột này. Không tìm thấy: 404 → `9992`; thiếu field: 400/`2001` (`1002`); field lạ: 400/`2003` (`1004`); trùng tên: 409/`3006` (`9996`); FK RESTRICT khi xóa: 409/`2003` (`1004`).
- **Branches:** `GET /branches` → `[{id,name,address,phone,is_active}]` (tối đa 1000); `GET /branches/:id`; `POST` `{name,address,phone}` (cả ba bắt buộc; trùng tên không phân biệt hoa thường bị chặn bằng truy vấn trong transaction vì DB **không có** UNIQUE tên chi nhánh); `PUT /branches/:id` một phần `{name,address,phone,is_active?}`; `DELETE` xóa thật, bị chặn `409` nếu còn khoa, phòng hoặc nhân viên (`fk_khoa_phong_chi_nhanh`, `fk_nhan_vien_chi_nhanh`, `fk_phongkham_chi_nhanh` đều RESTRICT).
- **Departments:** `GET /departments?branch_id=` → `[{id,name,branch_id,description,department_type}]`; `POST` `{name,branch_id,description?,department_type?}` (`loai_khoa` NOT NULL nên mặc định `Chuyen khoa` khi không gửi; DB hiện chưa có khoa nào để tham chiếu); `PUT` đổi được `branch_id`; `DELETE` xóa thật (không bảng nào tham chiếu `khoaphong`). `branch_id` không tồn tại: 400/`2003`; trùng tên trong cùng chi nhánh: 409/`3006` (`9996`).
- **Rooms:** `GET /rooms?branch_id=` → `[{id,name,branch_id}]`; `POST` `{name,branch_id}`; `PUT` chỉ đổi `name`; `DELETE` xóa thật, bị `409` nếu phòng đã dùng trong phiên khám (`fk_phienkham_phong` RESTRICT). `department_id` và `description` bị từ chối `400` vì `phongkham` không có cột; `branch_id` thay cho `department_id` khi tạo và không đổi được sau đó.

### Điều chỉnh sau khi chạy thử trên DB riêng — 2026-12-06
- Theo Sheet, admin tạo, sửa, xóa, cấp và thu hồi quyền **không cần đang giữ quyền đó**. Đã bỏ ràng buộc này ở `PUT/DELETE /permissions/:id` và `POST/DELETE /role_permissions`. Vẫn giữ: tên quyền được bảo vệ (các quyền trong `DEFAULT_ACTION_PERMISSIONS`) không đổi tên hoặc xóa được (403/`3101`), không đổi quyền của chính vai trò mình, không đụng vai trò thuộc chi nhánh khác.
- `DELETE /permissions/:id` cho quyền đang được cấp sẽ xóa luôn liên kết (`fk_vtqh_quyen_han` ON DELETE CASCADE).
- Xóa bản ghi bị ràng buộc RESTRICT (PostgreSQL mã `23001`) trả 409/`2003`; trước đó trả 500 vì chỉ xử lý mã `23503`.

## Cập nhật theo slide 5 (bệnh nhân và hồ sơ bệnh án) — 2026-12-06
Adapter mới `backend/src/modules/clinical/sheet-records.routes.js`, mount tại `/api/v1/doctor/patients` và `/api/v1/medical_records` (đường `/medical-records` kiểu gạch ngang của web cũ giữ nguyên). Thành công `1000` (tạo: HTTP 201). Bác sĩ/lễ tân (nhân viên) dùng được mọi route trừ `DELETE` (admin, `accounts.write`); bệnh nhân chỉ đọc hồ sơ của mình, tạo và hủy hồ sơ của mình. Bệnh nhân xem dữ liệu người khác: 403/`3106`.

**Ánh xạ cột (DB không có cột riêng):**
| Field Sheet | Lấy từ |
|---|---|
| `assigned_doctor_id` | `phienkham.ma_bac_si` của phiên khám đầu tiên (cùng định nghĩa "được phân công" với `record-workflow`: bác sĩ có phiên khám của hồ sơ) |
| `instructions` | `phienkham.dan_do` mới nhất của hồ sơ; `PUT` ghi vào phiên mới nhất của bác sĩ phụ trách |
| `created_at` | `hosobenhan.thoi_diem_kham_lan_dau`, nếu rỗng thì ngày khám sớm nhất; hồ sơ mới tạo chưa có phiên khám trả `null` |
| `created_by`, `template_id`, `completed_at`, `updated_at` | không có cột: **không trả** trong kết quả (quy tắc: Sheet mô tả thứ DB không có chỗ lưu thì không làm, chỉ ghi chú) |
| `status` | DB `draft` chưa có phiên khám = `pending`; `draft` đã có phiên khám = `in_progress`; `in_progress`, `completed`, `cancelled` giữ nguyên |
| `record_type` (thêm) | `hosobenhan.loai_benh_an` (`CAP` hoặc `MAN`), dữ liệu có thật trong DB |

**Route:**
- `GET /doctor/patients/search?keyword&gender&min_year&max_year&page&limit` → mảng `{patient_id, user_id, full_name, phone, gender, year_of_birth, total_records}`. `patient_id` bằng `user_id` cũ của endpoint này và là mã dùng để tạo hồ sơ. `total_records` là chuỗi, lặp ở mỗi dòng như Sheet. `min_year` hoặc `max_year` đơn lẻ, bằng nhau, hoặc `0`/rỗng = đúng năm đó. Đã siết `recordScope` theo `phienkham.ma_bac_si` của nhân viên gọi.
- `POST /doctor/patients` (và `/doctor/patients/create`) tạo bệnh nhân + tài khoản (SĐT là tên đăng nhập, role bệnh nhân). Trùng SĐT 409/`3006`; thiếu field 400/`2001`; `work_place`, `year_of_birth` bị 400/`2003`. Trả dữ liệu dạng profile + `user_id`, `patient_id`, `role_id`.
- `GET /medical_records/all?status&patient_id&page&limit` (nhân viên, lọc theo `recordScope`); `GET /:id`; `GET /:id/summary` (`medical_record_id, status, patient_name, created_at`); `GET /patients/:id/history` (mới nhất trước, tối đa 1000; nhân viên chỉ xem hồ sơ mình phụ trách, `403/3105` nếu không phụ trách).
- `POST /medical_records` đã hỗ trợ tạo hồ sơ `CAP`/`MAN`/`TUY_CHINH` (xem mục DB 62 bảng bên dưới). Hồ sơ tự khai ở trạng thái chờ tiếp nhận (`pending`, chưa có phiên khám) được phục vụ qua hàng đợi tối giản quyền riêng tư `GET /patient-consultations/queue` (không nằm trong `GET /medical_records/all` sau khi siết `recordScope`).
- `POST /:id/accept` (một transaction, khóa dòng): tạo phiên khám đầu của bác sĩ gọi (ngày hôm nay giờ Việt Nam, chưa gán phòng) rồi `trang_thai='in_progress'`. Hai bác sĩ nhận cùng lúc: một thắng, người kia 409/`4005`. Hồ sơ `completed`/`cancelled`: 409/`4004`.
- `PUT /:id` `{status: completed|cancelled, instructions?}`: chỉ bác sĩ phụ trách (người khác 403/`3105`); đã hoàn thành 409/`4003`, đã hủy 409/`4009`.
- `PATCH /:id/status` `{status:'cancelled'}`: bác sĩ phụ trách, hoặc bệnh nhân chủ hồ sơ khi hồ sơ còn `pending`.
- `DELETE /:id` (admin): **hủy mềm** qua `fn_huy_ho_so(ma_ho_so, ma_nguoi_huy, ly_do)` (nhận body tùy chọn `{reason?}`), chuyển `trang_thai = 'cancelled'`, lưu `thoi_diem_huy`, `ma_nguoi_huy`, `ly_do_huy` và giữ lại hồ sơ/dữ liệu con; hồ sơ đã hủy trả `409/4009`. Các danh sách mặc định (`GET /medical_records/all`, `GET /medical_records/patients/:id/history`, `GET /medical-records`, `GET /patients/:id/medical-records`) ẩn hồ sơ `cancelled`, chỉ hiện khi lọc rõ `status=cancelled`. `PUT /:id` và `PATCH /:id/status` khi hủy cũng đi qua `fn_huy_ho_so` và nhận tùy chọn `reason`.
- Mã lỗi nội bộ → mã trả ra (bảng gộp): `4005`→`1010`, `4004` (nhận ca)→`1004`, `4001`→`9992`, `3006`→`9996`, `3105`/`3106`→`1009`, `2001`→`1002`.

## Cập nhật theo slide 6 (UAS7) — 2026-12-07

- `GET /api/v1/uas7-scores/eligibility` (bệnh nhân; 3104 nếu không phải bệnh nhân): `{eligible:"true", medical_record_id}` hoặc `{eligible:"false"}`.
- `POST /api/v1/uas7-scores` (bệnh nhân): body `medical_record_id`, `score_date` (hôm nay), `iss7`, `hss7` (chuỗi "0"–"3"). Trả 201, code `1000`, `data` là mảng một bản ghi `{patient_id, medical_record_id, score_date, iss7, hss7, daily_score, updated_at}` (toàn chuỗi). Lỗi: 5001–5005, 4001, 2001, 2003.
- `GET /api/v1/uas7-scores/patient/:patient_id` (bác sĩ phụ trách theo `recordScope` — `3105` nếu chưa phụ trách — hoặc chính bệnh nhân `3106`): mảng mới nhất trước, rỗng nếu chưa có.
- `GET /api/v1/uas7-scores/week/:patient_id?start_date=YYYY-MM-DD` (bác sĩ phụ trách theo `recordScope` — `3105` nếu chưa phụ trách — hoặc chính bệnh nhân `3106`): tổng hợp 7 ngày gần nhất kết thúc hôm nay (`Asia/Ho_Chi_Minh`) hoặc 7 ngày từ `start_date`, trả `{patient_id, week_score, severity_label, completed_days}` toàn chuỗi (`severity_label` theo ngưỡng EAACI UAS7: `0` Không có, `1–6` Rất nhẹ, `7–15` Nhẹ, `16–27` Trung bình, `28–42` Nặng).
- `iss7` lưu ở `diem_ngua_iss`, `hss7` ở `diem_san_phu_hss`. Không có `note`, `created_at` (xem `slide-gaps.md`).
- Code: `backend/src/modules/clinical/sheet-uas.{routes,controller,service,repository,validation,mapper}.js`; ghi dữ liệu dùng lại `insertDailyScore` của route cũ.

## Cập nhật theo slide 7 (đơn thuốc, xét nghiệm) — 2026-12-07

- `POST /api/v1/prescriptions` (nhân viên/bác sĩ): body `medical_record_id`, `note`, `items[]` (`medicine_name`, `dosage`, `duration`, cả ba bắt buộc; `items` rỗng/thiếu `8001`, thiếu `medicine_name` `8002`, thiếu `dosage`/`duration` `2001`). Trả 201, code `1000`, `data` = `{prescription_id, medical_record_id, created_by, note, items[{prescription_item_id, medicine_name, dosage, duration}], created_at}`. Gắn vào phiên khám mới nhất của bác sĩ trên hồ sơ.
- `lab01` `POST /lab-requests` và `lab02` `GET /lab-results/:record_id` đã có (mục "Xét nghiệm" bên dưới) nhưng hình dạng theo DB, khác Sheet 35/36 (tên xét nghiệm tự do, `result_value` theo mục); xem `slide-gaps.md`.
- Code: `backend/src/modules/clinical/sheet-prescriptions.{routes,controller,service,repository,validation,mapper}.js`.

## Cập nhật theo slide 8 (ảnh, tệp đính kèm) — 2026-12-08

- `GET /api/v1/image-attachments/user/:user_id` (`user_id` = mã tài khoản): mảng `{id, medical_record_id, file_url, file_type, created_at}`, mới nhất trước, tối đa 1000. Bệnh nhân chỉ xem của mình (`3106`); tài khoản không tồn tại `404/3007`; nhân viên chỉ thấy ảnh của hồ sơ họ được phép xem. `file_url` là đường dẫn nội dung có kiểm quyền của route cũ.
- `DELETE /api/v1/image-attachments/:id`: chỉ người tải lên (`3106`), hồ sơ phải còn ghi được (`4003`/`4009`), `404/6005` nếu không có, `409/2003` nếu ảnh còn được tham chiếu, `503/9903` nếu kho ảnh không dùng được hoặc hủy tệp lỗi sau khi xóa dòng. Trả `{}` khi thành công.
- Chưa có `ansimg01/03/04` (xem `slide-gaps.md`). `img01` upload multipart đã có ở mục cuối tài liệu này.
- Code: `backend/src/modules/media/sheet-media.{routes,controller,service,repository,upload,mapper}.js`; `cloudinary.client.js` có thêm `owns` và `destroyLocator`.

## Cập nhật theo slide 9 (theo dõi tổn thương da) — 2026-12-08

- `POST/GET/PATCH/DELETE /api/v1/lesion-episodes[/my|/record/:medical_record_id|/:id]`, `/api/v1/lesion-locations[/episode/:episode_id|/:id]`, `/api/v1/lesion-photos[/location/:location_id|/:id/milestone|/:id]`. Mọi giá trị trả về là chuỗi; POST trả 201 với code `1000`. DELETE trả `data: {}`.
- Quyền: đọc `records.read`, ghi `lesions.write`. Bệnh nhân chỉ thao tác dữ liệu của mình (`3106`); bác sĩ cần có phiên khám trên hồ sơ (`3105`).
- Không nhận `context_tags`, `context_other`, `local_auas`, `annotated_url`; `taken_at` bắt buộc và phải có múi giờ. Chi tiết trong `doc/slide-gaps.md`.
- Mã chi tiết: `7001/7002/7003` không thấy, `7004` tên rỗng, `7005` body_part rỗng, `7006` milestone, `7007` điểm, `6005` ảnh đính kèm không thấy, `409/2003` bị chặn bởi khóa ngoại.
- Mã `1002`/`8001`/`8002` ở slide 7 và `6005` ở img05 dùng mã nội bộ của bảng chi tiết và trả ra bằng bảng gộp.

## Cập nhật theo slide 8, img01 (upload multipart) — 2026-12-08

- `POST /api/v1/image-attachments/upload` (`media.write`, form-data): `file` (một ảnh JPEG/PNG/WebP, tối đa 5 MiB), `medical_record_id` (bắt buộc), `media_type` (tùy chọn, chỉ `image`). Trả 201, code `1000`, `data` = `{id, user_id, medical_record_id, file_url, file_name, file_type, media_type, created_at}`.
- `POST /api/v1/image-attachments/upload-multiple` (`media.write`, form-data): mảng `images` (1..10 ảnh JPEG/PNG/WebP, mỗi ảnh ≤5 MiB; >10 ảnh trả `400/6004` → `1008`), `medical_record_id` (bắt buộc), tùy chọn `user_id` (nếu gửi phải trùng tài khoản đang đăng nhập, khác → `403/3106`). Validate toàn bộ ảnh trước khi đẩy kho, trả `201` `{code:"1000", message:"OK", total:"N", data:[...]}`.
- `GET /api/v1/image-attachments/view/:id` (`media.read`): trả trực tiếp luồng ảnh binary có kiểm quyền (chủ hồ sơ hoặc bác sĩ có phiên khám; ngoài quyền `403/3105|3106`, không thấy `404/6005`) kèm header bảo mật (`Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`).
- Không nhận `question_id`, `category`, `description` (`2003`). Mã lỗi: `6001` thiếu tệp, `6002` sai loại, `6003` quá lớn, `2001` thiếu `medical_record_id`, `4001` không có hồ sơ, `3106` hồ sơ của người khác, `3105` bác sĩ không có phiên khám, `4003`/`4009` theo trạng thái hồ sơ, `429` khi đang có tải lên khác của cùng tài khoản.
- Thư viện mới: `multer@2.5.0`. Bộ giới hạn đồng thời nằm ở `backend/src/modules/media/capacity.js`, dùng chung với `POST /medical-records/:id/attachments`.



## Phiên đăng nhập (08/12/2026)

- `POST /api/v1/auth/login`: thêm `refresh_token`, `expired` (chuỗi giây) và giữ `expires_in`; nhận thêm tùy chọn `platform` (`ANDROID`/`IOS`/`WEB`, mặc định `WEB`) và `device_name`. JWT có claim `sid`. Cơ chế 1 thiết bị (Slide 2): trong cùng câu lệnh SQL với `fn_tao_phien_dang_nhap`, gọi `fn_thu_hoi_moi_phien` để tự thu hồi mọi phiên cũ đang hoạt động của tài khoản đó.
- `POST /api/v1/auth/refresh-token` `{refresh_token}`: không cần Authorization; xoay vòng, trả `token`, `expired`, `expires_in`, `refresh_token` mới cho client Bearer (khi `X-Mayday-Web-Session: 1`, trả thêm `user_info` và không trả `refresh_token` trong JSON). Body thiếu trường hoặc sai kiểu trả `400/1002` hoặc `400/1003`. Chuỗi token sai dạng, sai giá trị, hết hạn, đã thu hồi hoặc dùng lại trả `401/9998`. Mặc định `REFRESH_REUSE_GRACE_SECONDS=0` (truyền `-1 second` vào `fn_lam_moi_refresh_token`) nên dùng lại token cũ thu hồi cả phiên ngay lập tức. Với phiên Web xem chính sách cookie ở đầu tài liệu.
- `POST /api/v1/auth/logout`: cần Bearer; thu hồi phiên của token đang dùng, trả `{code:"1000", message:"Đăng xuất thành công", data:{}}`.
- Mọi request có Bearer kiểm phiên còn hiệu lực; đổi mật khẩu hoặc khóa tài khoản thu hồi mọi phiên (trigger DB).
- Ba route nằm trong ngoại lệ của chế độ chỉ đọc (chỉ ghi bảng phiên); các API ghi nghiệp vụ vẫn bị chặn `403/3101` khi `DATABASE_WRITE_ENABLED=false`.
- Admin (ngoài Sheet): `GET|DELETE /api/v1/admin/users/:id/sessions`, `DELETE /api/v1/admin/users/:id/sessions/:session_id`, action `sessions.revoke`. Trả `{revoked: n}`; chi tiết lỗi ở `doc/slide-gaps.md`.
- Job dọn refresh token chết: `SESSION_CLEANUP_INTERVAL_MINUTES`/`SESSION_CLEANUP_RETAIN_DAYS`, mặc định tắt.

## Cập nhật theo DB 62 bảng (14/12/2026)

### Khôi phục mật khẩu OTP (Slide 2, `makhoiphuc` + Telegram Bot)
- `POST /api/v1/auth/forgot-password` `{phone? | username?}` (rate limit 5/IP/phút): yêu cầu đã cấu hình `TELEGRAM_BOT_TOKEN` kèm `TELEGRAM_CHAT_ID` và/hoặc `TELEGRAM_PHONE_CHAT_MAP` (JSON map SĐT 10 số → Telegram `chat_id`; nếu thiếu hoặc SĐT chưa được map khi không có `TELEGRAM_CHAT_ID` dự phòng thì trả `503/9903` → `9999`, không giả lập gửi). Sinh OTP 6 chữ số, băm SHA-256 (32 byte), gọi `fn_tao_ma_khoi_phuc` trong transaction và gửi mã thật qua Telegram Bot API. Nếu gửi lỗi thì rollback và trả `503/9903`. Trả `200` `{sent:true, channel:"SMS", expires_in:300}` (không bao giờ trả mã OTP). Lỗi: `404/3007` (`9992`) không thấy tài khoản, `429/3101` (`1009`) chờ gửi lại / quá giới hạn giờ.
- `POST /api/v1/auth/verify-otp` `{phone? | username?, otp | code}`: kiểm tra mã qua `fn_kiem_tra_ma_khoi_phuc` (tự tăng bộ đếm nhập sai `so_lan_nhap_sai <= 5`). Trả `{valid:true}` hoặc `400/3004` (`9993`) sai mã, `400/3005` (`9993`) hết hạn, `429/3004` hết lượt.
- `POST /api/v1/auth/reset-password` `{phone? | username?, otp | code, new_password, confirm_password?}`: băm mật khẩu mới (bcrypt cost 12), gọi `fn_dat_lai_mat_khau` (đánh dấu OTP đã dùng, đổi mật khẩu, trigger DB thu hồi toàn bộ phiên cũ). Trả `{reset:true}`.

### Hộp thông báo & đăng ký thiết bị (Slide 10, `thongbao` / `thietbinhanthongbao`)
- `POST /api/v1/notifications/register_token` (và alias `POST /api/v1/notifications/`): nhận `fcm_token` hoặc `token`, `provider`, `platform` hoặc bí danh `device_type`, cùng `app_code` và `metadata` tùy chọn. Trả `201/1000`, giữ `device_id, account_id, app_code, provider, platform, registered` và thêm `id, user_id, fcm_token, device_type, created_at, updated_at`. Phản hồi đăng ký trả lại token của chính request. API liệt kê thiết bị dùng `token_preview`. Thiếu token trả `400/1002`.
- `GET /api/v1/notifications?page&limit&unread_only&type`: `data` là object `{items, total, unread_count, page, limit}` của tài khoản đang đăng nhập. Mỗi mục dùng `content`, `read_at` và `is_read` kiểu boolean. Đây là cấu trúc giữ lại sau khi hoàn tác thay đổi theo Sheet 61.
- `PUT /api/v1/notifications/read-all` `{app_code?}`: đánh dấu đọc tất cả qua `fn_danh_dau_doc_tat_ca` → `{marked_count}`.
- `PUT /api/v1/notifications/:id/read` (và alias `PUT /api/v1/notifications/:id`): đánh dấu đã đọc qua `fn_danh_dau_da_doc` → `{id, is_read:true}`. Khác chủ `403/3106` → `1009`; không thấy `404/9102` → `9992`.
- `DELETE /api/v1/notifications/:id`: xóa mềm qua `fn_xoa_thong_bao` → `{}`.

### Phiếu chỉ định & kết quả cận lâm sàng (Slide 7, `danhmuccanlamsang` / `chidinhcanlamsang`)
- `GET /api/v1/lab-requests/catalog?scope=CAP|MAN|CA_HAI` (`labs.read`): danh mục cận lâm sàng đang sử dụng từ `danhmuccanlamsang`.
- `POST /api/v1/lab-requests` (`lab01`, nhân viên + `records.write`): `{medical_record_id, visit_id?, items: string[] | [{code}], priority?: "THUONG"|"KHAN", reason?, note?}` → tạo phiếu qua `fn_tao_chi_dinh_can_lam_sang` trên phiên khám của bác sĩ ở hồ sơ đang mở, trả `201` chi tiết phiếu kèm `items`. Lỗi: `8101` thiếu items, `8102` thiếu mã, `3105` chưa phụ trách, `4003`/`4009` hồ sơ đã đóng/hủy.
- `GET /api/v1/lab-results/:record_id` (`lab02`, bác sĩ phụ trách theo `recordScope` — `403/3105` nếu không phụ trách — hoặc bệnh nhân chủ hồ sơ + `labs.read`): trả `{medical_record_id, requests, results}` từ `v_chidinhcanlamsang_tong_quan`, `chitietchidinhcanlamsang` và `ketquacanlamsang`.
- `PATCH /api/v1/lab-requests/:id/cancel` `{reason?}`, `PATCH /api/v1/lab-requests/:id/items/:code/cancel`, `POST /api/v1/lab-requests/:id/link-result` `{result_id, items?}` (bác sĩ phụ trách + `records.write`): gọi `fn_huy_chi_dinh`, `fn_huy_muc_chi_dinh`, `fn_ghi_ket_qua_chi_dinh`.

### Biểu mẫu động (Slide 11) & Câu hỏi phân loại / Câu trả lời (`medrec01`, `medrec08`, `medrec10`)
- `/api/v1/templates` (nhân viên + `catalogs.read` / `catalogs.write`): `GET /types`, `GET /all` (`GET /`), `GET /:id` (`fn_cau_truc_mau`), `POST /`, `PUT /:id`, `POST /:template_id/publish` (`fn_phat_hanh_mau`), `DELETE /:id`; `POST /:template_id/sections`, `PUT/DELETE /sections/:id`; `POST /sections/:section_id/questions` (tạo kèm `luachon` trong transaction), `PUT/DELETE /questions/:id`. Mẫu đã phát hành (`DANG_DUNG`/`NGUNG_DUNG`) bị khóa sửa/xóa cấu trúc (`409/4105` → `1010`).
- `GET /api/v1/medical_records/classify-questions` (`medrec01`, `records.read`): gọi `fn_bo_cau_hoi_phan_loai()`. `data` là object chứa `ma_mau` và các nhóm câu hỏi trong `phan`. Nếu chưa có mẫu `PHAN_LOAI` đang phát hành, trả `{ma_mau: null, phan: []}`.
- `GET /api/v1/medical_records/:id/answers` (`medrec08`, `records.read`): trả `data` dạng `{medical_record_id, forms}` với đáp án theo từng phiếu, qua `phieutraloi` và `fn_doc_cau_tra_loi`. Bệnh nhân đọc chéo bị chặn `403/1009`.
- `PUT` hoặc `POST /api/v1/medical_records/:id/answers` (`medrec10`, `records.write`): nhận `{form_id? | template_id?, answers}` với `answers` là object `{"MA_CODE": value}` hoặc mảng có định danh câu hỏi và giá trị `value` hay `option_value`. Lưu trong transaction trên hồ sơ đang mở và trả `count` cùng `saved_count`.

## Cập nhật khai thác đầy đủ 62 bảng & 8 cột mới — 2026-12-16

### 1. Topology Khoa → Phòng & Phân công nhân viên (Slide 2, 3, 4)
- `GET /api/v1/rooms?department_id=` và `GET /api/v1/facilities/rooms?department_id=`: trả thêm `department_id` (`ma_khoa_phong`), `department_name` (`ten_khoa_phong`) và lọc theo khoa khi truyền `department_id`.
- `POST|PUT /api/v1/rooms` và `POST|PATCH /api/v1/facilities/rooms`: nhận `department_id` / `ma_khoa_phong` (`POST /rooms` nhận `department_id` hoặc `branch_id`, nếu truyền `department_id` tự suy ra chi nhánh của khoa). `DELETE /api/v1/departments/:id` khóa khoa, gỡ liên kết khoa khỏi phòng rồi xóa khoa trong cùng transaction. Phòng giữ nguyên chi nhánh. Nếu phân công nhân viên hoặc liên kết khác chặn xóa, trả `409/1004` và rollback, gồm cả bước gỡ liên kết phòng. Xóa phòng đang có dữ liệu tham chiếu cũng trả `409/1004`.
- `POST /api/v1/catalogs/drugs` trả `409/9996` khi trùng khóa mã thuốc `ma_thuoc`. Các xung đột danh mục khác giữ mã hiện hành.
- `POST /api/v1/admin/staff` và `POST /api/v1/auth/admin/create-staff`: nhận tùy chọn `department_id`, `room_id` (kiểm tra cùng chi nhánh và nhất quán phòng thuộc khoa).
- `PUT /api/v1/admin/users/:id/assign` (`accounts.write`, nhân viên cùng chi nhánh): `{branch_id?, department_id?, room_id?}` — cập nhật khoa/phòng cho nhân viên (`nhanvien.ma_khoa_phong`, `ma_phong_kham`), từ chối đổi sang chi nhánh khác (`403/3101`), tài khoản bệnh nhân (`400/2003`) hoặc nhân viên ngoài chi nhánh (`404/3007`).
- `GET /api/v1/admin/accounts`, `GET /api/v1/admin/users` và `GET /api/v1/admin/users/:id`: trả thêm `department_id`, `department_name`, `room_id`, `room_name`.

### 2. Profile v2 giàu ngữ cảnh & Ảnh đại diện riêng tư (`nguoi.duong_dan_anh_dai_dien`, Slide 2)
- `GET /api/v1/profile`: trả thêm `user_type` (`"patient"` | `"staff"`), `role_name`, `role_display_name`, `is_active` (`"1"` | `"0"`), `has_avatar`, `avatar_url` (`"/api/v1/users/:id/avatar"` khi có ảnh, ngược lại `null`), `patient_info` và `staff_info` (`branch_id`, `branch_name`, `department_id`, `department_name`, `room_id`, `room_name`). `POST /auth/login` và `GET /auth/me` bổ sung `has_avatar`, `avatar_url`, `department_id`, `room_id` vào `user_info` (vẫn không trả `is_active` ở `login`/`me`).
- `PUT|POST /api/v1/profile/avatar` (Bearer, `DATABASE_WRITE_ENABLED=true`, `multipart/form-data` field `avatar` hoặc `file`): kiểm tra JPEG/PNG/WebP ≤ 5 MiB, tải lên Cloudinary authenticated private (`mayday/<uuid>.<ext>`, thỏa `ck_nguoi_anh_dai_dien`), cập nhật `nguoi.duong_dan_anh_dai_dien` trong transaction và dọn ảnh cũ best-effort sau commit. Trả `200` `{avatar_key, has_avatar:true, avatar_url:"/api/v1/users/:id/avatar"}`.
- `GET /api/v1/profile/avatar`: stream binary ảnh đại diện của chính mình (`Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`); chưa có ảnh trả `404/6005`.
- `DELETE /api/v1/profile/avatar`: xóa đường dẫn ảnh đại diện trong DB và hủy asset trên Cloudinary → `{}`.
- `GET /api/v1/users/:id/avatar` (Bearer): stream binary ảnh đại diện theo `account_id` (nhân viên chỉ xem tài khoản nhân viên cùng chi nhánh hoặc bệnh nhân — nhân viên ngoài chi nhánh trả `404/3007`; bệnh nhân xem người khác bị `403/3106`).

### 3. Mẫu bệnh án bác sĩ (`BENH_AN`), Chia sẻ công khai/riêng tư & Sao chép (Slide 11)
- Mọi transaction đọc/ghi/sửa/phát hành/sao chép biểu mẫu và phiếu trả lời tự động gọi `setActorContext(client, auth)` thực thi `SELECT set_config('mayday.ma_nguoi', $1::text, true)` tham số hóa để kích hoạt kiểm quyền chủ sở hữu trong các hàm/trigger PostgreSQL (`42501` → `403/3103` → `1009`). `GET /api/v1/templates/:id` trên mẫu `BENH_AN` chặn người không phải tác giả đọc mẫu `RIENG_TU` hoặc `NHAP` (`403/3103`).
- `POST|PUT /api/v1/templates`: nhận `visibility` / `pham_vi_chia_se` (`"RIENG_TU"` | `"CONG_KHAI"`, mặc định `"RIENG_TU"` cho `BENH_AN`).
- `PATCH /api/v1/templates/:id/visibility` (`catalogs.write`): `{visibility: "RIENG_TU" | "CONG_KHAI"}` — đổi chế độ chia sẻ cho mẫu `BENH_AN` của chính bác sĩ tác giả, kể cả khi mẫu đang ở trạng thái `DANG_DUNG`.
- `GET /api/v1/templates` (và `/all`): hỗ trợ `?type=BENH_AN` gọi `fn_danh_sach_mau_benh_an()` để chỉ hiển thị mẫu `CONG_KHAI` đang phát hành hoặc mẫu của chính bác sĩ tạo.
- `POST /api/v1/templates/:id/copy` (`catalogs.write`): `{code? | new_code? | code_template? | ma_code? | ma_moi?}` — sao chép mẫu `BENH_AN` qua `fn_sao_chep_mau_benh_an` thành bản `NHAP` + `RIENG_TU` của người gọi (trả `201`).

### 4. Trợ lý phân loại bệnh án (`medrec02`) & Hồ sơ bệnh án tùy chỉnh `TUY_CHINH` (`medrec03`, Slide 5)
- `POST /api/v1/medical_records/classify` (`medrec02`, `records.read`): `{patient_id? | ma_benh_nhan?, answers}` — tạo và nộp phiếu trả lời `PHAN_LOAI` qua `fn_tao_phieu_phan_loai` + `fn_nop_phieu_phan_loai` vào `phieutraloi`/`phieuphanloai` (trả `{classification_form_id, suggested_type, template_id, template_name, rule_version}`, **không** tự khóa chẩn đoán khi bác sĩ chưa xác nhận).
- `POST /api/v1/medical_records/:id/confirm-classification` (bác sĩ phụ trách trên hồ sơ đang mở + `records.write`): `{classification_form_id | form_id | ma_phieu}` — chốt phân loại lâm sàng chính thức qua `fn_xac_nhan_phan_loai` và trả đối chiếu từ `v_doi_chieu_phan_loai`.
- `GET /api/v1/medical_records/:id/classifications` (`records.read`): xem lịch sử đối chiếu các phiếu phân loại trên hồ sơ từ `v_doi_chieu_phan_loai`.
- `POST /api/v1/medical_records` (`medrec03`, `records.write`): `{patient_id?, template_id | ma_mau, room_id? | ma_phong_kham?, classification_form_id?, answers?}` — nếu `template_id` là mẫu `BENH_AN` đang `DANG_DUNG` (ID số hoặc mã code, chỉ dành cho nhân viên/bác sĩ), tạo `hosobenhan` với `loai_benh_an = 'TUY_CHINH'` và `ma_mau_ban_dau = ma_mau` (không tạo dòng con `benhanmaydaycap`/`benhanmaydayman`), tạo phiên khám đầu và lưu `answers` ban đầu vào `phieutraloi` nếu có; cũng chấp nhận `"CAP"` / `"MAN"` để tạo hồ sơ cố định tương ứng (từ chối `answers` trên `"CAP"`/`"MAN"` hoặc trường không có cột như `chief_complaint` với `400/2003`). Trả `201` (với hồ sơ `TUY_CHINH` trả kèm `template_id`, `template_name`).
- `POST /api/v1/medical_records/:id/answers` (alias tạo/cập nhật phiếu trả lời, hỗ trợ `visit_id` gắn `phieutraloi.ma_phien_kham`) và `POST /api/v1/medical_records/:id/forms/:formId/submit` (nộp chốt phiếu qua `fn_nop_phieu`).
- `POST /api/v1/medical_records/:id/accept`, `POST /api/v1/patient-consultations/:id/accept` và `POST /api/v1/medical-records/:id/visits`: hỗ trợ đầy đủ hồ sơ `TUY_CHINH` (tạo `phienkham` với `loai_benh_an = 'TUY_CHINH'`, `ma_mau = COALESCE(body.ma_mau, hosobenhan.ma_mau_ban_dau)` và bỏ qua subtype `phienkhamcap`/`phienkhamman`).

### 5. Thông báo tự động (`thongbao`), Metadata ảnh (`img01`), Đánh giá UAS7 & AI Predict Proxy (Slide 6, 8, 10)
- Phát thông báo trong ứng dụng tự động (`notifications.publisher.js`, `publishPatientNotification(db, { patientId, type, title, content, data, appCode })` ghi vào `thongbao` theo allowlist 5 mã `danhmucloaithongbao` có sẵn `HE_THONG`, `DON_THUOC`, `KET_QUA_CAN_LAM_SANG`, `NHAC_TAI_KHAM`, `NHAC_NHAT_KY`; tự bỏ qua an toàn khi bệnh nhân chưa có tài khoản hoạt động): khi bác sĩ tiếp nhận hồ sơ, hoàn tất/hủy hồ sơ, kê đơn thuốc, tạo/gắn kết quả chỉ định CLS hoặc ghi nhận kết quả xét nghiệm.
- `POST /api/v1/image-attachments/upload`, `POST /api/v1/image-attachments/upload-multiple` và `POST /api/v1/medical-records/:id/attachments`: nhận thêm tùy chọn `category` (`phan_loai_muc_dich`, ≤ 100 ký tự) và `description` (`mo_ta_tep`, ≤ 2000 ký tự; header `X-File-Category` / `X-File-Description` cho raw upload), trả kèm `category`, `description` khi khác `null`.
- `POST /api/v1/medical-records/:id/visits/:visitId/uas-assessments` (bác sĩ phụ trách phiên `MAN` đang mở + `records.write`): `{du_du_lieu_7_ngay?, hss7_san_phu_*, iss7_ngua_*, uas7_tong_*, ghi_chu?}` — lưu đánh giá mức độ hoạt động bệnh chính thức vào `danhgiamucdohoatdongbenh` (mỗi phiên 1 bản ghi, trùng `ma_phien_kham` trả `409/2003`).
- `POST /api/v1/ai/predict/image` (Bearer, bác sĩ điều trị + `records.write` + `media.read`, `multipart/form-data` field `image` hoặc `file`, JPEG/PNG/WebP ≤ 5 MiB, tùy chọn `itch_severity` `0..3` và `return_image`): kiểm tra quyền trước khi đọc multipart (bệnh nhân/điều dưỡng/admin trả `403/3103`), kiểm tra magic bytes tại backend rồi chuyển tiếp tới dịch vụ AI ngoài qua `AI_PREDICT_URL` (timeout `AI_PREDICT_TIMEOUT_MS`, mặc định 5000 ms). Chưa cấu hình `AI_PREDICT_URL` trả `503/9002`; dịch vụ AI lỗi/timeout trả `502/9001` (mã gộp `9999`).

## Cập nhật Bàn khám EMR thông minh & Cổng bệnh nhân tương tác — 2026-12-18

*(100% cộng thêm trên schema 62 bảng / 671 cột hiện hữu, không thay đổi DDL/cấu trúc DB.)*

### 1. Điều hướng Bàn khám Bác sĩ, Bộ đếm trực tiếp & Tìm kiếm nhanh (`Ctrl+K`)
- `GET /api/v1/doctor/worklist?status=all|pending|draft|in_progress|completed&type=CAP|MAN|TUY_CHINH&keyword=&page=&limit=` (nhân viên + `records.read`): trả danh sách ca khám cho cột trái Bàn khám `/emr` (`{items, total, page, limit, counts}`). Chế độ `pending` yêu cầu thêm `patients.write` + `records.write` (nếu thiếu tự loại trừ hàng đợi chờ nhận) và giữ DTO hàng đợi tối thiểu (`phone: null`, `birth_date: null`, `ma_his: null`, không cho dò tìm theo SĐT/HIS trên ca chưa nhận) theo ranh giới quyền riêng tư trước nhận ca.
- `GET /api/v1/workspace/counters` (Bearer, chạy được cả khi `DATABASE_WRITE_ENABLED=false`): trả `{unread_notifications, pending_queue_count, active_records_count, staff_assignment}` theo đúng vai trò và quyền của tài khoản đang đăng nhập.
- `GET /api/v1/workspace/search?q=<1..80>` (Bearer, nhân viên có `patients.read` hoặc `records.read`): tìm kiếm hợp nhất `{patients, records}` — bệnh nhân chỉ trong phạm vi ca bác sĩ phụ trách (cần `patients.read`), hồ sơ trong phạm vi bác sĩ phụ trách (cộng thêm ca chờ nhận tối thiểu khi có `patients.write` + `records.write`).

### 2. Snapshot Bệnh án Hợp nhất & Lưu nháp Lâm sàng Nguyên tử (`EMR Workstation`)
- `GET /api/v1/medical-records/:id/workspace` (`records.read`): thực thi trong một giao dịch `BEGIN TRANSACTION READ ONLY` → `ROLLBACK`, trả `{record, patient, visits, history, prescriptions, lab_requests, labs, chronic, forms, active_template_structure, attachments, timeline}` — gom trọn hồ sơ, hành chính bệnh nhân, bệnh án con (`CAP`/`MAN`), cấu trúc mẫu `TUY_CHINH` đang gắn (kể cả khi mẫu đã `NGUNG_DUNG`), các phiên khám (gồm `latest_vitals`, `vitals_history`, `lesion_details`) + `timeline` dọc kèm `uas7_primary`/`uas7_delta`/`uct_diem`/`uct_delta`/`treatment_summary`, tiền sử, dữ liệu mạn tính `chronic` (`proms`, `provocation_tests`, `aas_recent`, `lesion_episodes`, `uas_assessments`, `latest_uas_cycle_summary`), phiếu chỉ định & kết quả CLS, đơn thuốc + chỉ dẫn ngừng thuốc và danh sách tệp đính kèm có gắn nhãn `uploaded_by_role` (`"patient"` | `"staff"`, tuyệt đối không lộ `duong_dan_luu_tru`). Các nhánh con tự động đặt `null` nếu người gọi thiếu quyền con tương ứng (`labs.read`, `prescriptions.read`, `uas.read`, `media.read`).
- `PATCH /api/v1/medical-records/:id/workspace` (nhân viên là bác sĩ phụ trách trên hồ sơ đang mở + `records.write`, `DATABASE_WRITE_ENABLED=true`): lưu nguyên tử nhiều phân mục lâm sàng trong một transaction (`{visit_id?, patient?, record?, visit?, history?, vitals?, lesion_details?, uas_assessment?, provocation_test?, proms?, lab_result?, form_answers?}`), tự động chuẩn hóa các cặp cờ âm tính/`false`/`null` về `null`, kiểm quyền `patients.write` khi sửa hành chính bệnh nhân, khóa kiểm quyền sở hữu phiên khám (`lockVisit` trên `phienkham.ma_bac_si`, bao gồm cả `form_answers` gắn phiên), cập nhật tại chỗ kết quả CLS đã có mà không bắn trùng thông báo, và làm giàu thông báo `NHAC_TAI_KHAM` bằng chỉ dẫn ngừng thuốc (`chidanngungthuoc`) đang hiệu lực. Trả `{record_id, visit_id, updated_sections}`.
- `POST /api/v1/medical-records/:id/remind-diary` (bác sĩ phụ trách trên hồ sơ `MAN` đang mở + `records.write`, `DATABASE_WRITE_ENABLED=true`): `{kind?: "UAS7" | "AAS" | "CA_HAI", note?}` — bắn thông báo `NHAC_NHAT_KY` vào `thongbao` nhắc bệnh nhân ghi nhật ký theo dõi hằng ngày; chặn gửi trùng trong cùng ngày giờ Việt Nam trên cùng hồ sơ (`409/4005` → `1010`) và từ chối hồ sơ vãng lai chưa có tài khoản hoạt động (`409/4009` → `1004`). Trả `201` `{notification_id, record_id, kind}`.

### 3. Phân tích AI 1-chạm trên ảnh hồ sơ & Tổng quan Hôm nay cho Bệnh nhân
- `POST /api/v1/medical-records/:id/attachments/:attachmentId/ai-analyze` (`records.read` + `media.read`): `{itch_severity?: 0..3}` — kiểm tra `recordScope` và cấu hình `AI_PREDICT_URL` trước khi tải byte ảnh riêng tư từ kho lưu trữ (trả `503/9002` ngay nếu chưa cấu hình AI), xác thực magic bytes JPEG/PNG/WebP và chuyển tiếp sang dịch vụ AI ngoài mà không cần bác sĩ tải ảnh xuống máy rồi upload lại. Trả `{attachment_id, disclaimer, prediction}` (hoặc luồng ảnh nhị phân nếu dịch vụ AI trả ảnh).
- `GET /api/v1/patient-portal/dashboard` (`records.read`, tài khoản bệnh nhân): thực thi `READ ONLY`, trả `{today, active_man_record_id, records_summary, uas_today, aas_today, upcoming_follow_ups, unread_notifications_count}` (gồm trạng thái nhật ký UAS7 & AAS hôm nay theo giờ Việt Nam, chu kỳ 7 ngày đang mở, lịch hẹn tái khám sắp tới kèm danh sách cảnh báo ngừng thuốc trước xét nghiệm `stop_instructions`).

### 4. Khép kín 100% trường dữ liệu lâm sàng 62 bảng / 671 cột, Thống kê `/analytics`, Live OpenAPI Explorer & Bảo mật phiên tự phục vụ (Phase 2)
- **Mở rộng `GET /api/v1/medical-records/:id/workspace` (`READ ONLY`):**
  - `cancellation_info` (top-level): `{cancelled_at, cancelled_by_id, cancelled_by_name, cancel_reason} | null` (cùng `cancelled_at`, `cancelled_by_name`, `cancel_reason` trên từng phiếu `lab_requests`).
  - `red_flag_screenings` (top-level): lịch sử sàng lọc báo động đỏ của bệnh nhân từ `sanglocbaodongdo` (chỉ hiển thị trong `recordScope`; không lộ giữa các bệnh nhân khác).
  - `provocation_catalog` (top-level): danh mục `loainghiemphap` kèm `phuong_phap_thuc_hien` và `thoi_gian_chuan` phục vụ bấm giờ đếm ngược CIndU trên hồ sơ `MAN` (`[]` trên `CAP`/`TUY_CHINH`).
  - `lab_catalog` (top-level): danh mục `public.danhmuccanlamsang` (gắn `cot_ket_qua`, chỉ nạp khi người gọi có `labs.read`, thiếu quyền trả `null`).
  - `forms.pending_classifications`: danh sách phiếu phân loại sơ bộ chưa chốt từ `phieuphanloai` (`{form_id, record_id, template_code, rule_version, suggested_type, created_at}`) để bác sĩ xác nhận 1-chạm trên EMR, bên cạnh `forms.classifications` đọc các phiếu đã xác nhận từ `v_doi_chieu_phan_loai`.
  - `attachments[].diem_do_mo` và `timeline[].treatment_steps` (các mã bậc điều trị EAACI `ma_ke_hoach_dieu_tri` không rỗng của đơn thuốc còn hiệu lực trong từng lần khám).
  - Vẫn giữ `phienkhamman.diem_aas7` chỉ đọc từ DB (không mở ghi trong `clinical-fields.js`).
- **Tự động gạch nợ phiếu chỉ định CLS (`PATCH /api/v1/medical-records/:id/workspace`):** nhận tùy chọn `lab_result.auto_fulfill_orders` (boolean, mặc định `false`). Khi `true` và phiên khám có `ma_ket_qua_can_lam_sang`, backend thiết lập GUC `setActorContext` (`mayday.ma_nguoi`), đối chiếu các dòng `chitietchidinhcanlamsang` đang `CHO_KET_QUA` thuộc đúng hồ sơ theo `public.danhmuccanlamsang.cot_ket_qua` có giá trị thực khác rỗng/null/`'Chua lam'`, gọi `fn_ghi_ket_qua_chi_dinh(ma_chi_dinh::bigint, ma_ket_qua_can_lam_sang::bigint, ma_can_lam_sang_arr::text[])`, trả thêm `fulfilled_lab_items` (số nguyên `>= 0`) và bắn thông báo `KET_QUA_CAN_LAM_SANG` khi tạo mới kết quả hoặc `fulfilled_lab_items > 0`.
- **Bậc điều trị EAACI trên đơn thuốc (`POST /api/v1/medical-records/:id/visits/:visitId/prescriptions`) & Điểm độ mờ ảnh (`POST /api/v1/medical-records/:id/attachments`):**
  - `items[].ma_ke_hoach_dieu_tri` tùy chọn (`1..50` ký tự sau trim, hoặc `null`) lưu vào `chitietdonthuoc.ma_ke_hoach_dieu_tri` và tự đồng bộ `donthuoc.ngung_thuoc_lan_sau` + `donthuoc.thuoc_can_ngung_truoc_tai_kham` với sự hiện diện của `stop_instructions` (giữ nguyên allowlist nghiêm ngặt của adapter Slide 7 `POST /api/v1/prescriptions`).
  - Header tùy chọn `X-File-Blur-Score` (`0..9999.99`, tối đa 2 chữ số thập phân) trên `POST /api/v1/medical-records/:id/attachments` lưu vào `tepdinhkem.diem_do_mo` và trả lại trong `GET .../attachments` (giữ nguyên allowlist nghiêm ngặt của adapter Slide 8 `image-attachments/upload*`).
- **Thống kê Dịch tễ Lâm sàng & Vận hành Chi nhánh (`GET /api/v1/analytics/overview`):** chỉ dành cho nhân viên có ít nhất 1 trong `records.read`, `facilities.read`, `accounts.read`; thực thi trọn trong một giao dịch `BEGIN TRANSACTION READ ONLY` → `ROLLBACK`, không trả bất kỳ PII bệnh nhân nào:
  - `clinical_cohort` (khi có `records.read`, phạm vi đúng tập hồ sơ bác sĩ được phân công trên `v_hosobenhan_hieu_luc`): phân bố loại hồ sơ (`CAP`/`MAN`/`TUY_CHINH`), trạng thái, phân nhóm `CSU`/`CIndU` & `CSU Type I/IIb`, dải điểm `UAS7` theo đánh giá bác sĩ gần nhất (`P07`, yêu cầu `uas.read`), tỷ lệ kiểm soát `UCT >= 12`, bậc thang điều trị EAACI (yêu cầu `prescriptions.read`), mức tuân thủ chu kỳ 7 ngày (`v_chukytheodoiuas7` lọc nhật ký `nhatkyuashangngay.ma_ho_so_man` theo đúng hồ sơ được phân công — `P08`, yêu cầu `uas.read`) và tổng cảnh báo sàng lọc báo động đỏ.
  - `branch_operations` (khi có `facilities.read` hoặc `accounts.read`, phạm vi `principal.branch_id`): quy mô khoa/phòng/nhân sự/hàng đợi chờ nhận (`trang_thai = 'draft'` chưa có `phienkham`, cổng `patients.write + records.write`), tải phiên khám theo khoa/phòng, trạng thái & thời gian trả kết quả phiếu chỉ định CLS (`v_chidinhcanlamsang_tong_quan`, đếm riêng phiếu khẩn `KHAN` đang mở, yêu cầu `labs.read`) và tỷ lệ đồng thuận phân loại sơ bộ vs bác sĩ xác nhận (`v_doi_chieu_phan_loai`).
- **Trình tra cứu Hợp đồng API trực tiếp (`GET /api/v1/openapi.json`):** yêu cầu tài khoản nhân viên (`staff_id`), đọc và cache theo `mtimeMs` từ `doc/openapi.json`, trả `{info, total_paths, tags_summary, paths}`.
- **Tự quản lý Phiên đăng nhập, Thiết bị Push & Chính sách TTL Vai trò:**
  - `GET /api/v1/auth/sessions` (Bearer, mọi tài khoản đã đăng nhập, chạy được cả khi `DATABASE_WRITE_ENABLED=false`): liệt kê phiên đang hiệu lực của chính người gọi từ `v_phiendangnhap_hieu_luc` kèm `is_current` (so với `req.sessionId`).
  - `DELETE /api/v1/auth/sessions/:sessionId` (Bearer, `DATABASE_WRITE_ENABLED=true` theo rào cản `write-policy.js` đóng băng; khi tắt ghi dùng `POST /api/v1/auth/logout` để đăng xuất phiên hiện tại): gọi `fn_thu_hoi_phien(sessionId, accountId, 'MAT_THIET_BI', personId)` trả `{revoked: true, signed_out_current}` (`404/9992` nếu không tồn tại hoặc không thuộc người gọi).
  - `GET /api/v1/notifications/devices` (Bearer): liệt kê thiết bị push đang hiệu lực của chính người gọi từ `v_thietbinhanthongbao_hieu_luc` với `token_preview` đã che (không bao giờ trả raw token).
  - `DELETE /api/v1/notifications/devices/:deviceId` (Bearer, `DATABASE_WRITE_ENABLED=true`): tắt nhận push trên thiết bị của chính người gọi (`ly_do_vo_hieu = 'NGUOI_DUNG_TAT'`, `403/3106` → `1009` nếu thuộc tài khoản khác, `404/9102` → `9992` nếu không tìm thấy).
  - `GET /api/v1/admin/roles` trả thêm `thoi_han_refresh_token`, `han_tuyet_doi_phien`, `refresh_ttl_seconds`, `absolute_ttl_seconds`; `PATCH /api/v1/admin/roles/:id/session-policy` (nhân viên + `permissions.write`, `DATABASE_WRITE_ENABLED=true`): `{refresh_ttl_days, absolute_ttl_days}` số nguyên `1 <= refresh_ttl_days <= absolute_ttl_days <= 365`, áp dụng đầy đủ khóa an toàn cùng chi nhánh (`!roleHasOtherScope`), không sửa vai trò đang dùng (`roleId !== actor.role_id`) và tập quyền vai trò phải nằm trong quyền người gọi nắm giữ.

## Cập nhật theo đợt sửa 19/12/2026

- `PUT`/`POST /api/v1/medical_records/:id/answers` trả thêm `count` (giữ `saved_count`). Các shape của `GET /notifications`, `classify-questions` và `GET .../answers` giữ nguyên như trước (đã thử đổi theo Sheet rồi hoàn tác 21/12).
- `GET /doctor/patients/search`: mỗi dòng có thêm `patient_id` (bằng `user_id`).
- `DELETE /medical_records/:id`: hồ sơ `completed` trả 409/1004.
- `POST /notifications/register_token`: nhận `device_type` (bí danh của `platform`), trả thêm `id, user_id, fcm_token, device_type, created_at, updated_at`.
- `POST /auth/refresh-token` sai định dạng trả 401/9998; `change-password` thiếu `old_password`/`new_password` trả 400/1002.
- `POST /medical_records/:id/accept` khi chính bác sĩ đã giữ hồ sơ: 409/1010, thông báo "already accepted by you".

### Giới hạn đọc tài khoản nhân viên — 26/12/2026

`GET /admin/accounts`, `GET /admin/users` (bao gồm `total` và bộ lọc vai trò/loại người dùng), `GET /admin/users/:id` và scope tài khoản cho `/admin/users/:id/sessions` áp dụng cùng chi nhánh cho mọi nhân viên, kể cả `role_name=admin`. Backend tra chi nhánh theo `staff_id` trong DB, không tin `branch_id` từ request. Chi tiết/phiên của nhân viên ngoài chi nhánh trả HTTP 404, mã gộp `9992`, `data:null`. Phạm vi bệnh nhân và chính sách ghi tài khoản giữ nguyên.
