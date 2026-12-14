# Backend modules

- [health/](health/README.md): public HTTP liveness.
- [auth/](auth/README.md): đăng nhập/signup, principal/quyền và tài khoản cá nhân.
- [clinical/](clinical/README.md): bệnh nhân, hồ sơ/phiên, đơn/kết quả, UAS, tổn thương, cơ sở/danh mục.
- [administration/](administration/README.md): staff cùng branch, role và quyền.
- [media/](media/README.md): ảnh riêng tư, Cloudinary adapter và metadata.
- [notifications/](notifications/README.md): hộp thông báo trong ứng dụng (`thongbao`) và đăng ký token thiết bị (`thietbinhanthongbao`).
- [forms/](forms/README.md): bộ biểu mẫu khám động Slide 11 (`maubieu`/`phanmau`/`cauhoi`/`luachon`) và câu trả lời gắn hồ sơ (`medrec01`/`08`/`10`).

Pool/auth inject từ app. Capability và resource scope được kiểm tra riêng; media dùng public record-access của clinical. Contract chung: [current-api](../../../doc/current-api.md).
