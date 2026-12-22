# Bản lưu Kết quả Kiểm thử Live — Vai trò Quản trị viên (`uat_admin`)

> **Ngày kiểm thử:** 2026-12-23 · **Môi trường:** `http://127.0.0.1:5173` + `http://127.0.0.1:3000` + PostgreSQL dùng chung thật (`DATABASE_WRITE_ENABLED=true`, `PATIENT_SIGNUP_ROLE_ID=4`).  
> **Dọn dẹp:** Toàn bộ dữ liệu tổng hợp phát sinh (`user #766`, `branch #149`, `template #57`, `permission #88`...) đã được xóa sạch qua API (`0` tồn đọng).

## 1. Lỗi chặn chết S1 — Quyền thiếu trên DB thật & `roleHasOtherScope`
- Vai trò `#1 · admin` chỉ có 4 quyền (`manage_users_v2`, `manage_clinical`, `manage_medical_records`, `THU_HOI_PHIEN_DANG_NHAP`), **thiếu 5 quyền** mà `#2 · bac_si` và `#3 · dieu_duong` đang có:
  1. `75: manage_roles` (`#2`)
  2. `78: view_patients` (`#2`, `#3`)
  3. `79: manage_patients` (`#2`, `#3`)
  4. `80: view_medical_records` (`#2`, `#3`)
  5. `82: examine_medical_records` (`#2`)
- **Hậu quả xác minh live (HTTP + UI):**
  - `POST /api/v1/admin/staff` với `role_id=2` (Bác sĩ) hoặc `role_id=3` (Điều dưỡng) đều trả **`403 / 1009 Permission denied`** (`"Bạn không có quyền truy cập nội dung này."`). Admin chỉ tạo được Admin khác (`#1`) hoặc Bệnh nhân (`#4`).
  - `PATCH /api/v1/admin/roles/{2,3,4}/session-policy` và `POST /api/v1/role_permissions` trên `#2`, `#3`, `#4` đều trả **`403 / 1009`**.
  - Riêng `#4 · benh_nhan` và mọi vai trò đa chi nhánh bị khóa cứng bởi lỗi code `roleHasOtherScope` trong [administration-write.repository.js](../../backend/src/modules/administration/administration-write.repository.js#L35-L40) (`nv.ma_chi_nhanh IS DISTINCT FROM branchId` luôn `TRUE` khi `ma_chi_nhanh IS NULL`).

## 2. Toàn bộ lỗi chức năng & UX của khu vực Admin đã xác minh live
1. **`QuickSearchModal` luôn trả rỗng với Admin:** `GET /workspace/search` trả `{"patients":[],"records":[]}` do khóa cứng phạm vi `phienkham.ma_bac_si = staffId`; link fallback dẫn tới `/patients` không có trên menu Admin.
2. **Form tạo nhân viên & sửa tài khoản:** `RolePicker` hiển thị `#4 · Bệnh nhân` + >13 role test rác và nhúng nút `Trang vai trò trước/sau` ngay trong `<select>`.
3. **Form tạo bệnh nhân tại quầy (`/admin`):** Input SĐT `pattern="0[35789][0-9]{8}"` thiếu `title`/`placeholder` (hiện tooltip tiếng Anh chung chung); hiện 2 banner thành công liên tiếp khi tạo qua `POST /doctor/patients`.
4. **Phân trang & hiển thị bảng `/admin`:** Bảng Bệnh nhân mất `total` (backend trả `topLevelTotal=136` ngoài `data` nhưng `request.js` cắt bỏ), thiếu tổng số trang & chọn số dòng/trang; cột `Hoạt động` bất nhất (`Có/Không` bên NV vs `1` bên BN); sort ID Vai trò & Quyền theo chuỗi (`1,2,3,34,35` & `1,2,3,39,4,40`); mở chi tiết trùng màu nền với danh sách; thanh tab sticky đè tiêu đề bảng.
5. **Form quản trị vai trò/quyền:** `RoleSessionPolicyForm` chỉ nhận số ngày nguyên (`1–365`) trong khi DB dùng giờ (`08:00:00`); `PermissionEditor` in raw markdown backticks và không vô hiệu hóa nút xóa quyền lõi; `PermissionForm` thiếu `path` trong readback và giới hạn `limit=100`.
6. **Cơ sở y tế (`/facilities`):** `DELETE /departments/:id` khi còn phòng gắn vào trả **`200` (xóa luôn)** (lệch với `doc/slide-gaps.md:68`); bảng Chi nhánh tràn ngang cắt cột vì nhánh `#142` tên dài 100 ký tự; nhãn `Khoa/phòng` dễ nhầm `Phòng khám`; mở sửa lồng 2 lớp accordion; không thống nhất phạm vi chi nhánh giữa `/branches` (toàn hệ thống) và `/admin/staff` (1 chi nhánh).
7. **Danh mục (`/drugs`):** Còn tiếng Việt không dấu (`Khang histamine H1 TH2`, `Hinh dang tron / bau duc`); `Đặc điểm sẩn phù` thiếu hình minh họa; không có API DELETE.
8. **Biểu mẫu (`/templates`):** Tooltip HTML5 tiếng Anh khi bỏ trống; chỉ có 1 loại mẫu `PHAN_LOAI`; phần mới 0 câu hỏi lại hiện sai *"Các câu hỏi trong phần này đang ẩn theo điều kiện câu hỏi cha"*; không tự chọn phần vừa tạo; form tạo không tự đóng sau khi lưu; bắt gõ mã IN HOA + JSON điều kiện thủ công.
9. **Thống kê & Hồ sơ (`/analytics`, `/medical-records`, `/profile`):** `/analytics` lệch số phòng (`4 khoa · 12 phòng` vs tổng bảng `1`) và lộ enum `KHAM_BENH`; `/medical-records` mặc định `0 bản ghi` cho Admin, thiếu lọc `"Tất cả"` và hiện `Mã bác sĩ` dạng số; `/profile` thiếu hoàn toàn panel Phiên đăng nhập của tôi & Thiết bị thông báo dù backend đã có `GET /auth/sessions` và `GET /notifications/devices`.
10. **Logout liên tục (4 nguyên nhân gốc S1 trong code):** Thiếu interceptor tự refresh khi `401` lúc tab nền quay lại bị `focus` bắn `/workspace/counters`; F5 sau 15p không fallback `/auth/refresh-token`; mọi lỗi mạng/`429`/`5xx` khi refresh đều gọi `signOut()`; cookie `Secure; SameSite=Strict` bị rớt trên HTTP LAN. Kèm lỗi S1 `change-password` không thu hồi `phiendangnhap`/`refreshtoken`.

