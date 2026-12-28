# Kịch bản demo DrMayDay (IT4409)

Tài liệu này là kịch bản trình diễn trên lớp: các use case và luồng nghiệp vụ hoàn chỉnh của toàn dự án, theo thứ tự nên chạy. Căn cứ: [BRD](brd-it4409.md) mục 5 và 7, [UAT checklist](uat-checklist-it4409.md), [tài liệu API hiện tại](current-api.md) và hành vi đã kiểm trên DB dùng chung ngày 28/12/2026.

Thời lượng đề xuất: **25 đến 30 phút** cho luồng chính A đến F, **thêm 8 phút** cho các luồng mở rộng G đến I nếu còn thời gian.

---

## 1. Chuẩn bị trước giờ demo (làm ở nhà, 15 phút)

| Việc | Cách làm |
|---|---|
| Chạy backend | `cd backend` rồi `npm start` (cổng 3000). Kiểm: mở `http://localhost:3000/health`, phải trả 200. |
| Chạy frontend | `cd frontend` rồi `npm run dev` (cổng 5173). |
| Bật ghi DB | Trong `backend/.env` đặt `DATABASE_WRITE_ENABLED=true` rồi chạy lại backend. Nếu để `false` mọi thao tác ghi sẽ bị chặn. |
| Tài khoản | Bốn vai trò: admin, bác sĩ, điều dưỡng, bệnh nhân. Dùng tài khoản trong `D:\web\tai-khoan-test-staff.txt` (mục `[admin]`, `[doctor]`, `[nurse]`) và `D:\web\tai-khoan-test.txt` (bệnh nhân). Các tài khoản nhân viên này đã bị khóa sau lần dọn cuối phiên, nên cần mở khóa (`trang_thai_hoat_dong=true`) trước khi demo. |
| Trình duyệt | Mở **4 hồ sơ Chrome riêng** (hoặc 4 cửa sổ ẩn danh), mỗi cái đăng nhập sẵn một vai trò, để không phải đăng xuất giữa chừng. |
| Dữ liệu mẫu | Chuẩn bị 1 ảnh tổn thương nhỏ (JPEG hoặc PNG dưới 5 MiB) trên màn hình nền để tải lên. |
| Phương án dự phòng | Mở sẵn tab `http://localhost:5173/system` (Live OpenAPI Explorer, chỉ admin) và `doc/current-api.md` để minh họa API nếu giao diện lỗi. |

Lưu ý quan trọng:
- Đây là **DB dùng chung** với các nhóm khác. Mọi dữ liệu demo tạo ra là dữ liệu thật trong DB. Đặt tên có tiền tố rõ ràng, ví dụ "Demo Lop" để dễ nhận ra, và **không sửa cấu trúc bảng**.
- Đăng nhập một lần trước giờ demo để chắc chắn tài khoản đã mở.
- Tắt thông báo và các cửa sổ không liên quan khi chia sẻ màn hình.

---

## 2. Bức tranh tổng thể (nói 2 phút mở đầu)

DrMayDay hỗ trợ phòng khám da liễu quản lý khám và theo dõi bệnh **mề đay** (cấp `CAP`, mạn `MAN`) từ lúc bệnh nhân khai báo đến lúc bác sĩ hoàn tất hồ sơ.

Bốn nhóm người dùng và phạm vi dữ liệu:

| Vai trò | Làm gì | Phạm vi dữ liệu |
|---|---|---|
| Admin | Thiết lập tổ chức, tài khoản, phân quyền, biểu mẫu, giám sát | Toàn hệ thống (tài khoản nhân viên cùng chi nhánh) |
| Bác sĩ | Nhận ca, khám trên Bàn khám EMR, chỉ định, kê đơn, hoàn tất | Hồ sơ mình được phân công |
| Điều dưỡng | Tra cứu bệnh nhân và hồ sơ, theo dõi hàng đợi, tạo và sửa thông tin hành chính bệnh nhân | Bệnh nhân và hồ sơ có phiên khám của bác sĩ **cùng chi nhánh**, chỉ đọc phần lâm sàng |
| Bệnh nhân | Tự khai báo, tải ảnh, theo dõi UAS7 tại nhà, xem đơn thuốc | Chỉ dữ liệu của chính mình |

Vòng đời một hồ sơ (cho slide hoặc nói miệng): `draft` (chờ tiếp nhận) → bác sĩ nhận ca (`draft` có phiên khám) → `in_progress` → `completed` (chỉ đọc). Hủy được ở nhánh `draft` và `in_progress` (`cancelled`).

Điểm nhấn kỹ thuật nên nhắc: phân quyền theo quyền (RBAC) cộng phạm vi dữ liệu theo hồ sơ, nhận ca **nguyên tử** (hai bác sĩ không nhận trùng), phiên đăng nhập dùng access token cộng refresh token, bộ mã phản hồi công khai gộp.

---

## 3. Luồng chính (25 đến 30 phút)

Ký hiệu: **BS** là bác sĩ, **ĐD** là điều dưỡng, **BN** là bệnh nhân.

### Luồng A. Thiết lập tổ chức và phân quyền (Admin, 4 phút)

**Mục tiêu:** cho thấy hệ thống được cấu hình từ trên xuống: chi nhánh → khoa → phòng, vai trò và quyền, tài khoản nhân viên.

| Bước | Màn hình | Thao tác | Kết quả mong đợi |
|---|---|---|---|
| A1 | `/login` | Đăng nhập admin | Vào khu vực quản trị, menu có Quản trị, Cơ sở, Thuốc, Biểu mẫu, Thống kê, Hệ thống |
| A2 | `/facilities` | Xem cây Chi nhánh → Khoa → Phòng khám. Tạo một khoa mới tên "Demo Lop" rồi một phòng thuộc khoa đó | Khoa và phòng xuất hiện trong cây |
| A3 | `/admin` | Mở danh sách tài khoản, lọc theo vai trò. Mở một tài khoản bác sĩ, **gán khoa và phòng** vừa tạo | Gán thành công. Tài khoản bác sĩ hiển thị đúng khoa/phòng |
| A4 | `/admin` (Vai trò, Quyền) | Xem vai trò `bac_si`, `dieu_duong` và danh sách quyền gán cho từng vai trò | Thấy bốn vai trò lõi (admin, bác sĩ, điều dưỡng, bệnh nhân). Vai trò lõi không xóa được |
| A5 | `/admin` (Tài khoản mới) | Tạo nhanh một tài khoản **điều dưỡng** (hoặc bác sĩ) | Admin tạo được bác sĩ và điều dưỡng; tài khoản mới đăng nhập được |

Điểm nên nói: admin chỉ cấp được vai trò có tập quyền nằm trong tập quyền của chính mình (chặn leo thang đặc quyền), và không tự khóa quyền của chính mình.

### Luồng B. Bộ tạo biểu mẫu động (Admin hoặc BS, 3 phút)

**Mục tiêu:** biểu mẫu 4 tầng có điều kiện rẽ nhánh, dùng cho hồ sơ tùy chỉnh `TUY_CHINH`.

| Bước | Màn hình | Thao tác | Kết quả |
|---|---|---|---|
| B1 | `/templates` | Tạo mẫu loại `BENH_AN` tên "Demo Lop", thêm một phần, một câu hỏi, thêm câu hỏi con có điều kiện hiển thị | Cây biểu mẫu hiển thị đúng bốn tầng |
| B2 | `/templates` | Mở **Live Preview** | Câu hỏi con chỉ hiện khi chọn đúng đáp án cha |
| B3 | `/templates` | Công bố mẫu (đưa sang `DANG_DUNG`), đặt chế độ chia sẻ | Mẫu sẵn sàng để bác sĩ tạo hồ sơ `TUY_CHINH` |

### Luồng C. Bệnh nhân tự khai báo (BN, 5 phút)

**Mục tiêu:** bệnh nhân đăng ký, sàng lọc báo động đỏ và tự khai, tạo hồ sơ vào hàng đợi.

| Bước | Màn hình | Thao tác | Kết quả |
|---|---|---|---|
| C1 | `/register` | Đăng ký bệnh nhân mới (họ tên "Demo Lop BN", số điện thoại, mật khẩu) | Tạo tài khoản thành công. Nhắc: số điện thoại trùng bị từ chối |
| C2 | `/login` | Đăng nhập bằng tài khoản vừa tạo | Vào `/portal` (Tổng quan hôm nay) |
| C3 | `/portal/screening` | Trả lời 4 dấu hiệu báo động đỏ phản vệ. Làm hai lần: một lần chọn "không", một lần chọn có dấu hiệu nguy hiểm | Lần có dấu hiệu: hệ thống cảnh báo nguy cơ phản vệ và điều hướng cấp cứu. Lần không: cho phép khai báo tiếp |
| C4 | `/portal/consultations/new` | Chọn loại `CAP` (hoặc `MAN`), nhập khởi phát, tiền sử gia đình và bản thân theo cặp cờ + chi tiết, **tải ảnh tổn thương** | Hồ sơ `draft` được tạo, vào hàng đợi chờ bác sĩ |
| C5 | `/portal/records` | Mở hồ sơ vừa tạo, **sửa một mục khai báo** | Sửa được, vì bác sĩ chưa nhận ca. Điều này sẽ bị chặn sau khi bác sĩ nhận |

Dự phòng nếu chậm: dùng bệnh nhân có sẵn trong `tai-khoan-test.txt` và làm từ C3.

### Luồng D. Nhận ca và khám trên Bàn khám EMR (BS, 8 phút)

**Mục tiêu:** trọng tâm của demo. Từ hàng đợi đến hoàn tất khám.

| Bước | Màn hình | Thao tác | Kết quả |
|---|---|---|---|
| D1 | `/consultations/queue` | BS xem hàng đợi. Hồ sơ vừa tạo ở C4 hiện với thông tin tối thiểu | Chưa lộ chi tiết nhạy cảm trước khi nhận ca |
| D2 | `/consultations/queue` | **Nhận ca**. (Nếu có hai bác sĩ, thử nhận cùng lúc bằng bác sĩ thứ hai) | Bác sĩ đầu nhận thành công; bác sĩ sau nhận thông báo "đã được nhận" (nhận ca nguyên tử). Bệnh nhân nhận thông báo |
| D3 | `/emr/:id` | Mở Bàn khám EMR hai cột. Xem banner bệnh nhân, ảnh tự khai | Hồ sơ chuyển sang đã phân công |
| D4 | `/emr/:id` | **Bắt đầu khám** (chuyển `in_progress`), chốt phân loại bệnh án | Trạng thái `in_progress`, ghi thời điểm khám lần đầu |
| D5 | `/emr/:id` | Nhập sinh hiệu, khám lâm sàng, tổn thương, chẩn đoán theo Stepper `CAP` hoặc `MAN`. Với `CAP`: thử chọn hai chẩn đoán loại trừ nhau | Hệ thống chặn chẩn đoán loại trừ nhau (ví dụ sốc phản vệ và phản vệ) |
| D6 | `/emr/:id` | **Chỉ định cận lâm sàng**, rồi ghi kết quả | Phiếu CLS gạch nợ tự động khi có kết quả |
| D7 | `/emr/:id` | **Kê đơn thuốc** kèm lịch ngừng thuốc. Thử **hủy đơn** | Đơn có hiệu lực; đơn bị hủy chuyển trạng thái hủy |
| D8 | `/emr/:id` | Với hồ sơ `MAN`: xem biểu đồ UAS7 và UCT, ghi PROMs, đánh giá của bác sĩ | Biểu đồ hiển thị theo chu kỳ |
| D9 | `/emr/:id` | (tuỳ chọn) bấm **phân tích ảnh bằng AI** một chạm | Có kết quả hoặc thông báo dịch vụ chưa cấu hình. Nhắc: dịch vụ ngoài, có thể chậm |
| D10 | `/emr/:id` | **Hoàn tất hồ sơ** (`completed`) | Toàn bộ hồ sơ khóa chỉ đọc. Thử sửa tiếp: bị từ chối |

Điểm nên nói: chỉ bác sĩ được phân công mới ghi được lâm sàng. Admin và điều dưỡng bị chặn với mã "chỉ bác sĩ".

### Luồng E. Bệnh nhân theo dõi tại nhà (BN, 4 phút)

**Mục tiêu:** vòng khép kín sau khi bác sĩ kê đơn, bệnh nhân theo dõi mề đay mạn.

| Bước | Màn hình | Thao tác | Kết quả |
|---|---|---|---|
| E1 | `/portal/notifications` | Mở hộp thông báo | Thấy thông báo "bác sĩ đã nhận ca" và đơn thuốc. Đánh dấu đã đọc, xóa một thông báo |
| E2 | `/portal/records/:id` | Xem kết quả CLS, xem đơn thuốc và **in đơn A4** | Bản in A4 đúng định dạng. Sửa khai báo lúc này bị chặn vì đã có bác sĩ nhận |
| E3 | `/portal/uas` | Với hồ sơ `MAN` đang mở: tạo chu kỳ UAS7 7 ngày, chấm điểm hôm nay. Thử chấm lại cùng ngày | Chấm thành công lần đầu. Lần hai bị chặn vì trùng ngày |
| E4 | `/portal/uas` | Chấm nhật ký AAS | Lưu thành công, biểu đồ cập nhật |
| E5 | `/portal/records/:id` | Tạo **đợt tổn thương**, thêm vị trí, tải ảnh và gắn mốc `start`, `peak`, `normal` | Chuỗi ảnh 3 mốc theo vị trí |

Lưu ý: UAS7 và lịch dùng ngày thực tế; luồng này chỉ chạy cho hồ sơ `MAN` đang mở. Với `CAP`, nói rõ đó là phạm vi theo thiết kế.

### Luồng F. Điều dưỡng hỗ trợ lâm sàng (ĐD, 3 phút)

**Mục tiêu:** vai trò điều dưỡng mới bổ sung, phạm vi theo chi nhánh.

| Bước | Màn hình | Thao tác | Kết quả |
|---|---|---|---|
| F1 | `/login` | Đăng nhập điều dưỡng | Menu "Hỗ trợ lâm sàng": Bệnh nhân, Hàng đợi chờ khám, Tra cứu hồ sơ |
| F2 | `/patients` | Xem danh sách bệnh nhân | Chỉ bệnh nhân có phiên khám của bác sĩ **cùng chi nhánh**. Tìm kiếm theo tên hoặc số điện thoại |
| F3 | `/patients` | Dùng form **tạo tài khoản bệnh nhân tại quầy** | Tạo thành công. Giao diện nhắc: bệnh nhân hiện trong danh sách sau khi bác sĩ tiếp nhận |
| F4 | `/patients/:id` | Mở chi tiết, **cập nhật thông tin hành chính** (ví dụ tỉnh/thành phố) | Lưu thành công |
| F5 | `/consultations/queue` | Xem hàng đợi chờ khám | Chỉ xem, không có nút nhận ca |
| F6 | `/medical-records/:id` | Mở hồ sơ ở chi nhánh mình. Thử sửa đáp án hoặc nhận ca | Đọc được; ghi bị từ chối |

Điểm nên nói: điều dưỡng không đọc được hồ sơ của chi nhánh khác (trả 403 hoặc 404), và không thực hiện được thao tác lâm sàng.

---

## 4. Luồng mở rộng (nếu còn thời gian, 8 phút)

### Luồng G. Tiếp nhận tại quầy và tiếp nhận lần đầu (BS)

1. `/patients/new`: tìm hoặc tạo bệnh nhân, tạo hồ sơ `CAP`, `MAN` hoặc `TUY_CHINH` (theo mẫu ở luồng B), bắt đầu khám.
2. `/patients/first-contact`: nhập đúng cặp **tên đăng nhập + số điện thoại** của bệnh nhân đã đăng ký nhưng chưa có hồ sơ, để tạo hồ sơ và phiên khám đầu (giới hạn tần suất tra cứu).

### Luồng H. Giám sát, thống kê và hệ thống (Admin, BS)

1. `/analytics`: bốn bảng thống kê dịch tễ và vận hành, không lộ thông tin cá nhân.
2. `/medical-records` (admin): giám sát và **hủy hồ sơ nhầm**.
3. `/system` (chỉ admin): trạng thái hệ thống và **Live OpenAPI Explorer** (khoảng 169 đường dẫn). Có thể gọi thử một API ngay trên trang.
4. `/drugs`: quản trị danh mục thuốc.

### Luồng I. Bảo mật phiên và quên mật khẩu

1. `/profile`: đổi mật khẩu, xem và **tự thu hồi phiên** đang đăng nhập. Phiên đã thu hồi bị từ chối ở lần gọi sau.
2. `/forgot-password`: quy trình quên mật khẩu bằng OTP Telegram. **Không chạy thật khi demo** vì cần dịch vụ Telegram; chỉ trình bày màn hình hoặc nói bằng lời.
3. `/admin`: admin xem và thu hồi phiên của một tài khoản.

---

## 5. Bảng tổng hợp use case và nơi chứng minh

| Mã | Use case | Vai trò | Luồng |
|---|---|---|---|
| UC-01 | Đăng nhập, đăng ký, đăng xuất | Mọi vai trò | A1, C1, C2 |
| UC-02 | Quản trị cơ sở: chi nhánh, khoa, phòng | Admin | A2 |
| UC-03 | Quản trị tài khoản, gán khoa/phòng | Admin | A3, A5 |
| UC-04 | Quản lý vai trò và quyền | Admin | A4 |
| UC-05 | Tạo, xem trước, công bố biểu mẫu động | Admin, BS | B |
| UC-06 | Sàng lọc báo động đỏ | BN | C3 |
| UC-07 | Tự khai báo bệnh án, tải ảnh | BN | C4, C5 |
| UC-08 | Hàng đợi và nhận ca nguyên tử | BS | D1, D2 |
| UC-09 | Khám trên Bàn khám EMR, chốt phân loại | BS | D3 đến D5 |
| UC-10 | Chỉ định và ghi kết quả cận lâm sàng | BS | D6 |
| UC-11 | Kê đơn, ngừng thuốc, hủy đơn | BS | D7 |
| UC-12 | Hoàn tất, hủy hồ sơ | BS, Admin | D10, H2 |
| UC-13 | Thông báo, in đơn A4 | BN | E1, E2 |
| UC-14 | Theo dõi UAS7, AAS, PROMs | BN, BS | E3, E4, D8 |
| UC-15 | Theo dõi tổn thương da 3 mốc | BN | E5 |
| UC-16 | Phân tích ảnh bằng AI | BS | D9 |
| UC-17 | Điều dưỡng tra cứu, tạo và sửa bệnh nhân | ĐD | F |
| UC-18 | Tiếp nhận tại quầy, tiếp nhận lần đầu | BS | G |
| UC-19 | Thống kê, giám sát, OpenAPI Explorer | Admin, BS | H |
| UC-20 | Quản lý phiên, quên mật khẩu | Mọi vai trò | I |

---

## 6. Câu hỏi hay gặp và cách trả lời

| Câu hỏi | Trả lời ngắn |
|---|---|
| Tại sao hai bác sĩ không nhận trùng một ca? | Nhận ca chạy trong một giao dịch có khóa trên hồ sơ; bác sĩ đến sau nhận mã "đã được nhận". |
| Điều dưỡng khác bác sĩ ở đâu? | Điều dưỡng đọc theo chi nhánh, tạo và sửa thông tin hành chính bệnh nhân, nhưng không ghi lâm sàng. Chốt phân loại, nhận ca, kê đơn và hoàn tất là của bác sĩ. |
| Phân quyền hoạt động thế nào? | Hai lớp: quyền theo vai trò (RBAC) quyết định gọi được API nào, và phạm vi dữ liệu quyết định thấy hồ sơ nào. Giao diện chỉ ẩn menu để dễ dùng, backend luôn kiểm lại. |
| Dữ liệu demo nằm ở đâu? | PostgreSQL dùng chung của lớp. Chúng em không đổi cấu trúc bảng, chỉ thêm dữ liệu test. |
| Mã lỗi trả về thế nào? | Mọi phản hồi theo dạng `{code, message, data}` với bộ mã công khai gộp (1000 thành công, 1009 không đủ quyền, 9992 không tìm thấy...). |
| Có chạy thật OTP Telegram, Cloudinary, AI không? | Các dịch vụ ngoài này cần cấu hình; khi demo chỉ trình bày hoặc dùng ảnh nhỏ. |

---

## 7. Sự cố thường gặp khi demo

| Hiện tượng | Nguyên nhân | Xử lý |
|---|---|---|
| Đăng nhập báo "Invalid credentials" | Tài khoản test đang bị khóa | Mở khóa tài khoản trong DB (`trang_thai_hoat_dong=true`) |
| Mọi thao tác ghi báo lỗi | `DATABASE_WRITE_ENABLED=false` | Đặt `true` rồi chạy lại backend |
| Điều dưỡng thấy danh sách rỗng | Chưa có bác sĩ cùng chi nhánh khám bệnh nhân nào | Dùng điều dưỡng và bác sĩ cùng chi nhánh, hoặc nhận một ca bằng bác sĩ trước |
| Tải ảnh lỗi | Dịch vụ lưu ảnh chưa cấu hình, hoặc ảnh quá 5 MiB | Dùng ảnh JPEG hoặc PNG nhỏ |
| Bệnh nhân vừa tạo bởi điều dưỡng không hiện trong danh sách | Chưa có phiên khám của bác sĩ | Bình thường; cho bác sĩ tiếp nhận rồi tải lại |
| Hồ sơ bị khóa không sửa được | Hồ sơ đã `completed` hoặc `cancelled` | Dùng hồ sơ khác đang `draft` hoặc `in_progress` |

## 8. Dọn dẹp sau buổi demo

- Đặt `DATABASE_WRITE_ENABLED=false` trong `backend/.env`.
- Khóa lại các tài khoản test và dừng backend, frontend.
- Dữ liệu demo đã tạo (bệnh nhân, hồ sơ, đơn thuốc, ảnh) vẫn nằm trong DB dùng chung và không xóa được do khóa ngoại. Ghi lại tên "Demo Lop" để nhận ra sau này.
