# Kế hoạch & Kết quả Kiểm thử Live — Vai trò Bệnh nhân (`uat_bn1` & `uat_bn2`)

> **Ngày kiểm thử:** 2026-12-23 · **Môi trường:** `http://127.0.0.1:5173` + `http://127.0.0.1:3000` + PostgreSQL dùng chung thật.  
> **An toàn dữ liệu:** 100% chỉ đọc / kiểm tra validation & IDOR, `0` bản ghi phát sinh trên DB thật.

---

## 1. Bảng kết quả kiểm thử Live (75 ca HTTP API + Trình duyệt thật Desktop & Mobile)

| Nhóm | Route / Màn hình đã chạy live | Verified Layers | Kết quả thực tế | Status |
|---|---|---|---|---|
| **Chặn leo thang đặc quyền dọc (15 route)** | `GET /admin/*`, `/branches`, `/roles`, `/analytics/overview`, `/openapi.json`, `/doctor/worklist`, `/queue`, `/medical_records/all`, `/doctor/patients/search`, `/templates/all`; `POST /prescriptions`, `/lab-requests`; `PATCH /status`, `/workspace` | Live API + Live UI | Chặn sạch **`403 / 1009`** ở backend; truy cập `/admin`, `/emr` trên UI đẩy ngay về `/portal` | `Pass` |
| **Chặn IDOR ngang giữa `uat_bn2` và `uat_bn1` (18 phép thử)** | `uat_bn2` gọi toàn bộ route `/patients/757/*`, `/medical-records/291/*`, `/medical_records/291`, `/lab-results/291`, `/uas7-scores/*/757`, `/image-attachments/user/729`, `POST /uas/daily` trên `#291` | Live API + Live UI | Chặn sạch **`403 / 1009`** hoặc **`404 / 9992`**, **0 dữ liệu bệnh nhân bị rò rỉ** | `Pass` |
| **Thiếu `authorize()` trên AI Proxy** | `uat_bn1` gọi `POST /api/v1/ai/predict/image` | Live API | **LỖI S1:** Bệnh nhân lọt qua kiểm quyền (trả `415 Multipart form-data required` thay vì `403`) | `Fail (S1)` |
| **`/portal/uas?record=999` & `uat_bn2` mở `?record=291`** | Truy cập trực tiếp `/portal/uas?record=999` (`uat_bn1`) và `?record=291` (`uat_bn2`) | Live Browser + Live API | **LỖI S2:** UI tin mù tham số `?record=`, vẫn mở form chấm UAS & nút tạo chu kỳ cho hồ sơ không tồn tại / của người khác (ngay cả khi banner báo *"Chưa đủ điều kiện"*), đồng thời bắn **3 request `GET /aas` (`limit=20,30,100`)** gây 3 lỗi `404` trùng lặp | `Fail (S2)` |
| **Validation tự khai & Thang đo** | `POST /patient-consultations` (thiếu detail theo cặp), `POST /uas/daily` (lùi ngày, điểm `4`), `POST /aas/daily` (cờ `false` có điểm, lùi ngày), `POST /red-flag-screenings` (rỗng) | Live API + Live UI | Backend chặn chuẩn `400/1004`; **nhưng trên UI `/portal/consultations/new`**, chọn `Tiền sử gia đình = Có` không đánh dấu `required` hay dấu `*` cho ô chi tiết | `Pass (API) / Fail (UX)` |
| **`/portal/records/291` & `295` (Hồ sơ, Ảnh, Tổn thương, In A4)** | Xem hồ sơ `MAN`/`TUY_CHINH`, đơn thuốc, CLS, câu trả lời động, ảnh riêng tư, tổn thương, nút in A4 | Live Browser + Live API | Nút `"In phiếu hướng dẫn điều trị (A4)"` có sẵn; nhưng lộ nhiều **mã kỹ thuật thô** (`MAN`, `TUY_CHINH`, `CONG_THUC_MAU`, `SIEU_AM_TUYEN_GIAP`, `KHONG`, `NHE`, `TREN_6_TUAN`, `UATPARENT`, `TON_THUONG`, `XET_NGHIEM`, `DON_THUOC_CU`, `KHAC`), input file hiện tiếng Anh `"Choose Files"`, cột bảng chu kỳ hiện `"Số ngày HOP_LE"` | `Fail (UX)` |
| **`/portal/profile` & Responsive Mobile (`375×812`)** | Kiểm tra `/portal/profile` và viewport `375×812` trên `/portal` & `/portal/uas` | Live Browser | Mobile `375×812` **không tràn ngang** (`0` lỗi layout, HSS/ISS xếp 2 cột gọn); nhưng `/portal/profile` hiển thị `Khám lần đầu` dạng **UTC ISO thô** (`2026-12-21T09:34:49.437Z`) và **thiếu panel Phiên đăng nhập & Thiết bị thông báo** | `Pass (Mobile) / Fail (Profile)` |
| **`/portal` Dashboard & `/portal/screening`** | Kiểm tra dashboard `uat_bn1` và chọn cờ đỏ trên `/portal/screening` | Live Browser + Live API | Dashboard hiện rõ chu kỳ `#42`, `3/3 hồ sơ`; nhưng `next_follow_up_date` & `active_cycle` có bug logic trong SQL khi có ngày quá khứ/chu kỳ hết hạn; màu pill AAS `"chưa ghi hôm nay"` dùng màu xanh lá (trái với màu vàng của UAS); hộp cảnh báo đỏ ở `/portal/screening` thiếu hiển thị nổi bật số cấp cứu (`115`) | `Fail (S2/UX)` |

---

## 2. Tóm tắt các lỗi ưu tiên nhất của vai trò Bệnh nhân
1. **[S1 — AI AuthZ]** Thêm `authorize(...)` cho `POST /api/v1/ai/predict/image` để chặn bệnh nhân gọi trực tiếp proxy AI.
2. **[S2 — `/portal/uas?record=` & Dashboard SQL]** Xác minh quyền sở hữu/loại `MAN`/trạng thái `draft|in_progress` cho tham số `?record=` trước khi mở form chấm UAS/chu kỳ; sửa `patient-dashboard.repository.js` để `next_follow_up_date` chỉ lấy ngày `>= today` và `active_cycle` không trả chu kỳ đã hết hạn; sửa `GET /lesion-episodes/my` để bệnh nhân có hồ sơ `completed` vẫn xem lại được lịch sử tổn thương.
3. **[UX — Ngôn ngữ & Thời gian cho Bệnh nhân]** Định dạng lại `Khám lần đầu` (`dd/MM/yyyy HH:mm` giờ VN), Việt hóa toàn bộ mã thô (`KHONG`/`NHE`/`TREN_6_TUAN`/`TON_THUONG`/`HOP_LE`/tên CLS), đánh dấu `required` cho ô chi tiết khi bật cờ `Có` ở `/portal/consultations/new`, và bổ sung panel **Phiên đăng nhập & Thiết bị thông báo** trên `/portal/profile`.

