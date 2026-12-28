# Hướng dẫn cài đặt và chạy DrMayDay

Tài liệu này hướng dẫn cài đặt môi trường, cấu hình và chạy backend cùng frontend trên máy cá nhân (Windows, macOS hoặc Linux). Tổng quan dự án xem [README](README.md).

## 1. Yêu cầu

| Thành phần | Yêu cầu |
|---|---|
| Node.js | **24 trở lên** (khai báo trong `engines` của cả hai gói). Kiểm tra bằng `node -v` |
| npm | Đi kèm Node.js |
| PostgreSQL | **Dùng chung** của nhóm, không cần tự cài. Backend kết nối trực tiếp bằng `DATABASE_URL` |
| Trình duyệt | Chrome hoặc Edge bản mới |
| Git | Để lấy mã nguồn |

Bạn cần nhận **cấu hình riêng** (chuỗi kết nối DB, khóa JWT, khóa dịch vụ ngoài) từ người phụ trách nhóm qua kênh riêng. Không đưa các giá trị này vào Git hay gửi lên kênh chung.

## 2. Lấy mã nguồn

```bash
git clone https://github.com/Tachun1801/mayday.git
cd mayday
```

Cấu trúc chính:

```
mayday/
  backend/    Express 5, cổng 3000
  frontend/   React + Vite, cổng 5173
  doc/        Tài liệu (API, schema, BRD, kịch bản demo)
```

## 3. Cài đặt backend

```bash
cd backend
npm ci
```

`npm ci` cài đúng theo `package-lock.json`. Không dùng `npm install` để tránh lệch phiên bản.

### 3.1. Tạo file cấu hình

Sao chép mẫu rồi điền giá trị thật:

```bash
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
```

Các biến cần thiết để chạy được:

| Biến | Ý nghĩa | Giá trị |
|---|---|---|
| `NODE_ENV` | Chế độ chạy | `development` |
| `HOST`, `PORT` | Địa chỉ và cổng lắng nghe | `127.0.0.1`, `3000` |
| `DATABASE_ENABLED` | Bật kết nối PostgreSQL | `true` |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL dùng chung | Nhận từ người phụ trách |
| `JWT_SECRET` | Khóa ký token, chuỗi ngẫu nhiên từ 32 byte trở lên | Nhận từ người phụ trách |
| `DATABASE_WRITE_ENABLED` | Cho phép ghi dữ liệu nghiệp vụ | `true` khi cần tạo, sửa dữ liệu; `false` để chỉ đọc |
| `PATIENT_SIGNUP_ROLE_ID` | Mã vai trò bệnh nhân cho đăng ký và tạo bệnh nhân | Nhận từ người phụ trách |
| `CORS_ORIGINS` | Nguồn frontend được phép gọi API | Để trống khi chạy cục bộ qua proxy của Vite |

Các biến tùy chọn (không có vẫn chạy được, tính năng tương ứng sẽ trả 503):

| Nhóm | Biến | Dùng cho |
|---|---|---|
| Lưu ảnh | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Tải ảnh y tế, ảnh tổn thương, avatar |
| OTP | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_PHONE_CHAT_MAP` | Quên mật khẩu bằng OTP Telegram |
| AI | `AI_PREDICT_URL`, `AI_PREDICT_TIMEOUT_MS` | Phân tích ảnh bằng AI |
| Phiên | `SESSION_CLEANUP_INTERVAL_MINUTES`, `SESSION_CLEANUP_RETAIN_DAYS`, `REFRESH_REUSE_GRACE_SECONDS` | Dọn token, thời gian cho phép dùng lại refresh token |
| Phân quyền | `RBAC_ACTION_PERMISSIONS` | Ghi đè bảng ánh xạ hành động và quyền (JSON) |

Mô tả đầy đủ từng biến có ngay trong `.env.example`.

> `.env` đã được `.gitignore` bỏ qua. Không commit file này.

### 3.2. Kiểm tra kết nối DB

```bash
npm run db:check      # chỉ đọc siêu dữ liệu, không đụng dữ liệu bệnh nhân
npm run db:verify     # đối chiếu cột và quyền với lược đồ mong đợi
```

Cả hai lệnh chỉ đọc catalog của PostgreSQL. Nếu lỗi, kiểm tra lại `DATABASE_URL` và quyền truy cập mạng tới máy chủ DB.

### 3.3. Chạy backend

```bash
npm run dev       # tự khởi động lại khi sửa code (nodemon)
# hoặc
npm start         # chạy một lần
```

Kiểm tra: mở `http://127.0.0.1:3000/health`, kết quả phải là mã 200.

## 4. Cài đặt frontend

Mở một terminal khác:

```bash
cd frontend
npm ci
npm run dev
```

Mở `http://127.0.0.1:5173`.

Khi chạy cục bộ, Vite chuyển tiếp `/api` và `/health` sang `http://127.0.0.1:3000`, nên **không cần** tạo file `.env` cho frontend. Chỉ khi build để triển khai riêng frontend mới đặt `VITE_API_BASE_URL` (xem `frontend/.env.example`). Không đưa khóa bí mật vào biến `VITE_`.

## 5. Tài khoản đăng nhập

Mật khẩu **không** nằm trong repo. Nhận tài khoản và mật khẩu từ người phụ trách, hoặc xem danh sách vai trò và tên đăng nhập trong [`doc/ba-test-accounts-it4409.md`](doc/ba-test-accounts-it4409.md). Bốn vai trò: admin, bác sĩ, điều dưỡng, bệnh nhân. Bệnh nhân cũng có thể tự đăng ký ở `/register`.

## 6. Kiểm thử và build

```bash
# backend
cd backend
npm test            # node:test, không cần DB thật
npm run lint

# frontend
cd frontend
npm test
npm run lint
npm run build       # tạo thư mục dist
npm run test:browser -- CAP    # kịch bản trình duyệt (CAP, MAN, PATIENT, CONSULTATION, RECOVERY)
```

Bộ test dùng kho dữ liệu giả, không ghi vào DB dùng chung.

## 7. Quy tắc khi dùng DB dùng chung

- Được thêm, sửa, xóa **dữ liệu** để thử nghiệm (tạo tài khoản, hồ sơ test). Đặt tên rõ ràng để nhận ra dữ liệu test.
- **Không** thay đổi cấu trúc: không tạo, sửa, xóa bảng, cột, ràng buộc, trigger, không chạy migration hay seed lên DB dùng chung.
- Không vô hiệu hóa trigger hoặc quy tắc bất biến của DB.
- Không in hay chia sẻ `DATABASE_URL`, `JWT_SECRET` và các khóa dịch vụ.
- Khi không cần ghi, đặt `DATABASE_WRITE_ENABLED=false` để tránh sửa dữ liệu ngoài ý muốn.

## 8. Lỗi thường gặp

| Hiện tượng | Nguyên nhân | Cách xử lý |
|---|---|---|
| `npm ci` báo lỗi phiên bản Node | Node thấp hơn 24 | Cài Node 24 trở lên |
| Backend không khởi động, báo thiếu cấu hình | Chưa có `.env` hoặc thiếu `JWT_SECRET` | Tạo `.env` theo mục 3.1 |
| Mọi API trả lỗi kết nối DB | `DATABASE_ENABLED=false` hoặc sai `DATABASE_URL`, hoặc chặn mạng | Kiểm tra lại biến, chạy `npm run db:check` |
| Mọi thao tác ghi bị từ chối | `DATABASE_WRITE_ENABLED=false` | Đặt `true` rồi chạy lại backend |
| Đăng nhập báo `Invalid credentials` | Sai mật khẩu, hoặc tài khoản đang bị khóa | Hỏi người phụ trách, hoặc nhờ mở khóa tài khoản |
| Frontend báo lỗi gọi API | Backend chưa chạy hoặc khác cổng | Chạy backend ở cổng 3000 trước, mở lại trang |
| Tải ảnh, quên mật khẩu, AI trả 503 | Chưa cấu hình dịch vụ ngoài tương ứng | Điền biến Cloudinary, Telegram hoặc AI nếu cần dùng |
| Cổng 3000 hoặc 5173 đang bị chiếm | Tiến trình cũ còn chạy | Dừng tiến trình cũ hoặc đổi `PORT` |

## 9. Tài liệu liên quan

- [API hiện hành](doc/current-api.md) và [OpenAPI](doc/openapi.json), [Postman Collection](doc/postman-collection.json)
- [Ranh giới DB](doc/database-boundaries.md) và [Schema map](doc/project-schema-map.md)
- [Runbook triển khai](doc/production-runbook.md)
- [Kịch bản demo](doc/demo-scenario.md)
