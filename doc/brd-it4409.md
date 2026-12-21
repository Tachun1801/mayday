# TÀI LIỆU YÊU CẦU NGHIỆP VỤ CHI TIẾT (BRD)
# HỆ THỐNG QUẢN LÝ KHÁM BỆNH & THEO DÕI MỀ ĐAY — DrMayDay

| Thuộc tính | Thông tin |
|---|---|
| **Tên dự án** | DrMayDay — Hệ thống Quản lý Khám chữa bệnh & Theo dõi Mề đay (Cấp / Mạn / Tùy chỉnh) |
| **Học phần** | **IT4409 — Công nghệ Web và Dịch vụ trực tuyến** (HUST — SoICT) |
| **Phân công trong đề gốc** | IT4409 phụ trách Web và Backend REST API. Slide tổng quan giao ứng dụng Mobile cho lớp IT4788. |
| **Phiên bản tài liệu** | v1.1 — Phạm vi và tiêu chí nghiệm thu BA |
| **Baseline đối chiếu** | Merge `3eb30df` trên `main` (21/12/2026), gộp `6d74d28` và `f7e3c5f`. Bằng chứng kiểm thử chi tiết ghi theo từng mốc tại mục 8.3 và [uat-checklist-it4409.md](uat-checklist-it4409.md). |
| **Cơ sở dữ liệu** | PostgreSQL dùng chung — **62 bảng / 671 cột / 6 view** ([mayday.sql](mayday.sql), tuyệt đối không thay đổi DDL) |
| **Tài liệu nguồn đối chiếu** | [11 deck gốc và Google Sheet API](context/13_SOURCES.md), [API hiện hành](current-api.md), [đối chiếu Sheet conformance](spec-conformance.md), [điểm lệch](slide-gaps.md), [quy tắc lâm sàng](clinical-policy.md), [kiểm thử](testing.md) |

---

## Mục lục

1. [Bối cảnh, Bài toán & Mục tiêu Nghiệp vụ](#1-bối-cảnh-bài-toán--mục-tiêu-nghiệp-vụ)
2. [Đối tượng sử dụng (Actors) & Ma trận Phân quyền — Phạm vi Dữ liệu](#2-đối-tượng-sử-dụng-actors--ma-trận-phân-quyền--phạm-vi-dữ-liệu)
3. [Phân định Phạm vi Dự án chi tiết (Project Scope Breakdown — 3 Rổ)](#3-phân-định-phạm-vi-dự-án-chi-tiết-project-scope-breakdown--3-rổ)
4. [Yêu cầu Nghiệp vụ Chi tiết theo Từng Phân hệ (BR-01 → BR-12)](#4-yêu-cầu-nghiệp-vụ-chi-tiết-theo-từng-phân-hệ-br-01--br-12)
5. [Luồng Nghiệp vụ Đầu – Cuối (End-to-End Business Flows)](#5-luồng-nghiệp-vụ-đầu--cuối-end-to-end-business-flows)
6. [Quy tắc Nghiệp vụ (Business Rules), Điểm lệch Slide/Sheet & Bảng Mã Lỗi](#6-quy-tắc-nghiệp-vụ-business-rules-điểm-lệch-slidesheet--bảng-mã-lỗi)
7. [Danh mục Màn hình Web (Screen / Route Inventory)](#7-danh-mục-màn-hình-web-screen--route-inventory)
8. [Yêu cầu Phi Chức năng, Ràng buộc Dữ liệu & Tiêu chí Nghiệm thu BA](#8-yêu-cầu-phi-chức-năng-ràng-buộc-dữ-liệu--tiêu-chí-nghiệm-thu-ba)

---

## 1. Bối cảnh, Bài toán & Mục tiêu Nghiệp vụ

### 1.1. Bối cảnh và bài toán nghiệp vụ
Bệnh mề đay (đặc biệt là mề đay mạn tính — CSU/CIndU) đòi hỏi quá trình khám chuyên sâu, lưu vết lịch sử nhiều lần khám, theo dõi tổn thương da theo diễn biến thực tế và chấm điểm hoạt động bệnh hằng ngày (như thang điểm `UAS7`, `AAS`, `PROMs`). Trong thực tế khám bệnh truyền thống, hồ sơ giấy hoặc bảng biểu cố định gặp ba vấn đề lớn:
1. **Khó chuẩn hóa và mở rộng phiếu khám:** Mỗi chuyên khoa/loại bệnh án cần bộ câu hỏi khác nhau kèm câu hỏi rẽ nhánh theo câu trả lời trước đó.
2. **Đứt gãy dữ liệu theo dõi tại nhà:** Bệnh nhân khó ghi nhận liên tục điểm `UAS7` hằng ngày và hình ảnh tổn thương da qua các mốc khởi phát → đỉnh điểm → hồi phục để bác sĩ đối chiếu khi tái khám.
3. **Thiếu quản trị tập trung đa chi nhánh & phân quyền chặt:** Cần quản lý cây tổ chức Chi nhánh → Khoa → Phòng, phân quyền RBAC động, bảo vệ quyền riêng tư ảnh y tế và hồ sơ bệnh án.

**DrMayDay** được xây dựng nhằm giải quyết trọn vẹn bài toán trên với kiến trúc Modular Monolith (`Frontend React 19 / Vite` → `REST API Express 5 / Node.js /api/v1` → `PostgreSQL` dùng chung).

### 1.2. Định vị đúng phạm vi môn học IT4409 (phân biệt với IT4788)
Bộ slide đề bài gốc `SLIDE1_DrMayDay.pptx` được biên soạn dùng chung cho nhiều nhóm/lớp cùng tham gia hệ sinh thái DrMayDay. Căn cứ trực tiếp nội dung trong `SLIDE1_DrMayDay.pptx`:
- **Deck tổng quan, trang 4–5** giao ứng dụng đa nền tảng cho IT4788 và mô tả Web lâm sàng dành cho bác sĩ. Các trang 13–15 mô tả thêm chức năng của nhân viên y tế và Web Admin.
- **Deck tổng quan, trang 21** giao phần giao diện Mobile cho IT4788.
- **Deck tổng quan, trang 7 và 16–18** mô tả phần tùy chọn AI/thông báo và việc tích hợp với dịch vụ AI do bên khác làm.

Phạm vi bắt buộc của **IT4409** trong đề DrMayDay là **Web cho Bác sĩ/Nhân viên y tế và Admin, cùng Backend REST API** phục vụ các nghiệp vụ liên quan. API dành cho bệnh nhân, như tự khai hoặc ghi UAS7, vẫn có thể thuộc phạm vi backend. Giao diện Cổng Bệnh nhân trên Web là phần mở rộng, giúp trình diễn cả quy trình Bệnh nhân → Bác sĩ → Bệnh nhân trong trình duyệt. Những phần làm thêm khác gồm lưu nháp nhiều nhóm dữ liệu trên EMR, AAS/PROMs/CIndU, thống kê và in A4. Số lượng bảng/cột mô tả schema, còn mức độ đáp ứng nghiệp vụ được đối chiếu theo từng yêu cầu và ca UAT ở mục 3.5. Xem [deck tổng quan](https://docs.google.com/presentation/d/1jAUK9K4I_qS_yjnRTGYFkMGlz0ny6QK_/edit) và [chương trình đào tạo SoICT](https://soict.hust.edu.vn/wp-content/uploads/Bachelor-Computer-Science-program.pdf#page=50).

### 1.3. Nguyên tắc triển khai Database-First (Chủ dự án đã chốt)
- Toàn hệ thống dùng chung **một cơ sở dữ liệu PostgreSQL có sẵn** gồm **62 bảng / 671 cột / 6 view** ([project-schema-map.md](project-schema-map.md)).
- **Tuyệt đối cấm thay đổi cấu trúc (schema/DDL):** Không chạy `CREATE`/`ALTER`/`DROP`, không tạo migration, không seed đè dữ liệu hiện có, không tạo bảng thay thế cho các cột không tồn tại trong DB chung.
- Thiết kế CSDL minh họa trên `SLIDE1` (29 bảng tiếng Anh) chỉ mang tính mô tả ý tưởng ban đầu; mọi ánh xạ dữ liệu thực tế tuân theo `doc/mayday.sql` (62 bảng tiếng Việt).

---

## 2. Đối tượng sử dụng (Actors) & Ma trận Phân quyền — Phạm vi Dữ liệu

### 2.1. Các nhóm người dùng (Actors)

| Actor | Vai trò trong DB (`vaitro`) | Khu vực giao diện chính | Phạm vi nghiệp vụ |
|---|---|---|---|
| **Quản trị viên (Admin)** | `1` (`Quản trị viên`) | `/admin`, `/facilities`, `/drugs`, `/templates`, `/analytics`, `/medical-records`, `/system` | Quản lý tài khoản nhân viên cùng chi nhánh & tài khoản bệnh nhân, CRUD vai trò/quyền, phân công khoa/phòng, cấu hình TTL phiên, thu hồi phiên, CRUD chi nhánh/khoa/phòng, danh mục thuốc, biểu mẫu động, xem thống kê & OpenAPI Explorer. |
| **Bác sĩ (Doctor)** | `2` (`Bác sĩ`) | `/emr`, `/emr/:id`, `/patients`, `/consultations/queue`, `/medical-records`, `/templates`, `/analytics` | Nhận ca từ hàng đợi, tiếp nhận mới/tái khám, khám trên Bàn khám EMR (`CAP`/`MAN`/`TUY_CHINH`), chốt phân loại bệnh án, chỉ định & ghi kết quả CLS, kê/hủy đơn thuốc, ghi PROMs/CIndU/đánh giá UAS7, tạo & chia sẻ mẫu bệnh án (`RIENG_TU`/`CONG_KHAI`), đóng/hủy hồ sơ, xem ảnh & bấm AI 1-chạm. |
| **Điều dưỡng / Hỗ trợ lâm sàng (Nurse)** | `3` (`Điều dưỡng`) | `/patients`, `/consultations/queue`, `/medical-records`, `/notifications`, `/profile` | Hỗ trợ tra cứu bệnh nhân, theo dõi hàng đợi chờ khám, tra cứu hồ sơ bệnh án theo quyền được cấp. |
| **Bệnh nhân (Patient)** | `4` (`Bệnh nhân`) | `/register`, `/portal/*` *(Mở rộng vượt đề IT4409)* | Tự đăng ký/đăng nhập, cập nhật hồ sơ & avatar, sàng lọc báo động đỏ, tự khai báo bệnh án & tải ảnh trước khi bác sĩ nhận, theo dõi đơn thuốc (in A4) & kết quả CLS, ghi nhật ký/chu kỳ UAS7, ghi nhật ký AAS, ghi đợt/vị trí/ảnh tổn thương da 3 mốc, xem thông báo và thu hồi phiên cá nhân. Đăng ký/quản lý thiết bị qua API. |
| **Tài khoản kép (Dual Identity)** | Có cả `staff_id` và `patient_id` | Mặc định vào khu vực nhân viên, có nút chuyển sang `/portal` | Tách biệt nghiêm ngặt quyền sở hữu bệnh nhân và quyền nhân viên: không được dùng quyền sở hữu bệnh nhân để tự gán ca bác sĩ cho chính mình. |

### 2.2. Nguyên tắc Phân quyền (RBAC) và Phạm vi Dữ liệu (Resource Scope)
Hệ thống kết hợp **2 lớp kiểm soát độc lập** tại Backend (UI ẩn/hiện menu theo `user_info.allowed_actions` chỉ để cải thiện UX, **không** thay thế kiểm tra của Backend):
1. **Lớp Capability (`vaitro` → `vaitroquyenhan` → `quyenhan` → `DEFAULT_ACTION_PERMISSIONS`):**
   - `manage_users_v2` → `accounts.read`, `accounts.write`, `permissions.read`, `permissions.write`, `facilities.write`.
   - `manage_clinical` → `facilities.read`, `catalogs.read`, `catalogs.write`.
   - `manage_medical_records` → `patients.read/write`, `records.read/write`, `uas.read/write`, `prescriptions.read`, `labs.read`, `media.read/write`, `lesions.write`.
   - `THU_HOI_PHIEN_DANG_NHAP` → `sessions.revoke` (xem & thu hồi phiên đăng nhập của tài khoản khác).
   - Quyền được tải lại (**principal reload**) trên **mỗi request**; mọi thay đổi quyền hoặc khóa tài khoản có hiệu lực tức thì.
2. **Lớp Resource Scope (Phạm vi dữ liệu):**
   - **Bệnh nhân:** Chỉ đọc/ghi dữ liệu thuộc đúng `patient_id` của mình; truy cập hồ sơ/ảnh/UAS của bệnh nhân khác bị chặn (`403/1009` ở adapter Sheet hoặc `404/9992` để che sự tồn tại ở route chuẩn).
   - **Bác sĩ:** Ghi lâm sàng, kê đơn, nhập CLS, đóng hồ sơ, xem/tải ảnh hồ sơ chỉ hợp lệ khi là **bác sĩ đã được phân công** (`phienkham.ma_bac_si`). Các thao tác ghi chỉ hợp lệ trên hồ sơ `draft`/`in_progress`. Riêng route tra cứu toàn viện theo Slide 5 (`GET /medical_records/all`, `GET /doctor/patients/search`, `GET /uas7-scores/patient/:id`) cho phép nhân viên có quyền đọc theo phạm vi đã ghi ở mục 6.4.
   - **Quản trị viên (Admin):** Quản lý nhân sự trong **cùng chi nhánh** (không chuyển chi nhánh), quản lý được tài khoản bệnh nhân (do bệnh nhân không gắn chi nhánh). **Không tự cấp quyền vượt quá quyền mình đang có (subset guard)**, không tự đổi vai trò/khóa/xóa chính mình, không sửa quyền của chính vai trò mình đang dùng hoặc vai trò đang gắn cho nhân viên chi nhánh khác. **Admin không mặc nhiên có quyền đọc toàn bộ bệnh án lâm sàng** nếu không có capability/scope phù hợp.

---

## 3. Phân định Phạm vi Dự án chi tiết (Project Scope Breakdown — 3 Rổ)

### 3.1. Ma trận tổng quan 3 tầng Scope và hướng dẫn mức độ kiểm thử cho BA

| Tầng Scope | Ký hiệu | Ý nghĩa đối với môn IT4409 | Mức độ BA cần kiểm thử |
|---|---|---|---|
| **Rổ 1: Core IT4409** | `CORE (P0)` | Web Admin, Web Bác sĩ/NVYT và nghiệp vụ REST API cốt lõi ở mục 3.2. | Tất cả ca P0 phải PASS, gồm cả ca từ chối thuộc P0. |
| **Rổ 2: Extended / Bonus** | `BONUS (P1)` | Các tính năng nhóm **chủ động làm thêm vượt đề IT4409** (Web Cổng Bệnh nhân `/portal`, EMR chuyên sâu 62 bảng, `/analytics`, OTP Telegram, `/system`...). | **Smoke Test & E2E** (kiểm chứng hoạt động tốt để chạy luồng khép kín & ghi nhận điểm cộng; không so cứng với thiết kế 29 bảng cũ của Slide 1). |
| **Ngoài phạm vi và điểm lệch** | `OUT-OF-SCOPE` / `GAP` | Mobile, AI Engine và push FCM thực có phạm vi riêng. Các yêu cầu gốc bị giới hạn bởi schema hoặc có hành vi khác được ghi ở mục 6.4. | BA ghi nhận từng điểm lệch và kết quả đối chiếu. Nếu còn điểm ảnh hưởng P0 chưa được xác nhận thì biên bản ở trạng thái chờ. |

---

### 3.2. Rổ 1 — IN-SCOPE: CORE IT4409 (Yêu cầu gốc theo Slide 1–11)

Đây là tập chức năng bắt buộc phải đáp ứng theo `SLIDE1_DrMayDay.pptx` (Slide 4, 5, 6, 7, 13, 14, 15) và Google Sheet `api`:

1. **Xác thực & Hồ sơ người dùng (Slide 2):**
   - Đăng ký tài khoản bệnh nhân (`POST /auth/signup`), đăng nhập bằng SĐT/username + mật khẩu (`POST /auth/login`), đăng xuất thu hồi phiên (`POST /auth/logout`), đổi mật khẩu (`POST/PUT /auth/change-password`).
   - Xem & cập nhật hồ sơ cá nhân (`/auth/me`, `GET/PUT /profile`).
   - Admin tạo tài khoản nhân viên mới (`POST /admin/staff`, `POST /auth/admin/create-staff`).
2. **Quản trị Người dùng, Vai trò & Phân quyền RBAC — Web Admin (Slide 3, Slide 15):**
   - CRUD người dùng (`GET/POST/PUT/DELETE /admin/users`, `GET /admin/accounts`, `PATCH /admin/accounts/:id`), phân công nhân viên vào Khoa/Phòng (`PUT /admin/users/:id/assign`).
   - Quản lý vai trò (`GET/POST /roles`, `GET/POST /admin/roles`), quản lý quyền (`GET/POST/PUT/DELETE /permissions`), gán/gỡ quyền cho vai trò (`POST/GET/DELETE /role_permissions`, `PUT /admin/roles/:id/permissions`).
   - Bảo vệ quyền lõi của hệ thống RBAC không bị đổi tên/xóa làm sập phân quyền.
3. **Quản trị Cơ sở hạ tầng — Web Admin (Slide 4, Slide 14):**
   - CRUD cây tổ chức 3 cấp **Chi nhánh → Khoa/Phòng ban → Phòng khám** (`/branches`, `/departments`, `/rooms` và `/facilities/*`), lọc khoa theo chi nhánh, lọc phòng theo chi nhánh/khoa, chặn xóa khi còn dữ liệu ràng buộc (`RESTRICT`).
4. **Bộ tạo mẫu phiếu khám động — Web Admin & Bác sĩ (Slide 11, Slide 14):**
   - Mô hình 4 tầng **Template (`maubieu`) → Section (`phanmau`) → Question (`cauhoi`) → Option (`luachon`)**.
   - Đủ 11 API Slide 11 + công bố/ngừng dùng/lưu trữ (`publish`), hỗ trợ nhiều kiểu câu hỏi (Text, Number, Date, Radio, Checkbox, Image Upload...) và **logic hiển thị rẽ nhánh điều kiện (`dieu_kien_hien_thi`)** kèm chế độ xem trước trực tiếp (Live Preview).
5. **Quản lý Bệnh nhân & Hồ sơ Bệnh án — Web Bác sĩ (Slide 5, Slide 13):**
   - Tìm kiếm bệnh nhân theo từ khóa/giới tính/năm sinh, tạo bệnh nhân mới tại quầy, xem lịch sử khám.
   - Phân loại bệnh án (`GET /medical_records/classify-questions`, `POST /medical_records/classify`, bác sĩ chốt phân loại `confirm-classification`).
   - Xem hàng đợi, tiếp nhận hồ sơ, mở phiên khám/tái khám, xem và nhập câu trả lời, ghi chỉ dẫn y tế, hoàn tất hoặc hủy hồ sơ. `medrec14` thực hiện hủy mềm qua route DELETE.
6. **Chỉ định Xét nghiệm (CLS) & Kê đơn thuốc — Web Bác sĩ (Slide 7, Slide 13):**
   - Lập phiếu chỉ định xét nghiệm nhiều hạng mục theo danh mục CLS (`POST /lab-requests`, `GET /lab-results/:record_id`), hủy phiếu/mục chỉ định, nhập & xem kết quả CLS (`ketquacanlamsang*`).
   - Kê đơn thuốc chi tiết (`POST /prescriptions`, `POST /medical-records/:id/visits/:visitId/prescriptions`), xem lịch sử đơn thuốc, quản lý danh mục thuốc.
7. **Điểm UAS7, Ảnh Y tế & Theo dõi Tổn thương da — Backend API & Web Bác sĩ xem/đánh giá (Slide 6, 8, 9):**
   - API kiểm tra điều kiện chấm UAS7, ghi điểm hằng ngày (chống trùng 1 ngày/bệnh nhân), xem lịch sử & tổng điểm 7 ngày + nhãn mức độ nặng (`severity_label`).
   - Upload ảnh đơn (`img01`) và batch tối đa 10 ảnh (`upload-multiple`), xem ảnh binary có xác thực riêng tư (`view/:id`), liệt kê & xóa ảnh (`img03`, `img05`).
   - Quản lý tổn thương da 3 cấp: **Đợt tổn thương (`lesion-episodes`) → Vị trí cơ thể (`lesion-locations`) → Ảnh theo mốc tiến triển `start`/`peak`/`normal` (`lesion-photos`)** kèm điểm lâm sàng (ngứa, đau, rát, số sẩn).
**Thông báo trong ứng dụng và API đăng ký token thiết bị** được đưa vào UAT ở mức P1. Deck 10 mô tả API này, còn phần AI và push trong deck tổng quan được đánh dấu tùy chọn. Khi có xác nhận riêng của giảng viên về phạm vi bắt buộc, cập nhật đồng thời BRD và điều kiện ký duyệt UAT.

---

### 3.3. Rổ 2 — IN-SCOPE: EXTENDED / BONUS (Phần làm vượt yêu cầu đề IT4409)

Các hạng mục dưới đây mở rộng phần Web hoặc bổ sung cách triển khai cho nghiệp vụ gốc. Ma trận ở mục 3.5 chỉ ra các ca dùng để kiểm chứng. Bằng chứng kỹ thuật và kết quả UAT được ghi riêng.

| # | Hạng mục vượt đề | Vì sao là vượt đề IT4409? | Giá trị thực tế cho hệ thống & bảo vệ đồ án |
|---|---|---|---|
| **EX-01** | **Web Cổng Bệnh nhân (`/register`, `/portal/*`)** | Trang 5 của deck tổng quan giao giao diện bệnh nhân cho **Mobile IT4788**. | Cho phép BA và giảng viên chạy trọn luồng **Bệnh nhân → Bác sĩ → Bệnh nhân** trực tiếp trên trình duyệt mà không cần chờ app Mobile IT4788. Gồm: Tổng quan hôm nay, Tự khai báo + ảnh, Sàng lọc báo động đỏ, Thẻ chấm UAS7 trực quan `0..3`, Nhật ký AAS, Theo dõi tổn thương da 3 mốc, Xem hồ sơ/CLS/Đơn thuốc & **In phiếu hướng dẫn điều trị A4**, Thông báo trong ứng dụng, Hồ sơ & tự thu hồi phiên. |
| **EX-02** | **Bàn khám Bác sĩ EMR hai cột (`/emr`, `/emr/:id`)** | Trang 13 của deck tổng quan nêu luồng khám, xem hồ sơ và điều trị. | EMR bổ sung thông tin cảnh báo ở đầu hồ sơ, các bước ghi nhận bệnh án `MAN`, lưu nháp nhiều nhóm dữ liệu trong cùng giao dịch, cảnh báo nháp khi đăng xuất và bản in A4. |
| **EX-03** | **Các thang đo & công cụ mạn tính chuyên sâu (`AAS`, `PROMs`, `CIndU`, `Sàng lọc báo động đỏ`, `Đánh giá UAS7 bác sĩ`)** | Không có trong 29 bảng của `SLIDE1`, chỉ xuất hiện trong DB 62 bảng dùng chung. | Đầy đủ nghiệp vụ da liễu mạn tính: Sàng lọc 4 dấu hiệu phản vệ (`sanglocbaodongdo`), nhật ký phù mạch `AAS` + `diem_aas7`, nhập/đọc `PROMs` (`UCT`, `AECT`, `DLQI`, `CU-Q2oL`), **Nghiệm pháp kích thích `CIndU` kèm đồng hồ đếm ngược `thoi_gian_chuan`**, bác sĩ lưu đánh giá UAS7 chính thức (`danhgiamucdohoatdongbenh`), **biểu đồ xu hướng kép `UAS7 (0–42)` vs `UCT (0–16)`** + `ΔUAS7`/`ΔUCT` + nút nhắc nhật ký 1-chạm. |
| **EX-04** | **Nâng cấp Đơn thuốc, CLS & Media trên EMR** | Vượt xa Slide 7 & Slide 8 gốc. | Đơn thuốc gắn **bậc thang điều trị EAACI** + **chỉ dẫn ngừng thuốc trước tái khám** + **hủy đơn `DANG_DIEU_TRI → HUY`**; CLS có **tự động gạch nợ phiếu chỉ định khi nhập kết quả (`auto_fulfill_orders`)** & huy hiệu đang chờ/khẩn; Media có **chấm điểm độ mờ ảnh client-side (`X-File-Blur-Score` → `diem_do_mo`)**, **Gallery đối chiếu ảnh song song** và **nút phân tích AI 1-chạm (`ai-analyze`)**. |
| **EX-05** | **Mẫu bệnh án Bác sĩ Chia sẻ Công khai / Riêng tư & Sao chép** | Slide 11 chỉ mô tả CRUD biểu mẫu chung. | Hỗ trợ mẫu `BENH_AN` gắn ngữ cảnh bảo mật DB (`mayday.ma_nguoi`), đặt phạm vi `RIENG_TU` / `CONG_KHAI` (`PATCH /templates/:id/visibility`) và sao chép mẫu công khai (`POST /templates/:id/copy`), gắn trực tiếp vào hồ sơ `TUY_CHINH`. |
| **EX-06** | **Bảng Thống kê Dịch tễ & Vận hành (`/analytics`)** | Không có trong đề bài Slide 1–11. | Dashboard thuần SVG đọc `READ ONLY` từ 4 view DB (`v_hosobenhan_hieu_luc`, `v_doi_chieu_phan_loai`, `v_chidinhcanlamsang_tong_quan`, `v_chukytheodoiuas7`), không lộ PII bệnh nhân. |
| **EX-07** | **Quên mật khẩu OTP qua Telegram Bot** | DB không có cột `email` và môi trường học phần không có cổng SMS trả phí. | Xây dựng hoàn chỉnh luồng 3 bước (`forgot-password` → `verify-otp` → `reset-password`) trên bảng `makhoiphuc` gửi OTP 6 số thật qua Telegram Bot (`@drmayday_otp_2026_bot`), có hạn 5 phút, tối đa 5 lần sai, chống spam 60 giây. |
| **EX-08** | **Bảo mật Phiên nâng cao, Profile v2 + Avatar & Tự động phát Thông báo** | Slide 2 chỉ nêu login/logout cơ bản; Slide 10 chỉ nêu API thông báo rời. | Refresh token xoay vòng (`phiendangnhap`/`refreshtoken`), **tự xem & thu hồi phiên từ xa** (`/auth/sessions`), **Admin xem/thu hồi phiên** & **cấu hình TTL phiên theo vai trò**, Profile v2 + Avatar riêng tư (`nguoi.duong_dan_anh_dai_dien`), **tự động bắn thông báo nội bộ (`notifications.publisher.js`)** khi nhận ca/chốt/hủy hồ sơ, kê đơn, chỉ định hoặc trả kết quả CLS, kèm deep-link theo vai trò. |
| **EX-09** | **Live OpenAPI Explorer (`/system`) & Tìm kiếm nhanh `Ctrl+K`** | Không có trong đề bài Slide 1–11. | Admin kiểm tra tình trạng hệ thống và duyệt trực tiếp **169 API paths** ([openapi.json](openapi.json)) ngay trên Web; nhân viên tìm nhanh bệnh nhân/hồ sơ bằng phím tắt `Ctrl+K` với bộ đếm badge trực tiếp. |

---

### 3.4. Ngoài phạm vi IT4409 và giới hạn triển khai

| Hạng mục | Lý do ngoài phạm vi | Hành vi mong đợi của hệ thống |
|---|---|---|
| **Ứng dụng Mobile (Android/iOS/Flutter)** | Thuộc phạm vi lớp **IT4788** (`SLIDE1`, trang 4, 5 và 21). | Backend có API nghiệp vụ tại `/api/v1`. Tương thích với ứng dụng Mobile thật chưa được xác minh trong bộ UAT này. |
| **Xây dựng / huấn luyện mô hình AI Predict** | `SLIDE1` Slide 7, 16, 18 nêu rõ **bên khác làm** (tùy chọn). | Có sẵn cổng proxy `POST /api/v1/ai/predict/image` và nút 1-chạm trên EMR; khi chưa cấu hình `AI_PREDICT_URL` trả `503` (mã `9999`) an toàn. |
| **Bắn Push Notification thật qua Firebase (FCM)** | Push thuộc phần tùy chọn của deck tổng quan. | Có lưu thông báo nội bộ và đăng ký thiết bị. Gửi qua FCM tới điện thoại chưa có bằng chứng nghiệm thu. |
| **Tích hợp cần hạ tầng thật** | Cloudinary, Telegram OTP, AI upstream và môi trường HTTPS phụ thuộc cấu hình bàn giao. | BA ghi `BLOCKED` cho ca phụ thuộc dịch vụ chưa có. Hành vi khi thiếu cấu hình AI có thể kiểm riêng. |
| **Vòng đời mở rộng chưa có policy/schema** | Đổi loại bệnh án `CAP ↔ MAN` sau khi tạo, mở lại hồ sơ `completed`, chuyển chi nhánh cho nhân viên, đổi lịch sử điểm UAS7/nhập bù ngày cũ, bảng `audit_logs`/`idempotency_keys` bền vững, phiên bản hóa đơn thuốc. | Chặn đúng quy tắc (`409`/`403`/`400`), không tự suy diễn. |
| **Phê duyệt y khoa & Cách ly nhóm mức SQL trên DB chung** | Hệ thống không tự chẩn đoán hay ra quyết định điều trị; nhiều nhóm dùng chung DB ngoài tầng ứng dụng. | Chỉ hỗ trợ ghi nhận & tổng hợp dữ liệu theo đúng công thức được duyệt; không tự gán nhãn chẩn đoán trái phép. |

---

### 3.5. Đối chiếu đề gốc, yêu cầu và ca UAT

Mã ca dưới đây trỏ đến [UAT Checklist](uat-checklist-it4409.md). Nhãn P0/P1 xác định điều kiện nghiệm thu của bộ bàn giao IT4409. Cột cuối ghi điểm cần lưu ý khi kiểm chứng, còn kết quả chạy thực tế do BA điền.

| Nguồn | Phạm vi bàn giao | Yêu cầu | Ca UAT đại diện | Điểm cần đối chiếu |
|---|---|---|---|---|
| Deck 1–2 | P0 · Tài khoản, phiên, hồ sơ và HTTP API | BR-01 | AUTH-01–07 | Telegram OTP, ảnh đại diện và quản lý phiên từ xa là P1 (AUTH-08–10). |
| Deck 1, 3–4 | P0 · RBAC, tổ chức và danh mục | BR-02, BR-03 | ADM-01–08, FAC-01–07, SYS-06 | Cây vai trò và endpoint mapping theo DB nguồn có điểm lệch tại mục 6.4. |
| Deck 1, 5 | P0 · Tiếp nhận, phân loại, khám và lịch sử | BR-05, BR-06 | QUE-01–05, EMR-01–02, EMR-04–07, EMR-09–11, EMR-12 | Giữ rõ route chuẩn và route adapter, cùng phạm vi đọc theo mục 6.4. UI tự khai và EMR nâng cao là P1. |
| Deck 6 | P0 · UAS ngày và tổng hợp tuần | BR-09 | UAS-01, UAS-03–05 | Nhãn HSS/ISS theo DDL. Quản lý chu kỳ và các thang đo nâng cao là P1 (UAS-02, UAS-06–10). |
| Deck 7 | P0 · Kê đơn, chỉ định và kết quả CLS | BR-07, BR-08 | CLX-01–05, CLX-08 | Tự động cập nhật mục chỉ định khi nhập kết quả và in A4 là P1 (CLX-07, CLX-09). |
| Deck 8–9 | P0 · Tệp ảnh riêng tư và theo dõi tổn thương | BR-11 | MED-01–07 | Ảnh theo câu trả lời `ansimg*` thiếu liên kết lưu trữ. AI và đối chiếu ảnh là P1 (MED-08–09). |
| Deck 1, 10 | P1 · Hộp thông báo nội bộ và API thiết bị | BR-12 | SYS-01–02, SYS-09 | Push FCM tới thiết bị thật nằm ngoài đợt UAT. |
| Deck 1, 11 | P0 · Biểu mẫu động, cây câu hỏi và lưu câu trả lời | BR-04, BR-06 | FRM-01–04, FRM-06–07, EMR-05 | Chia sẻ và sao chép mẫu là P1 (FRM-05). |
| Mở rộng Web | P1 · Portal, EMR nâng cao, thống kê, tài liệu API | BR-05, BR-06, BR-10, BR-12 | PT-01–06, EMR-03, EMR-08, SYS-03–04, SYS-08 | Bảo vệ dữ liệu khi backend phục vụ cả hai khu vực vẫn là P0 (SYS-05, SYS-07). |

## 4. Yêu cầu Nghiệp vụ Chi tiết theo Từng Phân hệ (BR-01 → BR-12)

### BR-01: Xác thực, Phiên đăng nhập, Quên mật khẩu OTP & Hồ sơ cá nhân
- **Phân loại Scope:** `CORE (P0)` cho Signup/Login/Logout/Change-password/Profile; `BONUS (P1)` cho Refresh xoay vòng, Tự thu hồi phiên từ xa, OTP Telegram, Profile v2 & Avatar riêng tư.
- **Nguồn:** Slide 2 (`auth`, `profile`), DB `nguoi`, `taikhoan`, `benhnhan`, `nhanvien`, `phiendangnhap`, `refreshtoken`, `makhoiphuc`.
- **Màn hình Web:** `/login`, `/register`, `/forgot-password`, `/profile`, `/portal/profile`.
- **Yêu cầu nghiệp vụ chi tiết:**
  1. **Đăng ký bệnh nhân (`/register`, `POST /auth/signup`):** Nhập họ tên, SĐT di động VN hợp lệ (`03/05/07/08/09` + 8 số), mật khẩu (`6..72` UTF-8 bytes, không ký tự NUL, không toàn khoảng trắng), tùy chọn username (mặc định = SĐT), ngày sinh (không sau hôm nay), giới tính. Tạo nguyên tử `nguoi → benhnhan → taikhoan` với vai trò bệnh nhân cấu hình sẵn (`PATIENT_SIGNUP_ROLE_ID`), không tự đăng nhập. Giới hạn tốc độ 5 lượt/phút/IP.
  2. **Đăng nhập & Phiên (`/login`, `POST /auth/login`, `POST /auth/refresh-token`, `GET /auth/web-session`, `POST /auth/logout`):** Đăng nhập bằng username hoặc SĐT + mật khẩu (giới hạn 10 lượt/phút/IP). Tạo phiên `phiendangnhap` + `refreshtoken`, cấp JWT Access Token (15 phút, chứa `sid`, giữ trong memory trình duyệt — không lưu `localStorage`); với phiên Web (`X-Mayday-Web-Session: 1`), `refresh_token` được giữ trong cookie `HttpOnly; SameSite=Strict` để khôi phục access token còn hạn qua `GET /auth/web-session` và xoay vòng an toàn qua `POST /auth/refresh-token` mà không lộ `refresh_token` ra JavaScript. Dùng lại token đã xoay vòng/thu hồi sẽ vô hiệu phiên; Logout thu hồi phiên ngay trên server và xóa cookie phiên.
  3. **Quản lý phiên cá nhân (`GET /auth/sessions`, `DELETE /auth/sessions/:sessionId`):** Người dùng tự xem các phiên đang hoạt động và thu hồi phiên nghi ngờ từ xa (`MAT_THIET_BI`).
  4. **Đổi mật khẩu (`POST/PUT /auth/change-password`):** Kiểm tra mật khẩu cũ, yêu cầu mật khẩu mới `6..72` byte; sau khi đổi sẽ vô hiệu các phiên cũ, yêu cầu đăng nhập lại.
  5. **Quên mật khẩu OTP Telegram (`/forgot-password`):** 3 bước `forgot-password` → `verify-otp` → `reset-password`. Gửi OTP 6 số qua Telegram Bot (`@drmayday_otp_2026_bot`), hiệu lực **5 phút**, tối đa **5 lần nhập sai**, chờ **60 giây** giữa các lần gửi lại; đặt lại mật khẩu thành công sẽ thu hồi toàn bộ phiên cũ.
  6. **Hồ sơ cá nhân & Avatar (`/profile`, `/portal/profile`, `GET/PUT /profile`, `GET/PUT/POST/DELETE /profile/avatar`):** Hiển thị Profile v2 (`user_type`, `role_name`, `is_active`, `has_avatar`, `patient_info` / `staff_info`). Bệnh nhân sửa được địa chỉ 3 cấp, nghề nghiệp (5 giá trị chuẩn DB), dân tộc, số/hạn BHYT, người thân. Nhân viên không được gửi trường riêng của bệnh nhân (`403`). Hỗ trợ tải/xem/xóa ảnh đại diện lưu riêng tư trên Cloudinary.

### BR-02: Quản trị Người dùng & Phân quyền RBAC
- **Phân loại Scope:** `CORE (P0)` cho CRUD User/Staff/Role/Permission/Assign; `BONUS (P1)` cho Quản lý thu hồi phiên bởi Admin & Chính sách TTL phiên theo vai trò.
- **Nguồn:** Slide 3, Slide 15, DB `vaitro`, `quyenhan`, `vaitroquyenhan`, `taikhoan`, `nhanvien`, `phiendangnhap`.
- **Màn hình Web:** `/admin`.
- **Yêu cầu nghiệp vụ chi tiết:**
  1. **Quản lý tài khoản (`/admin/users`, `/admin/accounts`, `/admin/staff`):** Admin xem danh sách nhân viên **cùng chi nhánh** và toàn bộ tài khoản bệnh nhân; lọc theo vai trò/phân trang; tạo nhân viên mới (gán chi nhánh của Admin, tùy chọn khoa/phòng cùng chi nhánh) hoặc tạo tài khoản bệnh nhân; sửa họ tên/giới tính/vai trò/trạng thái `is_active`; phân công khoa/phòng (`PUT /admin/users/:id/assign`); xóa tài khoản khi chưa có dữ liệu ràng buộc (`409` nếu đã có hồ sơ/phiên khám/phiên đăng nhập).
  2. **Quản lý Vai trò & Quyền (`/roles`, `/permissions`, `/role_permissions`, `/admin/roles/:id/permissions`):** Tạo vai trò mới, CRUD danh mục quyền, cấp/gỡ quyền cho vai trò (thêm từng quyền hoặc thay thế nguyên tử).
  3. **Chống leo thang đặc quyền & tự khóa (Guard bắt buộc):**
     - Không cho phép cấp vai trò/quyền vượt quá tập quyền mà Admin hiện đang nắm (**subset rule**).
     - Không cho phép tự đổi vai trò, tự khóa (`is_active=false`), tự xóa tài khoản mình, hoặc sửa quyền của chính vai trò mình đang mang.
     - Không cho phép sửa tập quyền của vai trò đang gán cho nhân viên thuộc chi nhánh khác.
     - Khóa an toàn: Cấm đổi tên hoặc xóa các quyền lõi mà RBAC đang ánh xạ (`manage_users_v2`, `manage_clinical`, `manage_medical_records`).
  4. **Quản lý phiên & Chính sách TTL *(Bonus)*:** Admin có quyền `sessions.revoke` (`THU_HOI_PHIEN_DANG_NHAP`) xem & thu hồi 1 hoặc tất cả phiên của tài khoản trong phạm vi (`GET/DELETE /admin/users/:id/sessions*`); cấu hình thời hạn refresh token & hạn tuyệt đối phiên cho từng vai trò (`PATCH /admin/roles/:id/session-policy`).

### BR-03: Quản trị Sơ đồ Cơ sở Y tế & Danh mục Lâm sàng
- **Phân loại Scope:** `CORE (P0)` cho Chi nhánh → Khoa → Phòng; `CORE/BONUS` cho Danh mục thuốc & đặc điểm sẩn phù.
- **Nguồn:** Slide 4, Slide 14, DB `chinhanh`, `khoaphong`, `phongkham`, `thuoc`, `dacdiemsanphu`.
- **Màn hình Web:** `/facilities`, `/drugs`.
- **Yêu cầu nghiệp vụ chi tiết:**
  1. **Chi nhánh (`chinhanh`):** Xem, tạo, sửa, bật/tắt trạng thái, xóa chi nhánh. Chặn trùng tên (kiểm tra trong transaction); chặn xóa (`409`) khi còn khoa, phòng khám hoặc nhân viên trực thuộc.
  2. **Khoa / Phòng ban (`khoaphong`):** Xem theo `branch_id`, tạo, sửa và xóa. Xóa khoa gỡ liên kết khoa khỏi các phòng trong cùng giao dịch rồi xóa khoa. Phòng giữ nguyên chi nhánh. Phân công nhân viên và các tham chiếu còn lại được bảo vệ, API trả `409/1004` và rollback nếu ràng buộc chặn thao tác. Tên khoa trùng trong cùng chi nhánh bị từ chối.
  3. **Phòng khám (`phongkham`):** Xem (lọc theo `branch_id` hoặc `department_id`), tạo (gắn `department_id` cùng chi nhánh hoặc `branch_id`), sửa tên/khoa cùng chi nhánh, xóa. Chặn xóa (`409`) khi phòng còn nhân viên phân công hoặc đã từng gắn phiên khám (`ON DELETE RESTRICT`).
  4. **Danh mục Thuốc (`/drugs`, `thuoc`) & Đặc điểm Sẩn phù (`dacdiemsanphu`):** Nhân viên có quyền `catalogs.write` xem, thêm, sửa danh mục thuốc (mã thuốc tối đa 50 ký tự, không đổi mã sau tạo; nhóm điều trị theo chuẩn CHECK DB) và đặc điểm sẩn phù phục vụ kê đơn & khám bệnh án.

### BR-04: Bộ tạo Mẫu Biểu Động 4 Tầng (`Dynamic Form Builder`)
- **Phân loại Scope:** `CORE (P0)` cho cây Template/Section/Question/Option, logic rẽ nhánh và đưa mẫu vào sử dụng. Live Preview là cách quan sát logic trong UAT. Chia sẻ công khai/riêng tư và sao chép mẫu thuộc `BONUS (P1)`.
- **Nguồn:** Slide 11, Slide 14, DB `danhmucloaimau`, `maubieu`, `phanmau`, `cauhoi`, `luachon`.
- **Màn hình Web:** `/templates`.
- **Yêu cầu nghiệp vụ chi tiết:**
  1. **Cấu trúc 4 tầng:** Quản trị viên/Bác sĩ tạo & quản lý `Mẫu biểu (Template)` → `Phần (Section)` → `Câu hỏi (Question)` → `Lựa chọn (Option)`. Hỗ trợ các loại mẫu `PHAN_LOAI` (Phân loại bệnh án), `KHAO_SAT` (Khảo sát), `BENH_AN` (Mẫu bệnh án tùy chỉnh).
  2. **Vòng đời mẫu biểu:** Khởi tạo nháp → Công bố (`POST /templates/:id/publish` → `DANG_DUNG`) để áp dụng cho bệnh án mới → Ngừng dùng / Lưu trữ (bảo toàn lịch sử câu trả lời của hồ sơ cũ).
  3. **Logic rẽ nhánh điều kiện & Live Preview:** Thiết lập điều kiện hiển thị câu hỏi phụ (`dieu_kien_hien_thi`) theo câu trả lời của câu hỏi cha; hỗ trợ **Live Preview** kiểm thử tương tác rẽ nhánh ngay trong màn hình cấu hình mà không cần tạo hồ sơ thật.
  4. **Chia sẻ Công khai/Riêng tư & Sao chép *(Bonus)*:** Với mẫu `BENH_AN`, bác sĩ đặt phạm vi `RIENG_TU` (chỉ người tạo thấy/dùng) hoặc `CONG_KHAI` (`PATCH /templates/:id/visibility`) để bác sĩ khác xem và sao chép thành bản riêng (`POST /templates/:id/copy` qua hàm DB `fn_sao_chep_mau_cong_khai` với ngữ cảnh `mayday.ma_nguoi`).

### BR-05: Bệnh nhân Sàng lọc Báo động đỏ, Tự khai báo & Hàng đợi Tiếp nhận
- **Phân loại Scope:** `CORE (P0)` cho hàng đợi, nhận ca nguyên tử và chặn sửa tự khai sau tiếp nhận. UI Web tự khai và sàng lọc báo động đỏ thuộc `BONUS (P1)`. BA có thể tạo dữ liệu đầu vào bằng API hoặc dùng hồ sơ tổng hợp bàn giao sẵn.
- **Nguồn:** Slide 5, Slide 11–13, DB `sanglocbaodongdo`, `hosobenhan`, `benhanmaydaycap`, `benhanmaydayman`, `tiensubanthan`, `phienkham`.
- **Màn hình Web:** `/portal/screening`, `/portal/consultations/new`, `/consultations/queue`, `/emr` (panel danh sách chờ), `/patients/first-contact`.
- **Yêu cầu nghiệp vụ chi tiết:**
  1. **Sàng lọc báo động đỏ phản vệ *(Bonus)* (`/portal/screening`, `POST /red-flag-screenings`):** Bệnh nhân trả lời tường minh 4 dấu hiệu nguy hiểm (`boolean`), kèm UUID phiên sàng lọc. DB tự tính `co_nguy_co_phan_ve` và `ket_qua_dieu_huong` (`NGUY_CO_PHAN_VE` hoặc `CHUYEN_BUOC_1`). Chỉ khi `CHUYEN_BUOC_1` mới hiện đường dẫn tiếp tục khai báo; khi bác sĩ mở hồ sơ trên EMR sẽ thấy cảnh báo phản vệ trên banner.
  2. **Bệnh nhân tự khai báo (`/portal/consultations/new`, `POST/PATCH /patient-consultations`):** Bệnh nhân chọn loại bệnh án (`CAP` hoặc `MAN`), nhập thông tin khởi phát, tiền sử gia đình, tiền sử bản thân theo quy tắc **cặp cờ + chi tiết**, và tải ảnh tổn thương đính kèm. Hồ sơ tạo ra ở trạng thái `draft` (chưa có `phienkham` — hiển thị là `pending`). Bệnh nhân được phép sửa hoặc hủy mềm (`fn_huy_ho_so`) **trước khi bác sĩ tiếp nhận**; sau khi có bác sĩ nhận ca mọi yêu cầu sửa tự khai bị từ chối `409`.
  3. **Hàng đợi tiếp nhận & Nhận ca nguyên tử (`/consultations/queue`, `GET /patient-consultations/queue`, `POST .../accept`):** Hiển thị các hồ sơ `draft` chưa có phiên khám với thông tin tối thiểu (không lộ chi tiết nhạy cảm trước khi nhận). Khi bác sĩ bấm nhận ca (chọn ngày khám & phòng khám cùng chi nhánh), hệ thống khóa dòng `hosobenhan (FOR UPDATE)` tạo phiên khám đầu tiên (`so_lan_kham = 1`) gắn chính bác sĩ gọi API và tự động gửi thông báo cho bệnh nhân. Nếu 2 bác sĩ bấm nhận đồng thời, đúng 1 người nhận `201`, người còn lại nhận `409`.
  4. **Tiếp nhận lần đầu cho bệnh nhân đã đăng ký (`/patients/first-contact`):** Nhân viên nhập chính xác cặp `username + phone` để tra cứu tài khoản bệnh nhân chưa có hồ sơ và tạo hồ sơ + phiên đầu 1 lần duy nhất (giới hạn 10 lần/phút/tài khoản chống dò danh bạ).

### BR-06: Quản lý Bệnh nhân, Phân loại, Hồ sơ Bệnh án & Bàn khám EMR
- **Phân loại Scope:** `CORE (P0)` cho Tìm/Tạo bệnh nhân, Phân loại `medrec01`/`02`, Hồ sơ `CAP`/`MAN`/`TUY_CHINH`, Phiên khám & Tái khám, Đóng/Hủy hồ sơ; `BONUS (P1)` cho Bàn khám EMR split-screen (`/emr`), Stepper `MAN` 2.1–2.6, 8 hình thái SVG, Lưu nháp đa bảng, In bệnh án A4.
- **Nguồn:** Slide 5, Slide 13, DB `benhnhan`, `hosobenhan`, `benhanmaydaycap`, `benhanmaydayman`, `phienkham*`, `phieuphanloai`, `phieutraloi`, `cautraloi`, `tiensubanthan`, `dauhieusinhton`, `chitiettonthuong*`.
- **Màn hình Web:** `/emr`, `/emr/:id`, `/patients`, `/patients/new`, `/patients/:id`, `/medical-records`, `/medical-records/:id`, `/medical-records/:id/visits/:visitId`.
- **Yêu cầu nghiệp vụ chi tiết:**
  1. **Quản lý Bệnh nhân (`/patients`, `/patients/new`):** Tìm kiếm bệnh nhân theo từ khóa, giới tính, khoảng năm sinh; tạo mới bệnh nhân + hồ sơ + phiên đầu tại quầy (nguyên tử); cập nhật thông tin hành chính bệnh nhân (chỉ khi bác sĩ có hồ sơ active được phân công).
  2. **Trợ lý phân loại bệnh án (`medrec01`/`medrec02`):** Đọc bộ câu hỏi phân loại (`fn_bo_cau_hoi_phan_loai`), chạy gợi ý loại bệnh án lưu vào `phieuphanloai`, hiển thị thẻ đối chiếu & cho phép bác sĩ xác nhận chốt phân loại 1-chạm (`confirm-classification`, đối chiếu qua view `v_doi_chieu_phan_loai`).
  3. **Vòng đời Hồ sơ Bệnh án (`CAP` / `MAN` / `TUY_CHINH`):**
     - `draft` (chưa có phiên khám = `pending`) → nhận ca (`draft` đã có phiên khám) → bắt đầu khám (`in_progress`, ghi nguyên tử `thoi_diem_kham_lan_dau` **đúng 1 lần duy nhất**) → hoàn tất (`completed`, khóa chỉ đọc toàn bộ dữ liệu con) hoặc hủy mềm (`cancelled`, có lưu vết kiểm toán).
     - Hỗ trợ cả hồ sơ cố định **`CAP` (Mề đay cấp)**, **`MAN` (Mề đay mạn)** và hồ sơ biểu mẫu động **`TUY_CHINH`** (gắn `hosobenhan.ma_mau_ban_dau` & `phienkham.ma_mau`, nhập/lưu nháp/nộp phiếu trả lời `phieutraloi` theo từng phiên khám).
  4. **Bàn khám EMR 2 cột (`/emr`, `/emr/:id`) *(Nâng cấp vượt trội)*:**
     - **Cột trái:** Worklist cá nhân & hàng đợi tiếp nhận, chuyển ca nhanh.
     - **Cột phải:** Patient Banner dính đỉnh (thông tin hành chính, cảnh báo phản vệ, dị ứng, BHYT hết hạn, vết hủy hồ sơ, pill tổng hợp điểm `HSS7 – Sẩn phù`, `ISS7 – Ngứa`, `UAS7`, `UCT`, `DLQI`).
     - **Ghi nhận lâm sàng theo phiên:** Tiền sử bản thân (`CAP`/`MAN`), hoàn cảnh dị ứng (`CAP`/`MAN`), nhiễm trùng (`CAP`), đợt bệnh trước (`MAN`), dấu hiệu sinh tồn, chi tiết tổn thương cấp/mạn (8 hình thái sẩn phù SVG), tái khám (tự tăng `so_lan_kham` dưới khóa parent), lưu nháp đa bảng nguyên tử (`PATCH /medical-records/:id/workspace`) và in phiếu bệnh án A4.

### BR-07: Chỉ định & Kết quả Cận lâm sàng (CLS)
- **Phân loại Scope:** `CORE (P0)` cho Danh mục CLS, Lập/Đọc/Hủy phiếu chỉ định, Nhập/Xem kết quả CLS; `BONUS (P1)` cho Tự động gạch nợ phiếu chỉ định trên EMR (`auto_fulfill_orders`) & hiển thị chỉ số tự sinh NLR/PLR.
- **Nguồn:** Slide 7, Slide 13, DB `danhmuccanlamsang`, `chidinhcanlamsang`, `chitietchidinhcanlamsang`, `ketquacanlamsang*`.
- **Màn hình Web:** Tab Cận lâm sàng trong `/emr/:id` & `/medical-records/:id`, xem chỉ đọc tại `/portal/records/:id`.
- **Yêu cầu nghiệp vụ chi tiết:**
  1. **Danh mục CLS (`GET /lab-requests/catalog?scope=CAP|MAN|CA_HAI|TUY_CHINH`):** Lọc danh mục xét nghiệm phù hợp loại bệnh án.
  2. **Lập & Quản lý Phiếu chỉ định (`lab01`/`lab02`):** Bác sĩ phụ trách lập phiếu gồm nhiều hạng mục (kèm độ ưu tiên thường/khẩn), xem danh sách phiếu & trạng thái từng mục, hủy phiếu/mục chưa hoàn thành kèm vết kiểm toán.
  3. **Nhập Kết quả & Tự động gạch nợ (`ketquacanlamsang*`):** Bác sĩ nhập kết quả xét nghiệm theo phiên `CAP`/`MAN` (giữ chính xác số thập phân `numeric(12,4)`, các cột `NLR`/`PLR` do DB tự sinh — không cho client ghi đè). Khi lưu kết quả trên EMR, hỗ trợ tự động gạch nợ các mục chỉ định tương ứng (`auto_fulfill_orders` qua `fn_ghi_ket_qua_chi_dinh`) và tự động bắn thông báo cho bệnh nhân.

### BR-08: Kê đơn thuốc, Chỉ dẫn Ngừng thuốc & Hủy đơn
- **Phân loại Scope:** `CORE (P0)` cho Kê đơn + Chi tiết thuốc + Xem lại đơn; `BONUS (P1)` cho Bậc thang điều trị EAACI, Chỉ dẫn ngừng thuốc trước tái khám, Hủy đơn `DANG_DIEU_TRI → HUY` & In phiếu hướng dẫn điều trị A4 cho bệnh nhân.
- **Nguồn:** Slide 7, Slide 13, DB `donthuoc`, `chitietdonthuoc`, `chidanngungthuoc`, `thuoc`.
- **Màn hình Web:** Tab Đơn thuốc trong `/emr/:id` & `/medical-records/:id`, xem & in A4 tại `/portal/records/:id`.
- **Yêu cầu nghiệp vụ chi tiết:**
  1. **Kê đơn nguyên tử (`POST /prescriptions`, `POST /medical-records/:id/visits/:visitId/prescriptions`):** Bác sĩ phụ trách phiên khám trên hồ sơ đang mở tạo đồng thời header `donthuoc`, `1..50` dòng thuốc `chitietdonthuoc` (chọn từ danh mục `ma_thuoc` hoặc nhập tên bổ sung `ten_thuoc_bo_sung`; bắt buộc `lieu_dung` và `thoi_gian_dung`; tùy chọn gắn bậc thang EAACI `ma_ke_hoach_dieu_tri`) và `0..50` dòng `chidanngungthuoc` (đồng bộ cờ ngừng thuốc trước tái khám) trong **1 transaction**. Tự động gửi thông báo `DON_THUOC` cho bệnh nhân.
  2. **Hủy đơn đang điều trị (`PATCH .../prescriptions/:prescriptionId/cancel`):** Đúng bác sĩ phụ trách phiên trên hồ sơ còn active mới được chuyển `DANG_DIEU_TRI → HUY` (`409` nếu đã `HUY` hoặc `HOAN_THANH`).
  3. **Bệnh nhân đọc lại & In A4:** Hiển thị tên thuốc rõ ràng (`ten_thuoc` từ danh mục hoặc tên bổ sung), hộp cảnh báo ngừng thuốc và hỗ trợ in phiếu hướng dẫn điều trị khổ A4.

### BR-09: Theo dõi Thang điểm UAS7 & Đánh giá Bác sĩ
- **Phân loại Scope:** `CORE (P0)` cho Eligibility, Ghi điểm UAS hằng ngày, Lịch sử & Tổng 7 ngày; `BONUS (P1)` cho Quản lý Chu kỳ 7 ngày chống chồng lấn, Tách nhóm dùng thuốc, Biểu đồ xu hướng SVG & Bác sĩ lưu Đánh giá chính thức.
- **Nguồn:** Slide 6, DB `chukytheodoiuas7`, `nhatkyuashangngay`, `danhgiamucdohoatdongbenh`, view `v_chukytheodoiuas7`.
- **Màn hình Web:** `/portal/uas`, Tab Theo dõi / Tái khám trong `/emr/:id` & `/medical-records/:id`.
- **Yêu cầu nghiệp vụ chi tiết:**
  1. **Chuẩn hóa ý nghĩa điểm (EAACI/GA²LEN & DDL):**
     - `HSS` / `diem_san_phu_hss` (`0..3`): **Điểm sẩn phù (Hives Severity Score)**.
     - `ISS` / `diem_ngua_iss` (`0..3`): **Điểm ngứa (Itch Severity Score)**.
     - Tổng điểm ngày (`diem_uas_ngay`, `0..6`) do PostgreSQL tự sinh.
  2. **Ghi điểm UAS hằng ngày (`POST /uas/daily`, `POST /uas7-scores`):** Chỉ bệnh nhân sở hữu hồ sơ `MAN` đang mở (`draft`/`in_progress`), **chỉ ngày hôm nay theo múi giờ `Asia/Ho_Chi_Minh`** (không nhập bù, không sửa/xóa lịch sử). Ràng buộc `UNIQUE (ma_benh_nhan, ngay_cham_diem)` chặn nhập trùng trong ngày (`409/5002` → mã gộp `1010`). Tùy chọn gắn `ma_chu_ky` và `trang_thai_dung_thuoc`.
  3. **Chu kỳ 7 ngày & Tổng hợp (`POST /medical-records/:id/uas-cycles`, `GET .../summary`, `GET /uas7-scores/week/:patientId`):** Chu kỳ bắt đầu hôm nay, kéo dài đúng 7 ngày (`ngay_bat_dau + 6`), khóa chống chồng lấn chu kỳ cùng bệnh nhân (`409`). Tổng hợp chỉ đọc tính riêng ngày `HOP_LE` thuộc phạm vi hồ sơ; đủ 7 ngày hợp lệ mới công bố `uas7_chinh_thuc_trong_ho_so` (không tự điền `0` cho ngày thiếu) và tách 4 nhóm trạng thái dùng thuốc.
  4. **Đánh giá Bác sĩ & Biểu đồ xu hướng *(Bonus)*:** Bác sĩ phụ trách phiên khám `MAN` lưu đánh giá mức độ hoạt động bệnh (`POST /medical-records/:id/visits/:visitId/uas-assessments`); xem biểu đồ xu hướng kép `UAS7 (0–42)` vs `UCT (0–16)` kèm `ΔUAS7`/`ΔUCT` và nút nhắc nhật ký 1-chạm (`POST /medical-records/:id/remind-diary`).

### BR-10: Các Thang đo Mạn tính Chuyên sâu (`AAS`, `PROMs`, `CIndU`) *(BONUS — P1)*
- **Phân loại Scope:** `BONUS (P1)` (toàn bộ khai thác DB 62 bảng, vượt ngoài Slide 1).
- **Nguồn:** DB `nhatkyaashangngay`, `ketquaproms`, `loainghiemphap`, `phiennghiemphapkichthich`, `chitietketquanghiemphap`.
- **Màn hình Web:** `/portal/uas` (AAS), Stepper `MAN` trên `/emr/:id` (AAS chỉ đọc, PROMs, CIndU).
- **Yêu cầu nghiệp vụ chi tiết:**
  1. **Nhật ký Phù mạch hàng ngày (`AAS` — `POST /aas/daily`, `GET /medical-records/:id/aas`):** Bệnh nhân có hồ sơ `MAN` active ghi 1 lần/ngày hôm nay giờ VN. Nếu `co_dot_sung_phu = true` bắt buộc đủ 4 điểm thành phần `0..3`, nếu `false` cả 4 phải là `null`; DB tự sinh `diem_aas_ngay` (`0..12`). UI khóa tạo lại sau khi đã lưu.
  2. **Thang đo Chất lượng sống (`PROMs` — `POST .../visits/:visitId/proms`, `GET .../proms`):** Bác sĩ phụ trách phiên `MAN` nhập tối thiểu 1 trong 5 thang (`uct_diem` `0..16`, `aect_diem` `0..16`, `act_diem_legacy` `0..16`, `dlqi_diem` `0..30`, `cu_q2ol_diem >= 0`). Khi mất phản hồi mạng không tự retry mà giữ khóa để đối soát thủ công.
  3. **Nghiệm pháp Kích thích (`CIndU` — `GET /catalogs/provocation-types`, `POST .../provocation-tests`):** Tối đa 1 phiên nghiệm pháp/1 lần khám `MAN`; nhập 1..50 hạng mục (`Duong tinh` / `Am tinh`, ngưỡng số hoặc chữ, đơn vị đo, NRS `0..10`), kèm đồng hồ đếm ngược chuẩn thời gian `thoi_gian_chuan` trên EMR.

### BR-11: Ảnh Y tế Riêng tư, Theo dõi Tổn thương da 3 Mốc & Cổng AI Proxy
- **Phân loại Scope:** `CORE (P0)` cho Upload đơn/batch ≤10 ảnh, Xem binary riêng tư, Xóa ảnh, Theo dõi tổn thương 3 tầng (Đợt → Vị trí → Ảnh 3 mốc); `BONUS (P1)` cho Chấm độ mờ ảnh, Gallery đối chiếu song song & Nút AI 1-chạm.
- **Nguồn:** Slide 8, Slide 9, DB `tepdinhkem`, `dottonthuongda`, `vitritonthuong`, `anhchuptonthuong`.
- **Màn hình Web:** Panel Ảnh & Tổn thương trong `/emr/:id`, `/medical-records/:id`, `/portal/records/:id`.
- **Yêu cầu nghiệp vụ chi tiết:**
  1. **Kho Ảnh Y tế Riêng tư (`tepdinhkem`):** Chỉ chấp nhận ảnh **JPEG / PNG / static WebP ≤ 5 MiB** (kiểm tra chữ ký tệp thực tế, không tin mỗi đuôi file); hỗ trợ tải 1 ảnh (`POST /image-attachments/upload`, `POST /medical-records/:id/attachments`) hoặc tải gộp nguyên tử `1..10` ảnh (`POST /image-attachments/upload-multiple`), kèm tùy chọn `category`, `description` và điểm độ mờ client-side `X-File-Blur-Score` (`diem_do_mo`). Lưu private trên Cloudinary; **không bao giờ lộ URL công khai hay đường dẫn kho lưu trữ trong JSON**; tải xem qua luồng binary có xác thực (`Cache-Control: private, no-store`). Hồ sơ `completed` chỉ đọc. Xóa ảnh chỉ dành cho người tải lên khi hồ sơ còn active và ảnh không còn được tham chiếu bởi `anhchuptonthuong` (`409`).
  2. **Theo dõi Tổn thương da 3 cấp (chỉ hồ sơ `MAN`):**
     - **Cấp 1 — Đợt tổn thương (`dottonthuongda`):** Tên đợt bắt buộc, hoàn cảnh xuất hiện, thuốc đã dùng.
     - **Cấp 2 — Vị trí cơ thể (`vitritonthuong`):** Vị trí tổn thương thuộc đúng đợt.
     - **Cấp 3 — Ảnh tiến triển (`anhchuptonthuong`):** Liên kết tới ảnh đã tải lên **cùng hồ sơ**, chọn mốc **`start` (Khởi phát) → `peak` (Đỉnh điểm) → `normal` (Hồi phục)**, thời điểm chụp (`taken_at` bắt buộc, ISO 8601 có múi giờ), điểm NRS ngứa/đau/bỏng rát (`0..10`) và số lượng nốt sẩn (`>= 0`). Xóa tuân theo `ON DELETE RESTRICT` (`409` nếu còn dữ liệu con).
  3. **Cổng tích hợp AI Proxy (`POST /ai/predict/image` & `POST .../ai-analyze`):** Chuyển ảnh sang dịch vụ AI ngoài khi có biến môi trường `AI_PREDICT_URL` (có timeout an toàn); khi chưa cấu hình trả `503` (mã `9999`), không giả lập chẩn đoán.

### BR-12: Thông báo Tự động, Thiết bị Push, Thống kê `/analytics` & Cổng `/system`
- **Phân loại Scope:** `BONUS (P1)` cho hộp thông báo, API đăng ký/quản lý thiết bị, thông báo tự động, thống kê và Live OpenAPI Explorer. Tính năng gửi push thật thuộc mục 3.4.
- **Nguồn:** Slide 10, DB `thongbao`, `danhmucloaithongbao`, `thietbinhanthongbao`, 4 view thống kê.
- **Màn hình Web:** `/notifications`, `/portal/notifications`, `/analytics`, `/system`.
- **Yêu cầu nghiệp vụ chi tiết:**
  1. **Hộp Thông báo & Tự động phát sự kiện:** Đọc danh sách, đếm số chưa đọc (hiển thị badge trực tiếp trên menu), đánh dấu đã đọc 1 hoặc tất cả, xóa thông báo, bấm mở **deep-link đúng vai trò** (`/emr/:id`, `/portal/records/:id`, `/portal/uas`). Hệ thống tự động ghi thông báo vào `thongbao` khi bác sĩ nhận ca, chốt/hủy hồ sơ, kê đơn, chỉ định CLS, ghi kết quả CLS hoặc bấm nhắc nhật ký.
  2. **API quản lý thiết bị push** (`POST /notifications/register_token`, `GET /notifications/devices`, `DELETE /notifications/devices/:deviceId`). Client có thể đăng ký token, xem bản rút gọn của token và tắt thiết bị của mình. BA kiểm trực tiếp API vì trang hộp thông báo hiện dành cho các thao tác đọc và xóa thông báo.
  3. **Bảng Phân tích Dịch tễ & Vận hành (`/analytics`, `GET /analytics/overview`) *(Bonus)*:** Tổng hợp số liệu bệnh án hiệu lực, đối chiếu phân loại sơ bộ vs bác sĩ chốt, tổng quan CLS và tiến độ chu kỳ UAS7 từ 4 view DB (`READ ONLY`), tuyệt đối không chứa PII bệnh nhân.
  4. **Trạng thái Hệ thống & Live OpenAPI Explorer (`/system`, `GET /openapi.json`) *(Bonus — Admin only)*:** Kiểm tra `/health` và tra cứu tương tác **169 API paths** ngay trên Web.

---

## 5. Luồng Nghiệp vụ Đầu – Cuối (End-to-End Business Flows)

### 5.1. Vòng đời Trạng thái Hồ sơ Bệnh án

```mermaid
stateDiagram-v2
    [*] --> DraftPending : "Bệnh nhân tự khai báo (POST /patient-consultations)\n[trang_thai = draft, chưa có phienkham]"
    DraftPending --> DraftPending : "Bệnh nhân sửa khai báo / tải ảnh"
    DraftPending --> Cancelled : "Bệnh nhân hủy hồ sơ (fn_huy_ho_so)"
    DraftPending --> DraftAssigned : "Bác sĩ nhận ca nguyên tử (POST .../accept)\n[tạo phienkham lần 1, gửi thông báo]"
    [*] --> DraftAssigned : "Tiếp nhận trực tiếp / first-contact / tạo hồ sơ TUY_CHINH"
    DraftAssigned --> InProgress : "Bác sĩ bắt đầu khám (PATCH .../status -> in_progress)\n[ghi thoi_diem_kham_lan_dau 1 lần duy nhất]"
    DraftAssigned --> Cancelled : "Bác sĩ phụ trách hủy hồ sơ"
    InProgress --> InProgress : "Ghi lâm sàng / CLS / Kê đơn / Tái khám / UAS7 / Ảnh"
    InProgress --> Completed : "Bác sĩ hoàn tất hồ sơ (PATCH .../status -> completed)\n[khóa chỉ đọc toàn bộ hồ sơ]"
    InProgress --> Cancelled : "Bác sĩ phụ trách hủy hồ sơ"
    Completed --> [*] : "Chỉ đọc (Read-only)"
    Cancelled --> [*] : "Chỉ đọc (Read-only)"
```

### 5.2. Luồng Khám chữa bệnh & Theo dõi Khép kín (E2E)

```mermaid
flowchart LR
    A["1. Admin thiết lập\nChi nhánh -> Khoa -> Phòng\nVai trò/Quyền & Biểu mẫu"] --> B["2. Bệnh nhân (/portal)\nĐăng ký -> Sàng lọc báo động đỏ\nTự khai CAP/MAN + Ảnh"]
    B --> C["3. Hàng đợi (/consultations/queue)\nBác sĩ nhận ca nguyên tử\n(Chống 2 bác sĩ nhận trùng)"]
    C --> D["4. Bàn khám EMR (/emr/:id)\nBắt đầu khám -> Chốt phân loại\nKhám lâm sàng -> Chỉ định & Kết quả CLS\nKê đơn + Lịch ngừng thuốc"]
    D --> E["5. Theo dõi tại nhà (/portal)\nNhận thông báo -> In đơn A4\nChấm UAS7 / AAS hằng ngày\nChụp tổn thương 3 mốc"]
    E --> F["6. Tái khám & Hoàn tất (/emr/:id)\nXem biểu đồ UAS7 vs UCT\nĐánh giá bác sĩ -> Hoàn tất hồ sơ"]
    F --> G["7. Giám sát (/analytics)\nThống kê dịch tễ & vận hành\n(Không lộ PII)"]
```

### 5.3. Tóm tắt 5 kịch bản luồng chính cần BA kiểm chứng
1. **Luồng A — Thiết lập Tổ chức, RBAC & Biểu mẫu (Admin — `P0`):** Tạo Chi nhánh → Khoa → Phòng → Tạo vai trò/quyền (test chặn subset & self-lockout) → Tạo nhân viên & gán Khoa/Phòng → Tạo mẫu biểu động 4 tầng có điều kiện rẽ nhánh → Live Preview → Công bố (`DANG_DUNG`).
2. **Luồng B — Tiếp nhận tại quầy & Khám trực tiếp (Bác sĩ — `P0`):** Tìm kiếm/tạo bệnh nhân → Tạo hồ sơ `CAP`/`MAN` hoặc `TUY_CHINH` (theo mẫu `BENH_AN`) → Bắt đầu khám (`in_progress`) → Nhập sinh hiệu/tổn thương/tiền sử hoặc trả lời phiếu động → Lập phiếu CLS → Ghi kết quả CLS (gạch nợ tự động) → Kê đơn thuốc (test hủy đơn) → Tái khám → Hoàn tất (`completed`) → Kiểm tra khóa chỉ đọc.
3. **Luồng C — Khép kín Bệnh nhân → Bác sĩ → Bệnh nhân (E2E — `P1` kết hợp `P0`):** Bệnh nhân đăng ký (`/register`) → Sàng lọc báo động đỏ → Tự khai báo + tải ảnh → Sửa khai báo trước khi nhận → Bác sĩ nhận ca từ hàng đợi → Khám trên `/emr/:id` → Kê đơn & trả kết quả → Bệnh nhân nhận thông báo trên `/portal`, xem & in đơn thuốc A4.
4. **Luồng D — Theo dõi Mạn tính tại nhà (`MAN` — `P0`/`P1`):** Bệnh nhân có hồ sơ `MAN` đang mở → Tạo chu kỳ UAS7 7 ngày → Chấm điểm UAS hôm nay (kiểm tra HSS7 = Sẩn phù, ISS7 = Ngứa, chặn nhập trùng ngày) → Chấm AAS → Tạo Đợt tổn thương → Vị trí → Tải ảnh & gắn mốc `start → peak → normal` → Bác sĩ xem tổng hợp tuần, biểu đồ xu hướng và lưu đánh giá.
5. **Luồng E — Khôi phục Mật khẩu & Bảo mật Phiên (`P1`):** Quên mật khẩu nhận OTP Telegram → Nhập OTP & đổi mật khẩu → Token cũ bị vô hiệu → Đăng nhập mới → Tự thu hồi phiên cá nhân hoặc Admin thu hồi phiên từ `/admin`.

---

## 6. Quy tắc Nghiệp vụ (Business Rules), Điểm lệch Slide/Sheet & Bảng Mã Lỗi

### 6.1. Quy tắc Bảo mật & Phân quyền (`BRU-SEC`)
| Mã | Quy tắc bắt buộc | Hành vi khi vi phạm |
|---|---|---|
| `BRU-SEC-01` | Mọi API nghiệp vụ (trừ `/health`, `/auth/signup`, `/auth/login`, `/auth/refresh-token`, `/auth/forgot-password`, `/auth/verify-otp`, `/auth/reset-password`) yêu cầu Bearer JWT có `sid` hợp lệ và phiên chưa bị thu hồi. | `401` (`9998`) |
| `BRU-SEC-02` | Access Token trên Web chỉ giữ trong memory (không lưu `localStorage`/`sessionStorage`); `refresh_token` của phiên Web nằm trong cookie `HttpOnly; SameSite=Strict` (`X-Mayday-Web-Session: 1`), khôi phục qua `GET /auth/web-session`; quyền người dùng được tải lại từ DB ở mỗi request. | Token hết hạn tự xoay vòng bằng cookie phiên `HttpOnly` hoặc buộc đăng nhập lại. |
| `BRU-SEC-03` | Admin chỉ quản lý nhân viên **cùng chi nhánh** và tài khoản bệnh nhân; không chuyển chi nhánh cho nhân viên. | `403` (`1009`) hoặc `404` (`9992`) |
| `BRU-SEC-04` | Admin không được cấp vai trò/quyền vượt tập quyền hiện có (**subset rule**), không tự đổi vai trò/khóa/xóa mình, không sửa quyền của chính vai trò mình đang dùng hoặc vai trò đang gắn cho nhân viên chi nhánh khác. | `403` (`1009`) |
| `BRU-SEC-05` | Các quyền lõi RBAC (`manage_users_v2`, `manage_clinical`, `manage_medical_records`) bị khóa bảo vệ, cấm đổi tên và cấm xóa. | `403` (`1009`) |
| `BRU-SEC-06` | Bệnh nhân tuyệt đối không đọc/sửa/xóa hồ sơ, UAS, ảnh, tổn thương của bệnh nhân khác. | `403` (`1009`) hoặc `404` (`9992`) |
| `BRU-SEC-07` | Mật khẩu bắt buộc dài `6..72` UTF-8 bytes, không chứa ký tự NUL, không chỉ gồm khoảng trắng. Đăng ký giới hạn 5 lần/phút/IP; đăng nhập 10 lần/phút/IP. | `400` (`1004`) / `429` (`1009`) |

### 6.2. Quy tắc Hồ sơ, Trạng thái & Khóa đồng thời (`BRU-CLIN`)
| Mã | Quy tắc bắt buộc | Hành vi khi vi phạm |
|---|---|---|
| `BRU-CLIN-01` | Bệnh nhân chỉ được sửa hoặc hủy hồ sơ tự khai khi hồ sơ còn `draft` và chưa có phiên khám. | `PATCH /patient-consultations/:id` sau khi ca vừa được nhận trả `409/1004`. Hồ sơ đã hoàn thành trả `409/1010`. Hủy qua adapter có quy tắc riêng. |
| `BRU-CLIN-02` | Hai bác sĩ nhận cùng ca được tuần tự hóa dưới khóa hồ sơ. Chỉ một phiên khám đầu được tạo. | `POST /patient-consultations/:id/accept` trả `201/1000` cho người thắng và `409/1004` cho người đến sau. Adapter `/medical_records/:id/accept` dùng `409/1010` khi ca đã có người nhận. |
| `BRU-CLIN-03` | `thoi_diem_kham_lan_dau` chỉ được ghi **1 lần duy nhất** khi chuyển `draft → in_progress`, không ghi đè về sau. | Tự động giữ nguyên mốc đầu tiên |
| `BRU-CLIN-04` | Hồ sơ đã `completed` hoặc `cancelled` chuyển sang chế độ **chỉ đọc toàn bộ** (cấm sửa lâm sàng, tải/xóa ảnh, kê/hủy đơn, chấm UAS7/AAS, thêm tổn thương, mở lại ca). | `409` (`1010` cho `completed`, `1004` cho `cancelled`) |
| `BRU-CLIN-05` | Chỉ bác sĩ được phân công phiên khám trên hồ sơ active mới được ghi lâm sàng, kê/hủy đơn, lập/ghi CLS và đóng hồ sơ. | `403` (`1009`) hoặc `404` (`9992`) |
| `BRU-CLIN-06` | Quy tắc **cặp cờ – chi tiết** trên tiền sử bản thân/gia đình: cờ `true`/`Co` bắt buộc `_ghi_ro` có nội dung; cờ `false`/`null`/`Khong` bắt buộc `_ghi_ro = null`. | `400` (`1004`) |
| `BRU-CLIN-07` | Hồ sơ `CAP`/`MAN` và `TUY_CHINH` không thể tự ý chuyển đổi loại sau khi đã tạo. | Không cung cấp thao tác đổi loại |
| `BRU-CLIN-08` | Phiếu đơn thuốc chỉ hủy được khi ở trạng thái `DANG_DIEU_TRI` trên hồ sơ active; các trường `dosage`/`duration` và `medicine_name` (hoặc `ma_thuoc`) là bắt buộc. | `409` (`1004`) / `400` (`1002`) |

### 6.3. Quy tắc Theo dõi UAS7, AAS, PROMs, Media & Xóa Dữ liệu (`BRU-TRACK`)
| Mã | Quy tắc bắt buộc | Hành vi khi vi phạm |
|---|---|---|
| `BRU-TRACK-01` | Điểm `HSS` (sẩn phù) và `ISS` (ngứa) nhận số nguyên `0..3`; tổng ngày do DB tự tính. | `400` (`1004`) |
| `BRU-TRACK-02` | Điểm UAS hằng ngày và AAS hằng ngày chỉ chấp nhận **ngày hôm nay (`Asia/Ho_Chi_Minh`)** trên hồ sơ `MAN` active của chính bệnh nhân; cấm chấm trùng 2 lần trong cùng ngày. | Sai ngày `400` (`1004`), trùng ngày `409` (`1010`), không phải `MAN` `400`/`409` (`9994`) |
| `BRU-TRACK-03` | Chu kỳ UAS7 kéo dài đúng 7 ngày (`ngay_bat_dau + 6`), không được chồng lấn khoảng ngày với chu kỳ khác của cùng bệnh nhân; chỉ công bố điểm UAS7 chính thức khi đủ 7 ngày hợp lệ (không điền `0` cho ngày thiếu). | Chồng lấn `409` (`1004`); thiếu ngày trả `null` |
| `BRU-TRACK-04` | Ảnh y tế chỉ nhận **JPEG / PNG / static WebP ≤ 5 MiB/ảnh**; tải gộp tối đa **10 ảnh/lượt**; ảnh trả về luôn qua endpoint có xác thực (`private, no-store`), không lộ đường dẫn lưu trữ. | Quá lớn `413` (`1006`), sai định dạng `415` (`1003`), quá 10 ảnh `400` (`1008`) |
| `BRU-TRACK-05` | Ảnh tổn thương da (`anhchuptonthuong`) phải trỏ tới ảnh đã tải lên của **cùng hồ sơ `MAN`**, mốc tiến triển chỉ nhận `start` / `peak` / `normal`, `taken_at` bắt buộc có múi giờ ISO 8601, NRS `0..10`. | `400` (`1004`) / `404` (`9992`) |
| `BRU-TRACK-06` | Chính sách xóa theo `ON DELETE RESTRICT` của DB: không xóa dây chuyền chi nhánh/phòng còn nhân viên/phiên khám, tài khoản còn hồ sơ/phiên, hồ sơ còn dữ liệu con, ảnh còn gắn tổn thương, đợt/vị trí tổn thương còn ảnh. | `409` (`1004`) |

### 6.4. Điểm lệch so với slide và Google Sheet cần ghi vào biên bản

| Khu vực | Mô tả trên Slide / Sheet cũ | Hành vi thực tế của DrMayDay | Lý do chốt |
|---|---|---|---|
| **Mã thành công khi tạo mới (HTTP 201)** | Một số tab Sheet ghi `code: "1001"`. | Luôn trả `code: "1000"` kèm HTTP `201`. | Trong bảng mã gộp, `1001` là *Lỗi kết nối DB*; tránh đụng mã. |
| **Bảng mã lỗi công khai** | Slide/Sheet trộn lẫn mã chi tiết (`3106`, `4001`, `5002`...) và bảng gộp. | Từ 08/12/2026, API thống nhất trả **bảng mã gộp** (`1000`, `1002`, `1004`, `1009`, `1010`, `9992`...); `message` giữ chi tiết. | Quyết định chuẩn hóa theo giảng viên / Owner. |
| **Nhãn `HSS7` vs `ISS7`** | Deck 6 mô tả ISS7 là điểm sẩn và HSS7 là điểm ngứa. | **`HSS7` = Sẩn phù (`diem_san_phu_hss`)**, **`ISS7` = Ngứa (`diem_ngua_iss`)**. | Theo cột DB và giao diện hiện hành. |
| **Trạng thái `pending` hồ sơ** | Sheet dùng trạng thái `pending`. | DB chỉ có `draft`, `in_progress`, `completed`, `cancelled`. `draft` chưa có phiên khám được hiển thị là `pending`. | Khớp ràng buộc enum DB 62 bảng. |
| **Giới hạn kích thước & kho lưu ảnh** | Slide/Sheet mâu thuẫn 5 MB vs 10 MB, có ghi MinIO/video/audio. | Chốt **5 MiB/ảnh**, chỉ nhận ảnh JPEG/PNG/static WebP, lưu riêng tư trên **Cloudinary** (tối đa 10 ảnh/lượt). | Đã được Owner duyệt & phù hợp môi trường thực tế. |
| **Ảnh gắn với câu trả lời (deck 8)** | `ansimg01/03/04` để gắn, đọc và gỡ liên kết ảnh. | Chưa có các route này. Upload ảnh hồ sơ và ảnh tổn thương chạy theo luồng riêng. `question_id` gửi vào API upload ảnh bị từ chối `400/1004`. | DB thiếu bảng nối `answer_images`. BA ghi điểm lệch riêng. |
| **Mô hình RBAC (deck 1, 3)** | Vai trò có `parent_role_id`, và đề mô tả bảng `permissions_endpoints`. | Vai trò và quyền lưu ở DB, ánh xạ quyền sang action thực hiện trong backend. `parent_role_id` chưa được hỗ trợ. | DB thiếu cột/bảng tương ứng. |
| **Phạm vi đọc hồ sơ (deck 1, 5)** | Deck tổng quan mô tả phạm vi theo phân công. Quyết định triển khai adapter deck 5 cho phép nhân viên có capability đọc tra cứu rộng hơn. | Các route chuẩn vẫn áp dụng ownership/phân công theo nghiệp vụ. Adapter `GET /medical_records/all`, `GET /doctor/patients/search` và lịch sử UAS theo bệnh nhân có phạm vi đọc rộng hơn. | Có ghi nhận quyết định triển khai trong repo. BA cần xác nhận phạm vi chấp nhận cho bản bàn giao và dùng đúng route khi test chặn truy cập. |
| **Hủy hồ sơ `medrec14` (deck 5)** | Tài liệu nguồn mô tả xóa và xử lý dây chuyền dữ liệu liên quan. | `DELETE /medical_records/:id` hủy mềm hồ sơ đủ điều kiện và giữ lịch sử. Hồ sơ `completed` trả `409/1004`. Ca kiểm dùng hồ sơ tổng hợp. | Xem các bước chạy lại sau merge trong [UAT](uat-checklist-it4409.md). |
| **Trường không được hỗ trợ** | Ví dụ `work_place`, `year_of_birth` (PUT), `phongkham.description`, `uas.note`, `rx.frequency`/`instruction`, `context_tags`/`context_other`. | Dùng [điểm lệch theo từng API](slide-gaps.md) để biết trường nào bị từ chối và mã dự kiến. | Quy tắc Database-First, cấm sửa DDL DB chung. |
| **Đơn thuốc (`dosage`, `duration`) & Tổn thương (`taken_at`)** | Sheet ghi tùy chọn. | API **bắt buộc** gửi đầy đủ. | Cột DB là `NOT NULL`, không tự bịa dữ liệu. |
| **Xóa bác sĩ giữ bệnh án (`created_by = NULL`)** | Deck 1/3 mô tả `ON DELETE SET NULL`. | Chặn xóa `409` (`1004`) nếu bác sĩ đã có phiên khám/dữ liệu. | FK trong DB chung là `ON DELETE RESTRICT`. |
| **Kênh gửi OTP Quên mật khẩu** | Slide 2 nhắc email/SMS OTP. | Dùng **Telegram Bot** (`@drmayday_otp_2026_bot`) gắn theo SĐT 10 số. | DB không có cột `email` và không có cổng SMS trả phí. |

### 6.5. Bảng Mã Response Gộp Công khai (chuẩn từ 08/12/2026)

| Mã công khai (`code`) | Ý nghĩa chuẩn | Tình huống tiêu biểu khi BA test |
|---|---|---|
| `1000` | Thành công (`OK`) | Mọi yêu cầu đọc (`200`), cập nhật (`200`), tạo mới (`201`). |
| `1001` | Lỗi cơ sở dữ liệu | Lỗi kết nối / thao tác DB bất thường (`500`). |
| `1002` | Thiếu tham số bắt buộc | Thiếu field bắt buộc, thiếu file upload, thiếu `items` đơn thuốc (`400`). |
| `1003` | Sai kiểu dữ liệu / định dạng tệp | Gửi sai kiểu JSON, tải file không phải JPEG/PNG/WebP (`400`/`415`). |
| `1004` | Sai giá trị / vi phạm ràng buộc | Sai định dạng SĐT/ngày, gửi field không hỗ trợ, điểm ngoài `0..3`, trạng thái không hợp lệ, lỗi xóa bị chặn FK `RESTRICT` (`400`/`409`). |
| `1006` | Tệp vượt quá dung lượng | Tải ảnh lớn hơn `5 MiB` (`413`). |
| `1008` | Vượt quá số lượng ảnh cho phép | Tải gộp quá `10` ảnh trong 1 lượt (`400`). |
| `1009` | Không có quyền truy cập | Sai vai trò/thiếu quyền RBAC, xem dữ liệu người khác, vượt chi nhánh/subset, quá giới hạn tốc độ (`403`/`429`). |
| `1010` | Đã thực hiện trước đó / Xung đột | Hồ sơ đã `completed`, ca đã có bác sĩ nhận qua adapter `/medical_records`, chấm UAS7 trùng ngày (`409`). |
| `9992` | Không tồn tại | Không tìm thấy tài khoản, hồ sơ, bệnh nhân, ảnh, vai trò, route lạ (`404`). |
| `9994` | Không có dữ liệu / không thỏa điều kiện | Bệnh nhân không có hồ sơ `MAN` đang mở khi tạo đợt tổn thương / chấm UAS7 (`400`/`409`). |
| `9995` | Chưa xác thực / Sai mật khẩu | Đăng nhập sai mật khẩu (`401`). |
| `9996` | Đã tồn tại (Trùng lặp) | Trùng username/SĐT đăng ký, trùng tên vai trò/quyền/chi nhánh/khoa (`409`). |
| `9998` | Token không hợp lệ / Hết hạn | Thiếu Bearer token, JWT sai/hết hạn, refresh token đã bị thu hồi (`401`). |
| `9999` | Lỗi hệ thống / Dịch vụ ngoài chưa sẵn sàng | `AI_PREDICT_URL` hoặc Telegram/Cloudinary chưa cấu hình (`503`), lỗi ngoại lệ (`500`/`502`). |

---

## 7. Danh mục Màn hình Web (Screen / Route Inventory)

Đối chiếu chính xác theo [App.jsx](../frontend/src/app/App.jsx):

### 7.1. Màn hình Công khai (Public)
| Route | Tên màn hình | Scope |
|---|---|---|
| `/login` | Đăng nhập chung (Nhân viên & Bệnh nhân, tự điều hướng theo vai trò) | `CORE (P0)` |
| `/register` | Đăng ký tài khoản bệnh nhân mới | `BONUS (P1)` *(API là `P0`)* |
| `/forgot-password` | Quên mật khẩu & Đặt lại mật khẩu qua OTP Telegram | `BONUS (P1)` |

### 7.2. Khu vực Nhân viên Y tế & Quản trị (Staff Workspace)
| Route | Tên màn hình | Vai trò sử dụng | Scope |
|---|---|---|---|
| `/admin` | Quản trị Tài khoản, Phân công Khoa/Phòng, Vai trò, Quyền, Phiên & Chính sách TTL | Admin | `CORE (P0)` + `BONUS (P1)` |
| `/facilities` | Quản trị Chi nhánh → Khoa → Phòng khám | Admin | `CORE (P0)` |
| `/drugs` | Quản trị Danh mục Thuốc & Đặc điểm Sẩn phù | Admin / Nhân viên có `catalogs` | `CORE (P0)` |
| `/templates` | Bộ tạo Mẫu Biểu Động 4 tầng, Rẽ nhánh, Chia sẻ Công khai/Riêng tư & Live Preview | Admin, Bác sĩ | `CORE (P0)` + `BONUS (P1)` |
| `/emr`, `/emr/:id` | **Bàn khám Bác sĩ EMR 2 cột** (Worklist, Banner, Phân loại, Stepper CAP/MAN/TUY_CHINH, CLS, Đơn thuốc, Ảnh/Tổn thương, Biểu đồ UAS7 vs UCT, In A4) | Bác sĩ | `CORE (P0)` + `BONUS (P1)` |
| `/patients`, `/patients/:id` | Danh sách, tìm kiếm & chi tiết Bệnh nhân | Bác sĩ, Điều dưỡng | `CORE (P0)` |
| `/patients/new` | Tiếp nhận & lập hồ sơ bệnh nhân mới tại quầy | Bác sĩ | `CORE (P0)` |
| `/patients/first-contact` | Tiếp nhận khám lần đầu cho bệnh nhân đã đăng ký (`username + phone`) | Bác sĩ / NVYT | `BONUS (P1)` |
| `/consultations/queue` | Hàng đợi hồ sơ chờ tiếp nhận & Nhận ca nguyên tử | Bác sĩ, Điều dưỡng | `CORE (P0)` |
| `/medical-records`, `/medical-records/:id`, `.../visits/:visitId` | Danh sách, chi tiết Hồ sơ bệnh án & Chi tiết Phiên khám | Bác sĩ, Điều dưỡng, Admin *(giám sát)* | `CORE (P0)` |
| `/analytics` | Bảng Phân tích Dịch tễ & Vận hành (4 view DB, không PII) | Admin, Bác sĩ | `BONUS (P1)` |
| `/notifications` | Hộp thông báo | Mọi nhân viên | `BONUS (P1)` |
| `/profile` | Hồ sơ cá nhân, Avatar, Đổi mật khẩu & Tự quản lý phiên | Mọi nhân viên | `CORE (P0)` + `BONUS (P1)` |
| `/system` | Trạng thái hệ thống & **Live OpenAPI Explorer (169 paths)** | **Chỉ Admin** | `BONUS (P1)` |

### 7.3. Khu vực Cổng Bệnh nhân (Patient Portal — `BONUS P1`, thay thế Mobile IT4788 để chạy E2E)
| Route | Tên màn hình | Mục đích |
|---|---|---|
| `/portal` | Tổng quan hôm nay (Dashboard bệnh nhân) | Nhắc chấm UAS7/AAS hôm nay, cảnh báo ngừng thuốc, lối tắt hồ sơ gần nhất. |
| `/portal/screening` | Sàng lọc báo động đỏ phản vệ | Kiểm tra 4 dấu hiệu nguy hiểm trước khi tự khai báo. |
| `/portal/consultations/new` | Tự khai báo bệnh án (`CAP`/`MAN`) | Khai báo tiền sử theo cặp, tạo hồ sơ `draft` vào hàng đợi bác sĩ. |
| `/portal/records`, `/portal/records/:id` | Hồ sơ bệnh án cá nhân | Sửa/hủy khi chưa nhận ca, tải/xem ảnh, ghi tổn thương 3 mốc, xem kết quả CLS, xem & **in đơn thuốc A4**. |
| `/portal/uas` | Nhật ký UAS7, Chu kỳ 7 ngày & Nhật ký AAS | Chấm điểm trực quan `0..3`, theo dõi chu kỳ & biểu đồ xu hướng. |
| `/portal/notifications` | Hộp thông báo | Đọc, đánh dấu đã đọc, xóa và mở điều hướng theo nội dung thông báo. Thiết bị do API xử lý. |
| `/portal/profile` | Hồ sơ cá nhân bệnh nhân | Cập nhật BHYT/địa chỉ/người thân, đổi avatar, đổi mật khẩu, tự thu hồi phiên. |

---

## 8. Yêu cầu Phi Chức năng, Ràng buộc Dữ liệu & Tiêu chí Nghiệm thu BA

### 8.1. Đối chiếu Yêu cầu Phi Chức năng (NFRs — Slide 1)
| Nhóm NFR (Slide 1) | Hiện trạng đáp ứng | Ghi chú cho BA |
|---|---|---|
| **Bảo mật (JWT, thu hồi phiên, RBAC, quyền riêng tư y tế)** | **Đạt mức cao:** JWT 15p có `sid`, `phiendangnhap`/`refreshtoken` xoay vòng, logout & đổi mật khẩu thu hồi phiên ngay, RBAC tải lại mỗi request, ảnh private `no-store`, chặn truy cập chéo. | Không có bảng `permissions_endpoints` trong DB (ánh xạ action qua config backend). |
| **Toàn vẹn dữ liệu lâm sàng** | **Đạt:** Transaction cho ghi đa bảng, khóa `FOR UPDATE` chống race nhận ca/đóng hồ sơ/trùng chu kỳ, `UNIQUE` chặn trùng UAS7/AAS theo ngày, tôn trọng FK `RESTRICT`. | Không tự sinh hay chỉnh sửa dữ liệu lịch sử đã khóa. |
| **Đa phương tiện (Batch ≤10 ảnh)** | **Đạt:** Hỗ trợ cả tải tuần tự trên UI và tải gộp nguyên tử `upload-multiple` (1..10 ảnh, ≤5 MiB/ảnh, kiểm tra chữ ký ảnh, giới hạn concurrency bảo vệ RAM). | Dùng Cloudinary private thay cho MinIO trên slide. |
| **Kiến trúc mở rộng (Đa chi nhánh, Biểu mẫu động, Tách AI)** | **Đạt:** Cây Chi nhánh → Khoa → Phòng, Biểu mẫu động 4 tầng (`TUY_CHINH`), cổng AI độc lập (`AI_PREDICT_URL` + timeout). | Chuyên khoa khác cấu hình được ngay trên `/templates`. |
| **HTTPS cho dữ liệu y tế** | **Chưa xác minh trên môi trường bàn giao.** | BA ghi URL, HTTPS và kết quả kiểm tra trên môi trường dùng để ký duyệt. Ngoại lệ TLS của kết nối PostgreSQL hiện hữu được ghi riêng trong runbook. |
| **Hiệu năng và uptime (`<500 ms`, AI `3–5 s`, `99,9%`)** | **Chưa đo cho môi trường bàn giao.** | Slide tổng quan nêu chỉ tiêu. Biên bản UAT chức năng ghi chưa xác minh các chỉ tiêu này nếu chưa có phép đo riêng. |

### 8.2. Ràng buộc an toàn khi BA kiểm thử trên PostgreSQL dùng chung
1. Cờ `DATABASE_WRITE_ENABLED=false` là mặc định an toàn trong mã nguồn; khi chạy môi trường test cho BA cần bật tường minh `DATABASE_WRITE_ENABLED=true`.
2. **Tuyệt đối không chỉnh sửa/xóa dữ liệu y tế hiện hữu** của nhóm khác trên DB dùng chung — BA chỉ tạo mới dữ liệu test có tiền tố nhận diện (ví dụ `UAT_...`) và thao tác trên dữ liệu đó.
3. Không bao giờ chạy DDL, migration hay chia sẻ tệp `.env` chứa thông tin kết nối DB / khóa Cloudinary / token Telegram.

### 8.3. Bằng chứng Kiểm thử Kỹ thuật hiện tại & Tiêu chí Nghiệm thu BA

| Mốc bằng chứng | Kết quả và giới hạn |
|---|---|
| 16/12/2026 | Tài liệu kiểm thử ghi **82/82** bước HTTP E2E trên PostgreSQL, chạy với savepoint/rollback. |
| 18/12/2026, Phase 2 | Tài liệu kiểm thử ghi **342/342** backend tests, **130/130** frontend tests, **5/5** luồng browser synthetic, lint và build sạch. `db:verify` ghi nhận cột schema khớp khi kiểm tra chỉ đọc. |
| Bản gộp `main` (`6d74d28` + `f7e3c5f`, 21/12/2026) | Bộ unit test tự động đạt **358/358** backend và **155/155** frontend, ESLint sạch ở cả 2 gói, [OpenAPI](openapi.json) có **169 paths** và [Postman collection](postman-collection.json) có **215 requests**. |
| Đợt UAT trên môi trường bàn giao (21/12/2026) | Ghi nhận tại [uat-checklist-it4409.md](uat-checklist-it4409.md) (`60/63` P0 PASS, `3` P0 BLOCKED cần điều kiện dữ liệu/tài khoản chi nhánh B & quyền chuẩn; `32` ca P1 chờ chạy tiếp). HTTPS, Cloudinary/Telegram/AI upstream thật, push FCM và cách ly nhóm ở tầng SQL cần ghi tình trạng riêng khi bàn giao. |

Xem [lịch sử kiểm thử](testing.md) để đối chiếu cách chạy và loại môi trường.

**Điều kiện ký duyệt của BA**

1. **P0** đạt toàn bộ, gồm cả ca từ chối để bảo vệ dữ liệu, chặn xung đột và kiểm quyền. P0 chưa chạy hoặc bị `BLOCKED` thì biên bản ở trạng thái chờ. P0 `FAIL` thì biên bản chưa đạt.
2. **P1** ghi kết quả smoke/E2E và điều kiện còn thiếu theo từng tính năng. AI upstream thật và OTP chỉ đánh giá thành công khi test với nhà cung cấp được bàn giao.
3. **Điểm lệch đề gốc** ảnh hưởng P0 cần xác nhận bằng tên người duyệt, ngày, phạm vi và ca liên quan. BA đối chiếu hành vi đã thống nhất khi ghi nhận lỗi.

> **Tài liệu đi kèm thực thi kiểm thử:** [Bộ UAT Test Checklist chi tiết cho BA (uat-checklist-it4409.md)](uat-checklist-it4409.md).
