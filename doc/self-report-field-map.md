# Bản đồ trường tự khai báo của bệnh nhân (Self-Report Field Map — I04)

Tài liệu đối chiếu từng trường khai báo ban đầu của bệnh nhân với DDL thực tế trong [doc/mayday.sql](mayday.sql) và quy định ranh giới với mục `B02` trong [Ranh giới và giới hạn DB](database-boundaries.md).

## 1. Các trường có persistence hợp lệ trên 44 bảng hiện hữu (Đã triển khai ở I05/I06)

| Nhóm | Trường API | Bảng.Cột (`mayday.sql`) | Kiểu & Ràng buộc DDL | Áp dụng | Quyền ghi / Trạng thái |
|---|---|---|---|---|---|
| Phân loại mẫu nhập | `record.loai_benh_an` | `hosobenhan.loai_benh_an` | `text NOT NULL`, `CHECK IN ('CAP', 'MAN')`, sinh subtype `benhanmaydaycap`/`benhanmaydayman` (`DEFERRABLE INITIALLY DEFERRED`) | `CAP`, `MAN` | Bệnh nhân chọn khi `POST /patient-consultations`; không đổi qua `PATCH` |
| Thời gian khởi phát | `record.thoi_gian_khoi_phat_tuan` | `hosobenhan.thoi_gian_khoi_phat_tuan` | `numeric(12,2)`, `CHECK (>= 0 AND < 'Infinity')` | `CAP`, `MAN` | Bệnh nhân tạo/sửa khi `draft` + `has_visit = false`; bác sĩ sửa khi đã nhận ca |
| Tiền sử gia đình | `record.tien_su_gia_dinh`, `record.tien_su_gia_dinh_ghi_ro` | `hosobenhan.tien_su_gia_dinh`, `hosobenhan.tien_su_gia_dinh_ghi_ro` | Enum `'Co' \| 'Khong' \| 'Khong ro'`; `ck_hoso_giadinh_detail`: `'Co'` bắt buộc `_ghi_ro` khác rỗng, khác `'Co'` bắt buộc `_ghi_ro IS NULL` | `CAP`, `MAN` | PATCH theo cặp; bệnh nhân tạo/sửa khi `draft` + `has_visit = false` |
| Đã điều trị trước khám | `record.da_dieu_tri_truoc_kham` | `hosobenhan.da_dieu_tri_truoc_kham` | `boolean` | `CAP`, `MAN` | Bệnh nhân tạo/sửa khi `draft` + `has_visit = false` |
| Tiền sử bản thân (7 cặp) | `personal_history.tien_su_<nhom>`, `personal_history.tien_su_<nhom>_ghi_ro` (`co_dia`, `tuyen_giap`, `tu_mien`, `di_ung`, `phan_ve`, `viem_nhiem_man`, `benh_khac`) | `tiensubanthan.*` | `fk_tiensubanthan_hoso` → `hosobenhan(ma_ho_so)`, `uq_tiensubanthan_hoso UNIQUE (ma_ho_so)`; 7 `ck_detail_tien_su_*` (`true` cần `_ghi_ro` khác rỗng; `false`/`null` cần `NULL`) | `CAP`, `MAN` | PATCH từng cặp qua `histories.patchPersonal`; tạo/sửa trước khi có `phienkham`, bác sĩ sửa qua `/clinical/personal-history` |
| Ảnh lâm sàng đính kèm | Raw image body | `tepdinhkem` | `fk_tepdinhkem_hosobenhan` → `hosobenhan(ma_ho_so)` | `CAP`, `MAN` | Bệnh nhân/bác sĩ upload vào hồ sơ `draft`/`in_progress` qua `/medical-records/:id/attachments` |
| Đợt / vị trí / ảnh tiến triển & thuốc gần lúc xuất hiện | `/medical-records/:id/lesions` | `dottonthuongda`, `vitritonthuong`, `anhchuptonthuong` | `fk_dottonthuongda_man` → `benhanmaydayman(ma_ho_so)` | Chỉ `MAN` | Bệnh nhân/bác sĩ thêm trên hồ sơ `MAN` đang hoạt động |

## 2. Phần chưa đủ mapping chung CAP/MAN trước phiên khám (`B02` — `blocked-persistence`)

- **Triệu chứng tự do ban đầu của bệnh nhân (generic initial symptoms):** Các cột triệu chứng chi tiết hiện nằm ở `phienkham` (`sot`, `sot_nhiet_do_c`), `phienkhamcap` (`trieu_chung_da`, `trieu_chung_ho_hap`...) và `phienkhamman` (`hien_tai_co_san_phu`...), vốn bắt buộc phải có `ma_phien_kham` và `ma_bac_si NOT NULL`. Không tạo phiên khám giả trước khi bác sĩ nhận ca.
- **Danh sách thuốc bệnh nhân đã tự dùng trước khám cho cả CAP và MAN:** `donthuoc`/`chitietdonthuoc` là đơn bác sĩ kê trong phiên khám (`ma_phien_kham NOT NULL`), còn `ten_thuoc_dung_gan_thoi_diem_xuat_hien` trên `dottonthuongda` chỉ gắn với `benhanmaydayman`.
- **Quyết định xử lý:** Giao diện và API `patient-consultations` chỉ thu thập và lưu các trường ở Mục 1; thông báo rõ giới hạn `B02` trên UI và không nhận rồi bỏ rơi dữ liệu.
