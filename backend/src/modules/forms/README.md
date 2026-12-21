# Module `forms`

Quản lý biểu mẫu khám động Slide 11 (`danhmucloaimau`, `maubieu`, `phanmau`, `cauhoi`, `luachon` — bao gồm mẫu bệnh án bác sĩ `BENH_AN` có `pham_vi_chia_se` `RIENG_TU`/`CONG_KHAI` và sao chép mẫu công khai) và đọc/ghi câu hỏi phân loại, gợi ý/xác nhận phân loại (`phieuphanloai`, `v_doi_chieu_phan_loai`) cùng câu trả lời gắn hồ sơ/phiên khám (`medrec01`, `medrec02`, `medrec08`, `medrec10` trên `phieutraloi`, `cautraloi`, `cautraloiluachon`).

## Cấu trúc
- `forms.routes.js` — router `/api/v1/templates/*` (Slide 11 + `PATCH /:id/visibility`, `POST /:id/copy`) và handler cho `medrec01`/`02`/`08`/`10`, `confirm-classification`, `classifications`, `forms/:formId/submit` (gắn vào `/api/v1/medical_records` trước `/:id`).
- `classify-questions.mapper.js` — đổi bộ câu hỏi phân loại của `fn_bo_cau_hoi_phan_loai()` sang mảng phẳng đúng Sheet `17` (`question_id`, `question_text`, `type_question`, `options`), giữ trường gốc và đưa thông tin mẫu vào `meta`.
- `forms.controller.js` — tầng HTTP dịch request/response theo envelope chuẩn.
- `forms.service.js` — thiết lập ngữ cảnh người gọi `setActorContext` (`mayday.ma_nguoi`) trong mỗi transaction đọc/ghi mẫu, chặn đọc chéo mẫu `BENH_AN` `RIENG_TU`/`NHAP` (`403/3103`), kiểm tra trạng thái `NHAP` (`4105`), ánh xạ `42501` → `403/3103`, kiểm phạm vi hồ sơ & bác sĩ phụ trách (`3105`/`3106`), tạo/sửa câu hỏi kèm lựa chọn, lưu/nộp phiếu trả lời và chốt phiếu phân loại.
- `forms.repository.js` — SQL tham số hóa, `setActorContext(client, auth)` (`SELECT set_config('mayday.ma_nguoi', $1::text, true)`) và các hàm DB `fn_cau_truc_mau`, `fn_phat_hanh_mau`, `fn_danh_sach_mau_benh_an`, `fn_sao_chep_mau_benh_an`, `fn_bo_cau_hoi_phan_loai`, `fn_tao_phieu_phan_loai`, `fn_nop_phieu_phan_loai`, `fn_xac_nhan_phan_loai`, `fn_luu_cau_tra_loi`, `fn_nop_phieu`, `fn_doc_cau_tra_loi`.
- `forms.validation.js` — kiểm tra đầu vào cho mẫu (`visibility`), phần, câu hỏi, lựa chọn, phân loại và câu trả lời.

## Giao diện dùng chung cho module khác
- `setActorContext` và `createFormsRepository` (`createRecordForm`, `resolveAnswersQuestionCodes`, `saveAnswers`, `confirmClassification`) được `clinical/sheet-records.service.js` dùng lại trong cùng transaction khi tạo hồ sơ `TUY_CHINH` (`POST /api/v1/medical_records` kèm `answers` / `classification_form_id`).
- `medrec02` (`POST /api/v1/medical_records/classify`) chỉ ghi phiếu `PHAN_LOAI` và gợi ý vào `phieuphanloai`, không tự ý chốt chẩn đoán thay bác sĩ.

- `record-answers.mapper.js`: đổi kết quả `getRecordAnswers` sang shape Sheet 23 (mảng phẳng ở `data`, nhóm theo phiếu ở `meta.forms`). Controller gọi mapper này; service và repository giữ nguyên dữ liệu thô.
