# BỘ KỊCH BẢN KIỂM THỬ CHẤP NHẬN (UAT TEST CHECKLIST) — DrMayDay (IT4409)

| Thuộc tính | Thông tin |
|---|---|
| **Dự án / Học phần** | DrMayDay — **IT4409 (Công nghệ Web và Dịch vụ trực tuyến)** |
| **Tài liệu nghiệp vụ gốc** | [BRD Chi tiết IT4409 (brd-it4409.md)](brd-it4409.md) |
| **Bàn giao BA** | [Hướng dẫn chạy](ba-handoff-it4409.md) · [Tài khoản test](ba-test-accounts-it4409.md) |
| **Đặc tả API đính kèm** | [current-api.md](current-api.md) · [openapi.json](openapi.json) (`169` paths) · [postman-collection.json](postman-collection.json) (`215` requests) |
| **Baseline đối chiếu** | Merge `3eb30df` trên `main` (21/12/2026), gộp `6d74d28` và `f7e3c5f`: giao diện Bạch Mai, phiên Web `HttpOnly`, các bản sửa từ lượt UAT trước và cập nhật theo đối chiếu Sheet |
| **Người thực hiện UAT (BA)** | *(Điền tên BA)* |
| **Ngày kiểm thử** | *(DD/MM/YYYY)* |
| **Đợt chạy kỹ thuật** | 21/12/2026, múi giờ Việt Nam. Lượt đầu `UAT_20261221_A`, lượt chạy lại gồm Chrome headless và API local trên bản sửa SYS-07. |

---

## 1. Quy ước Mức độ Ưu tiên & Cách đọc Checklist

| Mức ưu tiên | Phạm vi tương ứng trong BRD | Tiêu chí BA đánh giá |
|---|---|---|
| **`P0`** | Web Admin, Web Bác sĩ/NVYT và Backend REST API cốt lõi theo [BRD mục 3](brd-it4409.md#3-phân-định-phạm-vi-dự-án-chi-tiết-project-scope-breakdown--3-rổ). | Mọi ca P0 phải PASS, kể cả ca `P0 / NEG`. |
| **`P1`** | Cổng Bệnh nhân Web và các phần mở rộng, gồm EMR nâng cao, thông báo nội bộ, quản lý thiết bị, thống kê, OTP và `/system`. | Chạy smoke/E2E và ghi kết quả riêng. |
| **`NEG`** | Ca từ chối, phân quyền, tranh chấp hoặc ràng buộc. Ghi kèm P0/P1 của nghiệp vụ được bảo vệ. | PASS khi hệ thống từ chối đúng hợp đồng của route và dữ liệu được bảo toàn. |

### Biên phạm vi và điểm lệch
- Không có ứng dụng Mobile (thuộc lớp **IT4788**).
- Nút/API AI Predict trả `503` (`9999`) khi chưa cấu hình `AI_PREDICT_URL` (AI Engine do bên khác làm).
- Ca thông báo kiểm hộp thư trong ứng dụng và API thiết bị. Push FCM tới điện thoại nằm ngoài đợt UAT.
- Ghi các điểm lệch ở BRD mục 6.4 vào biên bản. Ví dụ `ansimg*` chưa có route, còn `question_id` trên route upload ảnh hồ sơ bị từ chối `400/1004`. Báo lỗi khi kết quả thực tế khác hành vi đã thống nhất.
- Nhãn chuẩn y khoa: **`HSS7` = Sẩn phù**, **`ISS7` = Ngứa**; tạo mới HTTP `201` luôn trả `code: "1000"` (không trả `1001`); ảnh tối đa **5 MiB/ảnh** (≤10 ảnh/lượt).

---

## 2. Hướng dẫn Môi trường, Tài khoản & Dữ liệu Test cho BA

### 2.1. Môi trường chạy và kiểm tra trước khi test

| Mục bàn giao | Giá trị BA cần ghi nhận |
|---|---|
| Web và API origin | Web `http://127.0.0.1:5174`, API origin `http://127.0.0.1:3100`. Cả hai trả HTTP 200 ở điểm kiểm tra. API nghiệp vụ dùng prefix `/api/v1`. Chỉ truy cập được từ máy chạy local. |
| Truy cập từ máy BA khác | **BLOCKED ngày 21/12/2026.** Máy BA ở mạng khác và chưa có VPN hoặc điểm HTTPS riêng truy cập được. Xem điều kiện kiểm lại ở [hướng dẫn bàn giao](ba-handoff-it4409.md#dùng-máy-ba-khác-máy-chạy-dự-án). Trạng thái truy cập được theo dõi riêng với 63 ca P0. |
| Phiên bản và kết nối | Bản gộp `main` (`6d74d28` + `f7e3c5f`), Node 24, Chrome headless, 21/12/2026. PostgreSQL 17.10 kết nối được qua kiểm tra `READ ONLY`. HTTPS trên môi trường bàn giao từ xa chưa xác minh. |
| Quyền ghi | Bật `DATABASE_WRITE_ENABLED=true` riêng trên tiến trình API UAT trong phạm vi dữ liệu tổng hợp đã cấp. Job dọn phiên tắt. |
| Nhà cung cấp | Cloudinary private đã kiểm bằng tải ảnh tổng hợp, stream ảnh và xóa một ảnh phụ UAT. Telegram OTP và AI upstream tắt trong môi trường này; Firebase push thật chưa xác minh. |

1. Dùng [hướng dẫn chạy và truy cập từ máy khác](ba-handoff-it4409.md#cách-mở-môi-trường-uat) để kiểm đúng cổng UAT. Người phụ trách môi trường cung cấp cấu hình backend riêng. BA dùng URL và tài khoản UAT đã cấp.
2. Gọi `GET <API origin>/health` để kiểm tra HTTP, rồi đăng nhập bằng một tài khoản UAT và mở một màn hình đọc đúng quyền để kiểm tra phiên và kết nối dữ liệu. `/health` chỉ phản ánh HTTP. Xác nhận quyền ghi bằng một ca tạo dữ liệu tổng hợp đã có trong kế hoạch chạy.
3. Tạo mã đợt, ví dụ `UAT_20261221_A`. Gắn mã vào tên/username/metadata ở những trường cho phép và ghi ID tạo ra vào sổ ca. SĐT phải dùng dải dữ liệu thử do nhóm bàn giao với định dạng hợp lệ. Chỉ sửa/xóa dữ liệu thuộc mã đợt trong phạm vi đã cấp. Dữ liệu bị ràng buộc hoặc chỉ hủy mềm cần ghi ID và trạng thái cuối để Dev đối soát theo API, giữ nguyên schema.

### 2.2. Danh sách Tài khoản Demo cần chuẩn bị trước khi test
*(Dev cấp mật khẩu riêng ngoài Git; không ghi mật khẩu thật vào file này.)*

| Vai trò | Tên đăng nhập hoặc điều kiện cấp | Quyền / Chi nhánh | Mục đích test |
|---|---|---|---|
| **Admin** | `uat_admin` | Vai trò `1` (Quản trị viên), Chi nhánh A | Test `/admin`, `/facilities`, `/drugs`, `/templates`, `/analytics`, `/system` |
| **Bác sĩ 1** | `uat_bs1` | Vai trò `2` (Bác sĩ), Chi nhánh A | Test `/emr`, nhận ca, khám `CAP`/`MAN`/`TUY_CHINH`, CLS, kê đơn, mẫu `BENH_AN` |
| **Bác sĩ 2** | `uat_bs2` | Vai trò `2` (Bác sĩ), Chi nhánh A | Test tranh chấp 2 bác sĩ nhận cùng 1 ca, test chặn bác sĩ khác sửa hồ sơ chưa được gán, test sao chép mẫu công khai |
| **Điều dưỡng** | `uat_dd` | Vai trò `3` (Điều dưỡng), Chi nhánh A | Test menu giới hạn (`/patients`, `/consultations/queue`, `/medical-records`) |
| **Bệnh nhân 1** | `uat_bn1` | Vai trò `4` (Bệnh nhân) | Test `/portal`, tự khai báo, UAS7, AAS, tổn thương và nhận thông báo. Các ca OTP cần môi trường Telegram riêng. |
| **Bệnh nhân 2** | `uat_bn2` | Vai trò `4` (Bệnh nhân) | Test chặn truy cập chéo dữ liệu của Bệnh nhân 1 |
| **Nhân viên chi nhánh B** | Dev cấp tài khoản tổng hợp riêng | Chi nhánh B | Đối chiếu danh sách Admin A và thử phạm vi phân công khác chi nhánh |
| **Tài khoản quản trị để thử quyền** | Dev cấp theo nhu cầu ca `ADM-08` | Có quyền quản trị, có một quyền hợp lệ nằm ngoài tập cấp được | Kiểm tra subset guard bằng quyền và vai trò tổng hợp |

**Dữ liệu đã tạo qua luồng đăng ký và API trong đợt `UAT_20261221_A`**

| Tài khoản tổng hợp | Tên đăng nhập | Hồ sơ và dữ liệu gắn kèm |
|---|---|---|
| Bệnh nhân A (Bệnh nhân 1) | `0300639867` | Bệnh nhân #749, MAN #288 đã được bác sĩ UAT nhận để kiểm EMR và ba mốc ảnh. UAS ngày 21/12 tổng 5. Đợt #118, vị trí #83, ảnh #142–144; ảnh phụ #145 đã xóa qua ca MED-07. |
| Bệnh nhân B (Bệnh nhân 2) | `0303024271` | Bệnh nhân #750, CAP #289 còn chờ, dùng cho ca chỉ có CAP và đối chiếu phạm vi tài khoản B. |
| Bệnh nhân C | `0307284046` | Bệnh nhân #752, tạo trên Chrome. MAN #290 còn chờ, dành riêng cho ca hai bác sĩ nhận đồng thời. |

Mật khẩu của A/B/C lần lượt ở mục `PatientA`, `PatientB` và `PatientC` trong kho cục bộ được Windows bảo vệ theo tài khoản tạo file, tại `backend/acceptance-results/uat-20261221/credentials.clixml`. Người phụ trách cấp mật khẩu cho BA qua kênh nội bộ.

**Tài khoản xác minh ở lượt chạy lại.** Sáu tên đăng nhập do chủ dự án cấp là `uat_admin`, `uat_bs1`, `uat_bs2`, `uat_dd`, `uat_bn1` và `uat_bn2`. Cả sáu đều xác thực thành công và đúng vai trò trên API. Dùng `uat_admin` gọi API cấp nhân viên để tạo Admin tổng hợp #731, đăng nhập kiểm chứng, thu hồi phiên rồi khóa tài khoản tạm. Bác sĩ và điều dưỡng hiện hữu được dùng cho UAT. Cấp mới các vai trò này bằng Admin được cấp bị subset guard từ chối vì thiếu quyền trong tập đích. Quyền của các vai trò dùng chung được giữ nguyên.

**Dữ liệu lượt chạy lại.** Khoa #35, phòng #83, mã thuốc test dùng cho kê đơn, hồ sơ MAN #291 (hai phiên #170–171), MAN #292 (tranh chấp nhận ca), CAP #294 và #296 (đã hoàn tất), hồ sơ tùy chỉnh #295, biểu mẫu #54 và mẫu Live Preview #55 đều từ đợt UAT. Hồ sơ MAN #290 được giữ để tiếp tục thử ca chờ.

Kết quả bên dưới dùng dữ liệu tổng hợp qua API thật. Bằng chứng API và Chrome nằm cục bộ tại `backend/acceptance-results/uat-20261221/`. Bản sửa SYS-07 đạt 23/23 bài backend, 15/15 bài frontend chọn lọc, build Web thành công, và PATIENT/CONSULTATION đều pass với API tổng hợp. Kết quả P0 chỉ lấy từ các ca chạy trên môi trường UAT.

**Lượt rà lại P0.** Chạy lại trực tiếp ba ca từng FAIL, ba ca có thể tiến thêm từ trạng thái BLOCKED và ca SYS-07 trên bản hiện tại. Kiểm tra riêng ADM-01 bằng phạm vi và dữ liệu tài khoản UAT đã cấp. Những ca không bị tác động giữ bằng chứng live từ lượt trước. Chạy toàn bộ test kỹ thuật backend **356/356**, frontend **154/154** và bốn luồng Chrome CAP, MAN, PATIENT, CONSULTATION với API tổng hợp. Các quyền gán tạm cho vai trò UAT #75 đã được gỡ, hai tài khoản tạo thêm #735/#736 đã được khóa; giữ hồ sơ UAT #297/phiên #176 làm bằng chứng FK. Schema và quyền các vai trò dùng chung giữ nguyên.

### 2.3. Chuẩn bị dữ liệu tổng hợp và thứ tự chạy

| Dữ liệu cần có | Cách chuẩn bị / sử dụng |
|---|---|
| Chi nhánh A/B, một khoa và một phòng sử dụng được ở A, phòng ở B | Dev ghi ID và capability thực tế của từng tài khoản. Dùng khoa/phòng mới của đợt cho các ca thử xóa. Thử thiếu quyền bằng tài khoản kiểm thử có capability phù hợp với ca. |
| Hai bệnh nhân và hai ca `MAN` chờ nhận độc lập | Dùng một ca cho QUE-01/02/04 và giữ mở để chạy CLS, thuốc, UAS, ảnh. Dùng ca thứ hai cho QUE-03. Có thể tạo bằng PT-03 hoặc API tự khai bên dưới. |
| Hồ sơ `CAP` độc lập, hồ sơ đang mở và đã hoàn tất; mẫu `BENH_AN` | Giữ bác sĩ, bệnh nhân, hồ sơ và phiên khám đã biết ID. Dùng `CAP` riêng cho EMR-04/09/10 và cho ca bệnh nhân chỉ có `CAP`. Dùng mẫu nháp riêng cho FRM-06 và mẫu đã công bố mà bác sĩ có quyền dùng cho EMR-05. |
| UAS7 có tuần đủ và tuần thiếu ngày | Dev bàn giao hồ sơ `MAN` tổng hợp đã có lịch sử cùng tổng kỳ vọng, ghi ngày bắt đầu/kết thúc và liên kết hồ sơ/chu kỳ. Ghi điểm mới bằng bệnh nhân chưa chấm hôm nay theo `Asia/Ho_Chi_Minh`. Thiếu dữ liệu tuần thì ghi `BLOCKED` cho phần đối chiếu tuần. |
| Danh mục thuốc/CLS và bộ ảnh | Dùng mã đang hoạt động trong đúng loại hồ sơ, các ảnh tự tạo (hợp lệ, quá 5 MiB, sai định dạng và bộ 11 ảnh), danh sách tệp/ID để đối chiếu. Các ca lưu ảnh cần Cloudinary private dùng được. |

**Thứ tự chạy gợi ý.** Chuẩn bị tài khoản, cơ sở và mẫu → tạo ca hàng đợi → nhận ca và khám → chạy CLS, đơn thuốc, UAS7, ảnh và tổn thương trên hồ sơ đang mở → kiểm tra quyền và thông báo → hoàn tất hồ sơ dùng để kiểm khóa. Chạy các ca xóa, hủy và thu hồi phiên trên dữ liệu riêng hoặc sau khi ca phụ thuộc đã xong. Để thử nhận đồng thời, dùng hai phiên bác sĩ độc lập và gửi hai request gần như cùng lúc. Thử gọi lại tuần tự chỉ kiểm được chặn nhận lần hai.

**Tạo dữ liệu hàng đợi bằng API.** Dùng Bearer của bệnh nhân UAT. Gửi `POST /api/v1/patient-consultations` với JSON `{"record":{"loai_benh_an":"MAN","thoi_gian_khoi_phat_tuan":"8.00"}}`. API nhận thời gian khởi phát dạng chuỗi thập phân. Ghi lại `data.record_id` từ `201/1000`. Với `POST /api/v1/patient-consultations/:id/accept`, dùng Bearer bác sĩ và JSON `{"visit":{"ngay_kham":"YYYY-MM-DD"}}` với ngày khám thực. Có thể gửi thêm `ma_phong_kham` của phòng cùng chi nhánh. Xem [hợp đồng API](current-api.md#bệnh-nhân-tự-khai-báo-và-hàng-đợi-bác-sĩ-tiếp-nhận-patient-consultations).

### 2.4. Chuẩn bị Postman và OTP Telegram
- **Test OTP Telegram (`UAT-AUTH-08`, `UAT-AUTH-09`):**
  1. BA mở Telegram, vào **`https://t.me/drmayday_otp_2026_bot`** (`@drmayday_otp_2026_bot`), bấm **Start** và nhắn 1 tin bất kỳ.
  2. Lấy `chat_id` từ `@userinfobot` và gửi cặp `SĐT_10_số : chat_id` cho Dev cấu hình vào `TELEGRAM_PHONE_CHAT_MAP` trong `backend/.env` (xem chi tiết tại [testing.md](testing.md#L81-L108)).
- Import [Postman Collection](postman-collection.json). Đặt `baseUrl` bằng API origin **không kèm `/api/v1`** vì collection đã có prefix. Gọi `POST {{baseUrl}}/api/v1/auth/login` với tài khoản đúng vai trò, điền access token vào biến `token` riêng của phiên test và thay các ID mẫu bằng ID tổng hợp. Dùng hai bộ biến hoặc hai tab khi so sánh quyền. Admin có thể dùng `/system` để tra cứu đặc tả trước khi gửi request bằng Postman.
- Ghi kết quả theo từng ca: vai trò, bước thực hiện, ID tổng hợp, HTTP status / `code` nếu test API, kết quả thực tế và ảnh/log đã bỏ token, OTP, mật khẩu và dữ liệu định danh. HTTP và `code` được kiểm riêng; ảnh binary thành công đối chiếu status, kiểu nội dung và header.

---

### 2.5. Đối chiếu lại trên bản gộp `3eb30df`

Giữ kết quả live trước đây trong từng ca để truy vết. Các bước đối chiếu bổ sung dưới đây chưa chạy UAT live trên bản gộp. Kiểm thử kỹ thuật chọn lọc cho auth, phiên, biểu mẫu, thông báo và hồ sơ đạt 37/37 bài.

| Ca liên quan | Điểm kiểm tra bổ sung trên bản gộp |
|---|---|
| Phiên đăng nhập và `AUTH-07` | Gửi chuỗi `refresh_token` sai định dạng, kỳ vọng `401/9998`. Với phiên hợp lệ, gọi đổi mật khẩu thiếu `old_password` hoặc `new_password`, kỳ vọng `400/1002`. |
| `QUE-03` | Gọi lại `POST /medical_records/:id/accept` trên hồ sơ tổng hợp đã được nhận. Cả bác sĩ đang giữ ca và bác sĩ khác nhận `409/1010`, với thông báo phân biệt người đã nhận. Luồng hàng đợi `/patient-consultations/:id/accept` vẫn dùng mã theo ca QUE-03. |
| `EMR-02`, `EMR-05` | Đọc câu hỏi phân loại với `data` gồm `ma_mau` và `phan`. Đọc đáp án với `data.medical_record_id` và `data.forms`. Khi lưu đáp án hợp lệ bằng `option_value`, kiểm tra `count` và `saved_count` cùng phản ánh số đáp án đã lưu. |
| `EMR-07`, `EMR-10`, `EMR-12` | Kết quả tìm kiếm có `patient_id` bằng `user_id` cũ của endpoint tìm kiếm. Thử `DELETE /medical_records/:id` bằng Admin trên hồ sơ tổng hợp `completed`, kỳ vọng `409/1004` và hồ sơ vẫn `completed`. |
| `SYS-01`, `SYS-02` | Danh sách thông báo giữ `data.items`, `total`, `unread_count`, `page`, `limit`. Đăng ký bằng token thử với `device_type: "web"`, đối chiếu cả các trường bổ sung và `device_id`. Chỉ kiểm token thử trong phản hồi đăng ký. |

## 3. Danh sách kịch bản kiểm thử chi tiết

### Module 1 — Xác thực, Phiên đăng nhập, Profile & OTP Telegram (`M01` — 10 cases)

| ID | Ưu tiên | Vai trò | Màn hình / API | Các bước thực hiện | Kết quả mong đợi | Trạng thái | Ghi chú BA |
|---|---|---|---|---|---|---|---|
| `UAT-AUTH-01` | `P0` | Public | `/register` · `POST /auth/signup` | Nhập Họ tên (`UAT_BN_01`), SĐT VN hợp lệ (`09xxxxxxxx`), mật khẩu `≥ 6` ký tự, ngày sinh hợp lệ → bấm Đăng ký. | Tạo thành công (HTTP `201`, code `1000`), không tự động đăng nhập; có thể dùng SĐT vừa tạo để đăng nhập tại `/login`. | **PASS** | API tạo `201/1000`, phản hồi không cấp token. Chrome tạo tài khoản C trên `/register`, hiện xác nhận rồi chỉ vào `/portal` sau khi đăng nhập. |
| `UAT-AUTH-02` | `P0 / NEG` | Public | `/register` · `POST /auth/signup` | Thử đăng ký với: (a) SĐT sai đầu số VN (`0123456789`); (b) mật khẩu `< 6` byte hoặc toàn dấu cách; (c) trùng SĐT đã đăng ký. | (a)/(b) bị chặn `400` (`1004`); (c) bị chặn `409` (`9996`), thông báo rõ ràng. | **PASS** | SĐT sai, mật khẩu ngắn và toàn dấu cách cùng trả `400/1004`. Trùng SĐT UAT trả `409/9996`. |
| `UAT-AUTH-03` | `P0` | Admin / Bác sĩ / Điều dưỡng / Bệnh nhân | `/login` · `POST /auth/login` | Lần lượt đăng nhập bằng 4 vai trò (Admin, Bác sĩ, Điều dưỡng, Bệnh nhân). | Đăng nhập thành công (`1000`), tự điều hướng đúng khu vực theo vai trò (Bác sĩ → `/emr`, Admin → `/admin`, Điều dưỡng → `/patients`/`/consultations/queue`, Bệnh nhân → `/portal`), menu hiển thị đúng quyền. | **PASS** | Chrome với tài khoản tổng hợp xác nhận Admin → `/admin`, Bác sĩ 1 → `/emr`, Điều dưỡng → `/patients`, Bệnh nhân 1 → `/portal`. Bác sĩ giữ nguyên các quyền được cấp. BUG-02 đã đóng. |
| `UAT-AUTH-04` | `P0 / NEG` | Public | `/login` · `POST /auth/login` | (a) Nhập đúng tài khoản nhưng sai mật khẩu; (b) Nhập tài khoản không tồn tại hoặc đang bị khóa (`is_active=false`). | (a) `401` (`9995` — sai mật khẩu); (b) `401` (`9992` — không tồn tại/bị khóa). Kiểm tra `localStorage` không lưu Access Token. | **PASS** | Sai mật khẩu `401/9995`; tài khoản không tồn tại và Admin UAT vừa khóa đều `401/9992`. Chrome không ghi access token vào localStorage. |
| `UAT-AUTH-05` | `P0` | Mọi vai trò | Nút Đăng xuất · `POST /auth/logout` | Đang đăng nhập → bấm Đăng xuất → dùng lại Access Token cũ gọi API bất kỳ (qua Postman/DevTools) hoặc bấm Back trình duyệt. | Phiên bị thu hồi trên server; gọi lại token cũ nhận `401` (`9998`), trình duyệt chuyển về `/login`. | **PASS** | Chrome đăng xuất về `/login`. API logout `200/1000` và gọi `/auth/me` bằng token vừa thu hồi trả `401/9998`. |
| `UAT-AUTH-06` | `P0` | Bệnh nhân & Nhân viên | `/profile`, `/portal/profile` · `GET/PUT /profile` | Bệnh nhân cập nhật địa chỉ 3 cấp, nghề nghiệp hợp lệ, số & hạn BHYT, người thân → lưu và tải lại trang. Nhân viên thử gửi field của bệnh nhân qua API. | Bệnh nhân lưu thành công (`1000`), tải lại giữ đúng dữ liệu (Profile v2 đủ `patient_info`/`staff_info`); nhân viên gửi field bệnh nhân bị chặn `403` (`1009`). | **PASS** | Bệnh nhân ghi và đọc lại dữ liệu `200/1000`. Nhân viên UAT gửi trường nghề nghiệp của bệnh nhân nhận `403/1009`. |
| `UAT-AUTH-07` | `P0` | Mọi vai trò | `/profile` · `POST/PUT /auth/change-password` | Đổi mật khẩu bằng mật khẩu cũ đúng và mật khẩu mới `6..72` byte → thử dùng phiên/token cũ → đăng nhập lại bằng mật khẩu mới. | Đổi thành công; toàn bộ phiên cũ bị vô hiệu (`401/9998`); đăng nhập bằng mật khẩu mới thành công. | **PASS** | Đổi mật khẩu bệnh nhân A `200/1000`, phiên cũ trả `401/9998`. Đăng nhập bằng mật khẩu mới qua API và Chrome thành công. |
| `UAT-AUTH-08` | `P1` | Bệnh nhân / Nhân viên | `/forgot-password` · `forgot-password` / `verify-otp` / `reset-password` | Nhập SĐT đã gắn Telegram Bot → bấm Gửi OTP → lấy mã 6 số từ `@drmayday_otp_2026_bot` → xác thực & đặt mật khẩu mới → đăng nhập lại. | Nhận OTP trên Telegram trong vài giây; đặt lại mật khẩu thành công, phiên cũ bị thu hồi, đăng nhập mật khẩu mới OK. | — | |
| `UAT-AUTH-09` | `P1 / NEG` | Public | `/forgot-password` | (a) Bấm gửi lại OTP liên tiếp trong `< 60 giây`; (b) Nhập sai mã OTP 5 lần liên tiếp. | (a) Bị chặn chống spam; (b) Sau 5 lần sai OTP bị vô hiệu, yêu cầu xin mã mới. | — | |
| `UAT-AUTH-10` | `P1` | Mọi vai trò | `/profile`, `/portal/profile` · `/profile/avatar`, `/auth/sessions` | (a) Tải lên ảnh đại diện JPEG/PNG hợp lệ → kiểm tra hiển thị trên thanh điều hướng → xóa avatar. (b) Mở danh sách phiên cá nhân → thu hồi 1 phiên khác từ xa. | (a) Avatar hiển thị/xóa đúng (lưu private, không lộ public path); (b) Phiên bị thu hồi lập tức mất hiệu lực khi gọi API. | — | |

---

### Module 2 — Quản trị Người dùng, Phân quyền RBAC & Chính sách Phiên (`M02` — 10 cases)

| ID | Ưu tiên | Vai trò | Màn hình / API | Các bước thực hiện | Kết quả mong đợi | Trạng thái | Ghi chú BA |
|---|---|---|---|---|---|---|---|
| `UAT-ADM-01` | `P0` | Admin | `/admin` · `GET /admin/users` | Xem danh sách tài khoản, lọc theo vai trò (`role_id`), kiểm tra phân trang và chi tiết 1 nhân viên + 1 bệnh nhân. | Hiển thị đúng nhân viên **cùng chi nhánh** + các tài khoản bệnh nhân; không hiện nhân viên chi nhánh khác. | **BLOCKED** | Đã kiểm chi tiết tài khoản tổng hợp trong phạm vi. Toàn bộ tài khoản nhân viên UAT được cấp đang ở cùng chi nhánh. Tạo chi nhánh B thử được, nhưng API tạo và cập nhật nhân viên cố định chi nhánh theo người gọi. Cần một quản trị viên được cấp hợp lệ tại chi nhánh B để chuẩn bị bản ghi đối chứng. |
| `UAT-ADM-02` | `P0` | Admin | `/admin` · `POST /admin/staff`, `POST /admin/users` | Tạo mới 1 nhân viên (`UAT_NV_01`, chọn vai trò Bác sĩ/Điều dưỡng, tùy chọn gán Khoa/Phòng cùng chi nhánh) → dùng tài khoản vừa tạo đăng nhập. | Tạo thành công (`201/1000`), chi nhánh tự gắn theo chi nhánh Admin; nhân viên mới đăng nhập vào đúng khu vực. | **BLOCKED** | Admin tạo được nhân viên lâm sàng với vai trò tổng hợp #75, đúng chi nhánh và đăng nhập được. Tài khoản đã có quyền cấp đúng vai trò bác sĩ cũng tạo được bác sĩ tổng hợp #736. Riêng nhánh `uat_admin` cấp vai trò Bác sĩ/Điều dưỡng chuẩn vẫn bị subset guard vì tập quyền thiếu. Ca ghi nhận thiếu người cấp quyền phù hợp trong vai trò Admin đang kiểm. |
| `UAT-ADM-03` | `P0` | Admin | `/admin` · `PUT /admin/users/:id/assign` | Phân công lại Khoa và Phòng khám (cùng chi nhánh) cho nhân viên `UAT_NV_01` → đăng nhập lại bằng `UAT_NV_01` kiểm tra vị trí công tác hiển thị. | Cập nhật thành công (`1000`); khi gửi phòng khác chi nhánh bị chặn `403`/`400`. | **PASS** | Gán nhân viên UAT #732 vào khoa #35 và phòng #83 `200/1000`; profile đọc đúng phòng. Gửi chi nhánh khác bị `403/1009`. |
| `UAT-ADM-04` | `P0` | Admin | `/admin` · `PUT /admin/users/:id`, `PATCH /admin/accounts/:id` | Khóa tài khoản (`is_active = false`) nhân viên `UAT_NV_01` → kiểm tra phiên đang mở của `UAT_NV_01` → mở khóa lại (`true`). | Khi bị khóa, request tiếp theo của `UAT_NV_01` lập tức bị chặn (principal reload mỗi request) và không đăng nhập được. | **PASS** | Admin khóa và mở khóa tài khoản tổng hợp #732 `200/1000`. Phiên cũ `401/9998`; đăng nhập lúc khóa `401/9992`, sau mở khóa `200/1000`. Tài khoản tạm đã khóa lại sau lượt test. |
| `UAT-ADM-05` | `P0` | Admin | `/admin` · `DELETE /admin/users/:id` | (a) Tạo tài khoản tổng hợp dùng riêng cho ca xóa và chưa từng đăng nhập hay được gán bệnh án, rồi xóa tài khoản đó. (b) Thử xóa bác sĩ UAT đã có phiên khám tổng hợp hoặc tự xóa chính Admin. | (a) Xóa thành công (`1000`); (b) Xóa bác sĩ có dữ liệu bị chặn `409` (`1004` — FK `RESTRICT`); tự xóa mình bị chặn `403` (`1009`). | **PASS** | Xóa nhân viên tổng hợp chưa dùng `200/1000`; tự xóa tài khoản Admin tổng hợp `403/1009`. Admin xóa nhân viên lâm sàng tổng hợp #735 đã thực hiện tiếp nhận hồ sơ #297, phiên #176, nhận `409/1004`. Tài khoản tạm được khóa sau test. |
| `UAT-ADM-06` | `P0` | Admin | `/admin` · `POST /roles`, `POST/PUT/DELETE /permissions` | Tạo 1 vai trò test (`UAT_ROLE_01`), tạo 1 quyền test (`uat_perm_test`), đổi mô tả/tên quyền test, rồi xóa quyền test. | Tạo/sửa/xóa thành công; danh sách cập nhật ngay. | **PASS** | Vai trò test #74, quyền test #87 tạo `201/1000`. Đổi thông tin và xóa quyền test `200/1000`. |
| `UAT-ADM-07` | `P0` | Admin | `/admin` · `POST/DELETE /role_permissions`, `PUT /admin/roles/:id/permissions` | Gán quyền (thuộc tập quyền Admin đang có) cho `UAT_ROLE_01` → xem lại danh sách quyền của vai trò → gỡ quyền vừa gán. | Gán và gỡ quyền nguyên tử thành công; không phát sinh lỗi trùng lặp. | **PASS** | Vai trò #74 được gán quyền trong tập Admin đang có `200/1000`, đọc lại thấy gán, gỡ quyền `200/1000`. |
| `UAT-ADM-08` | `P0 / NEG` | Admin | `/admin` (RBAC Guards) | Kiểm tra đủ 4 khóa an toàn: (a) Tự khóa hoặc tự đổi vai trò chính mình; (b) Sửa quyền của chính vai trò Admin mình đang dùng; (c) Đổi tên/xóa quyền lõi (`manage_users_v2`, `manage_clinical`, `manage_medical_records`); (d) Cấp quyền mà chính Admin không nắm giữ (subset guard). | Cả 4 tình huống đều bị từ chối `403` (`1009`), dữ liệu RBAC giữ nguyên không bị phá vỡ. | **BLOCKED** | Live đã kiểm tự khóa, subset guard và gỡ quyền trên chính vai trò tổng hợp #75, đều `403/1009`, đọc lại quyền còn nguyên. Unit test fake DB xác nhận chặn đổi tên và xóa quyền lõi. Chưa chạy nhánh quyền lõi trên DB chung vì các tên quyền đó là dữ liệu cấu hình dùng chung. |
| `UAT-ADM-09` | `P1` | Admin | `/admin` · `GET/DELETE /admin/users/:id/sessions*` | Đăng nhập `uat_bs1` ở trình duyệt khác → Admin mở mục phiên đăng nhập của `uat_bs1` → bấm thu hồi phiên. | Phiên của `uat_bs1` lập tức hết hiệu lực ở request kế tiếp (`401/9998`). | — | |
| `UAT-ADM-10` | `P1` | Admin | `/admin` · `PATCH /admin/roles/:id/session-policy` | Cập nhật chính sách thời hạn refresh token & hạn tuyệt đối phiên cho vai trò `UAT_ROLE_01` → tải lại trang kiểm tra. | Lưu thành công và hiển thị đúng giá trị interval đã cấu hình. | — | |

---

### Module 3 — Quản trị Cơ sở Y tế (Chi nhánh → Khoa → Phòng) & Danh mục (`M03` — 7 cases)

| ID | Ưu tiên | Vai trò | Màn hình / API | Các bước thực hiện | Kết quả mong đợi | Trạng thái | Ghi chú BA |
|---|---|---|---|---|---|---|---|
| `UAT-FAC-01` | `P0` | Admin | `/facilities` · `/branches` | Tạo mới chi nhánh `UAT_CN_01` (đủ tên, địa chỉ, SĐT) → sửa địa chỉ/trạng thái → thử tạo lại trùng tên `UAT_CN_01`. | Tạo/sửa thành công (`201`/`200`, `1000`); trùng tên bị chặn `409` (`9996`). | **PASS** | Chi nhánh test #146 tạo `201/1000`, sửa `200/1000`, trùng tên `409/9996`. |
| `UAT-FAC-02` | `P0` | Admin | `/facilities` · `/departments` | Tạo khoa `UAT_Khoa_01` thuộc `UAT_CN_01` → lọc danh sách khoa theo `branch_id` → sửa tên/mô tả khoa. | Tạo/lọc/sửa thành công; trùng tên trong cùng chi nhánh bị chặn `409` (`9996`). | **PASS** | Khoa test #35 tạo `201/1000`, lọc thấy đúng khoa, sửa `200/1000`, trùng tên `409/9996`. |
| `UAT-FAC-03` | `P0` | Admin | `/facilities` · `/rooms` | Tạo phòng khám `UAT_Phong_01` gắn vào `UAT_Khoa_01` → lọc phòng theo `department_id` và `branch_id` → sửa tên phòng. | Phòng tự kế thừa đúng chi nhánh của khoa, lọc theo khoa trả về chính xác `UAT_Phong_01`. | **PASS** | Phòng #83 tạo `201/1000`, sửa `200/1000`, lọc theo khoa/chi nhánh trả đúng phòng và chi nhánh. |
| `UAT-FAC-04` | `P0 / NEG` | Admin | `/facilities` · `DELETE` | (a) Xóa `UAT_CN_01` khi vẫn còn `UAT_Khoa_01`/`UAT_Phong_01`; (b) Xóa phòng khám đã có nhân viên phân công hoặc đã có phiên khám. | Cả (a) và (b) bị chặn `409` (`1004` — FK `RESTRICT`), dữ liệu không bị xóa. | **PASS** | Xóa chi nhánh có khoa/phòng và xóa phòng đang gán nhân viên UAT đều bị `409/1004`. |
| `UAT-FAC-05` | `P0` | Admin | `/facilities` · `DELETE /departments/:id` | Xóa `UAT_Khoa_01` khi đang có `UAT_Phong_01` trực thuộc → kiểm tra lại `UAT_Phong_01` → sau đó xóa `UAT_Phong_01` và `UAT_CN_01` để dọn dữ liệu test. | Xóa khoa thành công, `UAT_Phong_01` vẫn tồn tại với `department_id = null` (`SET NULL`); dọn sạch phòng và chi nhánh test thành công. | **PASS** | Admin xóa khoa tổng hợp có phòng trực thuộc `200/1000`. Đọc lại phòng xác nhận `department_id=null`, giữ nguyên chi nhánh. Dọn hai dữ liệu tổng hợp còn lại thành công. BUG-03 đã đóng. |
| `UAT-FAC-06` | `P0` | Admin / Nhân viên `catalogs.write` | `/drugs` · `/catalogs/drugs` | Thêm 1 thuốc test (`UAT_THUOC_01`, tên thuốc, hoạt chất, nhóm điều trị hợp lệ) → tìm kiếm lại → cập nhật tên/hoạt chất. | Tạo/tìm/sửa thành công; mã thuốc không thay đổi khi sửa; trùng mã trả `409` (`9996`). | **PASS** | Thuốc tổng hợp tạo `201/1000`, tìm thấy theo mã, cập nhật `200/1000` với mã giữ nguyên. Tạo trùng khóa mã trả `409/9996`. BUG-04 đã đóng. |
| `UAT-FAC-07` | `P0 / NEG` | Bệnh nhân / Bác sĩ không có `facilities.write` | `/facilities` · `POST /branches` | Dùng tài khoản Bệnh nhân hoặc Bác sĩ (chỉ có `manage_medical_records`) cố truy cập `/facilities` hoặc gọi API tạo chi nhánh/khoa/phòng. | UI không hiển thị menu quản trị cơ sở; gọi trực tiếp API bị chặn `403` (`1009`). | **PASS** | Với bệnh nhân UAT, Chrome không hiện menu quản trị và chuyển `/facilities` về `/portal` trong phiên. API tạo chi nhánh trả `403/1009`. |

---

### Module 4 — Bộ tạo Mẫu Biểu Động 4 Tầng & Rẽ nhánh Điều kiện (`M04` — 7 cases)

| ID | Ưu tiên | Vai trò | Màn hình / API | Các bước thực hiện | Kết quả mong đợi | Trạng thái | Ghi chú BA |
|---|---|---|---|---|---|---|---|
| `UAT-FRM-01` | `P0` | Admin / Bác sĩ | `/templates` · `POST /templates` | Tạo mới 1 mẫu biểu động loại `BENH_AN` tên `UAT_Mau_Kham_01` (trạng thái ban đầu là nháp). | Tạo thành công (`201/1000`), hiển thị trong danh sách mẫu. | **PASS** | Bác sĩ tạo mẫu `BENH_AN` test #54 `201/1000`; API đọc lại đúng mẫu. |
| `UAT-FRM-02` | `P0` | Admin / Bác sĩ | `/templates` · `sections`, `questions` | Trong `UAT_Mau_Kham_01`, thêm tối thiểu 2 Phần (Section) và các câu hỏi đủ kiểu (Text, Number, Radio kèm Option `Có`/`Không`, Checkbox). | Cây 4 tầng `Template → Section → Question → Option` lưu và hiển thị đúng thứ tự. | **PASS** | Thêm hai phần, câu hỏi chọn một có lựa chọn, câu chữ, câu số và chọn nhiều đều `201/1000`; API cây mẫu đọc được `200/1000`. |
| `UAT-FRM-03` | `P0` | Admin / Bác sĩ | `/templates` (Logic rẽ nhánh & Live Preview) | Tạo 1 câu hỏi phụ (child question) gắn điều kiện hiển thị khi câu hỏi cha chọn `Có` → mở **Live Preview** → chọn `Không` rồi đổi sang `Có`. | Chọn `Không`: câu hỏi phụ ẩn; chọn `Có`: câu hỏi phụ lập tức hiển thị mà không tải lại trang. | **PASS** | Chrome Live Preview của mẫu nháp #55: chọn Không thì ẩn câu con, chọn Có thì hiện trong cùng trang. |
| `UAT-FRM-04` | `P0` | Admin / Bác sĩ | `/templates` · `POST /templates/:id/publish` | Công bố mẫu `UAT_Mau_Kham_01` sang trạng thái `DANG_DUNG`. | Trạng thái chuyển `DANG_DUNG`, mẫu xuất hiện trong danh sách chọn khi tạo hồ sơ bệnh án `TUY_CHINH`. | **PASS** | Mẫu #54 công bố `200/1000`, đọc lại đúng `DANG_DUNG` và dùng được để tạo hồ sơ #295. |
| `UAT-FRM-05` | `P1` | Bác sĩ 1 & Bác sĩ 2 | `/templates` · `PATCH /templates/:id/visibility`, `POST /templates/:id/copy` | (a) Bác sĩ 1 để mẫu `BENH_AN` ở chế độ `RIENG_TU` → Bác sĩ 2 kiểm tra danh sách (không thấy). (b) Bác sĩ 1 đổi sang `CONG_KHAI` → Bác sĩ 2 mở thấy và bấm **Sao chép mẫu**. | Đúng phạm vi riêng tư/công khai; Bác sĩ 2 sao chép thành bản riêng độc lập thành công (`fn_sao_chep_mau_cong_khai`). | — | |
| `UAT-FRM-06` | `P0` | Admin / Bác sĩ có quyền với mẫu | `/templates` · API section/question | Trên mẫu nháp riêng, sửa câu hỏi rồi xóa một câu hỏi chưa dùng. Trên mẫu đã công bố ở FRM-04, gọi `PUT /templates/questions/:id` và `DELETE /templates/questions/:id` trên câu hỏi của mẫu với cùng người có quyền. | Bản nháp sửa/xóa được. Mẫu đã công bố bị từ chối `409/1010` và cây câu hỏi vẫn giữ nguyên. | **PASS** | Mẫu nháp sửa và xóa câu hỏi `200/1000`; sửa câu hỏi mẫu đã công bố bị `409/1010`. |
| `UAT-FRM-07` | `P0 / NEG` | Bệnh nhân | `POST /templates` | Bệnh nhân cố gọi API tạo/sửa/xóa mẫu biểu động. | Bị từ chối `403` (`1009`). | **PASS** | Bearer bệnh nhân nhận `403/1009` ở cả POST, PUT và DELETE biểu mẫu. |

---

### Module 5 — Cổng Bệnh nhân: Sàng lọc Báo động đỏ & Tự khai báo (`M05` — 6 cases, `P1 / E2E`)

| ID | Ưu tiên | Vai trò | Màn hình / API | Các bước thực hiện | Kết quả mong đợi | Trạng thái | Ghi chú BA |
|---|---|---|---|---|---|---|---|
| `UAT-PT-01` | `P1` | Bệnh nhân 1 | `/portal` | Đăng nhập Bệnh nhân 1 kiểm tra màn hình **Tổng quan hôm nay**. | Hiển thị lời nhắc chấm UAS7/AAS hôm nay, lối tắt hồ sơ gần nhất, thông báo chưa đọc, không hiện menu nhân viên. | — | |
| `UAT-PT-02` | `P1` | Bệnh nhân 1 | `/portal/screening` · `POST /red-flag-screenings` | (a) Tick **Có** 1 trong 4 dấu hiệu nguy hiểm → gửi. (b) Làm lượt mới chọn **Không** cả 4 dấu hiệu → gửi. | (a) Trả `NGUY_CO_PHAN_VE`, hiển thị cảnh báo, **không** mở nút đi tiếp tự khai báo; (b) Trả `CHUYEN_BUOC_1`, mở liên kết tiếp tục tự khai báo. | — | |
| `UAT-PT-03` | `P1` | Bệnh nhân 1 | `/portal/consultations/new` · `POST /patient-consultations` | Tạo 1 khai báo loại `MAN` (điền thời gian khởi phát, tiền sử gia đình `Co` + ghi rõ, tiền sử bản thân theo cặp) → gửi. | Tạo hồ sơ thành công (`201/1000`), trạng thái `draft` (`pending`), xuất hiện trong `/portal/records` và trong hàng đợi bác sĩ. | — | |
| `UAT-PT-04` | `P1 / NEG` | Bệnh nhân 1 | `/portal/consultations/new` · `POST/PATCH /patient-consultations` | Gửi tiền sử bản thân/gia đình vi phạm quy tắc cặp (VD: chọn `true`/`Co` nhưng để trống `_ghi_ro`, hoặc `false` nhưng vẫn nhập `_ghi_ro`). | Bị chặn `400` (`1004`), báo lỗi rõ ngay trước khi chạm SQL. | — | |
| `UAT-PT-05` | `P1` | Bệnh nhân 1 | `/portal/records/:id` · `PATCH /patient-consultations/:id` | Khi bác sĩ **chưa** nhận ca: sửa thông tin khai báo ban đầu + tải thêm 1 ảnh tổn thương hợp lệ. | Cập nhật thành công (`1000`), tải ảnh thành công. | — | |
| `UAT-PT-06` | `P1` | Bệnh nhân 1 | `PATCH /medical_records/:id/status` | Tạo một khai báo `CAP` tổng hợp khác, còn `draft` và chưa có phiên khám. Dùng Bearer chủ hồ sơ gửi `{ "status": "cancelled", "reason": "Kết thúc ca thử" }`. | `200/1000`, hồ sơ hiện `cancelled` khi đọc lại và không còn trong hàng đợi. | — | |

---

### Module 6 — Hàng đợi Tiếp nhận, Nhận ca Nguyên tử & Tiếp nhận Tại quầy (`M06` — 6 cases)

| ID | Ưu tiên | Vai trò | Màn hình / API | Các bước thực hiện | Kết quả mong đợi | Trạng thái | Ghi chú BA |
|---|---|---|---|---|---|---|---|
| `UAT-QUE-01` | `P0` | Bác sĩ 1 / Điều dưỡng có quyền đọc hàng đợi | `/consultations/queue` hoặc `/emr` · `GET /patient-consultations/queue` | Mở hàng đợi bằng tài khoản nhân viên có cả `patients.write` và `records.write`, đối chiếu ID ca `MAN` chờ nhận từ mục 2.3. | Ca xuất hiện với thông tin tóm tắt. Kiểm tra DTO hàng đợi không chứa ảnh hay hồ sơ chi tiết. Nếu dùng UI, đối chiếu badge tại mục hàng đợi hiển thị theo vai trò. | **PASS** | Bác sĩ và điều dưỡng đều đọc hàng đợi `200/1000`; tìm thấy hồ sơ UAT #291 trước nhận ca. |
| `UAT-QUE-02` | `P0` | Bác sĩ 1 | `/consultations/queue` hoặc `/emr` · `POST /patient-consultations/:id/accept` | Chọn ca tổng hợp chờ nhận, ngày khám và phòng cùng chi nhánh (nếu chọn phòng), rồi nhận ca. | `201/1000` với `record_id`, `visit_id`, `status: draft`. Hồ sơ rời hàng đợi chung, xuất hiện ở danh sách ca được phân công và có đúng một phiên khám đầu. | **PASS** | Bác sĩ nhận #291 `201/1000`, phiên đầu #170; đọc lại hàng đợi xác nhận #291 đã rời danh sách. |
| `UAT-QUE-03` | `P0 / NEG` | Bác sĩ 1 và 2 | `POST /patient-consultations/:id/accept` | Dùng ca chờ riêng, hai Bearer bác sĩ và hai request hợp lệ gửi gần như cùng lúc. Đối chiếu lịch sử phiên sau khi cả hai trả về. | Một request `201/1000`, một request `409/1004`. Chỉ có một phiên khám đầu gắn với bác sĩ thắng. | **PASS** | Hai bác sĩ gửi đồng thời trên #292. Một `201/1000`, một `409/1004`; đọc lại chỉ có một phiên. |
| `UAT-QUE-04` | `P0 / NEG` | Bệnh nhân 1 | `PATCH /patient-consultations/:id` | Ngay sau QUE-02, trước khi hoàn tất ca, dùng Bearer chủ hồ sơ gửi `{ "record": { "thoi_gian_khoi_phat_tuan": "9.00" } }` cho hồ sơ vừa được nhận. | `409/1004`, nội dung tự khai giữ nguyên. Nếu kiểm thêm giao diện Portal, phần tự khai chỉ đọc. | **PASS** | Bệnh nhân gửi chuỗi thập phân hợp lệ sau nhận ca #291, bị `409/1004`. Đọc lại tự khai giữ nguyên `8.00`. |
| `UAT-QUE-05` | `P0` | Bác sĩ 1 | `/patients/new` · `POST /intakes` | Tại màn hình Tiếp nhận mới, điền bệnh nhân tổng hợp, chọn `CAP` và ngày khám; nếu chọn phòng, dùng phòng cùng chi nhánh. | Tạo nguyên tử bệnh nhân, hồ sơ `CAP` và phiên đầu của bác sĩ gọi, `201/1000`. Ghi ID hồ sơ và phiên để kiểm EMR. | **PASS** | `POST /intakes` trả `201/1000`, tạo hồ sơ CAP #294 và phiên đầu #172. |
| `UAT-QUE-06` | `P1` | Bác sĩ 1 | `/patients/first-contact` | Với 1 bệnh nhân mới đăng ký ở `/register` (chưa từng có hồ sơ): nhập đúng cặp `username + phone` để tra cứu → tiếp nhận lần đầu; sau đó thử tra cứu lại đúng cặp đó. | Lần 1 tra cứu ra đúng bệnh nhân và tiếp nhận thành công (`201`); lần 2 (hoặc nhập sai phone) trả cùng `404` (`9992`), không lộ danh bạ. | — | |

---

### Module 7 — Bàn khám EMR: Phân loại, Hồ sơ `CAP` / `MAN` / `TUY_CHINH`, Tái khám & Đóng/Hủy (`M07` — 12 cases)

| ID | Ưu tiên | Vai trò | Màn hình / API | Các bước thực hiện | Kết quả mong đợi | Trạng thái | Ghi chú BA |
|---|---|---|---|---|---|---|---|
| `UAT-EMR-01` | `P0` | Bác sĩ 1 | `/emr/:id` · `PATCH /medical-records/:id/status` | Mở hồ sơ `MAN` đã nhận ở `UAT-QUE-02` → bấm **Bắt đầu khám** (`draft → in_progress`). | Trạng thái chuyển `in_progress`, ghi nhận `thoi_diem_kham_lan_dau` (kiểm tra các thao tác sau không làm thay đổi mốc thời gian này). | **PASS** | Bác sĩ bắt đầu khám ca #291 `200/1000` trên phiên #170. Ca có thể tiếp tục lập phiên tái khám. |
| `UAT-EMR-02` | `P0` | Bác sĩ 1 | `/emr/:id` · `medrec01` / `medrec02` | Chạy bộ câu hỏi phân loại (`classify-questions` → `classify`) để nhận gợi ý loại bệnh án → trên thẻ đối chiếu bấm **Xác nhận chốt phân loại** (`confirm-classification`). | Lưu phiếu phân loại thành công, hiển thị rõ đối chiếu `loai_goi_y` vs `loai_bac_si_chot`. | **PASS** | API đọc câu hỏi, phân loại với các lựa chọn của mẫu đang dùng, chốt hồ sơ #291 và đọc lại đối chiếu đều `200/1000`. |
| `UAT-EMR-03` | `P1` | Bác sĩ 1 | `/emr/:id` (Patient Banner & Stepper `MAN`) | Kiểm tra Patient Banner trên hồ sơ của Bệnh nhân 1 (người có lượt báo động đỏ ở `UAT-PT-02`) và đi qua Stepper `2.1`–`2.6` (8 hình thái sẩn phù SVG, tiền sử, hoàn cảnh dị ứng, đợt trước, sinh hiệu) → bấm lưu nháp đa bảng. | Banner hiển thị đúng cảnh báo phản vệ/dị ứng/pill điểm chuẩn EAACI (`HSS7 – Sẩn phù`, `ISS7 – Ngứa`, `UAS7`, `UCT`, `DLQI`); lưu nháp đa bảng nguyên tử thành công, tải lại trang giữ đủ dữ liệu. | — | |
| `UAT-EMR-04` | `P0` | Bác sĩ 1 | `/emr/:id` (Hồ sơ `CAP`) | Mở hồ sơ `CAP` tạo ở `UAT-QUE-05` → bắt đầu khám → nhập tiền sử bản thân, nhiễm trùng, dấu hiệu sinh tồn, chi tiết tổn thương cấp tính → lưu. | Lưu thành công (`1000`), hiển thị đầy đủ trong lịch sử phiên khám. | **PASS** | CAP #296 bắt đầu khám, lưu tiền sử, nhiễm trùng, sinh hiệu và chi tiết tổn thương `200/1000`; đọc lại workspace `200/1000`. |
| `UAT-EMR-05` | `P0` | Bác sĩ 1 | `POST /medical_records` · `GET/PUT /medical_records/:id/answers` · `POST /medical_records/:id/forms/:formId/submit` | Tạo `TUY_CHINH` gắn mẫu đã công bố mà Bác sĩ 1 được phép dùng. Chuẩn bị phiên khám đang mở của bác sĩ. Trả lời câu cha theo nhánh hiển thị câu con, lưu nháp, đọc lại rồi nộp phiếu theo `formId`. | Hồ sơ gắn đúng mẫu. Dữ liệu đọc lại khớp với phiên khám, khi nộp phiếu chuyển `DA_NOP`. | **PASS** | Tạo `TUY_CHINH` #295 từ mẫu #54 `201/1000`. Lưu, đọc lại và nộp phiếu `200/1000`; đọc lại có đáp án UAT và `DA_NOP`. |
| `UAT-EMR-06` | `P0` | Bác sĩ 1 | `/emr/:id` · `POST /medical-records/:id/visits` | Trên hồ sơ `MAN` đang mở, tạo thêm **Phiên tái khám lần 2** → kiểm tra số lần khám tự tăng. | Tạo thành công phiên khám `so_lan_kham = 2` gắn đúng Bác sĩ 1; giữ nguyên lịch sử phiên 1. | **PASS** | Thêm tái khám #171 `201/1000`. Đọc lại hồ sơ #291 có phiên #170 lần 1 và #171 lần 2, cùng bác sĩ. |
| `UAT-EMR-07` | `P0` | Bác sĩ 1 | `/patients` · `GET /doctor/patients/search` | Tìm kiếm bệnh nhân theo từ khóa tên/SĐT, giới tính, năm sinh; | Trả đúng danh sách khớp bộ lọc. | **PASS** | Tìm đúng bệnh nhân CAP tổng hợp theo từ khóa, giới tính nam và năm sinh 2000; `200/1000` với kết quả khớp. |
| `UAT-EMR-08` | `P1` | Bác sĩ 1 | `/emr/:id` (In A4 & Cảnh báo nháp) | (a) Bấm **In bệnh án A4** xem bố cục xem trước in; (b) Nhập dở 1 trường chưa bấm lưu → bấm **Đăng xuất**. | (a) Bản in A4 sạch, đầy đủ thông tin lâm sàng; (b) Hệ thống hiện hộp thoại cảnh báo có bản nháp EMR chưa lưu trước khi đăng xuất. | — | |
| `UAT-EMR-09` | `P0` | Bác sĩ 1 | `/emr/:id` · `PATCH /medical-records/:id/status` (`completed`) | Trên hồ sơ `CAP` (`UAT-QUE-05`), bấm **Hoàn tất hồ sơ** (`in_progress → completed`). | Hồ sơ chuyển `completed`; toàn bộ nút sửa/kê đơn/thêm phiên/upload chuyển khóa chỉ đọc. | **PASS** | Hoàn tất CAP #294 `200/1000`; đọc lại `completed`. Các thao tác ghi tiếp bị chặn ở EMR-10. |
| `UAT-EMR-10` | `P0 / NEG` | Bác sĩ 1 | Hồ sơ `completed` | Thử gọi API sửa nội dung lâm sàng, thêm phiên tái khám, kê đơn thuốc, tải/xóa ảnh hoặc đổi trạng thái ngược lại `in_progress` trên hồ sơ đã `completed`. | Mọi thao tác ghi đều bị chặn `409` (`1010` hoặc `1004`), không cho mở lại ca. | **PASS** | Mở lại, thêm phiên, kê đơn, sửa workspace và upload trên CAP đã đóng đều `409/1010`. Xóa ảnh tổng hợp #146 sau khi đóng CAP #296 cũng `409/1010`. |
| `UAT-EMR-11` | `P0 / NEG` | Bác sĩ 2 | Hồ sơ của Bác sĩ 1 | Đăng nhập **Bác sĩ 2** (chưa được phân công trên hồ sơ của Bác sĩ 1) → thử đọc `GET /medical-records/:id`, sửa nội dung, kê đơn hoặc đóng hồ sơ đó. Dùng đúng route chuẩn có dấu gạch ngang. | Bị từ chối `403` (`1009`) hoặc `404` (`9992`), dữ liệu và trạng thái hồ sơ của Bác sĩ 1 giữ nguyên. Phạm vi đọc rộng hơn trên adapter được ghi ở BRD mục 6.4. | **PASS** | Bác sĩ khác thử đọc, đóng và kê đơn trên #291 bằng route chuẩn đều bị `404/9992`. |
| `UAT-EMR-12` | `P0` | Admin có `accounts.write` | `DELETE /medical_records/:id` (`medrec14`) | Dùng hồ sơ tổng hợp riêng đang chờ. Gửi JSON `{ "reason": "Kết thúc ca thử" }`, sau đó đối chiếu danh sách hồ sơ và hàng đợi bằng các tài khoản có quyền. | `200/1000`; hồ sơ chuyển `cancelled`, rời hàng đợi. Hồ sơ và lịch sử vẫn tồn tại theo phạm vi đọc. | **PASS** | Admin hủy mềm CAP tổng hợp riêng qua `medrec14` `200/1000`; bệnh nhân đọc lại đúng `cancelled`, hồ sơ vẫn còn. |

---

### Module 8 — Chỉ định & Kết quả Cận lâm sàng (CLS) + Đơn thuốc (`M08` — 9 cases)

| ID | Ưu tiên | Vai trò | Màn hình / API | Các bước thực hiện | Kết quả mong đợi | Trạng thái | Ghi chú BA |
|---|---|---|---|---|---|---|---|
| `UAT-CLX-01` | `P0` | Bác sĩ 1 | `/emr/:id` (Tab CLS) · `GET /lab-requests/catalog`, `POST /lab-requests` | Chọn 2 hạng mục xét nghiệm từ danh mục CLS (VD: Công thức máu, IgE toàn phần; 1 mục đánh dấu khẩn) → lập phiếu chỉ định trên hồ sơ `MAN` đang mở. | Tạo phiếu thành công (`201/1000`), hiển thị danh sách mục đang chờ + huy hiệu khẩn. | **PASS** | Đọc danh mục MAN `200/1000`, tạo phiếu `KHAN` #37 trên phiên #170 `201/1000`. |
| `UAT-CLX-02` | `P0` | Bác sĩ 1 | `/emr/:id` (Tab CLS) · Hủy mục/phiếu chỉ định | Tạo thêm 1 phiếu chỉ định phụ rồi bấm hủy 1 mục hoặc cả phiếu (khi chưa trả kết quả). | Hủy thành công, lưu vết kiểm toán hủy hiển thị rõ trên EMR. | **PASS** | Hủy mục và hủy phiếu CLS tổng hợp #37 đều `200/1000`. |
| `UAT-CLX-03` | `P0` | Bác sĩ 1 | `POST /medical-records/:id/visits/:visitId/labs` | Trên phiên `MAN` đang mở của bác sĩ, nhập bộ kết quả hợp lệ theo loại hồ sơ, có một giá trị thập phân với tối đa 4 chữ số sau dấu phẩy, rồi đọc lại kết quả trong hồ sơ. | `201/1000`, giá trị đọc lại đúng giá trị đã nhập, kết quả gắn đúng phiên khám. | **PASS** | Nhập kết quả phiên #170 `201/1000`; lịch sử `200/1000`, WBC đọc lại đúng `5.6789`. |
| `UAT-CLX-04` | `P0` | Bác sĩ 1 | `/emr/:id` · `POST /medical-records/:id/visits/:visitId/prescriptions` | Trên phiên được phân công, tạo đơn có một thuốc danh mục và một thuốc bổ sung. Điền liều và thời gian dùng cho cả hai, lưu rồi mở lại danh sách đơn. | `201/1000`; đơn gắn đúng hồ sơ/phiên và giữ cả hai dòng thuốc với đúng liều, thời gian. | **PASS** | Tạo đơn trên phiên #170 với một thuốc danh mục UAT và một thuốc nhập tay `201/1000`; đọc lại đủ hai dòng. |
| `UAT-CLX-05` | `P0 / NEG` | Bác sĩ 1 | `POST /prescriptions` | Thử kê đơn: (a) `items` rỗng; (b) thiếu `dosage` hoặc `duration`; (c) gửi field không hỗ trợ `frequency` hoặc `instruction`. | (a)/(b) bị chặn `400` (`1002`); (c) bị chặn `400` (`1004`). | **PASS** | Dùng đúng payload adapter: danh sách rỗng và thiếu liều/thời gian `400/1002`; gửi `frequency` `400/1004`. |
| `UAT-CLX-06` | `P1` | Bác sĩ 1 | `/emr/:id` · `PATCH .../prescriptions/:prescriptionId/cancel` | Tạo 1 đơn thuốc phụ ở trạng thái `DANG_DIEU_TRI` → bấm **Hủy đơn** → thử bấm hủy lại lần 2. | Lần 1 chuyển `HUY` (`200/1000`); lần 2 bị chặn `409` (`1004`). | — | |
| `UAT-CLX-07` | `P1` | Bệnh nhân 1 | `/portal/records/:id` | Bệnh nhân 1 mở hồ sơ kiểm tra đơn thuốc, kết quả CLS, hộp cảnh báo ngừng thuốc → bấm **In phiếu hướng dẫn điều trị A4**. | Hiển thị đúng tên thuốc (`ten_thuoc`), liều/thời gian, cảnh báo ngừng thuốc rõ ràng, bản in A4 đầy đủ; không có nút sửa/hủy đơn. | — | |
| `UAT-CLX-08` | `P0 / NEG` | Bệnh nhân 1 | `POST /prescriptions`, `POST /lab-requests` | Bệnh nhân 1 cố gọi API kê đơn thuốc hoặc lập phiếu chỉ định CLS. | Bị chặn `403` (`1009`). | **PASS** | Bearer bệnh nhân gọi tạo đơn thuốc và phiếu CLS đều nhận `403/1009`. |
| `UAT-CLX-09` | `P1` | Bác sĩ 1 | `PATCH /medical-records/:id/workspace` (`lab_result.auto_fulfill_orders`) | Giữ một mục chỉ định ở `CHO_KET_QUA`. Trên cùng hồ sơ điền giá trị thật của xét nghiệm tương ứng và bật tự cập nhật mục chỉ định khi lưu kết quả. | Kết quả được lưu; `fulfilled_lab_items` phản ánh các mục khớp vừa được xử lý. Đọc lại phiếu, mục có kết quả chuyển trạng thái và mục chờ còn lại giữ nguyên. | — | |

---

### Module 9 — Theo dõi UAS7, Chu kỳ 7 ngày & Các Thang đo Mạn tính (`M09` — 10 cases)

| ID | Ưu tiên | Vai trò | Màn hình / API | Các bước thực hiện | Kết quả mong đợi | Trạng thái | Ghi chú BA |
|---|---|---|---|---|---|---|---|
| `UAT-UAS-01` | `P0` | Bệnh nhân 1 | `/portal/uas` · `GET /uas7-scores/eligibility` | Bệnh nhân 1 (có hồ sơ `MAN` đang mở) gọi API eligibility bằng Bearer của bệnh nhân. Có thể mở trang Nhật ký UAS7 để đối chiếu giao diện. | Xác nhận đủ điều kiện chấm điểm; giao diện hiển thị đúng nhãn **`HSS` = Sẩn phù (0..3)** và **`ISS` = Ngứa (0..3)**. | **PASS** | Eligibility `200/1000` và `eligible=true` trên MAN #288. Chrome hiển thị Sẩn phù và Ngứa. |
| `UAT-UAS-02` | `P1` | Bệnh nhân 1 | `/portal/uas` · `POST /medical-records/:id/uas-cycles` | Tạo 1 chu kỳ theo dõi 7 ngày bắt đầu từ hôm nay (`Asia/Ho_Chi_Minh`) → thử tạo thêm 1 chu kỳ trùng khoảng ngày. | Lần 1 tạo thành công (`ngay_ket_thuc = ngay_bat_dau + 6`); lần 2 bị chặn chồng lấn `409` (`1004`). | — | |
| `UAT-UAS-03` | `P0` | Bệnh nhân 1 | `/portal/uas` · `POST /uas/daily`, `POST /uas7-scores` | Chọn `HSS = 2`, `ISS = 3` (tùy chọn gắn chu kỳ vừa tạo và trạng thái dùng thuốc) cho ngày hôm nay → bấm Lưu. | Lưu thành công (`201/1000`), DB tự tính tổng ngày `diem_uas_ngay = 5`, hiển thị ngay trên lịch sử & biểu đồ. | **PASS** | Adapter ghi `201/1000` với HSS 2, ISS 3, tổng 5. API lịch sử `200` đọc lại đúng ngày và hồ sơ, điểm 5 hiển thị trên Chrome. |
| `UAT-UAS-04` | `P0 / NEG` | Bệnh nhân 1 hoặc bệnh nhân UAT chỉ có `CAP` | `POST /uas7-scores` | Dùng payload `medical_record_id`, `score_date`, `iss7`, `hss7`. Gửi riêng từng biến thể: (a) điểm lần hai hôm nay sau UAS-03; (b) ngày hôm qua; (c) `iss7=4` hoặc gửi `note`; (d) ID hồ sơ `CAP` đang mở bằng Bearer chủ hồ sơ, với điểm và ngày hợp lệ. | (a) `409/1010`; (b)/(c) `400/1004`; (d) `409/9994`. Không sinh điểm mới. | **PASS** | Trùng ngày `409/1010`; ngày hôm qua, điểm vượt giới hạn và note lần lượt `400/1004`; bệnh nhân chỉ có CAP #289 nhận `409/9994`. |
| `UAT-UAS-05` | `P0` | Bác sĩ 1 | `GET /uas7-scores/week/:patientId?start_date=YYYY-MM-DD` | Chọn bệnh nhân và khoảng tuần có dữ liệu biết trước ở mục 2.3. Cộng các điểm ngày trong đúng khoảng 7 ngày đã chọn. | `200/1000`; `week_score` bằng tổng đã tính, `completed_days` đúng số ngày đã ghi và có `severity_label`. Đối chiếu tổng chính thức theo chu kỳ ở UAS-10. | **PASS** | Bác sĩ đọc bệnh nhân test #749. Tuần 15–21/12 trả tổng 5, 1 ngày, mức Rất nhẹ; tuần trước đó không chứa ngày ghi điểm trả 0 ngày và tổng 0. Cả hai `200/1000`. |
| `UAT-UAS-06` | `P1` | Bác sĩ 1 | `/emr/:id` · `POST .../uas-assessments`, `POST .../remind-diary` | (a) Bác sĩ 1 lưu bản đánh giá mức độ hoạt động bệnh UAS7 trên phiên `MAN`; (b) Bấm nút **Nhắc nhật ký 1-chạm** → kiểm tra hộp thông báo của Bệnh nhân 1. | (a) Lưu đánh giá thành công, hiển thị lại trong lịch sử; (b) Bệnh nhân 1 nhận được thông báo nhắc chấm nhật ký kèm deep-link `/portal/uas`. | — | |
| `UAT-UAS-07` | `P1` | Bệnh nhân 1 | `/portal/uas` · `POST /aas/daily` | Ghi nhật ký phù mạch **AAS** hôm nay (`co_dot_sung_phu = true` + đủ 4 điểm `0..3`) → tải lại trang kiểm tra trạng thái khóa. | Lưu thành công, DB tự tính `diem_aas_ngay`; tải lại trang form bị khóa không mời tạo trùng; bác sĩ thấy bản ghi chỉ đọc trên EMR. | — | |
| `UAT-UAS-08` | `P1` | Bác sĩ 1 | `/emr/:id` · `POST .../proms` | Trên phiên khám `MAN`, nhập thang đo **PROMs** (`uct_diem = 10`, `dlqi_diem = 8`) → lưu và kiểm tra biểu đồ xu hướng kép `UAS7 vs UCT` ở tab Tái khám. | Lưu thành công (`201/1000`); biểu đồ kép hiển thị đúng điểm và delta. | — | |
| `UAT-UAS-09` | `P1` | Bác sĩ 1 | `/emr/:id` · `GET /catalogs/provocation-types`, `POST .../provocation-tests` | Trên phiên khám `MAN`, mở mục **Nghiệm pháp kích thích (CIndU)**, thử bộ đếm ngược `thoi_gian_chuan`, nhập 1 hạng mục (`Duong tinh` + ngưỡng + đơn vị đo + NRS `0..10`) → lưu → thử tạo phiên thứ 2 trên cùng lần khám. | Lưu thành công (`201/1000`); tạo trùng trên cùng phiên khám bị chặn `409` (`1004`). | — | |
| `UAT-UAS-10` | `P1` | Bác sĩ 1 | `GET /medical-records/:id/uas-cycles/:cycleId/summary` | Dùng chu kỳ có nhật ký gắn với đúng hồ sơ `MAN` được phân công. Đọc một tuần đủ và một tuần thiếu ngày hợp lệ đã chuẩn bị. | Tổng theo hồ sơ và nhóm dùng thuốc khớp dữ liệu. `uas7_chinh_thuc_trong_ho_so` bằng tổng điểm khi đủ 7 ngày hợp lệ và là `null` ở tuần thiếu. | — | |

---

### Module 10 — Kho Ảnh Y tế Riêng tư, Tổn thương da 3 Mốc & Cổng AI Proxy (`M10` — 9 cases)

| ID | Ưu tiên | Vai trò | Màn hình / API | Các bước thực hiện | Kết quả mong đợi | Trạng thái | Ghi chú BA |
|---|---|---|---|---|---|---|---|
| `UAT-MED-01` | `P0` | Bệnh nhân 1 / Bác sĩ 1 | `/portal/records/:id` hoặc `/emr/:id` · `POST /image-attachments/upload` | Tải lên 1 ảnh JPEG/PNG hợp lệ (`< 5 MiB`) kèm `category` & `description` vào hồ sơ `MAN` đang mở → bấm xem ảnh. | Tải lên thành công (`201/1000`), hiển thị ảnh qua luồng binary có xác thực (`Cache-Control: private, no-store`), JSON phản hồi **không** lộ `file_path` hay URL công khai. | **PASS** | Ảnh #142 tải lên `201/1000`; đọc metadata `200`, URL tương đối có xác thực và không có `file_path`; binary `200 image/png`, `private, no-store`. |
| `UAT-MED-02` | `P0` | Bệnh nhân 1 / Bác sĩ 1 | `POST /image-attachments/upload-multiple` | Tải gộp 2–3 ảnh hợp lệ cùng lúc; sau đó thử gửi **11 ảnh** cùng lúc. | 2–3 ảnh tải gộp nguyên tử thành công (`201/1000`); gửi `> 10` ảnh bị chặn `400` (`1008`). | **PASS** | Batch 3 ảnh #143–145 trả `201/1000` và đủ 3 kết quả. Batch 11 ảnh bị từ chối `400/1008`. |
| `UAT-MED-03` | `P0 / NEG` | Bệnh nhân 1 / Bác sĩ 1 | Upload ảnh | Thử tải lên: (a) ảnh dung lượng `> 5 MiB`; (b) file `.txt`/`.pdf` hoặc đổi đuôi `.txt` thành `.jpg` (giả mạo chữ ký ảnh); (c) tải ảnh không có `medical_record_id`. | (a) `413` (`1006`); (b) `415`/`400` (`1003`/`1002`); (c) `400` (`1002`). | **PASS** | Vượt 5 MiB `413/1006`; MIME sai `415/1003`; giả đuôi PNG `400/1003`; thiếu ID hồ sơ `400/1002`. |
| `UAT-MED-04` | `P0` | Bệnh nhân 1 / Bác sĩ 1 | `/portal/records/:id` hoặc `/emr/:id` · `/lesion-episodes`, `/lesion-locations` | Trên hồ sơ `MAN` đang mở: Tạo 1 **Đợt tổn thương** (`UAT_Dot_01`) → Tạo 1 **Vị trí cơ thể** (`Cẳng tay trái`) thuộc đợt đó. | Tạo lần lượt thành công (`201/1000`), hiển thị theo cây 3 tầng Đợt → Vị trí. | **PASS** | Tạo đợt #118 và vị trí #83 đều `201/1000`; đọc lại `200` xác nhận liên kết đúng đợt. |
| `UAT-MED-05` | `P0` | Bệnh nhân 1 / Bác sĩ 1 | `/lesion-photos` | Gắn ảnh đã tải ở `UAT-MED-01` vào vị trí `Cẳng tay trái` với mốc **`start`**, `taken_at` ISO 8601 có múi giờ, điểm ngứa/đau/rát (`0..10`), số sẩn → gắn hai ảnh khác của cùng hồ sơ lần lượt ở **`peak`** và **`normal`**. | Tạo ba ảnh theo mốc tiến triển thành công; hiển thị đúng trên bảng tiến triển 3 mốc `start → peak → normal` ở EMR. | **PASS** | Tạo start/peak/normal đều `201/1000`, đọc API đủ ba mốc. Chrome của bác sĩ đã phân công hiển thị timeline ảnh của hồ sơ #288. |
| `UAT-MED-06` | `P0 / NEG` | Bệnh nhân 1 / Bác sĩ 1 | `DELETE /image-attachments/:id`, `DELETE /lesion-episodes/:id`, `POST /lesion-photos` | (a) Xóa ảnh đang được gắn vào `anhchuptonthuong`; (b) Xóa đợt tổn thương khi vẫn còn vị trí/ảnh con; (c) Gửi `taken_at` thiếu múi giờ hoặc gửi `context_tags`/`local_auas`. | (a)/(b) bị chặn `409` (`1004` — FK `RESTRICT`); (c) bị chặn `400` (`1004`). | **PASS** | Xóa ảnh đang tham chiếu và đợt còn vị trí đều `409/1004`; thời điểm thiếu offset và `context_tags` đều `400/1004`. |
| `UAT-MED-07` | `P0` | Người tải lên | `DELETE /image-attachments/:id` | Xóa 1 ảnh phụ **chưa** gắn vào tổn thương nào trên hồ sơ còn đang mở (và thử dùng tài khoản khác không phải người tải lên để xóa). | Người tải lên xóa thành công (`1000`); người khác xóa bị chặn `403` (`1009`). | **PASS** | Tài khoản B xóa ảnh phụ #145 bị `403/1009`; người tải lên xóa đúng ảnh phụ này thành công `200/1000`. |
| `UAT-MED-08` | `P1` | Bác sĩ 1 | `/emr/:id` (Gallery & Độ mờ ảnh) | Tải 1 ảnh mờ kiểm tra cảnh báo độ sắc nét (`diem_do_mo`), mở **Gallery đối chiếu ảnh song song** trên EMR. | Hiển thị đúng điểm/cảnh báo ảnh mờ và so sánh 2 ảnh song song mượt mà. | — | |
| `UAT-MED-09` | `P1` | Bác sĩ 1 | `/emr/:id` · `POST .../ai-analyze`, `POST /ai/predict/image` | Bấm nút **Phân tích AI 1-chạm** trên ảnh hồ sơ (trong môi trường chưa cấu hình `AI_PREDICT_URL`, hoặc có cấu hình dịch vụ AI của nhóm AI). | Nếu chưa có `AI_PREDICT_URL`: trả `503` (`9999`) và hiển thị thông báo an toàn, không crash màn hình. Nếu đã cắm AI thật: trả kết quả phân tích từ upstream. | — | |

---

### Module 11 — Thông báo, Thiết bị Push, Thống kê `/analytics`, `/system` & Bảo mật Chéo (`M11` — 9 cases)

| ID | Ưu tiên | Vai trò | Màn hình / API | Các bước thực hiện | Kết quả mong đợi | Trạng thái | Ghi chú BA |
|---|---|---|---|---|---|---|---|
| `UAT-SYS-01` | `P1` | Bệnh nhân 1 | `/portal/notifications` · `GET /notifications`, `PUT .../read`, `DELETE` | Mở hộp thông báo sau khi Bác sĩ 1 nhận ca/kê đơn/nhập CLS → kiểm tra badge số chưa đọc → đánh dấu đã đọc 1 thông báo → đánh dấu đã đọc tất cả → xóa 1 thông báo. | Thấy đủ thông báo tự động phát ra; badge giảm tương ứng; bấm vào thông báo mở đúng deep-link (`/portal/records/:id` hoặc `/portal/uas`); xóa thành công. | — | |
| `UAT-SYS-02` | `P1` | Bệnh nhân 1 | Postman · `POST /notifications/register_token` | Gửi `{ "fcm_token": "UAT_TEST_DEVICE_<ma_dot>", "provider": "FCM", "platform": "WEB" }` bằng Bearer của bệnh nhân (cũng chấp nhận alias `device_type`). Dùng token thử khác nhau theo đợt. | `201/1000`, trả `device_id`, `registered: true` cùng các trường Sheet (`id`, `user_id`, `fcm_token`, `device_type`, `created_at`, `updated_at`). Ghi `device_id` để chạy `SYS-09` (màn hình liệt kê `GET /notifications/devices` chỉ trả `token_preview` đã che). | — | |
| `UAT-SYS-03` | `P1` | Admin & Bác sĩ 1 | `/analytics` · `GET /analytics/overview` | Mở trang **Thống kê** bằng Admin và Bác sĩ 1; kiểm tra 4 nhóm biểu đồ SVG. | Tải nhanh, số liệu khớp thực tế các hồ sơ/CLS/phân loại/UAS7, **tuyệt đối không lộ họ tên/SĐT/PII bệnh nhân**. | — | |
| `UAT-SYS-04` | `P1` | Admin, Bác sĩ và Bệnh nhân | `/system` · `GET /api/v1/openapi.json` | Mở `/system` bằng từng vai trò. Gọi API OpenAPI riêng bằng Bearer Admin, bác sĩ và bệnh nhân. | Admin xem trạng thái HTTP và duyệt đặc tả. Bác sĩ và bệnh nhân thấy thông báo trang chỉ dành cho Admin. Gọi API trực tiếp: nhân viên nhận `200/1000`, bệnh nhân nhận `403/1009`. Đối chiếu số paths với build đang test (baseline 169). | — | |
| `UAT-SYS-05` | `P0 / NEG` | Bệnh nhân 2 | Chặn truy cập chéo (IDOR) | Lấy `record_id`, `attachment_id`, `patient_id` của **Bệnh nhân 1** → dùng phiên **Bệnh nhân 2** gọi đọc hồ sơ, tải ảnh binary (`view/:id`), xem lịch sử UAS7 hoặc sửa khai báo của Bệnh nhân 1. | Tất cả đều bị chặn `403` (`1009`) hoặc `404` (`9992`), tuyệt đối không lộ dữ liệu hay ảnh của Bệnh nhân 1. | **PASS** | Bệnh nhân B: hồ sơ A `404/9992`, binary ảnh A `403/1009`, UAS A `403/1009`, sửa tự khai A với thời gian hợp lệ `404/9992`. Đọc lại tự khai A giữ nguyên. |
| `UAT-SYS-06` | `P0 / NEG` | Điều dưỡng | Phân vùng giao diện theo vai trò | Đăng nhập **Điều dưỡng** → kiểm tra menu sidebar và thử gõ trực tiếp URL `/admin`, `/facilities`, `/system`. | Menu chỉ hiển thị đúng nhóm hỗ trợ lâm sàng (`/patients`, `/consultations/queue`, `/medical-records`); các API quản trị trả `403` (`1009`). | **PASS** | Chrome điều dưỡng hiển thị nhóm Bệnh nhân/Hàng đợi/Hồ sơ và chặn mở trực tiếp `/admin`, `/facilities`, `/system`. API quản trị trả `403/1009`. |
| `UAT-SYS-07` | `P0 / NEG` | Bệnh nhân 1 | Phân vùng Staff vs Portal | Đăng nhập **Bệnh nhân 1** (không phải dual identity) → thử gõ trực tiếp URL `/emr`, `/admin`, `/patients`. | Tự động điều hướng về `/portal`, không vào được Staff Workspace. | **PASS** | PASS khi tải toàn trang lần lượt `/emr`, `/admin`, `/patients`: cả ba về `/portal` với phiên bệnh nhân còn hiệu lực. Sau đăng xuất, tải lại `/emr` về `/login`. |
| `UAT-SYS-08` | `P1` | Mọi vai trò | Responsive & Giao diện | Thu nhỏ cửa sổ trình duyệt xuống kích thước mobile/tablet kiểm tra nút mở menu drawer, bảng và form trên `/emr`, `/portal`, `/admin`. | Menu drawer đóng/mở gọn gàng, không vỡ bố cục chặn nút thao tác chính. | — | |
| `UAT-SYS-09` | `P1` | Bệnh nhân 1 và 2 | Postman · `GET /notifications/devices` · `DELETE /notifications/devices/:deviceId` | Dùng device ID từ SYS-02. Liệt kê bằng Bệnh nhân 1, sau đó liệt kê và thử tắt ID này bằng Bệnh nhân 2 ngay khi thiết bị còn hoạt động. Cuối cùng dùng Bệnh nhân 1 tắt và đọc lại. | Bệnh nhân 1 chỉ thấy `token_preview`, thiết bị không xuất hiện trong danh sách Bệnh nhân 2; Bệnh nhân 2 nhận `403/1009` khi tắt. Chủ thiết bị nhận `200/1000`, đọc lại không thấy ID đã tắt. | — | |

---

## 4. Tổng hợp Kết quả & Biên bản Xác nhận BA (UAT Sign-off)

### 4.1. Bảng thống kê kết quả

Thay `—` ở cột Trạng thái bằng `PASS`, `FAIL` hoặc `BLOCKED`. Giữ `—` cho ca chưa chạy. Với `FAIL`, ghi kết quả thực tế và Bug ID. Với `BLOCKED`, ghi điều kiện còn thiếu, người phụ trách và thời điểm kiểm lại. Bảng dưới đếm riêng từng dòng; tỷ lệ PASS tính trên tổng số ca của nhóm.

| Ưu tiên | Số ca | PASS | FAIL | BLOCKED | Chưa chạy | Tỷ lệ PASS |
|---|---:|---:|---:|---:|---:|---:|
| `P0` | 45 | 43 | 0 | 2 | 0 | 95,6% |
| `P0 / NEG` | 18 | 17 | 0 | 1 | 0 | 94,4% |
| `P1` | 30 | 0 | 0 | 0 | 30 | 0% |
| `P1 / NEG` | 2 | 0 | 0 | 0 | 2 | 0% |
| **Tổng** | **95** | **60** | **0** | **3** | **32** | **63,2%** |

### 4.2. Nhật ký Lỗi phát sinh (nếu có)
| Bug ID | Case ID | Mức độ | Build, vai trò và ID tổng hợp | Mong đợi / thực tế | Bằng chứng và trạng thái |
|---|---|---|---|---|---|
| `BUG-01` | SYS-07 | Minor · điều hướng sau tải lại | Bệnh nhân UAT mở trực tiếp `/emr`, `/admin`, `/patients`. | Bản cũ chuyển `/login` do mất phiên Web khi tải lại. Bản sửa kiểm phiên còn hiệu lực trước khi chọn workspace. | **Đóng sau retest.** Chrome về `/portal` ở cả ba đường dẫn. Sau logout chuyển `/login`. |
| `BUG-02` | AUTH-03 | Major · trang đích theo vai trò | `uat_bs1` đăng nhập ở Web UAT. | Bản cũ ưu tiên quyền tài khoản nên về `/admin`. Bản sửa ưu tiên bàn khám cho bác sĩ có quyền đọc hồ sơ. | **Đóng.** Chrome xác nhận bác sĩ vào `/emr` và ba vai trò còn lại về đúng nơi. |
| `BUG-03` | FAC-05 | Major · khác quy tắc xóa khoa | Admin xóa khoa khi còn phòng tổng hợp trực thuộc. | Ràng buộc composite FK của DB đang chạy giữ phòng tham chiếu khoa. API khóa khoa rồi gỡ liên kết phòng và xóa khoa trong cùng giao dịch. | **Đóng.** API `200/1000`, phòng giữ chi nhánh và có `department_id=null`. Dọn phòng và chi nhánh test thành công. |
| `BUG-04` | FAC-06 | Minor · mã phản hồi API | Admin gửi lại mã thuốc tổng hợp đã tạo. | Xung đột khóa mã thuốc dùng mã gộp `9996`. | **Đóng.** Retest tạo/tìm/sửa thành công, trùng mã trả `409/9996`. |

Ghi riêng các điểm lệch từ BRD mục 6.4 khi chốt biên bản. Điền hành vi được chấp nhận, người xác nhận, ngày và ca liên quan. Nếu kết quả khác hành vi đã thống nhất, ghi một lỗi kèm bước tái hiện.

### 4.3. Kết luận nghiệm thu BA
- [ ] **ĐẠT NGHIỆM THU.** Cả 63 ca P0, gồm 18 ca P0/NEG, đều PASS. Các điểm lệch ảnh hưởng P0 đã có xác nhận. Ca P1 được tổng hợp riêng.
- [x] **CHỜ KIỂM CHỨNG.** Có P0 chưa chạy, bị BLOCKED hoặc còn điểm lệch ảnh hưởng P0 chưa xác nhận.
- [ ] **CHƯA ĐẠT.** Có P0 FAIL. Sau khi sửa, chạy lại ca lỗi và các ca phụ thuộc.

**Kết quả chạy lại 21/12/2026:** 60/63 ca P0 đạt (95,2%), 0 FAIL, 3 BLOCKED. Biên bản ở trạng thái chờ kiểm chứng.

**BA xác nhận:** `__________________________` &nbsp;&nbsp;|&nbsp;&nbsp; **Ngày:** `____ / ____ / 2026`
