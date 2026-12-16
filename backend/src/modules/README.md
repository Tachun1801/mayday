# Backend modules

- [health/](health/README.md): public HTTP liveness.
- [auth/](auth/README.md): đăng nhập/signup, principal/quyền và tài khoản cá nhân.
- [clinical/](clinical/README.md): bệnh nhân, hồ sơ/phiên, đơn/kết quả, UAS, tổn thương, cơ sở/danh mục.
- [administration/](administration/README.md): staff cùng branch, role và quyền.
- [media/](media/README.md): ảnh riêng tư, Cloudinary adapter và metadata.
- [notifications/](notifications/README.md): hộp thông báo trong ứng dụng (`thongbao`), bộ phát thông báo tự động `notifications.publisher.js` và đăng ký token thiết bị (`thietbinhanthongbao`).
- [forms/](forms/README.md): bộ biểu mẫu khám động Slide 11 (`maubieu`/`phanmau`/`cauhoi`/`luachon`, mẫu `BENH_AN` công khai/riêng tư & sao chép) và câu trả lời/phân loại gắn hồ sơ (`medrec01`/`02`/`08`/`10`).
- [integrations/](integrations/README.md): client/proxy tùy chọn nối tới dịch vụ AI phân tích ảnh tổn thương bên ngoài (`POST /api/v1/ai/predict/image`).

Pool/auth inject từ app. Capability và resource scope được kiểm tra riêng; media dùng public record-access của clinical. Contract chung: [current-api](../../../doc/current-api.md).
