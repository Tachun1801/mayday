# Administration

Mount `/api/v1/admin`: đọc accounts/roles (kèm `thoi_han_refresh_token` & `han_tuyet_doi_phien`)/permissions/mapping, tạo staff/role, xóa an toàn vai trò tùy chỉnh chưa gán tài khoản (`DELETE /roles/:id`, chặn 4 vai trò lõi và own-role với `403/3101`, chặn vai trò đang gán tài khoản với `409/2003`), sửa account, thay permission set và cấu hình chính sách thời hạn phiên vai trò `PATCH /roles/:id/session-policy` (`1 <= refresh_ttl_days <= absolute_ttl_days <= 365`, bảo vệ own-role, subset quyền `grantable` và `roleHasOtherScope` chống sửa vai trò dùng chung đa chi nhánh/bệnh nhân). [Contract](../../../../doc/current-api.md) ghi payload/actions.

`administration.routes.js` khai báo middleware/routes; `administration.repository.js` đọc dữ liệu. Nhóm `administration-write.controller/service/repository/validation.js` lần lượt xử lý HTTP, policy/transaction (`BCRYPT_COST = 12` từ `shared/password-policy.js`), SQL và input.

Xóa khoa khóa bản ghi khoa rồi gỡ liên kết khoa khỏi phòng trong cùng giao dịch. Phòng giữ nguyên chi nhánh. Các phân công nhân viên và ràng buộc khác có thể chặn xóa với `409/1004`, khi đó liên kết phòng cũng được rollback.

Bảng: nguoi, nhanvien, taikhoan, chinhanh, vaitro, quyenhan, vaitroquyenhan. Mọi route cần staff; account directory và chỉnh staff giới hạn same-branch. Quyền target/grant phải subset caller, không tự đổi role/active hoặc own-role mapping; chặn role ảnh hưởng patient-only/out-of-branch accounts. Reload/khóa actor/role trong transaction; không hard-delete, branch transfer hay reset password người khác.

Tests: administration.test.js và administration-write.test.js, chạy `npm test` từ backend với fake pool. Không suy quyền clinical từ khả năng quản trị.

### Cấu trúc file của adapter slide 3 và 4
- `sheet-admin.routes.js` (route `/admin/users`, `/admin/users/:id/assign`, `/auth/admin/create-staff`, `/roles`, `/permissions`, `/role_permissions`) → `sheet-admin.controller.js` → `sheet-admin.service.js` (dạng response kèm `department_id`/`room_id`/`has_avatar`, phân trang, chi tiết user) và `administration-write.service.js` (ghi nhân viên kèm `department_id`/`room_id`, phân công khoa/phòng cùng chi nhánh; 404 không thấy trả mã gộp `9992`, trùng tên 409/`3006` → `9996`).
- `facility-admin.routes.js` (route `/branches`, `/departments`, `/rooms` hỗ trợ `department_id` & lọc `?department_id=`) → `facility-admin.controller.js` → `facility.service.js` (transaction kiểm tra khoa thuộc chi nhánh của phòng, ánh xạ lỗi) → `facility.repository.js` (SQL) với `facility.definitions.js` (bảng, cột, bộ chuyển đổi trường) và `facility.validation.js` (kiểm tra body, từ chối trường không có cột).
- Ngoại lệ ghi chú: `sheet-admin.service.js` import `auth/profile.repository` và `auth/profile.service` để dựng chi tiết hồ sơ bệnh nhân (cùng ngoại lệ với clinical).
- Phiên đăng nhập (`/admin/users/:id/sessions`): `sheet-sessions.service.js` (kiểm tra user nhìn thấy được, map lỗi P0001 → 403/3101) → `sheet-sessions.repository.js` (view `v_phiendangnhap_hieu_luc`, hàm `fn_thu_hoi_phien` / `fn_thu_hoi_moi_phien`). Quyền `sessions.revoke` = `THU_HOI_PHIEN_DANG_NHAP`.
- Controller: `sheet-admin.controller.js` và `facility-admin.controller.js` đổi request/response sang lời gọi service; file route chỉ còn middleware và khai báo đường dẫn. Express 5 tự chuyển promise bị từ chối sang error handler nên controller không cần try/catch.

### Phạm vi đọc và ghi tài khoản (owner, 26/12/2026 & 27/12/2026)

`GET /admin/accounts`, `GET /admin/users` (cả count và phân trang), `GET /admin/users/:id` và tra cứu tài khoản cho các route phiên đăng nhập luôn giới hạn nhân viên cùng chi nhánh, kể cả vai trò `admin`. Chi nhánh lấy từ `nhanvien` theo `staff_id` đã xác thực; query `branch_id` không mở rộng phạm vi. ID nhân viên ngoài chi nhánh trả 404; không đọc tiếp hồ sơ hoặc phiên.

Mọi thao tác ghi nhân viên (`createStaff`, `assignStaff`, `updateAccount`, `deleteAccount`) cũng giới hạn chặt trong chi nhánh của người gọi (`actor.branch_id`) cho mọi vai trò, kể cả `admin`: gửi `branch_id` khác chi nhánh trả `403/3101`, đích nhân viên ngoài chi nhánh trả `404/3007`. `assignStaff` cấm chuyển chi nhánh — SQL chỉ cập nhật `ma_khoa_phong` và `ma_phong_kham` với điều kiện `WHERE ma_nhan_vien = $3 AND ma_chi_nhanh = $4` (không bao giờ sửa `nhanvien.ma_chi_nhanh`). Tài khoản bệnh nhân (`benhnhan` không có dòng `nhanvien`) giữ nguyên phạm vi quản lý hiện hành.
