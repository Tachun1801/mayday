# Module `forms`

Quản lý biểu mẫu khám động Slide 11 (`danhmucloaimau`, `maubieu`, `phanmau`, `cauhoi`, `luachon`) và đọc/ghi câu hỏi phân loại, câu trả lời gắn hồ sơ bệnh án (`medrec01`, `medrec08`, `medrec10` trên `phieutraloi`, `cautraloi`, `cautraloiluachon`).

## Cấu trúc
- `forms.routes.js` — router `/api/v1/templates/*` (Slide 11) và handler cho `medrec01`/`medrec08`/`medrec10` (được gắn vào `/api/v1/medical_records` trước `/:id`).
- `forms.controller.js` — tầng HTTP dịch request/response theo envelope chuẩn.
- `forms.service.js` — kiểm tra trạng thái `NHAP` (chống sửa mẫu đã phát hành `4105`), kiểm phạm vi hồ sơ (`3105`/`3106`), transaction tạo/cập nhật câu hỏi kèm lựa chọn và lưu câu trả lời.
- `forms.repository.js` — SQL tham số hóa và lời gọi `fn_cau_truc_mau`, `fn_phat_hanh_mau`, `fn_bo_cau_hoi_phan_loai`, `fn_luu_cau_tra_loi`, `fn_doc_cau_tra_loi`.
- `forms.validation.js` — kiểm tra đầu vào cho mẫu, phần, câu hỏi, lựa chọn và câu trả lời.

## Ngoại lệ phụ thuộc
- `medrec02` (`POST /api/v1/medical_records/classify`) chưa tự suy `CAP`/`MAN` vì quy tắc phân loại lâm sàng do bác sĩ quyết định.
