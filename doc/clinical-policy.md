# Quy tắc nghiệp vụ và các quyết định còn mở

Đây là bản tổng hợp các quyết định còn giá trị từ các kế hoạch triển khai cũ. Hành vi hiện tại lấy theo code và [API](current-api.md); không coi sự tồn tại code hoặc test PASS là xác nhận chuyên môn mới. Xem [trạng thái chức năng](project-report.md) và [giới hạn database](database-boundaries.md).

## Hồ sơ và phiên khám

- Bệnh nhân tạo hồ sơ CAP/MAN ở trạng thái `draft`; khai báo được đưa vào hàng đợi chung khi chưa có phiên khám. Chỉ sửa phần tự khai trước khi bác sĩ tiếp nhận. Các field được lưu thật được liệt kê ở [bản đồ tự khai](self-report-field-map.md).
- Bác sĩ nhận ca nguyên tử, tạo phiên đầu gắn với caller. Luồng hiện hỗ trợ `draft → in_progress → completed`; thời điểm khám đầu được ghi một lần khi bắt đầu khám, không ghi ngay khi bệnh nhân tự gửi.
- Ghi lâm sàng cần capability, đúng bác sĩ/phiên và parent đang active. Sau `completed` chỉ đọc. Các trạng thái legacy khác không tự tạo quyền hủy/mở lại/chuyển ca.
- Chuyển bác sĩ/chi nhánh, chọn đích trước nhận, đổi CAP↔MAN, hủy/mở lại và lưu lịch sử thay đổi chưa có policy đầy đủ. Phải kiểm graph FK và khả năng lưu lịch sử trước khi triển khai; không kết luận tất cả đều cần thêm bảng và không tự mở chỉ vì có cột.

## UAS7: quyết định và phần cần xác nhận

| Mã | Quy tắc / trạng thái |
|---|---|
| P01 | Đã chốt tạo cycle trên hồ sơ MAN active thuộc chính bệnh nhân. Ngày bắt đầu là hôm nay theo Asia/Ho_Chi_Minh, ngày kết thúc = bắt đầu + 6 ngày lịch; không tạo thay/backdate. |
| P02 | Đã chốt cấm overlap inclusive với bất kỳ cycle cùng bệnh nhân; serialize bằng khóa patient. Trùng cycle `409/2003`, trùng ngày `409/5002`. Không tự gộp/xóa dữ liệu overlap cũ. |
| P03 | Đã chốt bệnh nhân chọn `ma_chu_ky` tùy chọn khi gửi điểm ngày. Không gửi thì lưu ngày độc lập, không tự tạo cycle ngầm. |
| P04 | Đã chốt chỉ link cycle tại INSERT ngày mới, không gán hồi tố/sửa điểm ngày đã lưu. |
| P05 | Xử lý ngày thiếu, nhập bù và sửa lịch sử chưa có phê duyệt chuyên môn riêng được chứng minh. API hiện today-only, không nhập bù/sửa/xóa hoặc tự điền 0. |
| P06 | Code đã hỗ trợ thuốc tùy chọn với `KHONG_DUNG_THUOC`, `DUNG_THUOC_DEU`, `DUNG_THUOC_KHONG_DEU` và null. Chưa có bằng chứng phê duyệt chuyên môn riêng cho allowlist/diễn giải này; không mở rộng tự ý. |
| P07 | Code có tổng HOP_LE theo hồ sơ; UAS7 tuần hoàn chỉnh chỉ khi đủ 7 ngày hợp lệ và không có ngày không hợp lệ, nếu thiếu trả null. Có chia nhóm thuốc và nhóm chưa ghi nhận. Chưa tự thêm ngưỡng chẩn đoán, tự đánh giá hoặc coi đây là phê duyệt công thức lâm sàng. |
| P08 | Code giới hạn bác sĩ ở nhật ký gắn đúng hồ sơ được phân công; không lấy toàn bộ ngày cùng patient để tạo kết quả đủ tuần cho một hồ sơ. Quy tắc chuyên môn cho cycle trải nhiều hồ sơ vẫn cần xác nhận. |
| P09 | Đã chốt không mở đóng/hủy/mở lại cycle. Tạo cycle/ghi ngày chỉ khi hồ sơ MAN active; completed trả `409/4003`. |
| P10 | Policy bác sĩ xác nhận assessment, append-only/chống trùng và ai được đánh giá còn pending. |
| P11 | Lưu assessment có provenance cycle (`U05`) bị chặn: `danhgiamucdohoatdongbenh` liên kết qua phiên MAN, thiếu `ma_chu_ky`; không nhét nguồn vào ghi chú hoặc tự thêm cột. |
| P12 | Đã chốt dùng `uas.write` cùng patient ownership; không cần thêm role/grant tự động. |

Khóa transaction hiện tại: tạo cycle khóa patient `FOR NO KEY UPDATE` → record `FOR UPDATE`, kiểm overlap rồi INSERT. Ghi ngày khóa record → cycle `FOR SHARE`; FK chỉ cần `FOR KEY SHARE` trên patient, tương thích với `NO KEY UPDATE`. Cập nhật patient giữ thứ tự patient → record. Ghi con và complete cùng khóa parent. [Test API](testing.md) có kiểm concurrency thực trên PG riêng; mock SQL order không thay bằng chứng đó.

## N03, đơn thuốc, kết quả và media

- AAS ngày được tạo một lần cho patient/ngày, generated score do DB tính; không tự tính AAS7 hoặc mở sửa lịch sử. PROMs có thể append nhiều dòng; nghiệm pháp một phiên cho mỗi lần khám MAN. Sàng lọc dùng bốn boolean tường minh và điều hướng backend trả về; khi có dấu hiệu nguy hiểm (`hasDanger` hoặc `co_nguy_co_phan_ve = true`), giao diện hiển thị cảnh báo gọi cấp cứu (`VITE_EMERGENCY_PHONE || '115'`, xác nhận Q-UX2 ngày 2026-12-25) và vẫn không tự chẩn đoán.
- Lưu đơn/items/chỉ dẫn trong transaction. Đã có hủy đơn đang điều trị trên hồ sơ active; chưa sửa/version đơn, lý do hủy bền vững hoặc duyệt/ký kết quả CLS. Quản lý kết quả hiện có không thay phiếu chỉ định.
- Ảnh private, owner/assigned doctor và same-record references. Unlink không đồng nghĩa destroy object; retention, quyền xóa và reconciliation bền vững cần policy/persistence tương ứng. Không xóa asset khi COMMIT chưa rõ hoặc vẫn có tham chiếu.
- Recovery trong memory không bảo đảm exactly-once qua reload/tab/restart. Đối soát bằng ID/trạng thái/payload snapshot; PROMs thiếu operation key nên lost response vẫn phải đối soát thủ công, không tự mở gửi lại từ candidate trùng điểm.
- AI ngoài phạm vi hiện tại. Không tự thêm provider, persistence, inference lâm sàng, form mới hoặc storage thay thế để đóng các khoảng trống.

## Quy tắc database

DB riêng được thêm/sửa/xóa dữ liệu và test bình thường nhưng không đổi cấu trúc. DB chung tuyệt đối cấm ghi dữ liệu và đổi cấu trúc. Các API cho phép ghi trong code không phải quyền bật ghi trên DB chung. Mọi thay đổi schema/grants/policy chưa được duyệt vẫn giữ pending; [runbook](production-runbook.md) hướng dẫn cấu hình an toàn.
