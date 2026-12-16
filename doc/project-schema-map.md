# Bản đồ schema DrMayDay

Nguồn cấu trúc duy nhất: [mayday.sql](mayday.sql) (**62 bảng / 671 cột** và **6 view**: `v_chukytheodoiuas7`, `v_phiendangnhap_hieu_luc`, `v_hosobenhan_hieu_luc`, `v_doi_chieu_phan_loai`, `v_thietbinhanthongbao_hieu_luc`, `v_chidinhcanlamsang_tong_quan`). Chỉ dùng DDL đã trích xuất sạch, không import/seed hoặc sao chép dữ liệu nhạy cảm vào tài liệu/tests. Xem trạng thái triển khai tại [báo cáo](project-report.md).

## Nhóm bảng (đủ 62 bảng)

| Nhóm | Các bảng trong `mayday.sql` |
|---|---|
| Identity (4) | `nguoi`, `taikhoan`, `benhnhan`, `nhanvien` |
| Sessions & OTP recovery (3) | `phiendangnhap`, `refreshtoken`, `makhoiphuc` |
| Access control (3) | `vaitro`, `quyenhan`, `vaitroquyenhan` |
| Facilities (3) | `chinhanh`, `khoaphong`, `phongkham` |
| Clinical record and subtype (3) | `hosobenhan`, `benhanmaydaycap`, `benhanmaydayman` |
| Clinical history (4) | `tiensubanthan`, `hoancanhkhoiphatdiung`, `benhsucacdotbenhtruoc`, `tinhtrangnhiemtrung` |
| Examination session (3) | `phienkham`, `phienkhamcap`, `phienkhamman` |
| Clinical observations (4) | `dauhieusinhton`, `chitiettonthuongcaptinh`, `chitiettonthuongsanphu`, `dacdiemsanphu` |
| UAS / AAS / PROMs (5) | `chukytheodoiuas7`, `nhatkyuashangngay`, `nhatkyaashangngay`, `danhgiamucdohoatdongbenh`, `ketquaproms` |
| Lesion progression (3) | `dottonthuongda`, `vitritonthuong`, `anhchuptonthuong` |
| Media (1) | `tepdinhkem` |
| Prescriptions and drug catalogue (4) | `donthuoc`, `chitietdonthuoc`, `chidanngungthuoc`, `thuoc` |
| Laboratory orders & results (6) | `danhmuccanlamsang`, `chidinhcanlamsang`, `chitietchidinhcanlamsang`, `ketquacanlamsang`, `ketquacanlamsangcap`, `ketquacanlamsangman` |
| Dynamic forms & classification (9) | `danhmucloaimau`, `maubieu`, `phanmau`, `cauhoi`, `luachon`, `phieutraloi`, `phieuphanloai`, `cautraloi`, `cautraloiluachon` |
| Notifications & devices (3) | `danhmucloaithongbao`, `thongbao`, `thietbinhanthongbao` |
| Provocation testing (3) | `phiennghiemphapkichthich`, `chitietketquanghiemphap`, `loainghiemphap` |
| Screening (1) | `sanglocbaodongdo` |

## Ràng buộc cần giữ khi viết code

- Identity tách `nguoi`, `taikhoan` và subtype `benhnhan`/`nhanvien`; username unique không phân biệt hoa thường, một tài khoản/người; phone không unique. Account ID không phải person/patient/staff ID. `nguoi.duong_dan_anh_dai_dien` chịu CHECK `ck_nguoi_anh_dai_dien` (không rỗng và không chứa ký tự khoảng trắng).
- RBAC role–permission N:M (`vaitro` khởi tạo sẵn `1..4`: Quản trị viên, Bác sĩ, Điều dưỡng, Bệnh nhân); không có `parent_role_id` hoặc bảng endpoint mapping. Quyền API lấy từ config và catalogue, phạm vi tài nguyên kiểm tra riêng.
- Khoa (`khoaphong`) và phòng khám (`phongkham`) cùng thuộc chi nhánh; `phongkham.ma_khoa_phong` liên kết phòng vào khoa, còn `nhanvien.ma_khoa_phong` và `nhanvien.ma_phong_kham` lưu vị trí phân công nhân sự (trigger DB đối chiếu cùng `ma_chi_nhanh`).
- Hồ sơ `hosobenhan` hỗ trợ 3 `loai_benh_an`: `'CAP'`, `'MAN'` (có cặp cha/subtype bắt buộc qua FK deferred trong cùng transaction) và `'TUY_CHINH'` (không có bảng subtype riêng, bắt buộc gắn `hosobenhan.ma_mau_ban_dau` tới `maubieu` loại `'BENH_AN'`). Tương tự, `phienkham` hỗ trợ `'CAP'`, `'MAN'` và `'TUY_CHINH'` (gắn `phienkham.ma_mau`).
- Biểu mẫu động (`maubieu` → `phanmau` → `cauhoi` → `luachon`) hỗ trợ 3 loại mẫu (`'PHAN_LOAI'`, `'KHAO_SAT'`, `'BENH_AN'`) và `pham_vi_chia_se` (`'RIENG_TU'` / `'CONG_KHAI'` cho `'BENH_AN'`). Các hàm/trigger bảo mật PL/pgSQL (`fn_cau_truc_mau`, `fn_sao_chep_mau_cong_khai`, `fn_huy_ho_so`, trigger `maubieu`/`phieutraloi`) đọc GUC phiên `mayday.ma_nguoi` (`set_config('mayday.ma_nguoi', String(personId), true)` trong transaction).
- Phiếu trả lời (`phieutraloi`) gắn `ma_mau`, `ma_ho_so`, `ma_phien_kham` (tùy chọn/theo lần khám `TUY_CHINH`); với mẫu `'PHAN_LOAI'`, bảng con `phieuphanloai` lưu `loai_goi_y`, `loai_bac_si_chot` và đối chiếu qua `v_doi_chieu_phan_loai`.
- `phienkham.ma_bac_si` trỏ tới `nhanvien`; FK không tự chứng minh quyền bác sĩ. Số lần khám UNIQUE trong hồ sơ; parent lock bảo vệ cấp số và ghi cạnh tranh với complete.
- Đơn thuốc phải đúng cặp phiên/hồ sơ; chi tiết dùng đúng một trong mã thuốc/tên bổ sung. Chỉ định CLS tách header `chidinhcanlamsang` + chi tiết `chitietchidinhcanlamsang` (tham chiếu `danhmuccanlamsang`), độc lập với bảng kết quả `ketquacanlamsang*`.
- UAS ngày UNIQUE bệnh nhân/ngày; HSS sẩn phù (`diem_san_phu_hss`), ISS ngứa (`diem_ngua_iss`) 0..3; tổng ngày generated. Chu kỳ đúng 7 ngày nhưng không có exclusion constraint chống chồng lấn (service kiểm tra).
- Đánh giá tuần (`danhgiamucdohoatdongbenh`) gắn `ma_phien_kham_man`, có CHECK HSS7/ISS7 0..21 và UAS7 0..42 riêng biệt; view `v_chukytheodoiuas7` đếm ngày hợp lệ.
- AAS daily có generated sum tối đa 12 theo bốn thành phần 0..3; `phienkhamman.diem_aas7` CHECK 0..105. Không tự đổi thang hoặc tính lâm sàng để hòa giải.
- NLR/PLR và các biểu thức generated chỉ đọc; identity khác generated expression. Bigint/numeric giữ precision, date/timestamptz/interval/nullability theo contract.
- Lesion/UAS/AAS có composite FK cùng bệnh nhân; ảnh tổn thương có composite FK cùng đợt/vị trí. Attachment (`tepdinhkem`) thuộc hồ sơ, có `phan_loai_tep` và `mo_ta`, uploader `ON DELETE SET NULL`, ảnh tổn thương tham chiếu attachment bằng `RESTRICT`.
- Phần lớn FK lâm sàng `RESTRICT`/`NO ACTION`; `CASCADE` có ở subtype kết quả, chi tiết chỉ định/trả lời và role-permission. Luôn đọc constraint cụ thể trong DDL trước thao tác xóa.
- Nghiệm pháp có một phiên/phiên khám mạn, chi tiết/cờ căn nguyên dùng composite FK; screening có UUID unique, patient nullable và generated risk/route.

## Khoảng trống còn lại và kiểm chứng

Schema 62 bảng hiện chưa có bảng `answer_images` (`ansimg*`), `endpoint_permissions`, `vaitro.parent_role_id`, `idempotency_keys`, `audit_logs` hoặc cột `danhgiamucdohoatdongbenh.ma_chu_ky`. Không tạo bảng thay thế hoặc nhét dữ liệu vào cột `ghi_chu`; chi tiết xem [slide-gaps](slide-gaps.md) và [decisions](context/11_DECISIONS_AND_GAPS.md).

Kiểm chứng READ ONLY (`npm --prefix backend run db:verify`) ngày **16/12/2026** đạt `columnsMatch: true` trên toàn bộ **62 bảng / 671 cột**, `unmappedActions: []`, `missingPermissions: []`. Xem [runbook](production-runbook.md).
