# Dynamic Forms UI (Slide 11 & `medrec01`/`08`/`10`)

Quản lý bộ tạo mẫu phiếu khám động cho nhân viên (`/templates`, cần `catalogs.read`/`catalogs.write`) và bảng đọc/lưu câu trả lời biểu mẫu động trên hồ sơ bệnh án (`RecordAnswersPanel`).

- `forms-payload.js`: hàm kiểm tra & dựng payload cho mẫu biểu (`maubieu`), phần (`phanmau`), câu hỏi + lựa chọn (`cauhoi`/`luachon`) và câu trả lời theo kiểu dữ liệu (`CHU`/`SO`/`NGAY`/`CO_KHONG`/`CHON_MOT`/`CHON_NHIEU`).
- `TemplatesPage.jsx`: xem danh sách mẫu, cấu trúc cây mẫu, tạo/phát hành/xóa mẫu ở trạng thái `NHAP`, thêm/xóa phần và câu hỏi (kèm xác nhận trước thao tác phát hành/xóa); khóa thao tác sửa cấu trúc khi mẫu đã phát hành (`DANG_DUNG`/`NGUNG_DUNG`).
- `RecordAnswersPanel.jsx`: đọc `GET /medical_records/:id/answers` và `GET /medical_records/classify-questions`, cho phép bác sĩ phụ trách hoặc bệnh nhân chủ hồ sơ điền & lưu câu trả lời qua `PUT /medical_records/:id/answers` (không tự suy luận `CAP`/`MAN`).
