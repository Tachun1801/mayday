# Kế hoạch & Kết quả Kiểm thử Live — Vai trò Điều dưỡng (`uat_dd`)

> **Ngày kiểm thử:** 2026-12-23 · **Môi trường:** `http://127.0.0.1:5173` + `http://127.0.0.1:3000` + PostgreSQL dùng chung thật.  
> **An toàn dữ liệu:** 100% chỉ đọc / kiểm tra từ chối quyền, `0` bản ghi phát sinh trên DB thật.

---

## 1. Bảng kết quả kiểm thử Live (43 ca HTTP API + Trình duyệt thật)

| Nhóm | Route / Màn hình đã chạy live | Verified Layers | Kết quả thực tế | Status |
|---|---|---|---|---|
| **Phân quyền UI 8 trang trái phép** | Truy cập trực tiếp `/admin`, `/emr`, `/facilities`, `/drugs`, `/templates`, `/analytics`, `/system`, `/portal` | Live Browser | Cả 8 trang đều bị chặn sạch bằng thông báo rõ hoặc đẩy về `/patients`, **0 dữ liệu rò rỉ**, **0 lỗi 5xx** | `Pass` |
| **Chặn ghi lâm sàng / Admin / Bệnh nhân (Backend)** | `POST /patient-consultations/232/accept`, `POST /medical_records/232/accept`, `PATCH /status`, `PATCH /workspace`, `POST /prescriptions`, `POST /lab-requests`, `POST /admin/staff`, `POST /templates`, `POST /patient-consultations`, `POST /uas/daily`, `POST /aas/daily` | Live API + Live DB | Chặn sạch **`403 / 1009`** (`Doctor role required` / `Permission denied`) | `Pass` |
| **Chặn đọc quản trị & phạm vi lõi (`recordScope`)** | `GET /admin/accounts`, `/admin/users`, `/branches`, `/roles`, `/permissions`, `/catalogs/drugs`, `/facilities/branches`, `/templates/all`; `GET /medical-records/291`, `/workspace`, `/patients/757` | Live API + Live DB | Chặn sạch **`403 / 1009`** (quản trị/danh mục) và **`404 / 9992`** (phạm vi hồ sơ/bệnh nhân lõi) | `Pass` |
| **Lỗ hổng IDOR đọc tràn PHI (Sheet adapters)** | `GET /medical_records/291`, `GET /uas7-scores/patient/757`, `GET /lab-results/291` | Live API + Live DB | **LỖI S1:** Cả 3 đều trả **`200 / 1000`**, lộ `patient_id=757`, `requests=1, results=1` của bệnh nhân thuộc bác sĩ khác | `Fail (S1)` |
| **Thiếu `authorize()` trên AI Proxy** | `POST /api/v1/ai/predict/image` | Live API | **LỖI S1:** Lọt qua kiểm quyền (trả `415 Multipart form-data required` thay vì `403`) | `Fail (S1)` |
| **Lọt quyền đọc API bác sĩ/thống kê** | `GET /analytics/overview`, `GET /doctor/worklist`, `POST /patients/first-contact/lookup` | Live API + Live DB | **LỖI S2:** Dù UI ẩn & chặn `/analytics` và `/emr`, backend vẫn cho Điều dưỡng gọi `GET /analytics/overview` (`200`), `GET /doctor/worklist` (`200`), và `POST /patients/first-contact/lookup` (`404` thay vì `403`) | `Fail (S2)` |
| **`/patients` (Mặc định & Tìm kiếm toàn viện)** | Mặc định `/patients` → Tìm `"Cao Duy"` → bấm `Xem` BN `#112` | Live Browser + Live API | **LỖI S2:** Mặc định luôn `0 bản ghi`; bảng tìm kiếm toàn viện hiện giới tính `"male"` tiếng Anh thô và bấm `Xem` BN `#112` nổ **`HTTP 404 Not Found`** (`Patient not found`) | `Fail (S2)` |
| **`/medical-records` (Tra cứu hồ sơ)** | Mặc định `/medical-records` → Lọc `Đang khám` → `Xem chi tiết 291` | Live Browser + Live API | Xem chi tiết hành chính inline hoạt động tốt (không nổ 404); nhưng mặc định luôn `0 bản ghi`, thiếu lọc `"Tất cả"`, lọc bệnh nhân chỉ nhận ID số và cột bác sĩ chỉ hiện mã số (`#754`, `600`...) | `Fail (UX)` |
| **`QuickSearchModal` & `/consultations/queue`** | Tìm `"UAT"` trong QuickSearch; xem 3 ca chờ trên `/consultations/queue` | Live Browser + Live API | Không hiện nút `"Nhận ca"` (đúng quyền); nhưng QuickSearch dính chữ (`Mề đay mạnNháp`), footer ghi nhầm Điều dưỡng có thể *"tiếp nhận bệnh nhân mới"*; hàng đợi trộn thuật ngữ `"Mề đay"` / `"Mày đay"`, badge `"Chờ bác sĩ tiếp nhận"` giống nút bấm nhưng không bấm được, thiếu thời gian chờ & SĐT | `Fail (UX)` |
| **`/notifications` & `/profile`** | Tải `/notifications` & `/profile` | Live Browser + Live API | Tải `200 OK` sạch; `/profile` thiếu hoàn toàn panel **Phiên đăng nhập của tôi** & **Thiết bị nhận thông báo** | `Fail (UI thiếu)` |

---

## 2. Tóm tắt các lỗi ưu tiên nhất của vai trò Điều dưỡng
1. **[S1 — IDOR & AI AuthZ]** Siết `recordScope` cho `GET /medical_records/:id`, `GET /uas7-scores/patient/:id`, `GET /lab-results/:record_id` và thêm `authorize(...)` cho `POST /ai/predict/image`.
2. **[S2 — Đồng bộ ranh giới Backend với UI]** Chặn `dieu_duong` ở tầng backend cho `GET /analytics/overview`, `GET /doctor/worklist`, và `POST /patients/first-contact/lookup` để khớp với ranh giới UI.
3. **[S2 — Đường dẫn chết 404 trên `/patients`]** Không gắn link `Xem` tới `/patients/:id` cho bệnh nhân chưa phân công trong bảng tìm kiếm toàn viện (hoặc mở view hành chính read-only tương tự `/medical-records`), và sửa nhãn `"male"` → `"Nam"`.
4. **[UX]** Bổ sung panel phiên & thiết bị trên `/profile`, sửa default view không còn trắng `0 bản ghi` cho Điều dưỡng ở `/patients` và `/medical-records`, sửa text dính chữ & hướng dẫn sai ở `QuickSearchModal`, thống nhất `"Mề đay"`.

