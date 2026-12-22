# Kế hoạch & Kết quả Kiểm thử Live — Vai trò Bác sĩ (`uat_bs1` & `uat_bs2`)

> **Ngày kiểm thử:** 2026-12-23 · **Môi trường:** `http://127.0.0.1:5173` + `http://127.0.0.1:3000` + PostgreSQL dùng chung thật (`DATABASE_WRITE_ENABLED=true`).  
> **Dọn dẹp:** Không chỉnh sửa hay xóa các hồ sơ thật (`#291`, `#295`, `#296`...); các biểu mẫu nháp tổng hợp (`#58`, `#59`) đã được xóa sạch qua API/UI (`0` tồn đọng).

---

## 1. Phạm vi & Kế hoạch kiểm thử (Doctor QA Plan)

Kiểm thử phủ đủ **10 nhóm chức năng / route / controller / service** của vai trò Bác sĩ (`bac_si`, `role_id = 2`):
1. **Auth, Profile, Self-Sessions & Notifications:** `/auth/login`, `/auth/me`, `/auth/sessions`, `/profile`, `/notifications`, `/notifications/devices`.
2. **Workspace Nav, QuickSearch, Worklist & Analytics:** `/doctor/worklist`, `/workspace/counters`, `/workspace/search`, `/analytics/overview`, `/openapi.json`.
3. **Bệnh nhân, Tiếp nhận lần đầu & Tìm kiếm toàn viện:** `/patients`, `/patients/:id`, `/patients/first-contact/lookup`, `/doctor/patients/search`, `/patients/new`.
4. **Hàng đợi tự khai & Nhận ca:** `/patient-consultations/queue`, `/consultations/queue`.
5. **Hồ sơ bệnh án (`CAP`, `MAN`, `TUY_CHINH`), Phiên khám & Bàn khám EMR:** `/medical-records/*`, `/medical_records/*`, `/medical-records/:id/workspace`, `/visits/*`, `/clinical/*`, khóa trạng thái `completed`.
6. **Đơn thuốc & Cận lâm sàng (Kết quả + Chỉ định):** `/prescriptions`, `/labs`, `/lab-requests`, `/lab-results/:id`.
7. **Thang đo mạn tính, UAS7 & Sàng lọc báo động đỏ:** `/uas`, `/uas-cycles`, `/uas-assessments`, `/uas7-scores/*`, `/proms`, `/aas`, `/provocation-tests`, `/red-flag-screenings`.
8. **Biểu mẫu động (`BENH_AN` Công khai/Riêng tư, Phân loại & Câu trả lời):** `/templates/*`, `/classify-questions`, `/classifications`, `/answers`.
9. **Ảnh y tế riêng tư, Tổn thương 3 tầng & AI Proxy:** `/attachments`, `/lesions`, `/ai-analyze`.
10. **Cô lập chéo giữa 2 bác sĩ (`uat_bs1` vs `uat_bs2`) & Chặn vượt quyền Admin/Bệnh nhân.**

---

## 2. Kết quả kiểm thử Live (85 ca HTTP API + Tương tác trực tiếp trên Trình duyệt)

| Nhóm | Route / Màn hình đã chạy live | Verified Layers | Kết quả thực tế | Status |
|---|---|---|---|---|
| **Vượt quyền Admin từ Bác sĩ (`DB Over-Grant`)** | `uat_bs1` gọi `GET /admin/accounts`, `GET /branches`, và mở trực tiếp `/admin`, `/facilities` trên trình duyệt | Live API + Live UI + Live DB | **LỖI S1:** Vì vai trò `bac_si` (`#2`) trên DB thật đang có quyền `manage_users_v2`, Bác sĩ mở được **toàn bộ trang `/admin` và `/facilities`** (`200 OK`, xem danh sách nhân sự, bệnh nhân, vai trò, quyền, 17 chi nhánh) dù menu trên thanh điều hướng ẩn | `Fail (S1)` |
| **IDOR đọc tràn PHI giữa 2 Bác sĩ (`Sheet adapters`)** | `uat_bs2` gọi `GET /medical_records/291`, `GET /uas7-scores/patient/757`, `GET /lab-results/291` (hồ sơ của `uat_bs1`) | Live API + Live DB | **LỖI S1:** Cả 3 endpoint đều trả **`200 / 1000`**, lộ `patient_id=757`, `requests=1, results=1` của bệnh nhân không do `uat_bs2` phụ trách | `Fail (S1)` |
| **Cô lập chéo trên route lõi (`recordScope`)** | `uat_bs2` gọi `/medical-records/291/workspace`, `/medical-records/291`, `/patients/757`, `PATCH /workspace`, `POST /prescriptions` | Live API + Live UI + Live DB | Chặn đúng (`404/9992` và `403/1009`), 0 rò rỉ dữ liệu | `Pass` |
| **Tìm kiếm bệnh nhân toàn viện → 404** | `uat_bs1` trên `/patients` tìm `"Cao Duy"` → bấm `Xem` BN `#112` (chưa phân công) | Live Browser + Live API | **LỖI S2:** Chuyển tới `/patients/112` → **`HTTP 404 Not Found`** (`"Không tìm thấy dữ liệu yêu cầu."`); cột giới tính trong bảng tìm kiếm hiện tiếng Anh thô `"male"` | `Fail (S2)` |
| **Lọc `/medical-records` → 404** | `uat_bs2` lọc `Trạng thái: Đang khám` → bấm `Xem` hồ sơ `#291` của `uat_bs1` | Live Browser + Live API | **LỖI S2:** Bảng hiện hồ sơ của bác sĩ khác gắn link `/emr/291`, bấm vào lập tức nổ **`HTTP 404 Not Found`** | `Fail (S2)` |
| **Mất nháp EMR khi đổi phiên khám + Cờ nháp kẹt** | `uat_bs1` sửa field trên `/emr/291` (phiên `#170`) → đổi sang phiên `#171` rồi quay lại `#170` → bấm Đăng xuất ở `/templates` | Live Browser | **LỖI S2:** Đổi phiên khám **không hiện hộp thoại xác nhận**, âm thầm xóa sạch nội dung vừa sửa, nhưng vẫn để lại cờ nháp cũ trong `sessionStorage` khiến lúc sau bấm Đăng xuất bị hiện cảnh báo mất nháp giả | `Fail (S2)` |
| **Khóa hồ sơ `completed` (`#296`) & Chặn route Bệnh nhân** | `PATCH /medical-records/296/status`, `PATCH /workspace`, `POST /prescriptions`; `POST /patient-consultations`, `/uas/daily`, `/aas/daily` | Live API + Live DB | Chặn đúng hoàn toàn (`409` cho hồ sơ đã chốt; `403` cho route chỉ dành cho bệnh nhân) | `Pass` |
| **Biểu mẫu `BENH_AN` CRUD + Chặn chéo bác sĩ** | `uat_bs1` tạo nháp `BENH_AN` → thêm phần → thêm câu hỏi → Live Preview → `Xóa nháp`; `uat_bs2` thử chèn phần vào nháp của `uat_bs1` | Live API + Live UI + Live DB | CRUD chạy đủ `201/200` và dọn sạch (`0` tồn đọng); `uat_bs2` bị trigger DB chặn **`403/1009`**. UX: phần mới 0 câu hỏi báo nhầm *"đang ẩn theo điều kiện câu hỏi cha"* | `Pass (kèm UX)` |
| **Validation & AI Proxy & QuickSearch** | `GET /workspace/search?q=a`, `POST /lab-requests` (tên tự do), `POST /proms` (`uct=99`), `POST /uas-assessments` (`hss7=25`), `POST /ai-analyze` | Live API + Live DB | Chặn đúng `400/1004` cho lab/PROMs/UAS; AI proxy trả `503/9999` sạch khi chưa cấu hình; riêng `GET /workspace/search?q=a` (1 ký tự) trả `200` thay vì `400` | `Pass (1 lỗi nhẹ)` |
| **Giao diện EMR & Danh mục (đã ghi nhận trước đó)** | `/emr/291` (`MAN`), `/emr/295` (`TUY_CHINH`), `/emr/296` (`CAP`) | Live Browser | Footer cố định che nút/checkbox ở `1036×818`; Tab D lộ mã thô (`KHONG`, `NHE`, `TREN_6_TUAN`); nút `Hủy hồ sơ` màu xanh lá; `CAP` bị trắng trường `interval` trong code; form tạo BN tại quầy (`DoctorCreatePatientForm`) bị ẩn với Bác sĩ không có `accounts.write` | `Fail (S2/UX)` |

---

## 3. Tóm tắt các lỗi ưu tiên nhất của vai trò Bác sĩ
1. **[S1 — DB RBAC Over-Grant]** Gỡ quyền quản trị `manage_users_v2` khỏi vai trò `#2 · bac_si` trên DB thật (hiện bất kỳ Bác sĩ nào gõ thẳng `/admin` hoặc `/facilities` đều vào xem được toàn bộ dữ liệu quản trị).
2. **[S1 — 3 lỗ hổng IDOR Sheet adapters]** Siết `recordScope` cho `GET /medical_records/:id`, `GET /uas7-scores/patient/:id`, `GET /lab-results/:record_id` để bác sĩ không đọc tràn PHI của bác sĩ khác.
3. **[S2 — Bàn khám EMR]** Chặn mất nháp khi đổi phiên khám (hiện confirm + đồng bộ `sessionStorage`), sửa `padding-bottom` cho `.emr-stage__body` để footer không đè nút, sửa hydrate trường `interval` của `CAP`, và lọc `auto_fulfill_orders` theo đúng `visit_id`/`staff_id`.
4. **[S2 — Đường dẫn 404 từ tìm kiếm toàn viện]** Không link thẳng bệnh nhân/hồ sơ chưa phân công sang `/patients/:id` hoặc `/emr/:id` (vốn trả `404`), và sửa bản dịch giới tính `"male"` → `"Nam"`.

