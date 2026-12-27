# Phần slide/Sheet không làm được vì DB chung không có chỗ lưu

> **Bảng mã response (đổi ngày 08/12/2026, theo thầy):** API trả ra ngoài dùng **bảng gộp** của tab `3. response code` (cột G–L). Các mã 4 chữ số chi tiết còn xuất hiện trong tài liệu này (`3106`, `4001`, `2001`...) là **mã nội bộ** (service, log, unit test); khi trả HTTP chúng được đổi một lần ở `backend/src/shared/response-codes.js`. Bảng đổi: `9992` (không tồn tại) ← 3007, 4001, 4008, 4101, 4103, 4104, 6005, 7001–7003, 8103, 9102 · `9993` ← 3004, 3005 · `9994` (không có dữ liệu) ← 4002, 5001 · `9995` (chưa xác thực người dùng) ← 3008, 3009 · `9996` (đã tồn tại) ← 3006, 4102 · `9998` (token sai) ← 3001, 3002, 3003 · `9999` (exception) ← 9001, 9002, 9901, 9903 · `1001` (lỗi DB) ← 9902 · `1002` (thiếu tham số) ← 2001, 4006, 4007, 5005, 6001, 7004, 7005, 8001, 8002, 8101, 8102, 9101 · `1003` (sai kiểu) ← 2002, 2007, 6002 · `1004` (sai giá trị) ← 2003–2006, 4004, 4009, 5003, 5004, 7006, 7007, 9003 · `1006` ← 6003 · `1007` ← 6007 · `1008` ← 6004 · `1009` (không có quyền truy cập) ← 3101–3106 · `1010` (đã thực hiện trước đó) ← 4003, 4005, 4105, 5002, 6006, 8003. Route lạ có token hợp lệ trả `9992` (chưa có token thì `9998` vì xác thực chạy trước), thân quá lớn `1004`, quá giới hạn tốc độ và CORS `1009`; lỗi 4xx/5xx không có mã nghiệp vụ lấy mã theo HTTP status (415→`1003`, 409→`1010`, 5xx→`9999`). Mất độ chi tiết ở phía client: `3105`/`3106` đều thành `1009`, `3007`/`3008` thành `9992`/`9995`; thông điệp (`message`) vẫn giữ nội dung chi tiết.

Cập nhật 2026-12-06. Quy tắc của owner: **slide hoặc Sheet mô tả thứ mà DB chung không có chỗ lưu thì không làm và ghi chú ở đây**. Không tạo bảng hay cột, không đổi cấu trúc DB chung, không đổi cấu trúc DB riêng. Phần chỉ thêm, sửa, xóa dữ liệu trong bảng có sẵn thì vẫn làm và test trên DB riêng.

**Quy tắc chung (owner, 2026-12-06):** phần nào slide hoặc Sheet **xung đột** với DB chung (khác kiểu, khác giá trị cho phép, khác quan hệ, khác trạng thái) cũng **không làm**, chỉ ghi ở file này. Không tự đặt field thay thế và không dịch giá trị cho khớp.

Chi tiết đối chiếu toàn bộ nằm ở [requirements-review.md](requirements-review.md). Hợp đồng API đang chạy nằm ở [current-api.md](current-api.md).

## Mục lục

| Nhóm | Không làm | Mục |
|---|---|---|
| Xác thực (slide 2) | ~~`forgot_password`, `reset_password`~~ **Đã làm 14/12** (`makhoiphuc` + Telegram Bot OTP; trả `503` khi chưa cấu hình Telegram). `logout` và `refresh-token` đã làm 08/12 | [Slide 2](#slide-2-xác-thực-và-profile) |
| Profile (slide 2) | `work_place`, sửa riêng `year_of_birth`. **`department_id`/`room_id` của nhân viên, Profile v2 (`staff_info`/`patient_info`) và Avatar (`nguoi.duong_dan_anh_dai_dien`) đã làm 16/12** | [Slide 2](#slide-2-xác-thực-và-profile) |
| Admin (slide 3) | `parent_role_id`, `role_permission_id`, `DELETE /roles`, chuyển chi nhánh. **`assign_user` (`PUT /admin/users/:id/assign` khoa/phòng cùng chi nhánh) đã làm 16/12** | [Slide 3](#slide-3-quản-trị-người-dùng-vai-trò-quyền) |
| Topology (slide 4) | `created_at`/`updated_at`, `description` của phòng. **Phòng thuộc khoa (`department_id`, `?department_id=`), chặn xóa phòng còn nhân viên đã làm 16/12 (xóa khoa kèm `SET NULL` cho phòng không làm được, xem bảng dưới)** | [Slide 4](#slide-4-chi-nhánh-khoa-phòng) |
| Biểu mẫu động (template), xuất hiện ở slide 4, 5, 11 | **Đã làm 14/12 & 16/12** (11 API Slide 11 + `publish` + mẫu bệnh án `BENH_AN` công khai/riêng tư `pham_vi_chia_se` + sao chép `POST /templates/:id/copy`) | [Biểu mẫu động](#biểu-mẫu-động-template-section-question) |
| Bệnh án (slide 5) | Các field không có cột (`created_by`, `completed_at`, `updated_at`, `work_place`, `chief_complaint`). **`medrec01`, `08`, `10`, `14` đã làm 14/12; `medrec02` (gợi ý + bác sĩ xác nhận trên `phieuphanloai` / `v_doi_chieu_phan_loai`) & `medrec03` (`TUY_CHINH` + `ma_mau_ban_dau`) đã làm 16/12** | [Slide 5](#slide-5-bệnh-nhân-và-hồ-sơ-bệnh-án) |
| UAS7 (slide 6) | `note`, `created_at`; ngày chấm khác hôm nay. **Đánh giá mức độ hoạt động bệnh của bác sĩ (`danhgiamucdohoatdongbenh`) đã làm 16/12** | [Slide 6](#slide-6-điểm-uas7) |
| Đơn thuốc, xét nghiệm (slide 7) | ~~`lab01`, `lab02`~~ **Đã làm 14/12** (`danhmuccanlamsang`/`chidinhcanlamsang`). Còn lệch: `frequency`/`instruction` của đơn thuốc; `dosage`/`duration` bắt buộc | [Slide 7](#slide-7-đơn-thuốc-và-cận-lâm-sàng) |
| Ảnh, tệp đính kèm & AI (slide 8) | `ansimg01`, `ansimg03`, `ansimg04`; `question_id`, `file_path`, ảnh đã gắn vào hồ sơ đã đóng. **`category`/`description` trên `img01` và adapter `POST /ai/predict/image` đã làm 16/12** | [Slide 8](#slide-8-ảnh-và-tệp-đính-kèm) |
| Theo dõi tổn thương (slide 9) | `context_tags`, `context_other`, `local_auas`, `annotated_url`; `taken_at` bắt buộc; đợt không gắn hồ sơ chỉ đọc | [Slide 9](#slide-9-theo-dõi-tổn-thương-da) |
| Thông báo đẩy (slide 10) | **Đã làm 14/12 & 16/12** (4 API `token01`, `notif01/02/04` + `read-all` + tự phát thông báo vào `thongbao` từ các sự kiện lâm sàng; gửi push FCM thật vẫn chờ credentials Firebase) | [Slide 10](#slide-10-thông-báo-đẩy) |
| Biểu mẫu động (slide 11) | **Đã làm 14/12 & 16/12** (11 API + `publish` + `types` + `visibility` + `copy`) | [Slide 11](#slide-11-bộ-tạo-mẫu-phiếu-khám-động) |
| Giới hạn chung | Không có mã lỗi riêng cho vài tình huống; DB không UNIQUE tên chi nhánh | [Giới hạn chung](#giới-hạn-chung) |

Đã xét đủ slide 1–11. Slide 9, 10, 11 xem phần cuối.

## Slide 2: xác thực và profile

| Mục trong Sheet | Thiếu gì | API hiện tại |
|---|---|---|
| ~~`logout`~~ | **Đã làm 08/12:** dùng `phiendangnhap`/`refreshtoken` có sẵn, không đổi cấu trúc DB | `POST /api/v1/auth/logout` (thu hồi phiên của token đang dùng), `POST /api/v1/auth/refresh-token` (xoay vòng) |
| ~~`forgot_password`, `reset_password` (OTP)~~ | **Đã làm 14/12:** `makhoiphuc` + Telegram Bot OTP (`503/9903` khi chưa cấu hình Telegram) | `POST /api/v1/auth/forgot-password`, `verify-otp`, `reset-password` |
| ~~`create_staff`: `department_id`, `room_id`~~ | **Đã làm 16/12:** `nhanvien` có `ma_khoa_phong`, `ma_phong_kham` | `POST /api/v1/admin/staff` và `POST /api/v1/auth/admin/create-staff` nhận tùy chọn `department_id`, `room_id` cùng chi nhánh |
| ~~`GET/PUT/DELETE /profile/avatar`~~ | **Đã làm 16/12:** `nguoi.duong_dan_anh_dai_dien` + Cloudinary private | `GET/PUT/POST/DELETE /api/v1/profile/avatar` và `GET /api/v1/users/:id/avatar` |
| `GET/PUT /profile`: `work_place` | Không có cột nơi làm việc | GET không trả; PUT gửi vào bị 400/`2003` |
| `PUT /profile`: `year_of_birth` | `nguoi.ngay_sinh` là ngày đầy đủ; sửa riêng năm phải bịa ngày và tháng | GET trả năm lấy từ `ngay_sinh`; PUT bị 400/`2003`. Sửa ngày sinh dùng `PUT /auth/me` với `birth_date` |
| `next_of_kin_name` | Cột `nguoi_nha_ho_ten_dia_chi` gộp tên và địa chỉ | Dùng cột đó như một chuỗi, không tách địa chỉ |
| `career` | Cột chỉ nhận 5 giá trị: `Cong nhan`, `Nong dan`, `Hoc sinh - Sinh vien`, `Can bo cong chuc`, `Khac` | Giá trị khác bị 400/`2003` |
| `gender = other` | CHECK chỉ cho `Nam`/`Nu` | Nhận `other`, lưu NULL, GET trả `null` |
| Đăng nhập bằng SĐT | `nguoi.so_dien_thoai` không UNIQUE | Tên đăng nhập = SĐT khi đăng ký; SĐT dùng chung nhiều tài khoản thì phải đăng nhập bằng username |
| Trùng SĐT khi đăng ký (slide 2, 3, 5: `9996`) | `nguoi.so_dien_thoai` cố ý không UNIQUE ("người thân có thể dùng chung số", `mayday.sql`); chỉ `ten_dang_nhap` unique | **Không chặn trùng SĐT** (owner chọn giữ nguyên, 19/12/2026): đăng ký/tạo bệnh nhân trùng SĐT vẫn thành công. Rủi ro đã biết: tài khoản có username là chuỗi 10 số trùng SĐT người khác sẽ được chọn khi đăng nhập bằng SĐT của người đó (`auth.service.js`), nên người dùng nên đăng nhập bằng username. Muốn chặn thật cần nhóm DB thêm UNIQUE trên SĐT. |

## Slide 3: quản trị người dùng, vai trò, quyền

| Mục trong slide/Sheet | Thiếu gì hoặc xung đột | API hiện tại |
|---|---|---|
| ~~`assign_user` (`PUT /admin/users/:id/assign`: branch, department, room)~~ | **Đã làm 16/12:** cập nhật `nhanvien.ma_khoa_phong`, `ma_phong_kham` cùng chi nhánh (vẫn chặn chuyển chi nhánh khác `403/3101`) | `PUT /api/v1/admin/users/:id/assign` |
| `POST /roles` `parent_role_id` (cây vai trò) | `vaitro` không có cột cha | Gửi vào bị 400/`2003` |
| `DELETE /roles/:id` | Sheet không có tab này | Không có route. Vai trò test tạo qua API phải xóa trực tiếp trong DB riêng |
| `DELETE /admin/users/:id`: "xóa bác sĩ có lịch sử vẫn giữ bệnh án, `created_by = NULL`" | Các FK tới `nguoi`/`nhanvien` là RESTRICT (`phienkham`, `vaitroquyenhan.ma_nguoi_gan`...), không có cột `created_by` SET NULL | Xóa được tài khoản chưa có dữ liệu liên quan; còn lại 409/`2003` |
| `role_permission_id` trong `GET /role_permissions/role/:role_id` | `vaitroquyenhan` dùng khóa ghép, không có id đại diện | Không trả field này |
| Chỉ dành cho Admin (`3102`) | RBAC của repo theo capability, không theo tên vai trò | Dùng `3101` |
| Xóa/đổi tên quyền | Quyền là khóa RBAC theo tên | Chặn đổi tên và xóa các quyền đang ánh xạ tới action (403/`3101`) |

Ghi chú (không phải phần thiếu): admin thấy, sửa, xóa cả tài khoản bệnh nhân theo yêu cầu owner, trái với `AGENTS.md` §3. Xóa bị chặn nếu tài khoản đã phát sinh phiên đăng nhập hoặc hồ sơ (FK `RESTRICT`). Theo quyết định bảo mật của owner (14/12/2026), `POST/DELETE /api/v1/role_permissions` siết chặt quy tắc **subset quyền** giống `PUT /admin/roles/:id/permissions` (người cấp/gỡ phải đang giữ mọi quyền của vai trò đích và quyền cần thao tác) để chống leo thang đặc quyền.

## Slide 4: chi nhánh, khoa, phòng

| Mục trong slide/Sheet | Thiếu gì hoặc xung đột | API hiện tại |
|---|---|---|
| `created_at`, `updated_at` của chi nhánh, khoa, phòng | `chinhanh`, `khoaphong`, `phongkham` không có cột thời gian | Không trả hai field này |
| ~~Phòng thuộc khoa: `department_id`, lọc `GET /rooms?department_id`, đổi khoa ở `PUT`~~ | **Đã làm 16/12:** `phongkham.ma_khoa_phong` gắn `khoaphong` cùng chi nhánh | `POST /rooms` nhận `department_id` (tự suy `branch_id`) hoặc `branch_id`; `GET /rooms?department_id=`, `PUT /rooms/:id` và `/facilities/rooms` hỗ trợ đầy đủ |
| `description` của phòng | `phongkham` không có cột mô tả | Gửi vào bị 400/`2003` |
| Xóa khoa thì phòng trực thuộc `SET NULL` (slide 4) | **Không làm (sửa 19/12):** dòng cũ ghi "đã làm 16/12" là sai với DB chung. Khóa ngoại `fk_phong_khoa_cn` và `fk_nv_khoa_cn` là `NO ACTION` (khóa kép với `ma_chi_nhanh`), và không được đổi schema. | `DELETE /departments/:id` còn phòng hoặc nhân viên thì 409 (hiển thị `1004`); phải chuyển hoặc xóa phòng trước. Xóa chi nhánh còn khoa cũng 409 |
| ~~Xóa phòng bị chặn khi còn nhân viên (`users.room_id`)~~ | **Đã làm 16/12:** FK `ON DELETE RESTRICT` trên `nhanvien.ma_phong_kham` | Chặn `409/2003` khi phòng còn nhân viên hoặc phiên khám |
| Chi nhánh trùng tên → lỗi | DB không có UNIQUE tên chi nhánh | Kiểm tra trong transaction; hai yêu cầu đồng thời có thể cùng thành công |
| `loai_khoa` (NOT NULL) không có trong Sheet | Cột bắt buộc ở DB | Nhận `department_type` tùy chọn, mặc định `Chuyen khoa` |
| Chỉ dành cho Admin, quản lý nhiều chi nhánh | RBAC theo capability, không có khái niệm admin toàn hệ thống | Cần `accounts.read/write`, mọi chi nhánh. Trái với phạm vi chi nhánh ở `/facilities/*` |

## Biểu mẫu động (template, section, question)

**Đã làm 14/12 & 16/12** trên bộ bảng mới của DB 62 bảng (`danhmucloaimau`, `maubieu`, `phanmau`, `cauhoi`, `luachon`, `phieutraloi`, `cautraloi`, `cautraloiluachon`, `phieuphanloai`, `v_doi_chieu_phan_loai`): đủ 11 API Slide 11 (`POST/GET/PUT/DELETE /templates`, `publish`, `sections`, `questions`), chia sẻ công khai/riêng tư (`pham_vi_chia_se`, `PATCH /templates/:id/visibility`, `fn_danh_sach_mau_benh_an`), sao chép mẫu công khai (`POST /templates/:id/copy`), câu hỏi/gợi ý phân loại (`medrec01`, `medrec02`) và hồ sơ bệnh án tùy chỉnh `TUY_CHINH` (`medrec03`, `medrec08`, `medrec10`). Chi tiết tại [current-api.md](current-api.md).

## Slide 5: bệnh nhân và hồ sơ bệnh án

Slide 5 là "Phần 4: Quản lý Bệnh nhân và Hồ sơ Bệnh án" (`docpat01-02`, `medrec01-14`). Đã làm 9 API (tìm và tạo bệnh nhân, `all`, chi tiết, tóm tắt, lịch sử, nhận ca, chốt hồ sơ, hủy, xóa). **Không làm:**

| Mục trong slide/Sheet | Thiếu gì | API hiện tại |
|---|---|---|
| ~~`medrec01` `GET /medical_records/classify-questions`~~ | **Đã làm 14/12:** `fn_bo_cau_hoi_phan_loai()`. Sau khi hoàn tác thay đổi theo Sheet 17 ngày 21/12, `data` giữ dạng nhóm `{ma_mau, phan}`. | `GET /api/v1/medical_records/classify-questions` |
| ~~`medrec02` `POST /medical_records/classify`~~ | **Đã làm 16/12:** lưu phiếu `PHAN_LOAI` + gợi ý vào `phieuphanloai`, bác sĩ chốt qua `confirm-classification` (`v_doi_chieu_phan_loai`) | `POST /api/v1/medical_records/classify`, `POST /:id/confirm-classification`, `GET /:id/classifications` |
| ~~`medrec08` `GET /:id/answers`, `medrec10` `PUT /:id/answers`~~ | **Đã làm 14/12 & 16/12:** `phieutraloi` + `fn_doc_cau_tra_loi` / `fn_luu_cau_tra_loi` / `fn_nop_phieu` | `GET|PUT|POST /api/v1/medical_records/:id/answers`, `POST /:id/forms/:formId/submit` |
| ~~`medrec03` `POST /medical_records`~~ | **Đã làm 16/12:** mẫu `BENH_AN` (`DANG_DUNG`) tạo hồ sơ `loai_benh_an = 'TUY_CHINH'`, `ma_mau_ban_dau = ma_mau` kèm `answers` (cũng hỗ trợ `"CAP"`/`"MAN"`) | `POST /api/v1/medical_records` |
| `template_id` của `medrec04/05/11` | Hồ sơ `CAP`/`MAN` cố định không gắn mẫu; hồ sơ `TUY_CHINH` có `ma_mau_ban_dau` | Trả `template_id`, `template_name` cho hồ sơ `TUY_CHINH`; ẩn trên `CAP`/`MAN` |
| `created_by` | Không có cột người tạo | Không trả |
| `completed_at`, `updated_at` | Không có cột thời gian hoàn tất/cập nhật | Không trả |
| `created_at` lúc tạo hồ sơ | Không có cột thời điểm tạo | Chỉ trả "ngày khám" (`thoi_diem_kham_lan_dau` hoặc ngày khám sớm nhất, khớp nhãn "Ngày khám" của summary/history); hồ sơ chưa khám trả `null` |
| `instructions` | Không có cột kết luận ở `hosobenhan` | Dùng `phienkham.dan_do`; hồ sơ chưa có phiên khám thì không lưu được |
| `docpat02` `year_of_birth`, `work_place` | `nguoi.ngay_sinh` là ngày đầy đủ; không có cột nơi làm việc | Gửi vào bị 400/`2003` |
| `medrec14` "xóa bệnh án thì câu trả lời CASCADE, tệp đính kèm SET NULL" | Không có bảng answers; `tepdinhkem.ma_ho_so` là RESTRICT | Hồ sơ còn phiên khám, đơn thuốc, tệp, tiền sử... thì 409/`2003`, không xóa dây chuyền |

**Cách đọc dữ liệu có sẵn (không lưu thêm gì):**
- Trạng thái `pending` không có trong DB (chỉ `draft`, `in_progress`, `completed`, `cancelled`): `draft` chưa có phiên khám hiển thị là `pending`; `draft` đã có phiên khám hiển thị là `in_progress`. Gửi `pending` hoặc `draft` làm trạng thái đích bị 400/`4009`.
- `assigned_doctor_id` lấy từ `phienkham.ma_bac_si` của phiên khám đầu.
- `medrec04` & các route đọc Sheet (`GET /medical_records/all`, `/:id`, `/:id/summary`, `/patients/:id/history`, `GET /doctor/patients/search`): **đã siết `recordScope` (25/12/2026)** — nhân viên chỉ đọc được bệnh nhân/hồ sơ có `phienkham.ma_bac_si` của chính mình (`403/3105` nếu không phụ trách); bệnh nhân (và tài khoản kép với hồ sơ của chính mình) vẫn đọc được dữ liệu cá nhân.

## Slide 6: điểm UAS7

Đã làm đủ 4 API: `uas701` (eligibility), `uas702` (`POST /uas7-scores`), `uas704` (`GET /uas7-scores/patient/:patient_id`), và `GET /uas7-scores/week/:patient_id` (tổng 7 ngày + `severity_label`). Mọi giá trị trả về là chuỗi.

**Quyết định ghép `iss7`/`hss7` (owner giao tự quyết, 2026-12-07):**
- Slide mô tả "điểm sẩn - ISS7, điểm ngứa - HSS7", còn Sheet ghi `iss7` là "Itch/Wheal Severity Score" nhưng mô tả "mảng sẩn", và `hss7` là "Histamine/Itch Severity Score" nhưng mô tả "mức độ ngứa". Chính slide và Sheet đã tự mâu thuẫn.
- DB: `diem_ngua_iss` = ngứa (ISS), `diem_san_phu_hss` = sẩn phù (HSS); AGENTS.md §3.1 yêu cầu giữ nguyên nghĩa các cột này.
- Bảng mã chi tiết của Sheet cũng ghi `5003` là điểm ngứa ISS7 và `5004` là điểm mề đay HSS7, khớp cách ghép dưới đây.
- Chọn ghép theo tên và theo nghĩa chuẩn: `iss7` → `diem_ngua_iss`, `hss7` → `diem_san_phu_hss`. Nhãn "sẩn/ngứa" trong mô tả slide/Sheet không dùng để ghép. Nếu owner muốn ngược lại, chỉ cần đảo hai cột trong `sheet-uas.service.js` và `sheet-uas.mapper.js`.

**Ánh xạ khớp DB:** `daily_score` ← `diem_uas_ngay` (DB tự tính); `updated_at` ← `thoi_diem_cap_nhat`; trùng ngày ← UNIQUE `(ma_benh_nhan, ngay_cham_diem)` → `5002`.

**Mã lỗi `uas702`:** `5003` iss7 ngoài 0–3, `5004` hss7 ngoài 0–3, `5005` thiếu `score_date`, `2001` thiếu trường khác, `4001` hồ sơ không tồn tại, `3106` hồ sơ của bệnh nhân khác, `5001` hồ sơ không phải mạn tính (MAN) hoặc đã đóng, `5002` trùng ngày. Trả HTTP 201 với code `1000`, `data` là mảng một phần tử (đúng kiểu `array` trong Sheet).

Không làm (xung đột hoặc không có chỗ lưu, chỉ ghi chú):
- `note`: bảng không có cột. Gửi `note` bị từ chối 400/`2003`, không âm thầm bỏ.
- `created_at`: không có cột (chỉ có `thoi_diem_cap_nhat`), nên không trả.
- `score_date` chỉ nhận ngày hôm nay (giờ Việt Nam), giống route cũ `/uas/daily`: lịch sử, chu kỳ 7 ngày và các ràng buộc trong DB gắn với nhật ký hằng ngày. Ngày khác trả 400/`2003`. Slide chỉ có ca "ngày hôm nay". Đây là quyết định đã chọn (owner giao tự quyết, 2026-12-07) và đảo lại được bằng cách bỏ kiểm tra ngày trong `sheet-uas.validation.js` (cần xem lại ràng buộc chu kỳ trước).
- Không gắn chu kỳ theo dõi (`ma_chu_ky` để trống): slide không có trường này. Route cũ vẫn dùng được nếu cần chu kỳ.
- `uas704` & `/week/:patient_id`: **đã siết `recordScope` (25/12/2026)** — nhân viên chỉ đọc lịch sử/tuần UAS7 của bệnh nhân mình phụ trách (`403/3105` nếu không phụ trách) và chỉ tính các bản ghi thuộc `ma_ho_so_man` được phân công; bệnh nhân chỉ xem của mình (`3106`).
- Route cũ `POST /uas/daily`, `GET /patients/:id/uas` vẫn giữ nguyên.

## Slide 7: đơn thuốc và cận lâm sàng

Quy tắc áp dụng: xung đột hoặc thiếu chỗ lưu thì không làm, chỉ ghi chú (owner chốt lại 2026-12-07).

Không làm:
- Ba endpoint đổi shape cho khớp Sheet đã hoàn tác 21/12 (owner chọn giữ cấu trúc cũ, tránh làm hỏng client khác): `GET /notifications` (Sheet: `data` là mảng), `GET /medical_records/classify-questions` (Sheet: mảng `question_id/question_text/options`), `GET /medical_records/:id/answers` (Sheet 23: mảng phẳng). API vẫn trả cấu trúc gốc: `{items,total,unread_count}`, `{ma_mau,phan}`, `{medical_record_id,forms}`.
- Ảnh đính kèm (Sheet 37/38): `file_type` trả phần mở rộng (`png`), Sheet ví dụ `image/jpeg`. Chưa đổi vì chưa có quyết định của owner.
- Mẫu phiếu (slide 11, F20): Sheet dùng `code_template`, `is_active` chuỗi, `question_id` do client đặt, `type_question` text/number/radio/checkbox, `is_required`/`allow_image`/`placeholder`/`help_text`/`filled_by`/`trigger_image_upload`. API hiện dùng tên riêng theo DB (`code`, `status`, CHU/SO/CHON_MOT...) và từ chối tên Sheet (1004). Chưa làm vì ánh xạ enum và cờ cần owner chốt, và nhiều trường không có cột.
- `lab01` `POST /lab-requests` và `lab02` `GET /lab-results/:record_id`: **đã làm từ 14/12 nhưng theo mô hình của DB, không theo hình dạng Sheet** (mục cũ ở đây ghi "không có bảng" là sai: DB có `chidinhcanlamsang`, `chitietchidinhcanlamsang`, `danhmuccanlamsang`). Lệch còn lại, không sửa vì sửa phải bịa giá trị hoặc đổi schema (đối chiếu live 19/12):
  - Sheet: `items:[{test_name, description}]` tên xét nghiệm tự do. DB: chỉ định theo mã danh mục `danhmuccanlamsang.ma_can_lam_sang`; API nhận `items: string[] | [{code}]` kèm `priority`, `reason`, `note`. `test_name`/`description` bị từ chối (1004). Ánh xạ tên tự do sang mã danh mục là suy đoán nên không làm.
  - Sheet: `lab-results` trả mảng `[{id, requested_by, status, note, items:[{id, test_name, result_id, result_value, concluded_by, result_note}]}]`. DB: kết quả lưu theo cột cố định của từng phiên khám (`ketquacanlamsang`: WBC, CRP, IgE toàn phần... theo CAP/MAN), không có `result_value` theo từng mục. API trả `{medical_record_id, requests, results}`.
- `8003` (một hồ sơ chỉ có một đơn thuốc) không áp dụng: DB cho nhiều đơn trên một hồ sơ và luồng cũ kê theo từng phiên khám.
- `rx01`, các trường của `items` không có cột: `frequency` và `instruction` (bảng `chitietdonthuoc` chỉ có `lieu_dung`, `thoi_gian_dung`, tên thuốc). Gửi hai trường này sẽ bị từ chối 400/`2003`.
- `rx01`, `dosage` và `duration` Sheet ghi tùy chọn nhưng DB bắt buộc (`lieu_dung`, `thoi_gian_dung` NOT NULL): API sẽ bắt buộc hai trường này, không tự điền giá trị.

Đã làm `rx01` `POST /api/v1/prescriptions` (bác sĩ/nhân viên): header `donthuoc` + từng dòng `chitietdonthuoc` trong một transaction, trả 201 với code `1000` (mã `1001` của Sheet không có trong bảng mã chi tiết), `data` là object, mọi giá trị là chuỗi.
- Owner chọn (2026-12-07): `donthuoc.ma_phien_kham` bắt buộc mà Sheet không có, nên đơn gắn vào phiên khám mới nhất của chính bác sĩ đó trên hồ sơ; `created_by` lấy từ bác sĩ của phiên khám đó; bác sĩ chưa có phiên khám trên hồ sơ nhận `3105` (cũng áp dụng cho quản trị viên không phải bác sĩ của hồ sơ).
- `3105` nghĩa là bác sĩ này chưa có phiên khám nào trên hồ sơ (cùng quy tắc `close()` của slide 5). Slide 5 hiển thị `assigned_doctor_id` là bác sĩ của phiên khám đầu, nên bác sĩ có phiên khám sau vẫn kê được đơn dù không được hiển thị là người phụ trách.
- Ánh xạ: `note` ← `ghi_chu_dieu_tri`, `medicine_name` ← `ten_thuoc_bo_sung`, `dosage` ← `lieu_dung`, `duration` ← `thoi_gian_dung`, `created_at` ← `donthuoc.thoi_diem_tao`. Không dùng `ma_thuoc` (danh mục thuốc) vì Sheet chỉ có tên thuốc.
- Mã lỗi: `8001` thiếu hoặc rỗng `items`, `8002` thiếu `medicine_name`, `2001` thiếu `dosage`/`duration`/`medical_record_id`, `2003` trường không hỗ trợ, `4001` hồ sơ không tồn tại, `3105` chưa phụ trách hồ sơ, `3103` người gọi không phải nhân viên, `4003`/`4009` hồ sơ đã đóng/hủy.
- Route cũ `POST /medical-records/:id/visits/:visitId/prescriptions` giữ nguyên; adapter dùng lại `insertPrescription` và `lockVisit` của nó.

## Slide 8: ảnh và tệp đính kèm

Quy tắc áp dụng: xung đột hoặc thiếu chỗ lưu thì không làm, chỉ ghi chú.

Không làm:
- `ansimg01` `POST /answer-images`, `ansimg03` `GET /answer-images/:answer_id`, `ansimg04` `DELETE /answer-images/:id`: DB không có bảng câu hỏi, câu trả lời hay bảng liên kết ảnh với câu trả lời (`answer_images`). Đây là khoảng trống biểu mẫu động đã ghi ở AGENTS.md §3.1. Ảnh tổn thương (`anhchuptonthuong`) là mô hình khác, không thay thế được.
- `ansimg*` giữ nguyên ở trên. `img01` đã làm, xem mục "Đã làm" bên dưới.

Đã làm:
- `img01` `POST /api/v1/image-attachments/upload` (1 ảnh `file`, dùng `media.service.upload` + `capacity.middleware`) và `POST /api/v1/image-attachments/upload-multiple` (1..10 ảnh `images`, quá 10 ảnh `400/6004` → `1008`, dùng `media.service.uploadBatch` nguyên tử toàn batch + `capacity.batchMiddleware` giới hạn 1 batch đồng thời trên tiến trình để kiểm soát RAM).
- `GET /api/v1/image-attachments/view/:id`: luồng ảnh binary có kiểm quyền (`media.read` + `recordScope`), header `Cache-Control: private, no-store`.
  - `medical_record_id` bắt buộc (`2001`) vì `tepdinhkem.ma_ho_so` NOT NULL, Sheet ghi tùy chọn.
  - Từ chối `400/2003`: `question_id` (không có cột), và `file_path` không bao giờ trả (AGENTS.md §8). Từ 16/12 chấp nhận tùy chọn `category` (`phan_loai_muc_dich`, ≤ 100 ký tự) và `description` (`mo_ta_tep`, ≤ 2000 ký tự). `media_type` khác `image` trả `6002`.
  - Chỉ nhận ảnh JPEG/PNG/WebP tới 5 MiB (Sheet cho 10 MB, video, audio): sai loại `415/6002`, quá lớn `413/6003`, thiếu tệp `400/6001`, nhiều tệp `2003`.
  - Trả 201, code `1000` (Sheet ghi `1001`, không dùng): `{id, user_id, medical_record_id, file_url, file_name, file_type, media_type: "image", created_at}` (kèm `category`, `description` khi có giá trị); `file_type` trả đúng giá trị lưu (`png`), `file_url` là đường dẫn có kiểm quyền. Không có `question_id`, `file_path`.
  - Từ 16/12 bổ sung proxy `POST /api/v1/ai/predict/image` chuyển ảnh tới dịch vụ AI ngoài khi cấu hình `AI_PREDICT_URL` (`503/9002` khi chưa cấu hình, `502/9001` khi upstream lỗi).
  - Hồ sơ không tồn tại `404/4001`, hồ sơ của bệnh nhân khác `403/3106`, bác sĩ không có phiên khám trên hồ sơ `403/3105` (tra cứu không khóa trước, rồi route cũ vẫn kiểm tra phạm vi và khóa lại).
  - Đường ghi thật lên kho ảnh không được chạy thử trên DB riêng (kho ảnh `null`); chỉ kiểm thử bằng kho ảnh giả.
- `img03` `GET /api/v1/image-attachments/user/:user_id`: `user_id` là mã tài khoản (`tepdinhkem.ma_tai_khoan`). Bệnh nhân chỉ xem của mình (`3106`, kiểm tra trước khi kiểm tra tồn tại); tài khoản không tồn tại `404/3007`. Nhân viên chỉ thấy ảnh của hồ sơ họ được phép xem (cùng phạm vi `recordScope` của route media cũ, hẹp hơn quyền đọc rộng của slide 5). Danh sách tối đa 1000 dòng, mới nhất trước.
  - `file_url` là đường dẫn nội dung có kiểm quyền của route cũ (`/api/v1/medical-records/:id/attachments/:attId/content`), suy ra từ dữ liệu, không lưu; DB không có URL công khai (ảnh riêng tư, AGENTS.md §8).
  - `file_type` trả đúng giá trị lưu (`jpg`, `png`, `webp`), không đổi thành `image/jpeg`.
  - `question_id` không trả; không có `file_path`.
- `img05` `DELETE /api/v1/image-attachments/:id`: chỉ người tải lên (`3106` nếu khác), hồ sơ phải còn ghi được (`4003`/`4009`, vì route media cũ coi hồ sơ đã đóng là chỉ đọc), `404/6005` nếu không có; ảnh còn được tham chiếu (`anhchuptonthuong`, ON DELETE RESTRICT) trả `409/2003` và không xóa gì. Chưa cấu hình kho ảnh (hoặc đã ghi đè khóa Cloudinary thành rỗng khi chạy trên DB riêng), hoặc kho ảnh không quản lý được đường dẫn lưu của ảnh này (ví dụ dòng sao chép từ DB chung), thì `503/9903` trước khi xóa dòng. Xóa dòng, commit, rồi hủy tệp vật lý; nếu hủy tệp lỗi sau commit trả `503/9903` và cần đối soát thủ công.
  - Chỉ kiểm thử đường thành công bằng kho ảnh giả. `backend/.env` có khóa Cloudinary thật nên khi chạy trên DB riêng phải ghi đè ba khóa `CLOUDINARY_*` thành rỗng lúc khởi động backend. Các dòng `tepdinhkem` trên DB riêng là bản sao của DB chung và trỏ tới tệp thật; không bao giờ cấu hình Cloudinary thật cho DB riêng.

## Giới hạn chung

| Mục | Ghi chú |
|---|---|
| Mã lỗi "không tìm thấy" / "trùng tên" / "đang được tham chiếu" của tài nguyên admin (vai trò, quyền, chi nhánh, khoa, phòng, phiên) | Không tìm thấy (404) trả mã gộp `9992`; trùng tên (409, `23505`) dùng mã nội bộ `3006` → mã gộp `9996`; đang bị tham chiếu bởi khóa ngoại RESTRICT (409, `23503`/`23001`) trả `2003` → `1004` |
| Mã lỗi hồ sơ bệnh án | Mã nội bộ của bảng chi tiết (trả ra bằng bảng gộp, xem ghi chú đầu file): `4001` không tìm thấy, `4003` đã hoàn thành, `4004` không ở trạng thái pending, `4005` đã có bác sĩ nhận, `4009` trạng thái không hợp lệ, `3105` bác sĩ không phụ trách, `3106` xem dữ liệu người khác |
| Giới hạn đăng ký và đăng nhập | 5 lần đăng ký và 10 lần đăng nhập mỗi phút mỗi IP (bộ nhớ của tiến trình) |

## Chỗ đã điều chỉnh cho khớp DB trước khi có quy tắc chung (giữ nguyên, chỉ ghi chú)

Owner quyết định 2026-12-06: không gỡ các mục này, chỉ ghi lại. Từ nay các chỗ xung đột mới sẽ không được làm.

| Chỗ điều chỉnh | Xung đột với DB | Hiện đang làm gì |
|---|---|---|
| Trạng thái `pending` (slide 5) | DB chỉ có `draft`, `in_progress`, `completed`, `cancelled` | `draft` chưa có phiên khám hiển thị là `pending`; lọc `status=pending` và nhận ca `pending → in_progress` chạy trên cách hiển thị này |
| `gender = other` (slide 2, 5) | CHECK chỉ cho `Nam`/`Nu` | Nhận `other` rồi lưu NULL; đọc ra `null` |
| `department_type` (slide 4) | Cột `khoaphong.loai_khoa` NOT NULL, Sheet không có | Nhận `department_type` tùy chọn, mặc định `Chuyen khoa` |
| `assigned_doctor_id`, `instructions`, `record_type`, `created_at` của bệnh án (slide 5) | `hosobenhan` không có các cột này | Suy từ `phienkham` (`ma_bac_si`, `dan_do`) và `hosobenhan.loai_benh_an`, `thoi_diem_kham_lan_dau` |
| Đăng nhập bằng SĐT (slide 2) | `nguoi.so_dien_thoai` không UNIQUE | Tên đăng nhập = SĐT khi đăng ký (owner đã duyệt) |
| Quyền đọc hồ sơ toàn viện (slide 5) | Không xung đột DB, nới quyền so với route cũ | Mọi nhân viên có quyền hồ sơ đọc được mọi hồ sơ và tìm mọi bệnh nhân |

## Kiểm chứng

Các API ghi của slide 2 đến 5 từng được gọi thật trên DB riêng bằng script kiểm sống (119 PASS, 0 FAIL, 1 WARN là mục trùng tên chi nhánh đồng thời ở trên). Script và DB riêng đã được gỡ ngày 08/12; DB chung cho phép ghi dữ liệu test/tổng hợp khi bật `DATABASE_WRITE_ENABLED=true`, tuyệt đối cấm thay đổi cấu trúc/DDL.

## Slide 9: theo dõi tổn thương da

Đã làm đủ 14 API (lesion01–04, 06, `/record/:medical_record_id`, loc01, 03–05, lphoto01–04) ở `/api/v1/lesion-episodes`, `/lesion-locations`, `/lesion-photos`. Route cũ `/medical-records/:id/lesions...` giữ nguyên. Đã đối chiếu đủ 14 tab Sheet: các khóa trả về khớp; `DELETE` trả `data: {}`. Danh sách vị trí và chi tiết đợt chỉ thiếu `context_tags`/`context_other` (xem bên dưới).

Không nhận, trả `400/2003` (không bỏ qua lặng lẽ):
- `context_tags`, `context_other`: Sheet gửi mảng và ô "khác", DB chỉ có một cột `hoan_canh_xuat_hien` kèm ràng buộc 'Khac' ⇔ `_khac` không rỗng. Không đặt trường thay thế. Hai trường này cũng không có trong phản hồi.
- `local_auas`, `annotated_url` khi ghi: chính sách của AGENTS.md §9 và README lesion cũ, không phải thiếu cột. `local_auas` vẫn đọc ra đúng giá trị đã lưu, giống danh sách ảnh cũ; `annotated_url` không trả.

Khác biệt so với Sheet:
- `taken_at` bắt buộc (Sheet ghi tùy chọn) vì `thoi_diem_chup` NOT NULL. Mọi mốc thời gian phải là ISO 8601 có múi giờ; chuỗi không múi giờ như `2026-04-24 10:30:00` bị từ chối `2003`, không đoán múi giờ.
- `medical_record_id` bắt buộc và hồ sơ phải là bệnh án mãn tính (MAN); không MAN trả `2003`. Đợt tổn thương có `ma_ho_so_man` rỗng (1 dòng trên DB riêng) không có hồ sơ chắn: bệnh nhân chủ sở hữu vẫn đọc được, bác sĩ thì bị `3105`, và mọi thao tác ghi (sửa, xóa, thêm vị trí/ảnh) bị từ chối `409/4002` vì không có hồ sơ chắn để kiểm tra trạng thái.
- `lesion01`: DB không có cột người tạo, nên liệt kê theo `ma_benh_nhan`. Bệnh nhân không có hồ sơ MAN đang `draft`/`in_progress` nhận `409/4002` (HTTP 409 theo mẫu các mã 4xxx khác của Sheet).
- Ảnh phải trỏ tới `tepdinhkem` đã có của cùng hồ sơ (loại image); không có trả `404/6005`. Tải tệp lên vẫn qua route cũ (xem slide 8).
- Xóa theo `ON DELETE RESTRICT`: đợt còn vị trí/ảnh, hoặc vị trí còn ảnh, trả `409/2003`. Không xóa dây chuyền.
- Ảnh (`anhchuptonthuong`) được chắn bởi hồ sơ của tệp đính kèm (`tepdinhkem.ma_ho_so`), không qua `ma_dot_ton_thuong_da` vì cột này cho phép rỗng. Danh sách ảnh theo vị trí trả `attachment.file_url` là đường dẫn có kiểm quyền, không phải `url_anh`.
- Điểm NRS 0–10 sai trả `7007`; milestone sai `7006`, thiếu `2001`; tên rỗng `7004`; `body_part` rỗng `7005`.
- `vitritonthuong` đã có trigger cập nhật `trg_vitritonthuong_cap_nhat` trong `doc/mayday.sql`, adapter vẫn đặt rõ `thoi_diem_cap_nhat = CURRENT_TIMESTAMP` khi sửa vị trí.
- Bệnh án đã hoàn thành sửa/xóa/tạo trả `409/4003`, đã hủy `409/4009`.

## Slide 10: thông báo đẩy

**Đã làm 14/12 & 16/12** trên `thongbao`, `danhmucloaithongbao` và `thietbinhanthongbao`:
- Đủ 4 API (`token01` `POST /api/v1/notifications/register_token` & `POST /api/v1/notifications/`, `notif01` `GET /notifications`, `notif02` `PUT /notifications/:id/read` + `PUT /notifications/read-all`, `notif04` `DELETE /notifications/:id`).
- Từ 16/12 tự động ghi thông báo trong ứng dụng vào `thongbao` (`notifications.publisher.js`) khi bác sĩ tiếp nhận/chốt/hủy hồ sơ, kê đơn thuốc, chỉ định CLS hoặc ghi kết quả xét nghiệm.
- Còn lại ngoài DB: gửi push thật qua Firebase Cloud Messaging (FCM) chờ credentials nhà cung cấp (không giả lập gửi push thật khi chưa có nhà cung cấp).

## Slide 11: bộ tạo mẫu phiếu khám động

**Đã làm 14/12 & 16/12** trên `danhmucloaimau`, `maubieu`, `phanmau`, `cauhoi`, `luachon`:
- Đủ 11 API (`tmpl01–tmpl05`, `sec01–sec03`, `ques01–ques03`) + `GET /templates/types` + `POST /templates/:template_id/publish`.
- Từ 16/12 hỗ trợ đầy đủ mẫu bệnh án bác sĩ (`BENH_AN`) với ngữ cảnh `mayday.ma_nguoi`, chế độ `RIENG_TU` / `CONG_KHAI` (`PATCH /templates/:id/visibility`), danh sách lọc theo quyền sở hữu (`fn_danh_sach_mau_benh_an`) và sao chép mẫu công khai (`POST /templates/:id/copy`), đồng thời liên kết trực tiếp với `hosobenhan.ma_mau_ban_dau` và `phienkham.ma_mau` (`TUY_CHINH`).



## Phiên đăng nhập và refresh token (08/12/2026)

Đổi từ JWT 15 phút thuần sang phiên + refresh token, dùng bảng `phiendangnhap`/`refreshtoken` và các hàm `fn_*` có sẵn của DB chung (không DDL). Khác biệt so với Sheet, đã chọn theo bảng mã chi tiết (tab 3) và quyết định của owner:

| Mục | Sheet | Thực tế |
|---|---|---|
| Mã lỗi refresh | `1002/1003/1004/9998` (bảng cũ) | `400/1002` khi thiếu token, `400/1003` khi sai kiểu, `401/9998` khi chuỗi token sai dạng, không hợp lệ, đã thu hồi, dùng lại hoặc hết hạn. Body có trường dư trả `400/1004`. |
| Header Authorization khi refresh | Mô tả mâu thuẫn (vừa cần vừa "không yêu cầu") | Không yêu cầu |
| Trường thiết bị khi đăng nhập | Không có | Thêm tùy chọn `platform` (`ANDROID`/`IOS`/`WEB`, mặc định `WEB`) và `device_name`, vì bảng phiên bắt buộc nền tảng |
| `expired` | Chuỗi giây | `expired: "900"`, giữ thêm `expires_in: 900` cho client cũ |
| Chế độ chỉ đọc (`DATABASE_WRITE_ENABLED=false`) | Không nói | Ba route phiên vẫn chạy (owner chọn 08/12), chỉ ghi dòng phiên qua hàm DB; mọi API ghi nghiệp vụ vẫn bị chặn `403/3101` |

Token cũ không có `sid` bị từ chối (`3001`). Hết hạn tuyệt đối của phiên và hạn trượt theo vai trò do DB quyết định (`vaitro`). Job dọn và API thu hồi phiên của người khác đã làm (xem dưới).

**Mở rộng ngoài Sheet (owner yêu cầu 08/12):**
- `GET /api/v1/admin/users/:id/sessions`, `DELETE /api/v1/admin/users/:id/sessions`, `DELETE /api/v1/admin/users/:id/sessions/:session_id`: xem phiên đang hiệu lực, thu hồi tất cả hoặc một phiên (lý do `QUAN_TRI`). Cần action `sessions.revoke` = quyền `THU_HOI_PHIEN_DANG_NHAP` (hiện chỉ vai trò admin có), và DB kiểm lại quyền. Chỉ thấy tài khoản trong phạm vi như các route `/admin/users`. Tài khoản không thấy: `404/3007` (`9992`); phiên không có hoặc đã thu hồi: `404` → `9992`; thiếu quyền ở DB: `403/3101` (`1009`). Sheet không mô tả các route này nên đường dẫn do tôi đặt.
- Job dọn token chết: `SESSION_CLEANUP_INTERVAL_MINUTES` (mặc định `0` = tắt, tối đa 1440) và `SESSION_CLEANUP_RETAIN_DAYS` (mặc định 7). Chạy trong tiến trình backend, gọi `fn_don_dep_refresh_token`, bỏ qua lần chạy chồng nhau, chỉ ghi số dòng đã xóa. Nhiều bản backend chạy cùng lúc không gây lỗi (hàm idempotent). Đây là thao tác xóa dòng trên DB chung nên mặc định tắt; bật có chủ đích trên môi trường chạy thật.

**Lệch Sheet có chủ đích (owner yêu cầu 28/12):** Sheet ghi `doctor/patients/create` chỉ dành cho bác sĩ. Theo quyền `manage_patients` ("Tạo và sửa bệnh nhân") của vai trò điều dưỡng, `dieu_duong` cũng được tạo và sửa hồ sơ hành chính bệnh nhân. Quyết định QA trước đó (BUG-21, BUG-22: chặn điều dưỡng) được thay thế; test tương ứng đã cập nhật. Điều dưỡng đọc theo chi nhánh của bác sĩ có phiên khám; DB không có cột chi nhánh trên bệnh nhân hay hồ sơ, nên chi nhánh suy ra từ `phienkham.ma_bac_si` → `nhanvien.ma_chi_nhanh`.
