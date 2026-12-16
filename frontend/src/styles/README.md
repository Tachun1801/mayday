# Frontend Styles — Clinical Precision Design System

Hệ thống CSS thuần module hóa cho giao diện **Clinical Precision** của DrMayDay, được nạp tập trung qua [`../index.css`](../index.css), không dùng framework CSS ngoài.

## Phân tầng tệp

- [`tokens.css`](tokens.css): Khóa `color-scheme: light` chống xung đột màu ô nhập khi hệ điều hành bật Dark Mode, định nghĩa 3 lớp biến CSS (Primitive palette → Semantic clinical/portal/status tokens → Typography, vùng chạm `44px`, bo góc và đổ bóng).
- [`base.css`](base.css): Reset kèm `[hidden] { display: none !important; }` bảo vệ trạng thái ẩn của biểu mẫu một lần, thang chữ tiếng Việt, chuẩn hóa `input`/`select`/`textarea` nền sáng tương phản cao, tách riêng `checkbox`/`radio` và `file`, lớp `.otp-input` cho mã xác minh 6 số, nút hành động (`primary`, `secondary`, `danger`), vòng `:focus-visible` và hỗ trợ `prefers-reduced-motion`.
- [`layout.css`](layout.css): Khung `Workspace` nhân viên và `PatientWorkspace` (`/portal`), Sidebar dính phân nhóm trên Desktop và thanh Topbar kèm ngăn menu đóng/mở trên Mobile (`≤ 820px`), khung xác thực `.auth-split` và thanh ghim nhảy mục `.section-jump-bar`.
- [`components.css`](components.css): Thẻ `section`, lưới form 2 cột thông minh trên `fieldset`, lối tắt `.quick-actions`, thẻ Bento `.portal-cards`, cặp tiền sử `.history-pair`, bộ chọn `.resource-picker`, hộp đối soát `.readback-panel`/`.recovery-card`, bảng dữ liệu, `<details>/<summary>`, danh sách thẻ `.card-list`, huy hiệu `.badge`, biểu đồ `.score-chart` và khung ảnh y tế `.private-image`.
