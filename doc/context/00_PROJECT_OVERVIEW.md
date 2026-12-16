# 00 — Tổng quan DrMayDay

DrMayDay quản lý khám và theo dõi mề đay cấp (`CAP`), mạn (`MAN`) và bệnh án biểu mẫu động tùy chỉnh (`TUY_CHINH` / `BENH_AN`). Web (giao diện **Clinical Precision**) phục vụ bác sĩ/nhân viên/quản trị và cổng bệnh nhân `/portal`; mobile là workstream riêng gọi chung REST API; AI có sẵn cổng tích hợp proxy `POST /api/v1/ai/predict/image` nối sang service AI ngoài khi cấu hình `AI_PREDICT_URL`.

Backend Express 5/CommonJS, frontend React 19/Vite/JSX/React Router/Axios, Node 24+. Modular monolith feature-first, frontend → HTTP JSON `/api/v1` → backend → `pg.Pool` PostgreSQL. Chỉ backend giữ DB/Cloudinary/Telegram credentials.

Database-first theo **62 bảng / 671 cột / 6 view** trong `doc/mayday.sql` (khớp `100%` PostgreSQL dùng chung qua `npm run db:verify`). Tuyệt đối cấm thay đổi cấu trúc/schema (không DDL, migrations, seed). HTTP writes mặc định `DATABASE_WRITE_ENABLED=false` ở source/`.env.example`, bật tường minh `true` khi chạy môi trường phát triển/demo được phép ghi dữ liệu.

Luồng chính đã hoàn thiện trọn vẹn (cập nhật 16/12/2026): signup/login 1 thiết bị/refresh-token/logout/OTP Telegram, Profile v2 + Avatar riêng tư, quản trị RBAC + phân công Khoa/Phòng, topology Chi nhánh → Khoa → Phòng, bộ tạo mẫu biểu động (`PHAN_LOAI` & `BENH_AN` Công khai/Riêng tư/Sao chép), gợi ý & chốt phân loại (`medrec01`/`02`), hồ sơ `CAP`/`MAN`/`TUY_CHINH` (`medrec03`/`08`/`10`/`14`), tự khai báo & hàng đợi nhận ca, đơn thuốc & phiếu chỉ định/kết quả CLS, UAS7/chu kỳ/đánh giá bác sĩ + AAS/PROMs/nghiệm pháp/sàng lọc báo động đỏ, ảnh y tế riêng tư (đơn & batch 10 ảnh kèm `category`/`description`) + theo dõi tổn thương 3 tầng + AI Predict proxy, và hộp thông báo tự động (`thongbao`).

[Trạng thái chức năng](../project-report.md), [API hiện hành](../current-api.md), [slide-gaps](../slide-gaps.md), [kiểm thử](../testing.md) là nguồn hiện hành. Checkpoint 16/12/2026: **318/318** backend unit tests, **105/105** frontend tests, `5/5` headless browser flows, **`82/82`** bước HTTP E2E trên PostgreSQL thật (`0` dòng tồn đọng) và trình diễn trực tiếp 4 chặng trên trình duyệt đều PASS.
