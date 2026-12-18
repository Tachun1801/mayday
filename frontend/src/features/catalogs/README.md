# Danh mục lâm sàng

DrugsPage.jsx gắn `SectionJumpBar` chế độ `tabbed` (mặc định mở `#cat-drugs`, giữ `#cat-wheal` trong DOM và hỗ trợ `Xem tất cả`) phân tách hai khu vực xem/tạo/sửa thuốc và đặc điểm sẩn phù. CatalogForm.jsx là form công khai dùng lại cho facilities: fixed fields/enums (hỗ trợ kiểu `select` có tùy chọn `nullable: true` để gửi `null` khi bỏ gán khoa cho phòng khám), dirty patch, làm trống form tạo mới sau khi lưu và cập nhật baseline theo đúng ID khi readback bản ghi sửa. Mã thuốc là text và không đổi qua PATCH; không DELETE hoặc tự thêm nhóm thuốc ngoài DDL.

Quyền danh mục không cấp quyền đọc mọi bệnh án. [Contract](../../../../doc/current-api.md). Kiểm tra unit/render, lint/build từ frontend; chưa browser/DB write acceptance.
