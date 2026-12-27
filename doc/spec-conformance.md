# Đối chiếu Sheet/slide với code (bản nháp, 2026-12-19)

Bản nháp từ lượt kiểm thử trên `main` `f9dfa6b`. Chưa commit; chờ owner duyệt. Mọi kết quả chạy thật là tại thời điểm chạy, trên DB chung, với tài khoản bệnh nhân 616 và (từ hướng 2) ba tài khoản nhân viên thử (admin, bác sĩ, điều dưỡng).

## Phạm vi đã chạy

| Nhóm | Slide | Cách kiểm | Kết quả |
|---|---|---|---|
| Baseline | | `npm test` backend 354/354, frontend 154/154, lint, build, 5 kịch bản browser | PASS |
| Tồn tại route | tất cả | 101 endpoint Sheet gọi bằng token bệnh nhân | 97 có route; 4 thiếu là `answer-images` (BLOCKED, `slide-gaps.md`) |
| Auth, profile | 2 | live | khớp, trừ F1, F3 và các ghi chú bên dưới |
| UAS7 | 6 | live (ca lỗi) + test giả (ca thành công/trùng ngày) | khớp; 1000 và 1010 chỉ có bằng chứng test giả |
| Ảnh/đính kèm | 8 | live (ca bị từ chối trước khi lưu) | khớp 1003, 1006; 1002/1008 chưa xác nhận |
| Tổn thương da | 9 | live (ca lỗi) | khớp 1002, 1004, 9992, 9994 |
| Thông báo | 10 | live | khớp |
| Hồ sơ bệnh án (phần bệnh nhân) | 5 | live | khớp 9992/1002/1009 cho `classify`, `:id`, `summary`, `answers`, lịch sử của mình và của người khác |
| Kiểm vai trò | 3, 4, 5, 7, 11 | live bằng token bệnh nhân | route admin/bác sĩ trả 1009 đúng: `admin/users`, `branches`, `templates`, `doctor/patients`, `prescriptions`, `lab-requests`, `accept`, `DELETE medical_records` |
| **Chưa chạy bằng DB thật** | 3, 4, 5 (phần bác sĩ), 7, 11 | cần tài khoản admin/bác sĩ | chỉ có test pool giả (bảng dưới); slide 1 là yêu cầu tổng quan, không có API riêng |

Không đọc hết ~100 tab Sheet: chỉ các tab tương ứng với các nhóm đã chạy, cộng danh sách endpoint.

## Lỗi và lệch tìm được (trạng thái từng mục ở cột 2; xem "Đợt sửa 19/12" bên dưới)

| ID | Mức | Nội dung |
|---|---|---|
| F1 | **Đã hoàn tác 21/12 theo yêu cầu owner**: giữ cấu trúc response gốc để không làm hỏng client của đội khác; vẫn lệch Sheet, chưa làm | `GET /medical_records/classify-questions` trả cấu trúc tiếng Việt của DB, không đúng `question_id/question_text/options` của Sheet; `slide-gaps.md` chưa ghi. |
| F2 | Đã biết | Sheet gán `iss7`=nốt sẩn, `hss7`=ngứa, ngược với AGENTS.md; code map `iss7`→`diem_ngua_iss`. |
| F3 | Đã ghi | `POST /uas7-scores` từ chối `note` và ngày khác hôm nay. |
| F4 | Quyết định | Sheet có mã thành công 1001; API chỉ dùng 1000 (bảng gộp). |
| F5 | **Đóng 19/12**: đăng ký mới (bệnh nhân 664) không tạo hồ sơ nào, nên hồ sơ 232 không do code signup; nguồn ngoài | Bệnh nhân mới đăng ký có sẵn hồ sơ `pending` (id 232, `created_at` null); code signup không tạo. |
| F6 | Quyết định | `/api/*` không có `/v1` trả 404. |
| **F7** | **Giữ nguyên theo quyết định owner 19/12, đã ghi vào `slide-gaps.md`** | `doc/mayday.sql` ghi rõ `nguoi.so_dien_thoai` cố ý KHÔNG UNIQUE ("người thân có thể dùng chung số"), nên slide 2/3/5 yêu cầu `9996` khi trùng SĐT mâu thuẫn với DB; theo quy tắc, ghi vào `slide-gaps.md`, không đổi schema. Chi tiết: Đăng ký trùng SĐT nhưng khác username vẫn thành công (201/1000). Slide 2 yêu cầu 9996. `nguoi.so_dien_thoai` không UNIQUE; chỉ `ten_dang_nhap` unique. Hệ quả đã thấy: tài khoản 617 (username = SĐT của 616) chiếm đường đăng nhập bằng SĐT (`auth.service.js` chọn tài khoản có username trùng SĐT), nên đăng nhập `phone` + mật khẩu đúng của 616 trả 9995. Đăng nhập bằng username của 616 vẫn chạy. |
| F8 | **Không phải lỗi**: DB cố ý cho dùng lại trong cửa sổ 30 giây (`p_an_han`), quá hạn thì thu hồi phiên (`TAI_SU_DUNG`) | Refresh token đã xoay vẫn dùng lại được (200/1000, kể cả sau 20 giây). Slide không bắt buộc dùng một lần; nguyên nhân nằm trong hàm DB `fn_lam_moi_refresh_token`, chưa kiểm. |
| F9 | **Đã sửa 19/12** (live: 401/9998) | Refresh token sai định dạng trả 1004; slide: giả mạo/sai định dạng → 9998. Token đúng định dạng nhưng không tồn tại trả 9998 đúng. |
| F10 | Môi trường | `forgot-password` SĐT không tồn tại trả 503/9999 vì Telegram OTP chưa cấu hình, chưa tới bước kiểm tồn tại (slide: 9992). |
| F11 | Slide ↔ Sheet | Slide ghi `oldPassword/newPassword`; Sheet và code dùng `old_password/new_password`. Code theo Sheet. |
| F12 | **Đã sửa 19/12** (live: 400/1002) | `change-password` thiếu trường trả 1004, không 1002 (slide không liệt kê ca này). |
| F13 | **Đã hoàn tác 21/12 theo yêu cầu owner**: giữ cấu trúc response gốc để không làm hỏng client của đội khác; vẫn lệch Sheet, chưa làm | `GET /notifications` trả `{items,total,unread_count,page,limit}`; Sheet ghi `data` là mảng. |
| F14 | Đã đóng | Upload form rỗng trả 1002 đúng; PDF → 1003, 11MB → 1006 đúng. Lần đầu lệch do script dùng sai tên trường (`files` thay vì `images`). Ca >10 ảnh → 1008 (nội bộ 6004) có trong `sheet-media.upload.js` nhưng chưa chạy vì cần gửi ảnh thật lên Cloudinary; chỉ có bằng chứng từ code/test giả. |
| F15 | Ghi chú | `GET /image-attachments/user/:id` của người khác trả 403/1009; slide: id không tồn tại → 9992. Với token bệnh nhân không phân biệt được hai trường hợp. |
| F16 | **Đã hoàn tác 21/12 theo yêu cầu owner**: giữ cấu trúc response gốc để không làm hỏng client của đội khác; vẫn lệch Sheet, chưa làm (PUT/POST answers vẫn trả thêm `count`) | `GET /medical_records/:id/answers` (Sheet 23) ghi `data` là mảng phẳng `{id, medical_record_id, question_id, question_option_id, answer_text, answer_value, answered_by, created_at, updated_at}`. Code trả `{medical_record_id, forms:[{form_id, template_id, type, visit_id, status, created_at, submitted_at, answers:{MA_CODE: value}}]}`. `slide-gaps.md` chỉ ghi `medrec08` "đã làm", không ghi lệch hình dạng. Kiểm trên hồ sơ 233 (live, bác sĩ). |
| F17 | **Đã sửa 19/12** (chờ duyệt commit): `GET /doctor/patients/search` trả thêm `patient_id` (bằng `user_id` cũ), cùng tên với `patient_id` của lệnh tạo; client dùng `patient_id` cho `POST /medical_records`. `user_id` giữ nguyên để không lệch contract profile | `user_id` có hai nghĩa trong cùng luồng bác sĩ. `POST /doctor/patients/create` (Sheet 16) trả `user_id` = mã tài khoản (633) và `patient_id` = 661. `GET /doctor/patients/search` (Sheet 15) trả `user_id` = mã bệnh nhân (661). `POST /medical_records` chỉ nhận mã bệnh nhân: truyền 633 trả 404/9992 "Patient not found". Client dùng `user_id` của lệnh tạo để mở hồ sơ sẽ lỗi. |
| F18 | **Không làm, đã ghi** (`slide-gaps.md`): Sheet cần tên xét nghiệm tự do và `result_value` theo mục, DB lưu theo mã danh mục và cột cố định. Đã sửa tài liệu cũ | Xét nghiệm đã làm (14/12) nhưng khác Sheet 35/36. Sheet: `items:[{test_name, description}]` (tên tự do), `lab-results` trả mảng `[{id, requested_by, status, note, items:[{id, test_name, result_id, result_value, concluded_by, result_note}]}]`. Code: `items` là mã danh mục (`string[]` hoặc `[{code}]`) kèm `priority`, `reason`; `GET /lab-results/:id` trả `{medical_record_id, requests, results}`; `test_name`/`description` bị từ chối (1004). Kiểm tĩnh (hồ sơ test đã đóng, không tạo thêm dữ liệu). Tài liệu mâu thuẫn: `slide-gaps.md` dòng 22 ghi "Đã làm", dòng 128 và `current-api.md` dòng 235 vẫn ghi "chưa có", comment đầu `sheet-prescriptions.routes.js` cũng cũ. |
| F19 | Nhỏ | Giờ trong body tổn thương: ví dụ Sheet `"2026-04-24 10:30:00"` bị 400/1004 ("ISO 8601 with a UTC offset"). Phải gửi `2026-04-24T10:30:00+07:00`. Lệch ở ví dụ của Sheet, không phải field. |
| F20 | **Chưa làm, cần owner chốt**: Sheet dùng mô hình khác (`question_id` do client đặt, `type_question` text/radio/checkbox, cờ chuỗi "0"/"1", `trigger_image_upload`); ánh xạ enum là suy đoán | Module mẫu phiếu (slide 11) dùng tên riêng, không theo Sheet. Mẫu: Sheet `code_template`, `is_active`, `version` chuỗi; code `code`, `status`, `version` số, `type`. `GET /templates/all` trả `{items:[...]}` (Sheet: mảng, trường `code_template`, `is_active`, `created_at`). Section: Sheet `title, order, is_required, filled_by`; code chỉ nhận `title, description, order` (`is_required`/`filled_by` bị 1004). Câu hỏi: Sheet `question_id, question_text, type_question, placeholder, help_text, allow_image, show_if_answer`; code `code, content, type, required, order, unit, min_value, max_value, parent_question_id, display_condition, options` (chưa chạy live phần câu hỏi vì chưa tìm đúng body gốc, đã đọc từ `forms.validation.js`). Đã thử live: body Sheet cho `POST /templates` và `POST .../sections` đều 400/1004. Ngoài ra Sheet ghi "Token của Admin", nhưng mẫu `BENH_AN` chỉ chủ sở hữu (bác sĩ) sửa được và admin nhận 403/1009 (DB, mã 42501). |
| F21 | **Đã sửa tài liệu 19/12** (`slide-gaps.md` dòng 18 và 68 ghi "không làm"); còn cần owner xác nhận chuyện bản DB riêng cũ | Xóa khoa còn phòng. `slide-gaps.md` dòng 68 ghi "Đã làm 16/12: FK `ON DELETE SET NULL` trên `phongkham.ma_khoa_phong` và `nhanvien.ma_khoa_phong`". Trên DB chung hiện tại, `fk_phong_khoa_cn` và `fk_nv_khoa_cn` là `NO ACTION` (`confdeltype = 'a'`, khóa kép với `ma_chi_nhanh`). `DELETE /departments/:id` có phòng trực thuộc trả 409/1004; xóa chi nhánh còn khoa cũng 409/1004. Sau khi xóa phòng thì xóa khoa thành công. Nếu dòng 68 từng đúng trên bản DB riêng đã gỡ thì bản đó đã bị đổi cấu trúc (khóa ngoại), trái ràng buộc "không đổi schema". Cần owner xác nhận và sửa lại dòng 68 hoặc ghi lại là chưa làm. |
| F22 | **Đã sửa 19/12** (live: 409/1010, "already accepted by you") | Hồ sơ do bác sĩ tạo (`POST /medical_records`) tự nhận ca: trả `status = in_progress`, `assigned_doctor_id` = chính bác sĩ. Gọi `POST /:id/accept` ngay sau đó trả 409/1010 với thông điệp "already accepted by another doctor", dù là cùng bác sĩ. Thông điệp gây hiểu nhầm. |
| F23 | **Đã sửa 19/12** (chờ duyệt commit): `remove()` trả 409/1004 (nội bộ `4009`) khi hồ sơ `completed`; test mới trong `sheet-records.test.js`. Đã kiểm live 19/12: admin DELETE hồ sơ `completed` (234) trả 409/1004, trạng thái vẫn `completed` | `DELETE /medical_records/:id` (Sheet 29: "Xóa bệnh án") thực chất **hủy mềm**. `sheet-records.service.js` `remove()` chỉ chặn hồ sơ đã `cancelled`, **không chặn hồ sơ `completed`**. Quan sát live: hồ sơ 233 đã được bác sĩ chốt `completed` (PUT 200), sau đó admin `DELETE` trả 200/1000 và hồ sơ thành `cancelled`. Tức là hồ sơ đã chốt bị ghi đè trạng thái, trái AGENTS.md §9 ("completed records must not accept further edits"). Bác sĩ (kể cả người tạo) nhận 403/1009. `slide-gaps.md` dòng 94 ghi hồ sơ còn phiên khám thì 409, khác với hành vi quan sát (hồ sơ 233 có phiên khám 125 và phiếu 42). Việc hủy mềm thay cho xóa có thể là chủ ý để giữ lịch sử, nhưng nên có chốt chặn `completed`. |
| F24 | **Đã sửa 19/12** (chờ duyệt commit; kiểm live đạt): nhận `device_type` như bí danh `platform`, response thêm `id, user_id, fcm_token, device_type, created_at, updated_at` bên cạnh field cũ. Mô tả lệch ban đầu: | `POST /notifications/register_token` (Sheet): body `{fcm_token, device_type: "android"|"ios"|"web"}` (trả `{id, user_id, fcm_token, device_type, created_at, updated_at}`). Code từ chối `device_type` (400/1004) vì dùng `platform` viết hoa `ANDROID|IOS|WEB`, và trả `{device_id, account_id, app_code, provider, platform, registered}`. Body Sheet đúng nguyên văn luôn bị 400. Kiểm live 19/12 (token giả, đã xóa). |

## Đối chiếu field theo từng tab Sheet (hướng 2, 19/12)

Đã tạo 3 tài khoản nhân viên thử (admin, bác sĩ, điều dưỡng) bằng INSERT dữ liệu thuần để chạy live. Đã so field Sheet với response thật cho:

| Nhóm | Kết quả |
|---|---|
| Chi nhánh, khoa, phòng (POST/GET/PUT/DELETE) | Khớp, trừ `created_at`/`updated_at` của chi nhánh/khoa/phòng và `description` của phòng (đã ghi `slide-gaps.md`, không có cột). Lệch F21 khi xóa. |
| Vai trò, quyền, gán quyền | Khớp. `parent_role_id` không có cột (đã ghi). `POST /role_permissions` chỉ thành công với quyền mà admin đang có (quy tắc tập con), nên gán quyền admin không có trả 403/1009. |
| `admin/users` (9, 10, 11, 12, 13) | Khớp field, mã 9996 khi trùng SĐT, 9992 khi không có. |
| Bác sĩ tạo/tìm bệnh nhân (15, 16) | Khớp, trừ `work_place` và `year_of_birth` bị từ chối (không có cột, đã ghi) và `career` nhận giá trị hạn chế (chưa rõ tập giá trị). Có F17. |
| Bệnh án (19–24, 26, 28) | Khớp field chính. Thiếu `created_by`, `completed_at`, `updated_at` (đã ghi, không có cột). F16, F22, F23. |
| Mẫu phiếu (slide 11) | F20. |
| Đơn thuốc | Lệch `frequency`, `instruction` đã ghi; `dosage`/`duration` bắt buộc (đã ghi). |
| Xét nghiệm | F18. |
| Tổn thương (episode, location) | **Đã chạy live 19/12** trên hồ sơ mạn tính 235 (bác sĩ, `template_id: "MAN"`): tạo, đọc theo hồ sơ/id, sửa, xóa đợt và vị trí đều khớp field Sheet, trừ `context_tags`/`context_other` (đã ghi). `occurred_at` trả dạng UTC. F19 (định dạng giờ). |
| Profile (7, 8) | Khớp: GET có `patient_info`/`staff_info` đúng tên, PUT trả đủ field; `work_place` và `year_of_birth` bị 400/1004 (đã ghi). |
| `create-staff` (1.6) | Đọc Sheet. Gọi live bằng admin thử nhận 403/1009 (nhiều khả năng do quy tắc tập con quyền, vai trò điều dưỡng có quyền admin này không có). Chưa xác định nguyên nhân chắc chắn nên chưa kết luận. |
| `PUT/POST .../answers` (25) | Đọc Sheet (`data: {count}`), chưa chạy live vì hồ sơ thử đã đóng; chưa so response. |
| Thông báo (register_token, `PUT /:id`, DELETE) | `register_token`: F24. `PUT`/`DELETE` id lạ trả 404/9992, id sai định dạng 400/1004. Chưa có thông báo thật trong hộp thư nên chưa so field trả về của `PUT`. |
| Ảnh đính kèm (upload, upload-multiple, view, delete, list) | **Đã chạy live 19/12** (PNG 1×1 tổng hợp lên hồ sơ 232, đã xóa 3 ảnh): `upload-multiple` trả `total` ngoài `data[{id,file_url}]`; view trả `image/png`; list và delete đúng. Lệch đã ghi: `medical_record_id` bắt buộc, không trả `file_path`. Lệch nhỏ chưa ghi: `file_type` trả `png` (Sheet ví dụ `image/jpeg`). |
| **Chưa đọc từng field** (còn lại) | `answer-images` (4 tab, BLOCKED), `lesion-photos` location/milestone/DELETE (đã đọc Sheet, chưa chạy live vì cần ảnh thật), các tab DELETE branch/department/room/template/section/question, `POST /ai/predict/image` (nhị phân, dịch vụ ngoài). |

## Slide 1, 3, 4, 5, 7, 11: bằng chứng bổ sung từ test pool giả

Mọi route tồn tại (probe bằng token bệnh nhân). Phần dưới là test pool giả, chạy thêm live một phần ở bảng trên:

| Slide | Test pool giả liên quan |
|---|---|
| 3 admin/role/permission | `sheet-admin.test.js`, `administration*.test.js`, `topology-assign.test.js` |
| 4 branch/department/room | `facility-admin.test.js`, `catalog-write.test.js` |
| 5 nhận ca, chốt, xóa, tạo/tìm bệnh nhân | `sheet-records.test.js`, `consultation-accept.test.js`, `clinical-write.test.js` |
| 7 đơn thuốc, xét nghiệm | `sheet-prescriptions.test.js`, `sheet-labs.test.js` |
| 11 form động | `forms.test.js`, `forms-benh-an.test.js` |

Slide 1 (phi chức năng): đã thấy thu hồi token khi đăng xuất, RBAC 403, chặn xem chéo dữ liệu. Chưa đo: độ trễ <500ms, uptime, AI <5 giây, batch 10 ảnh thật.

Ghi chú từ slide 5/7: `POST /medical_records` với template_id không tồn tại trả 403/1009 (bệnh nhân bị chặn trước, không tới 9992); `GET /lab-results/1` trả 9992 thay vì 1009 (có thể do hồ sơ 1 không tồn tại, chưa kiểm với hồ sơ thật của người khác).

## Đợt sửa 19/12 (theo yêu cầu "sửa hết")

- Sửa và kiểm live: F9, F12, F17 (thêm test), F22, `count` của PUT/POST answers. Ba endpoint F1, F13, F16 (đổi shape) đã hoàn tác 21/12 vì sẽ làm hỏng client khác. Backend 354/354, frontend 154/154, lint và build sạch.
- Điều tra, không phải lỗi code: F8 (cửa sổ chịu lỗi 30 giây trong DB), F5 (signup không tạo hồ sơ), `create-staff` 403 (đã loại trừ lỗi thiếu `staff_id` và khác chi nhánh: admin 618 có hàng nhân viên, chi nhánh 1; nguyên nhân còn lại có thể là `grantable()` không cho gán vai trò có quyền vượt quyền của chính admin; chưa xác định chắc), `career` (danh sách cố định trong `profile.service.js`).
- Không làm, đã ghi lý do: F18, F20 (xem `slide-gaps.md`); F2, F3, F4, F6, F7, F10, F15, F19 vẫn theo quyết định/giới hạn đã nêu ở bảng trên.
- Dữ liệu test thêm: hồ sơ 236 (bệnh nhân 663, đã hủy mềm qua admin, còn phiếu 44 với 2 câu trả lời), bệnh nhân 664 (tài khoản 636, đăng ký thử, 0 hồ sơ). Cuối đợt: đã khóa tài khoản 618, 619, 620, 633, 635, 636; `DATABASE_WRITE_ENABLED=false`; đã dừng backend.

## Kiểm theo vai trò sau khi pull 23/12 (admin, bác sĩ, điều dưỡng, bệnh nhân, ẩn danh)

Ma trận 35 route x 5 vai trò, so với dòng Authorization của từng tab Sheet (175 ô, 140 khớp). Mã lỗi: ẩn danh 401/9998 và chặn quyền 403/1009 đúng bảng gộp ở mọi route đã thử.

| # | Mức | Phát hiện |
|---|---|---|
| F25 | **Đã hết (kiểm lại 28/12)** | Dữ liệu vai trò trong DB chung đã được chỉnh ở nguồn: `bac_si` còn 7 quyền, không còn `manage_users_v2`; `admin` có đủ 9 quyền. Ma trận vai trò: bác sĩ bị chặn 403/1009 ở mọi route admin (chi nhánh, khoa, phòng, vai trò, quyền, người dùng), trừ mẫu phiếu `POST`/`DELETE /templates` mà bác sĩ sở hữu theo thiết kế. Quyền hiện tại: admin 9, bác sĩ 7 (`examine_medical_records`, `manage_clinical`, `manage_medical_records`, `manage_patients`, `manage_roles`, `view_medical_records`, `view_patients`), điều dưỡng 4, bệnh nhân 1.
| F26 | **Đã hết (kiểm live 28/12)** | Admin tạo được bác sĩ (role 2) và điều dưỡng (role 3): 201/1000, vì tập quyền admin nay bao trọn vai trò bác sĩ. Khớp Sheet 1.6 và 9.
| F27 | Lệch Sheet, còn | Sheet ghi `GET /branches` và `GET /templates/all` chỉ cần token đăng nhập. Hiện `GET /branches` chỉ admin gọi được (bác sĩ cũng nhận 403); `GET /templates/all` chỉ bác sĩ và admin; bệnh nhân và điều dưỡng nhận 403/1009.
| Quan sát | Không kết luận lỗi | `GET /doctor/patients/search` và `POST .../create`: Sheet ghi token bác sĩ, code cho cả điều dưỡng và admin (phù hợp BRD: điều dưỡng dùng `/patients`). `POST /lesion-episodes`: Sheet ghi bệnh nhân, nhân viên cũng gọi được (luồng bác sĩ trên hồ sơ MAN, đã kiểm trước). `PUT /medical_records/:id` và `PATCH .../status` đúng vai trò (điều dưỡng, admin 403 "Doctor role required"); kiểm bằng body hợp lệ vì body rỗng cho 400 trước 403. `GET /uas7-scores/eligibility`: Sheet ghi Token của Admin nhưng đây là API của bệnh nhân. |

## Đo lại sau khi pull tới `1dcc0f5` (28/12)

- Backend 474/474 test, frontend 198/198, lint sạch. (Định dạng đầu ra test đã đổi, không còn dòng `# pass`.)
- Ma trận vai trò 35 route x 5 vai trò: **161/175** ô khớp Sheet (trước đó 140/175). Các ô lệch còn lại là điểm quan sát ở bảng F25 đến F27 và `POST/DELETE /templates` do bác sĩ sở hữu mẫu. Khi chưa gửi dữ liệu hợp lệ, một số route cho 400 trước 403 nên ô của điều dưỡng và admin ở `PUT /medical_records/:id` và `POST /lesion-episodes` không phản ánh phân quyền thật.
- Điều dưỡng giữ đủ 4 quyền (`manage_medical_records`, `manage_patients`, `view_medical_records`, `view_patients`). Ban đầu chỉ `manage_medical_records` có tác dụng và điều dưỡng gọi `/patients`, `/medical_records/all` đều nhận danh sách rỗng, vì cả hai truy vấn chỉ lấy dữ liệu có phiên khám của chính người gọi.
- **Đã làm (28/12, chưa commit):** điều dưỡng đọc theo chi nhánh của bác sĩ có phiên khám (87 bệnh nhân, 137 hồ sơ ở chi nhánh 1; bệnh nhân và hồ sơ chi nhánh khác trả 403/404), được tạo bệnh nhân (`POST /doctor/patients`) và sửa hồ sơ hành chính (`PATCH /patients/:id`, chỉ bệnh nhân có phiên khám cùng chi nhánh). Mọi ghi vào hồ sơ vẫn bị từ chối. **Thay thế quyết định QA BUG-21 và BUG-22** (chặn điều dưỡng) và lệch Sheet (`doctor/patients/create` chỉ bác sĩ); chi tiết trong `doc/slide-gaps.md` và `backend/src/modules/clinical/README.md`. Cần báo đội QA và đội backend trước khi push.
- Ma trận vai trò sau thay đổi: 160/175, chỉ một ô đổi (điều dưỡng ở `doctor/patients/create` nay qua kiểm quyền, trả 400 với body rỗng thay vì 403). Ô của bác sĩ, bệnh nhân, admin không đổi. Backend 480/480 (thêm `tests/nurse-branch-scope.test.js`), frontend 198/198.
- Dữ liệu test thêm: tài khoản "Kiem Thu Admin A/B", "Kiem Thu Role C" và "Kiem Thu Role D" (bệnh nhân, admin, bác sĩ, điều dưỡng), và bệnh nhân 1100 "Kiem Thu Nurse Tao" do điều dưỡng tạo thử (mật khẩu ngẫu nhiên, không lưu). Bệnh nhân 663 đã được đổi `dia_chi_tinh_tp` thành "Ha Noi" khi thử sửa. Không xóa được do khóa ngoại; đã khóa cuối phiên cùng 618, 619, 620.

## Dữ liệu test còn trong DB chung (sau dọn 19/12)

- Tài khoản 616 / bệnh nhân 644 (tài khoản test chính) cùng 25 phiên đã hết hiệu lực (không còn phiên hoạt động) và hồ sơ `pending` 232 (không do script tạo, chưa rõ nguồn).
- Phiếu phân loại 41 của bệnh nhân 644: không xóa được vì DB chặn sửa câu trả lời của phiếu đã nộp.
- Đã xóa 19/12: tài khoản 617 / bệnh nhân 645, tài khoản 106 / người 117 (cùng phiên, refresh token), thiết bị FCM giả của 616.
- Hướng 2 (19/12) còn để lại trong DB chung (một phần do DB chặn xóa, một phần cố ý giữ):
  - Tài khoản nhân viên thử: admin 618 (người 646), bác sĩ 619 (người 647), điều dưỡng 620 (người 648), vẫn **đang hoạt động**. Mật khẩu nằm dạng văn bản trong `D:\web\tai-khoan-test-staff.txt` (ngoài repo). Chỉ bác sĩ 619 chắc chắn không xóa được (gắn với phiên khám 125); admin 618 và điều dưỡng 620 chưa thử xóa, được giữ để chạy tiếp. Cần khóa hoặc xóa khi kết thúc.
  - Bệnh nhân thử 661 (tài khoản 633, người 661, đã khóa `is_active = 0`) cùng hồ sơ 233 (đã hủy mềm, trạng thái `cancelled`), phiên khám 125 và phiếu trả lời 42 (`DANG_TRA_LOI`). Xóa bằng SQL bị trigger chặn ("Chỉ bác sĩ khám được sửa phiếu bệnh án"); không vượt qua quy tắc này.
  - Dữ liệu kiểm F23/F17 (theo quy tắc mới 19/12 được thêm dữ liệu test): bệnh nhân 663 (tài khoản 635) và hồ sơ 234 `completed`, kèm phiên khám/phiếu tự sinh; không xóa được như hồ sơ 233.
  - Cuối phiên 19/12: đã khóa (`trang_thai_hoat_dong = false`) admin 618, bác sĩ 619, điều dưỡng 620 và bệnh nhân 633, 635; `DATABASE_WRITE_ENABLED=false`; đã dừng backend và frontend dev server. Kiểm UI 5173: trang Thông báo ("Chưa đọc 0 / Tổng 0") và Sàng lọc (4 câu hỏi) hiển thị đúng với shape mới (F1, F13).
  - `lesion-photos` đã chạy live (khớp Sheet trừ `annotated_url`, đã ghi).
  - Hồ sơ mạn tính 235 (phiên khám 127) của bệnh nhân 663, tạo để kiểm tổn thương; không xóa được.
  - Đã xóa trong lúc chạy: 10 bệnh nhân thử (tài khoản 623–632), chi nhánh/khoa/phòng/vai trò/quyền thử (tạo rồi xóa). Vai trò thử `kt_role_*` (id 68, 69, 71) không có API xóa nên đã xóa bằng SQL dữ liệu thuần (chưa ai dùng, chưa có quyền gắn); quyền thử đã xóa qua API, không còn.

## Việc còn lại

1. Đọc nốt các tab Sheet còn lại (profile, create-staff, `PUT/POST answers`, `PATCH status`, ảnh đính kèm, AI) và so từng field.
2. Chạy live tổn thương với bệnh nhân có hồ sơ mạn tính (cần dữ liệu mới).
3. Cập nhật `doc/testing.md` và `doc/requirements-traceability.md` (đang lỗi thời, mốc 29/11).
