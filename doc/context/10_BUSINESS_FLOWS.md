# 10 — Luồng nghiệp vụ hiện hành

Từ review 30/11, toàn bộ luồng ghi bên dưới là khả năng code, bị HTTP barrier chặn mặc định; không bật ghi trên shared DB. K02 có tổng tuần chỉ đọc, N03 có nhập/đọc các nhóm thang điểm trên schema hiện có; policy chưa được ghi nhận approved vẫn là gate riêng. [Contract cập nhật](../current-api.md) và [Kiểm thử và nghiệm thu](../testing.md) ghi giới hạn.

Routes/payload/action chi tiết tại [current-api](../current-api.md); các luồng này theo quyết định owner database-first, thay ví dụ pending/accept/template/completed_at trong nguồn cũ. Ngoại lệ: các adapter theo Sheet vẫn trả `pending` (suy ra từ `draft` chưa có phiên khám) và có `accept`/hủy, xem current-api mục slide 5; `template_id`, `completed_at` không có chỗ lưu nên không trả.

## Đăng ký, tự khai báo, hàng đợi và khám lần đầu

1. Bệnh nhân `/register` tạo fresh `nguoi`/`benhnhan`/`taikhoan` với role cấu hình (`PATIENT_SIGNUP_ROLE_ID`); không OTP/link theo phone/auto-login. Đăng nhập chung `/login` rồi vào `/portal`.
2. Bệnh nhân có thể gửi khai báo ban đầu (`CAP`/`MAN` + phần thông tin nền và `personal_history` theo cặp được schema hỗ trợ + ảnh đính kèm) tại `/portal/consultations/new` (`POST /patient-consultations`) tạo hồ sơ `draft` chưa có `phienkham`; được sửa trước khi bác sĩ tiếp nhận (`PATCH /patient-consultations/:id`), sau khi tiếp nhận chuyển chỉ đọc (`409`).
3. Bác sĩ xem hàng đợi chung tối thiểu tại `/consultations/queue` (`GET /patient-consultations/queue`: các hồ sơ `draft` chưa có `phienkham`) và nhận ca nguyên tử một lần (`POST /patient-consultations/:id/accept`). Dưới khóa hồ sơ, backend tạo phiên đầu và subtype tương ứng, gán bác sĩ từ phiên đăng nhập, chuyển hồ sơ sang `in_progress` và ghi mốc khám lần đầu nếu chưa có.
4. Hoặc với bệnh nhân đã đăng ký chưa có hồ sơ nào, staff có cả `patients.write` + `records.write` nhập đúng `username` + `phone` tại `/patients/first-contact` (lookup tối thiểu, transaction khóa kiểm tra occupancy lại, tạo hồ sơ `CAP`/`MAN` và phiên đầu một lần duy nhất).

## Tiếp nhận trực tiếp, khám/tái khám và hoàn tất

1. Intake mới tại điểm khám tạo người/bệnh nhân/hồ sơ/phiên đầu nguyên tử; với patient có sẵn, bác sĩ phải có assignment trước khi tạo hồ sơ mới riêng.
2. Bác sĩ được phân công chuyển `draft → in_progress` (`PATCH /medical-records/:id/status`), ghi `thoi_diem_kham_lan_dau` đúng một lần ở mốc này; nhập fixed CAP/MAN record/visit/`personal-history`/vitals/lesions; chỉ sửa own visit trên active record.
3. Tạo phiên tái khám trên record đã assigned, bác sĩ mới là caller; số lần cấp dưới parent lock và UNIQUE.
4. Kê đơn + items + stop instructions nguyên tử, hoặc nhập kết quả + subtype; đọc lại đúng field/unit/precision, không tự tính NLR/PLR hoặc quyết định điều trị.
5. Assigned doctor chuyển `in_progress → completed`. Parent lock tuần tự hóa complete với child write; `completed` chỉ đọc. Đã có hàng đợi tiếp nhận chung trước phiên và nhận ca một lần; **chưa triển khai** chuyển bác sĩ/chuyển chi nhánh/mở lại ca (`E03`/`E04`); hủy ca chỉ có ở adapter theo Sheet (bác sĩ phụ trách, hoặc bệnh nhân khi hồ sơ còn `pending`).

## Theo dõi tại nhà

- Portal lấy patient ID từ session, đọc own records/visits/đơn/kết quả; kiểm tra ownership trước child views kể cả dual identity.
- UAS chỉ hôm nay giờ Việt Nam, own active MAN, HSS sẩn phù/ISS ngứa 0..3; tổng ngày do DB sinh, duplicate bệnh nhân/ngày bị từ chối. Có tạo/chọn chu kỳ và trạng thái thuốc tùy chọn; tổng tuần chỉ đọc theo hồ sơ, đủ 7 ngày hợp lệ mới trả UAS7 hoàn chỉnh. Chưa lưu assessment có truy vết cycle, backfill/edit/đóng-hủy chu kỳ.
- AAS ngày có form riêng; PROMs/nghiệm pháp nhập tại phiên MAN đúng bác sĩ. AAS/nghiệm pháp readback phải khớp snapshot; PROMs mất response giữ khóa vì không có operation key. Sàng lọc yêu cầu bốn Có/Không tường minh, UUID giữ theo lượt để đối soát lịch sử riêng, chỉ CHUYEN_BUOC_1 hiện liên kết tiếp tục khai báo; không tự thêm lời khuyên/số cấp cứu.
- Ảnh upload raw vào active record theo owner/assigned scope; metadata transaction recheck parent sau provider upload. Viewer tải binary có xác thực → Blob/revoke; completed còn đọc.
- Lesion MAN tạo đợt/vị trí, gắn attachment cùng record và location cùng episode; cập nhật start/peak/normal/NRS/count, không AI/AUAS tự động. Route web cũ không xóa; adapter theo Sheet (`/lesion-episodes`, `/lesion-locations`, `/lesion-photos`) có sửa và xóa theo RESTRICT (còn dữ liệu con thì `409/2003`).
- Profile/password dùng API own-account; đổi password yêu cầu login lại. Staff-only và patient-only không vào nhầm workspace, backend vẫn kiểm tra riêng.

## Quản trị và lỗi

Staff có quyền quản trị làm việc trong cùng branch, grant không vượt caller và chặn self-lockout. Khoa/phòng thuộc branch độc lập, danh mục clinical global không cấp quyền đọc mọi hồ sơ. Không transfer/hard-delete/reset password người khác.

Mọi mutation không rõ outcome cần đọc lại list/detail trước retry; signup thử login/liên hệ trước đăng ký lại. Không auto retry POST, không coi network error chứng minh transaction chưa COMMIT. Các phần chưa làm (form động, notifications/OTP/AI, lab ordering và clinical policy mở rộng) nằm trong [báo cáo](../project-report.md), không giả flow đã hoàn chỉnh.
