# Kết quả Kiểm thử Live — Các trường hợp Nâng cao, Concurrency & Tích hợp ngoài

> **Ngày kiểm thử:** 2026-12-23 · **Môi trường:** Backend local (`127.0.0.1:3000`) + PostgreSQL dùng chung thật + Cloudinary thật (`CLOUDINARY_CLOUD_NAME=SET`, `TELEGRAM_BOT_TOKEN=SET`, `AI_PREDICT_URL=EMPTY`).  
> **Dữ liệu phát sinh:** Tạo đúng **1 hồ sơ UAT `CAP` (`#320`)** trên tài khoản test `uat_bn2` (đã chốt `completed`, ảnh Cloudinary `#195` đã xóa sạch khỏi cả Cloudinary lẫn DB). Không gửi tin nhắn OTP Telegram để tránh spam `TELEGRAM_CHAT_ID`.

---

## 1. Chế độ chỉ đọc (`DATABASE_WRITE_ENABLED=false`) & Bảo mật phiên đăng nhập

| ID | Kịch bản | Expected | Actual | Status | Ghi chú |
|---|---|---|---|---|---|
| RO-01..02, 10 | `login`, `GET /admin/accounts`, `logout` khi `DATABASE_WRITE_ENABLED=false` | `200/1000` | `200/1000` | `Pass` | 3 route phiên + đọc hoạt động bình thường |
| RO-03..05 | `POST /branches`, `POST /permissions`, `POST /templates` khi `DATABASE_WRITE_ENABLED=false` | `403/1009` | `403/1009` | `Pass` | Chặn chuẩn (`Writes are disabled in this environment`) |
| RO-06 | `POST /auth/refresh-token` xoay vòng `R1 → R2` | `200/1000` | `200/1000` | `Pass` | Cấp được `R2` và JWT mới |
| **RO-07 & RO-08** | **Dùng lại `R1` đã xoay vòng (`refresh_token` reuse detection) & kiểm tra `R2` bị thu hồi** | `401/9998` | **`200/1000` cả 2!** | **`Fail (S1 Bảo mật)`** | **LỖI S1 MỚI XÁC NHẬN LIVE:** Replay `R1` cũ vẫn trả `200 OK` và **không thu hồi `R2`** — kẻ gian giữ token cũ vẫn tiếp tục xin được JWT mới! |
| **RO-09** | **`GET /auth/web-session` khi cookie `mayday_web_refresh` còn hạn nhưng `mayday_web_access` hết hạn/thiếu (mô phỏng F5 sau 15 phút)** | `200` | **`401/9998`** | **`Fail (S1 Logout)`** | **Xác nhận live 100%** nguyên nhân nhấn F5 sau 15 phút bị đá ra `/login` |

---

## 2. Luồng ghi lâm sàng khép kín E2E, Đua nhận ca & Cloudinary thật

| ID | Kịch bản | Expected | Actual | Status | Ghi chú |
|---|---|---|---|---|---|
| E2E-01..02 | `uat_bn2` tự khai hồ sơ `CAP` (`#320`) và tự sửa khi còn `draft` | `201` → `200` | `201` → `200` | `Pass` | Cặp trường `tien_su_gia_dinh` (`Co`/`Khong`) hoạt động đúng |
| **E2E-03** | **Đua nhận ca đồng thời (`Promise.all`) giữa `uat_bs1` và `uat_bs2` trên `#320`** | Đúng `1×201` + `1×409` | **`201 + 409`** | **`Pass`** | `winner=uat_bs1`, `visit_id=213`; khóa nguyên tử DB hoạt động chính xác (xác nhận `returned_status=draft` cần chuyển thêm sang `in_progress`) |
| E2E-04..05 | Chặn `uat_bn2` sửa `#320` sau khi BS nhận (`409`) → BS chuyển `in_progress` (`200`) | `409` → `200` | `409` → `200` | `Pass` | Ranh giới khóa nháp hoạt động đúng |
| **E2E-06..08** | **Cloudinary thật:** Upload PNG 67 byte (`#195`) → Stream binary (`Cache-Control: private, no-store`) → Xóa khỏi Cloudinary + DB | `201` → `200 PNG` → `200` | **`201` → `200 PNG` → `200`** | **`Pass`** | `bytes=67`, `private, no-store`, `image/png`, xóa sạch `0` ảnh mồ côi |
| E2E-09..11 | Kê đơn `#131` → Hủy đơn (`HUY`) → Hủy lần 2 (`409`) | `201` → `200` → `409` | `201` → `200` → `409` | `Pass` | Vòng đời đơn thuốc chuẩn |
| E2E-12, 14..16 | Chỉ định CLS (`CONG_THUC_MAU`) → Chốt `completed` → Chặn sửa sau chốt (`409`) → Kiểm tra thông báo tự động của `uat_bn2` | `201` → `200` → `409` → `200` | `201` → `200` → `409` → `200` | `Pass` | `uat_bn2` nhận `total=1, unread=1` thông báo tự động |

*(Còn lại duy nhất 2 mục chưa chạy trực tiếp do phụ thuộc bên ngoài: tài khoản Dual-Identity chưa có trong bộ UAT và bắn OTP Telegram thật để không spam chat cấu hình sẵn.)*

