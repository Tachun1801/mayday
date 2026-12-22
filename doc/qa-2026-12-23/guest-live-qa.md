# Kế hoạch & Kết quả Kiểm thử Live — Vai trò Guest (Chưa đăng nhập)

> **Ngày kiểm thử:** 2026-12-23 · **Môi trường:** `http://127.0.0.1:5173` + `http://127.0.0.1:3000` + PostgreSQL dùng chung thật.  
> **An toàn dữ liệu:** 100% không tạo tài khoản mới, `0` bản ghi phát sinh trên DB thật.

---

## 1. Bảng kết quả kiểm thử Live (40 ca HTTP API + 15 Redirect + Desktop & Mobile UI)

| Nhóm | Phạm vi đã chạy live | Verified Layers | Kết quả thực tế | Status |
|---|---|---|---|---|
| **Chặn truy cập API chưa đăng nhập (16 route + JWT giả)** | `GET /auth/me`, `/profile`, `/admin/accounts`, `/branches`, `/patients`, `/medical-records`, `/medical_records/all`, `/classify-questions`, `/templates/all`, `/analytics/overview`, `/openapi.json`, `/workspace/search`, `/patient-portal/dashboard`, `/image-attachments/view/146`, `POST /ai/predict/image`, `/nonexistent`, JWT giả `alg:none` | Live API | Cả 17/17 đều chặn sạch **`401 / 9998`** (`User not authenticated` / `Token is invalid`), không lộ thông tin | `Pass` |
| **Chặn truy cập trang bảo vệ trên UI (15 URL)** | `/`, `/admin`, `/emr`, `/emr/291`, `/patients`, `/medical-records`, `/facilities`, `/drugs`, `/templates`, `/analytics`, `/system`, `/portal`, `/portal/uas`, `/portal/records/291`, `/does-not-exist-xyz` | Live Browser | Cả 15/15 đều đẩy thẳng về `/login`, **0 dữ liệu rò rỉ**, **0 lỗi 5xx / console error** | `Pass` |
| **Rate Limiter & Validation Đăng ký (`/auth/signup`)** | Body rỗng, SĐT sai đầu số (`0123456789`), mật khẩu 5 ký tự / toàn khoảng trắng / >72 byte UTF-8, và chạm ngưỡng 5 lần/phút/IP | Live API + Live UI | Backend chặn chuẩn `400/1002`, `400/1004` và kích hoạt rate-limit **`429 / 1009`** (`Too many registration attempts`) từ lần thứ 6 trong 1 phút | `Pass` |
| **Xác thực `/login` & `/forgot-password` (API)** | Sai mật khẩu, tài khoản không tồn tại, trường dư, mật khẩu >72 byte, refresh-token rỗng/sai, web-session không cookie, logout không token | Live API + Live UI | Chặn đúng `400`/`401`; **ghi nhận rủi ro bảo mật S3 (Account Enumeration):** `/auth/login` tách `401/9992` (không tồn tại) vs `401/9995` (sai mật khẩu) và `/auth/forgot-password` trả `404` khi tài khoản không tồn tại (cho phép dò tài khoản hợp lệ) | `Pass (kèm rủi ro S3)` |
| **UX/UI `/register`, `/login`, `/forgot-password` (Desktop + Mobile `375×812`)** | Điều hướng chéo 3 trang, `Tab`/`Enter`, kiểm tra thuộc tính HTML & layout mobile `375×812` | Live Browser | Mobile `375×812` **0 tràn ngang** trên cả 3 trang; nhưng còn các lỗi UX nhỏ trên `/register`: (1) `input[name="phone"]` thiếu `title`/`placeholder` nên hiện tooltip tiếng Anh `"Please match the requested format."`; (2) `birth_date` thiếu `max=today` (cho chọn năm `2099`); (3) dropdown `Giới tính` thiếu `"Khác"` (lệch với form tạo tại quầy); (4) ở Desktop `1036px`, nhãn 2 dòng làm 2 cột input bị lệch hàng ngang; (5) trên Mobile `375px`, placeholder ô `Tên đăng nhập` bị cắt cụt cuối câu | `Fail (UX nhẹ)` |

