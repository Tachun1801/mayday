# Cơ sở y tế

FacilitiesPage.jsx đọc/sửa chi nhánh hiện tại (`BranchCreateForm` tạo chi nhánh mới qua `POST /branches` và `FacilityDeleteAction` xóa chi nhánh/khoa/phòng qua `DELETE /branches|departments|rooms/:id` khi có quyền `accounts.write`), tạo/sửa khoa và phòng khám qua public CatalogForm. Branch do server lấy từ staff với `/facilities/*`; khoa/phòng cùng thuộc branch, không FK phòng→khoa. Không chuyển chi nhánh.

Danh sách phân trang, loading/empty/error, form có pending/readback; backend enforce capability và branch predicate. [Contract](../../../../doc/current-api.md). Kiểm tra `npm test`, lint/build từ frontend; chưa browser/DB write acceptance.
