# Frontend Styles — Clinical Precision Design System

Hệ thống CSS thuần module hóa cho giao diện **Clinical Precision** của DrMayDay, được nạp tập trung qua [`../index.css`](../index.css), không dùng framework CSS ngoài.

## Phân tầng tệp

- [`tokens.css`](tokens.css): Khóa `color-scheme: light`, định nghĩa 3 lớp biến CSS theo hệ màu Clinical Navy (`#1f4e79`) & Medical Teal (`#0e7c72`), token nguồn dữ liệu HIS / Bệnh nhân / Bác sĩ chỉnh (`--dm-his-*`, `--dm-bn-*`, `--dm-edited-*`), chiều cao control chuẩn mật độ cao `38px` (`--dm-control-h: 2.375rem`) và trong bảng `34px`.
- [`base.css`](base.css): Reset kèm `[hidden] { display: none !important; }`, thang chữ cơ sở `14px` trên desktop và `16px` cho input/select/textarea trên mobile (`≤ 768px`), chuẩn hóa nút hành động `button:where(:hover:not(:disabled))` và hỗ trợ `prefers-reduced-motion`.
- [`layout.css`](layout.css): Khung Topbar `56px` cho `Workspace` nhân viên (`#1f4e79`) và `PatientWorkspace` (`#0e6f66`), ngăn kéo mobile (`≤ 980px`), chế độ full-bleed cho `/emr` và thanh Tab/nhảy mục `.section-jump-bar`.
- [`components.css`](components.css): Thẻ phẳng không lồng viền (`section > section` bỏ viền/nền chồng), phân mục `.subh`, lưới form 2 cột trên `fieldset`, lối tắt `.quick-actions` (gồm `.quick-actions--compact`), thẻ Bento 3 cột `.portal-cards`, bảng dữ liệu mật độ cao và hộp ảnh y tế.
- [`emr.css`](emr.css): Bố cục 2 cột Bàn khám EMR bác sĩ (`.emr-shell` / `.emr-worklist`), thanh danh tính bệnh nhân dính (`.emr-banner`), thanh tiến độ bước lâm sàng (`.emr-stepper`), chip radio/checkbox y khoa (`.emr-chip`), huy hiệu nguồn dữ liệu BN tự khai / BS đã chỉnh (`.emr-prov-badge`), bảng hình thái sẩn phù SVG & ma trận UAS7, hộp tìm kiếm nhanh `Ctrl+K` (`.dm-modal-card`), Toast (`.dm-toast-viewport`), Gallery ảnh + khay so sánh 2 ảnh, Dashboard hôm nay bệnh nhân và thẻ chấm điểm trực quan `0..3`.
- [`print.css`](print.css): Chế độ `@media print` khổ A4 dọc cho tóm tắt bệnh án và đơn thuốc (`.emr-print-sheet`), tự động ẩn toàn bộ thanh điều hướng, nút bấm, hộp thoại và giữ nguyên chữ ký/bảng thuốc không bị cắt dòng.
