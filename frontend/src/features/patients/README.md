# Bệnh nhân và tiếp nhận

Lịch sử hồ sơ tại chi tiết bệnh nhân dùng cùng cột Khám lần đầu với danh sách hồ sơ.

PatientsPage.jsx: dải thẻ lối tắt tiếp nhận gọn `.quick-actions--compact`, danh sách/tìm kiếm/chi tiết/lịch sử bệnh nhân có phân trang và thanh nhảy nhanh `SectionJumpBar`, gắn `DoctorPatientTools.jsx` (`doctor-patient-tools.js`) cung cấp bộ lọc tìm kiếm toàn viện (`GET /doctor/patients/search` theo `keyword`, `gender`, `min_year`, `max_year`) và tạo tài khoản bệnh nhân tại quầy (`POST /doctor/patients`), cùng lưới `.chart-summary-grid` xếp biểu đồ xu hướng UAS (`UasTrendChart`) cạnh mức độ tuần (`UasWeeklySeverityCard`) tại chi tiết bệnh nhân. NewIntakePage.jsx: intake mới giữ snapshot allowlist trong session recovery store khi outcome chưa rõ, đọc lại `/patients` tại chỗ và yêu cầu chọn bản ghi đã lưu trước khi reset form (đồng thời tích hợp `ClassificationAssistant` và biểu mẫu tạo hồ sơ `TUY_CHINH` theo mẫu bệnh án `BENH_AN` qua `POST /medical_records`); intake-payload.js tạo payload allowlist, không nhận doctor/status tùy ý.

FirstContactPage.jsx: `/patients/first-contact`, khôi phục thao tác đang chờ đối soát từ `listUnresolved('first-contact')` trước khi yêu cầu lookup mới (vì bệnh nhân đã tạo hồ sơ sẽ trả 404 ở `/patients/first-contact/lookup`), đọc lại `/patients/:id/medical-records` tại chỗ và reset sạch `candidate`/`contact`/visit sau khi xác nhận. ConsultationQueuePage.jsx: `/consultations/queue`, đọc hàng đợi hồ sơ bệnh nhân tự gửi qua `GET /patient-consultations/queue` và tự tải trang cuối còn hợp lệ khi tổng số ca giảm làm mất trang hiện tại. Panel `PendingAcceptRecoveryCard` lấy thao tác còn chờ từ `recovery.listUnresolved()` ở cấp trang và đối soát đúng hồ sơ qua `/medical-records/:id` với `assigned_to_current_doctor === true && has_visit === true`. Khi `POST /patient-consultations/:id/accept` trả `409`, giao diện làm mới hàng đợi. Backend kiểm tra phân công, chi nhánh và điều phối transaction.

[Contract](../../../../doc/current-api.md). Tests intake-payload/render và browser CAP/MAN/RECOVERY có lookup 403/404, đối soát xuyên route, intake và readback; chưa DB thật.

## Điều dưỡng

Trang `/patients` cho điều dưỡng hiển thị bệnh nhân có phiên khám của bác sĩ cùng chi nhánh, kèm form "Tạo tài khoản bệnh nhân tại quầy" (`DoctorCreatePatientForm`, gọi `POST /doctor/patients`) và, ở trang chi tiết, form cập nhật thông tin hành chính (`PATCH /patients/:id`). Điều dưỡng không thấy các trang tiếp nhận có tạo hồ sơ khám; chúng vẫn dành cho bác sĩ điều trị.
