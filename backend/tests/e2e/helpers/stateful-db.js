const bcrypt = require('bcryptjs');
const { handleAuthAdminSql } = require('./sql-auth-admin');
const { handleClinicalSql } = require('./sql-clinical');

const DEFAULT_PASSWORD = 'Password@2026';
const DEFAULT_HASH = bcrypt.hashSync(DEFAULT_PASSWORD, 4);

function pgError(code, message, extra = {}) {
  const err = new Error(message);
  err.code = code;
  Object.assign(err, extra);
  return err;
}

function todayVn() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function assertNoNulBytes(params) {
  if (!Array.isArray(params)) return;
  for (const val of params) {
    if (typeof val === 'string' && val.includes('\u0000')) {
      throw pgError('22021', 'invalid byte sequence for encoding "UTF8": 0x00');
    }
    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string' && item.includes('\u0000')) {
          throw pgError('22021', 'invalid byte sequence for encoding "UTF8": 0x00');
        }
      }
    }
  }
}

function assertValidPgTimestamp(value) {
  if (value === null || value === undefined) return;
  const s = String(value);
  const m = /([+-])(\d{2}):(\d{2})$/.exec(s);
  if (m) {
    const hours = Number(m[2]);
    const mins = Number(m[3]);
    if (hours > 15 || mins > 59 || (hours === 15 && mins > 59)) {
      throw pgError('22009', `time zone displacement out of range: "${s}"`);
    }
  }
}

function cloneState(state) {
  return structuredClone(state);
}

function createInitialState() {
  const now = new Date().toISOString();
  return {
    seq: {
      nguoi: 100,
      taikhoan: 100,
      vaitro: 100,
      quyenhan: 100,
      chinhanh: 100,
      khoaphong: 100,
      phongkham: 200,
      phiendangnhap: 500,
      refreshtoken: 500,
      makhoiphuc: 500,
      hosobenhan: 300,
      phienkham: 300,
      donthuoc: 300,
      chitietdonthuoc: 300,
      chidanngungthuoc: 300,
      ketquacanlamsang: 300,
      chidinhcanlamsang: 300,
      chitietchidinhcanlamsang: 300,
      tiensubanthan: 300,
      benhsucacdotbenhtruoc: 300,
      hoancanhkhoiphatdiung: 300,
      tinhtrangnhiemtrung: 300,
      dauhieusinhton: 300,
      chitiettonthuongcaptinh: 300,
      chitiettonthuongsanphu: 300,
      chukytheodoiuas7: 300,
      nhatkyuashangngay: 300,
      danhgiamucdohoatdongbenh: 300,
      ketquaproms: 300,
      nhatkyaashangngay: 300,
      phiennghiemphapkichthich: 300,
      chitietketquanghiemphap: 300,
      sanglocbaodongdo: 300,
      dottonthuongda: 300,
      vitritonthuong: 300,
      anhchuptonthuong: 300,
      tepdinhkem: 300,
      thongbao: 300,
      thietbinhanthongbao: 300,
      maubieu: 100,
      phanmau: 100,
      cauhoi: 100,
      luachon: 100,
      phieutraloi: 300,
      dacdiemsanphu: 100,
    },
    chinhanh: [
      { ma_chi_nhanh: '1', ten_chi_nhanh: 'Cơ sở Hà Nội', dia_chi: '01 Giải Phóng, Hà Nội', so_dien_thoai: '0241111111', trang_thai: true },
      { ma_chi_nhanh: '2', ten_chi_nhanh: 'Cơ sở TP.HCM', dia_chi: '02 Nguyễn Trãi, TP.HCM', so_dien_thoai: '0282222222', trang_thai: true },
    ],
    khoaphong: [
      { ma_khoa_phong: '10', ma_chi_nhanh: '1', ten_khoa_phong: 'Khoa Da liễu', loai_khoa: 'Chuyen khoa', mo_ta: 'Điều trị mề đay' },
      { ma_khoa_phong: '11', ma_chi_nhanh: '1', ten_khoa_phong: 'Khoa Miễn dịch', loai_khoa: 'Chuyen khoa', mo_ta: 'Miễn dịch lâm sàng' },
      { ma_khoa_phong: '20', ma_chi_nhanh: '2', ten_khoa_phong: 'Khoa Da liễu HCM', loai_khoa: 'Chuyen khoa', mo_ta: 'Cơ sở 2' },
    ],
    phongkham: [
      { ma_phong_kham: '100', ma_chi_nhanh: '1', ma_khoa_phong: '10', ten_phong_kham: 'Phòng khám 101' },
      { ma_phong_kham: '101', ma_chi_nhanh: '1', ma_khoa_phong: '11', ten_phong_kham: 'Phòng khám 102' },
      { ma_phong_kham: '200', ma_chi_nhanh: '2', ma_khoa_phong: '20', ten_phong_kham: 'Phòng khám 201' },
    ],
    quyenhan: [
      { ma_quyen_han: '1', ten_quyen_han: 'manage_users_v2', nhom_quyen: 'admin', mo_ta: 'Quản lý tài khoản & RBAC', thoi_diem_tao: now, thoi_diem_cap_nhat: now },
      { ma_quyen_han: '2', ten_quyen_han: 'manage_clinical', nhom_quyen: 'clinical', mo_ta: 'Quản lý danh mục & cơ sở', thoi_diem_tao: now, thoi_diem_cap_nhat: now },
      { ma_quyen_han: '3', ten_quyen_han: 'manage_medical_records', nhom_quyen: 'clinical', mo_ta: 'Quản lý hồ sơ bệnh án', thoi_diem_tao: now, thoi_diem_cap_nhat: now },
      { ma_quyen_han: '4', ten_quyen_han: 'THU_HOI_PHIEN_DANG_NHAP', nhom_quyen: 'security', mo_ta: 'Thu hồi phiên đăng nhập', thoi_diem_tao: now, thoi_diem_cap_nhat: now },
      { ma_quyen_han: '5', ten_quyen_han: 'custom_audit_perm', nhom_quyen: 'audit', mo_ta: 'Quyền kiểm toán tùy chỉnh', thoi_diem_tao: now, thoi_diem_cap_nhat: now },
    ],
    vaitro: [
      { ma_vai_tro: '1', ten_vai_tro: 'admin', ten_hien_thi: 'Quản trị viên', mo_ta_vai_tro: 'Quản trị chi nhánh', thoi_han_refresh_token: '7 days', han_tuyet_doi_phien: '30 days', refresh_ttl_seconds: 604800, absolute_ttl_seconds: 2592000, thoi_diem_tao: now, thoi_diem_cap_nhat: now },
      { ma_vai_tro: '2', ten_vai_tro: 'bac_si', ten_hien_thi: 'Bác sĩ', mo_ta_vai_tro: 'Bác sĩ điều trị', thoi_han_refresh_token: '7 days', han_tuyet_doi_phien: '30 days', refresh_ttl_seconds: 604800, absolute_ttl_seconds: 2592000, thoi_diem_tao: now, thoi_diem_cap_nhat: now },
      { ma_vai_tro: '3', ten_vai_tro: 'dieu_duong', ten_hien_thi: 'Điều dưỡng', mo_ta_vai_tro: 'Điều dưỡng hỗ trợ', thoi_han_refresh_token: '7 days', han_tuyet_doi_phien: '30 days', refresh_ttl_seconds: 604800, absolute_ttl_seconds: 2592000, thoi_diem_tao: now, thoi_diem_cap_nhat: now },
      { ma_vai_tro: '4', ten_vai_tro: 'benh_nhan', ten_hien_thi: 'Bệnh nhân', mo_ta_vai_tro: 'Tài khoản bệnh nhân', thoi_han_refresh_token: '7 days', han_tuyet_doi_phien: '30 days', refresh_ttl_seconds: 604800, absolute_ttl_seconds: 2592000, thoi_diem_tao: now, thoi_diem_cap_nhat: now },
      { ma_vai_tro: '5', ten_vai_tro: 'branch_mgr', ten_hien_thi: 'Quản lý chi nhánh', mo_ta_vai_tro: 'Quản lý chi nhánh tùy chỉnh', thoi_han_refresh_token: '7 days', han_tuyet_doi_phien: '30 days', refresh_ttl_seconds: 604800, absolute_ttl_seconds: 2592000, thoi_diem_tao: now, thoi_diem_cap_nhat: now },
    ],
    vaitroquyenhan: [
      { ma_vai_tro: '1', ma_quyen_han: '1', ma_nguoi_gan: '1', thoi_diem_gan: now },
      { ma_vai_tro: '1', ma_quyen_han: '2', ma_nguoi_gan: '1', thoi_diem_gan: now },
      { ma_vai_tro: '1', ma_quyen_han: '3', ma_nguoi_gan: '1', thoi_diem_gan: now },
      { ma_vai_tro: '1', ma_quyen_han: '4', ma_nguoi_gan: '1', thoi_diem_gan: now },
      { ma_vai_tro: '1', ma_quyen_han: '5', ma_nguoi_gan: '1', thoi_diem_gan: now },
      { ma_vai_tro: '2', ma_quyen_han: '2', ma_nguoi_gan: '1', thoi_diem_gan: now },
      { ma_vai_tro: '2', ma_quyen_han: '3', ma_nguoi_gan: '1', thoi_diem_gan: now },
      { ma_vai_tro: '3', ma_quyen_han: '3', ma_nguoi_gan: '1', thoi_diem_gan: now },
      { ma_vai_tro: '4', ma_quyen_han: '3', ma_nguoi_gan: '1', thoi_diem_gan: now },
      { ma_vai_tro: '5', ma_quyen_han: '1', ma_nguoi_gan: '1', thoi_diem_gan: now },
      { ma_vai_tro: '5', ma_quyen_han: '2', ma_nguoi_gan: '1', thoi_diem_gan: now },
    ],
    nguoi: [
      { ma_nguoi: '1', ho_ten: 'Quản Trị Hà Nội', so_dien_thoai: '0901000001', ngay_sinh: '1985-01-10', gioi_tinh: 'Nam', dia_chi_so_nha_thon_pho: null, dia_chi_xa_phuong: null, dia_chi_tinh_tp: 'Hà Nội', duong_dan_anh_dai_dien: null },
      { ma_nguoi: '2', ho_ten: 'Quản Trị HCM', so_dien_thoai: '0901000002', ngay_sinh: '1986-02-11', gioi_tinh: 'Nu', dia_chi_so_nha_thon_pho: null, dia_chi_xa_phuong: null, dia_chi_tinh_tp: 'TP.HCM', duong_dan_anh_dai_dien: null },
      { ma_nguoi: '3', ho_ten: 'BS Nguyễn Minh Anh', so_dien_thoai: '0901000003', ngay_sinh: '1988-03-12', gioi_tinh: 'Nam', dia_chi_so_nha_thon_pho: null, dia_chi_xa_phuong: null, dia_chi_tinh_tp: 'Hà Nội', duong_dan_anh_dai_dien: null },
      { ma_nguoi: '4', ho_ten: 'BS Trần Thu Hà', so_dien_thoai: '0901000004', ngay_sinh: '1990-04-14', gioi_tinh: 'Nu', dia_chi_so_nha_thon_pho: null, dia_chi_xa_phuong: null, dia_chi_tinh_tp: 'Hà Nội', duong_dan_anh_dai_dien: null },
      { ma_nguoi: '5', ho_ten: 'ĐD Lê Thị Mai', so_dien_thoai: '0901000005', ngay_sinh: '1993-05-15', gioi_tinh: 'Nu', dia_chi_so_nha_thon_pho: null, dia_chi_xa_phuong: null, dia_chi_tinh_tp: 'Hà Nội', duong_dan_anh_dai_dien: null },
      { ma_nguoi: '6', ho_ten: 'Nguyễn Văn Ánh', so_dien_thoai: '0911000001', ngay_sinh: '1995-06-16', gioi_tinh: 'Nam', dia_chi_so_nha_thon_pho: 'Số 10 Ngõ 5', dia_chi_xa_phuong: 'Bách Khoa', dia_chi_tinh_tp: 'Hà Nội', duong_dan_anh_dai_dien: null },
      { ma_nguoi: '7', ho_ten: 'Phạm Thị Bình', so_dien_thoai: '0911000002', ngay_sinh: '1992-07-17', gioi_tinh: 'Nu', dia_chi_so_nha_thon_pho: 'Số 22', dia_chi_xa_phuong: 'Đồng Tâm', dia_chi_tinh_tp: 'Hà Nội', duong_dan_anh_dai_dien: null },
      { ma_nguoi: '8', ho_ten: 'BS Kép Hoàng Nam', so_dien_thoai: '0911000008', ngay_sinh: '1989-08-18', gioi_tinh: 'Nam', dia_chi_so_nha_thon_pho: null, dia_chi_xa_phuong: null, dia_chi_tinh_tp: 'Hà Nội', duong_dan_anh_dai_dien: null },
      { ma_nguoi: '9', ho_ten: 'Tài Khoản Bị Khóa', so_dien_thoai: '0911000009', ngay_sinh: '1991-09-19', gioi_tinh: 'Nam', dia_chi_so_nha_thon_pho: null, dia_chi_xa_phuong: null, dia_chi_tinh_tp: null, duong_dan_anh_dai_dien: null },
      { ma_nguoi: '10', ho_ten: 'Quản Lý Chi Nhánh 1', so_dien_thoai: '0901000010', ngay_sinh: '1987-10-20', gioi_tinh: 'Nam', dia_chi_so_nha_thon_pho: null, dia_chi_xa_phuong: null, dia_chi_tinh_tp: 'Hà Nội', duong_dan_anh_dai_dien: null },
      { ma_nguoi: '11', ho_ten: 'Bệnh Nhân Lần Đầu', so_dien_thoai: '0911000011', ngay_sinh: '1998-11-21', gioi_tinh: 'Nu', dia_chi_so_nha_thon_pho: null, dia_chi_xa_phuong: null, dia_chi_tinh_tp: 'Hà Nội', duong_dan_anh_dai_dien: null },
    ],
    nhanvien: [
      { ma_nhan_vien: '1', ma_chi_nhanh: '1', ma_khoa_phong: '10', ma_phong_kham: '100' },
      { ma_nhan_vien: '2', ma_chi_nhanh: '2', ma_khoa_phong: '20', ma_phong_kham: '200' },
      { ma_nhan_vien: '3', ma_chi_nhanh: '1', ma_khoa_phong: '10', ma_phong_kham: '100' },
      { ma_nhan_vien: '4', ma_chi_nhanh: '1', ma_khoa_phong: '11', ma_phong_kham: '101' },
      { ma_nhan_vien: '5', ma_chi_nhanh: '1', ma_khoa_phong: '10', ma_phong_kham: '100' },
      { ma_nhan_vien: '8', ma_chi_nhanh: '1', ma_khoa_phong: '10', ma_phong_kham: '100' },
      { ma_nhan_vien: '10', ma_chi_nhanh: '1', ma_khoa_phong: '10', ma_phong_kham: null },
    ],
    benhnhan: [
      { ma_benh_nhan: '6', ma_his: 'HIS-0006', nghe_nghiep: 'Can bo cong chuc', dan_toc: 'Kinh', bhyt_so_the: 'DN4010000000006', bhyt_gia_tri_den: '2027-12-31', nguoi_nha_ho_ten_dia_chi: 'Nguyễn Văn Bố', nguoi_nha_so_dien_thoai: '0912000001' },
      { ma_benh_nhan: '7', ma_his: 'HIS-0007', nghe_nghiep: 'Hoc sinh - Sinh vien', dan_toc: 'Kinh', bhyt_so_the: 'SV4010000000007', bhyt_gia_tri_den: '2027-12-31', nguoi_nha_ho_ten_dia_chi: 'Phạm Thị Mẹ', nguoi_nha_so_dien_thoai: '0912000002' },
      { ma_benh_nhan: '8', ma_his: 'HIS-0008', nghe_nghiep: 'Can bo cong chuc', dan_toc: 'Kinh', bhyt_so_the: null, bhyt_gia_tri_den: null, nguoi_nha_ho_ten_dia_chi: null, nguoi_nha_so_dien_thoai: null },
      { ma_benh_nhan: '9', ma_his: null, nghe_nghiep: null, dan_toc: null, bhyt_so_the: null, bhyt_gia_tri_den: null, nguoi_nha_ho_ten_dia_chi: null, nguoi_nha_so_dien_thoai: null },
      { ma_benh_nhan: '11', ma_his: null, nghe_nghiep: null, dan_toc: null, bhyt_so_the: null, bhyt_gia_tri_den: null, nguoi_nha_ho_ten_dia_chi: null, nguoi_nha_so_dien_thoai: null },
    ],
    taikhoan: [
      { ma_tai_khoan: '1', ma_nguoi: '1', ma_vai_tro: '1', ten_dang_nhap: 'admin1', mat_khau_ma_hoa: DEFAULT_HASH, trang_thai_hoat_dong: true, thoi_diem_tao: now },
      { ma_tai_khoan: '2', ma_nguoi: '2', ma_vai_tro: '1', ten_dang_nhap: 'admin2', mat_khau_ma_hoa: DEFAULT_HASH, trang_thai_hoat_dong: true, thoi_diem_tao: now },
      { ma_tai_khoan: '3', ma_nguoi: '3', ma_vai_tro: '2', ten_dang_nhap: 'doctor1', mat_khau_ma_hoa: DEFAULT_HASH, trang_thai_hoat_dong: true, thoi_diem_tao: now },
      { ma_tai_khoan: '4', ma_nguoi: '4', ma_vai_tro: '2', ten_dang_nhap: 'doctor2', mat_khau_ma_hoa: DEFAULT_HASH, trang_thai_hoat_dong: true, thoi_diem_tao: now },
      { ma_tai_khoan: '5', ma_nguoi: '5', ma_vai_tro: '3', ten_dang_nhap: 'nurse1', mat_khau_ma_hoa: DEFAULT_HASH, trang_thai_hoat_dong: true, thoi_diem_tao: now },
      { ma_tai_khoan: '6', ma_nguoi: '6', ma_vai_tro: '4', ten_dang_nhap: 'patient1', mat_khau_ma_hoa: DEFAULT_HASH, trang_thai_hoat_dong: true, thoi_diem_tao: now },
      { ma_tai_khoan: '7', ma_nguoi: '7', ma_vai_tro: '4', ten_dang_nhap: 'patient2', mat_khau_ma_hoa: DEFAULT_HASH, trang_thai_hoat_dong: true, thoi_diem_tao: now },
      { ma_tai_khoan: '8', ma_nguoi: '8', ma_vai_tro: '2', ten_dang_nhap: 'dual1', mat_khau_ma_hoa: DEFAULT_HASH, trang_thai_hoat_dong: true, thoi_diem_tao: now },
      { ma_tai_khoan: '9', ma_nguoi: '9', ma_vai_tro: '4', ten_dang_nhap: 'locked_user', mat_khau_ma_hoa: DEFAULT_HASH, trang_thai_hoat_dong: false, thoi_diem_tao: now },
      { ma_tai_khoan: '10', ma_nguoi: '10', ma_vai_tro: '5', ten_dang_nhap: 'mgr1', mat_khau_ma_hoa: DEFAULT_HASH, trang_thai_hoat_dong: true, thoi_diem_tao: now },
      { ma_tai_khoan: '11', ma_nguoi: '11', ma_vai_tro: '4', ten_dang_nhap: '0911000011', mat_khau_ma_hoa: DEFAULT_HASH, trang_thai_hoat_dong: true, thoi_diem_tao: now },
    ],
    phiendangnhap: [],
    refreshtoken: [],
    makhoiphuc: [],
    thuoc: [
      { ma_thuoc: 'CET10', ten_thuoc: 'Cetirizine 10mg', hoat_chat: 'Cetirizine', nhom_dieu_tri: 'Khang histamine H1 TH2' },
      { ma_thuoc: 'DES5', ten_thuoc: 'Desloratadine 5mg', hoat_chat: 'Desloratadine', nhom_dieu_tri: 'Khang histamine H1 TH2' },
      { ma_thuoc: 'PRED5', ten_thuoc: 'Prednisolone 5mg', hoat_chat: 'Prednisolone', nhom_dieu_tri: 'Corticosteroid' },
    ],
    dacdiemsanphu: [
      { ma_dac_diem_san_phu: '1', ten_dac_diem: 'Sẩn phù tròn đỏ', mo_ta: 'Viền rõ, ngứa nhiều' },
      { ma_dac_diem_san_phu: '2', ten_dac_diem: 'Sẩn phù vòng', mo_ta: 'Trung tâm nhạt màu' },
    ],
    loainghiemphap: [
      { ma_nghiem_phap: '1', ten_nghiem_phap: 'Test vẽ da nổi', phuong_phap_thuc_hien: 'Vẽ da cơ học', thoi_gian_chuan: '15.00', la_can_nguyen_khac: false },
      { ma_nghiem_phap: '2', ten_nghiem_phap: 'Test áp lạnh', phuong_phap_thuc_hien: 'Áp đá lạnh 5 phút', thoi_gian_chuan: '10.00', la_can_nguyen_khac: false },
      { ma_nghiem_phap: '9', ten_nghiem_phap: 'Căn nguyên khác', phuong_phap_thuc_hien: null, thoi_gian_chuan: null, la_can_nguyen_khac: true },
    ],
    danhmuccanlamsang: [
      { ma_can_lam_sang: 'CBC', ten: 'Công thức máu', nhom: 'Huyết học', pham_vi: 'CA_HAI', cot_ket_qua: ['wbc'], mo_ta: 'Bạch cầu', dang_su_dung: true },
      { ma_can_lam_sang: 'CRP', ten: 'CRP định lượng', nhom: 'Viêm', pham_vi: 'CAP', cot_ket_qua: ['crp'], mo_ta: 'Protein phản ứng C', dang_su_dung: true },
      { ma_can_lam_sang: 'IGE', ten: 'IgE toàn phần', nhom: 'Miễn dịch', pham_vi: 'MAN', cot_ket_qua: ['ige_toan_phan'], mo_ta: 'IgE huyết thanh', dang_su_dung: true },
      { ma_can_lam_sang: 'ANTI_TPO', ten: 'Anti-TPO', nhom: 'Tự miễn', pham_vi: 'MAN', cot_ket_qua: ['ketquacanlamsangman.anti_tpo'], mo_ta: 'Kháng thể tuyến giáp', dang_su_dung: true },
    ],
    danhmucloaimau: [
      { ma_loai_mau: 'PHAN_LOAI', ten_loai: 'Phiếu phân loại', mo_ta: 'Phân loại cấp/mạn' },
      { ma_loai_mau: 'KHAO_SAT', ten_loai: 'Phiếu khảo sát', mo_ta: 'Khảo sát lâm sàng' },
      { ma_loai_mau: 'BENH_AN', ten_loai: 'Mẫu bệnh án', mo_ta: 'Bệnh án tùy chỉnh của bác sĩ' },
    ],
    maubieu: [
      { ma_mau: '1', ma_code: 'PHAN_LOAI_V1', phien_ban: 1, loai_mau: 'PHAN_LOAI', ten_mau: 'Bộ câu hỏi phân loại mề đay', mo_ta: 'Phân loại cấp/mạn', trang_thai: 'DANG_DUNG', pham_vi_chia_se: null, ma_nguoi_tao: '1', thoi_diem_tao: now, thoi_diem_cap_nhat: now, thoi_diem_phat_hanh: now },
      { ma_mau: '2', ma_code: 'KHAO_SAT_V1', phien_ban: 1, loai_mau: 'KHAO_SAT', ten_mau: 'Khảo sát hài lòng điều trị', mo_ta: 'Khảo sát sau khám', trang_thai: 'DANG_DUNG', pham_vi_chia_se: null, ma_nguoi_tao: '1', thoi_diem_tao: now, thoi_diem_cap_nhat: now, thoi_diem_phat_hanh: now },
      { ma_mau: '3', ma_code: 'BA_PUBLIC_V1', phien_ban: 1, loai_mau: 'BENH_AN', ten_mau: 'Mẫu bệnh án mề đay công khai', mo_ta: 'Mẫu dùng chung', trang_thai: 'DANG_DUNG', pham_vi_chia_se: 'CONG_KHAI', ma_nguoi_tao: '3', thoi_diem_tao: now, thoi_diem_cap_nhat: now, thoi_diem_phat_hanh: now },
      { ma_mau: '4', ma_code: 'BA_PRIVATE_D1', phien_ban: 1, loai_mau: 'BENH_AN', ten_mau: 'Mẫu bệnh án riêng tư BS1', mo_ta: 'Chỉ BS1 xem', trang_thai: 'DANG_DUNG', pham_vi_chia_se: 'RIENG_TU', ma_nguoi_tao: '3', thoi_diem_tao: now, thoi_diem_cap_nhat: now, thoi_diem_phat_hanh: now },
    ],
    phanmau: [
      { ma_phan: '1', ma_mau: '1', tieu_de: 'Thời gian khởi phát', mo_ta: null, thu_tu: 1 },
      { ma_phan: '2', ma_mau: '2', tieu_de: 'Đánh giá dịch vụ', mo_ta: null, thu_tu: 1 },
      { ma_phan: '3', ma_mau: '3', tieu_de: 'Thông tin khám tổng quát', mo_ta: null, thu_tu: 1 },
      { ma_phan: '4', ma_mau: '4', tieu_de: 'Ghi chú nội bộ BS1', mo_ta: null, thu_tu: 1 },
    ],
    cauhoi: [
      { ma_cau_hoi: '1', ma_mau: '1', ma_phan: '1', ma_code: 'DURATION_WEEKS', noi_dung: 'Thời gian xuất hiện triệu chứng (tuần)', loai_cau_hoi: 'SO', bat_buoc: false, thu_tu: 1, don_vi: 'tuần', gia_tri_nho_nhat: 0, gia_tri_lon_nhat: 520, ma_cau_hoi_cha: null, dieu_kien_hien_thi: null },
      { ma_cau_hoi: '2', ma_mau: '1', ma_phan: '1', ma_code: 'OVER_6_WEEKS', noi_dung: 'Triệu chứng kéo dài trên 6 tuần?', loai_cau_hoi: 'CO_KHONG', bat_buoc: false, thu_tu: 2, don_vi: null, gia_tri_nho_nhat: null, gia_tri_lon_nhat: null, ma_cau_hoi_cha: null, dieu_kien_hien_thi: null },
      { ma_cau_hoi: '3', ma_mau: '2', ma_phan: '2', ma_code: 'SATISFACTION', noi_dung: 'Mức độ hài lòng', loai_cau_hoi: 'CHON_MOT', bat_buoc: true, thu_tu: 1, don_vi: null, gia_tri_nho_nhat: null, gia_tri_lon_nhat: null, ma_cau_hoi_cha: null, dieu_kien_hien_thi: null },
      { ma_cau_hoi: '4', ma_mau: '3', ma_phan: '3', ma_code: 'CHIEF_NOTE', noi_dung: 'Lý do khám chính', loai_cau_hoi: 'CHU', bat_buoc: true, thu_tu: 1, don_vi: null, gia_tri_nho_nhat: null, gia_tri_lon_nhat: null, ma_cau_hoi_cha: null, dieu_kien_hien_thi: null },
      { ma_cau_hoi: '5', ma_mau: '3', ma_phan: '3', ma_code: 'SEVERITY_NUM', noi_dung: 'Mức độ ngứa (0-10)', loai_cau_hoi: 'SO', bat_buoc: false, thu_tu: 2, don_vi: 'điểm', gia_tri_nho_nhat: 0, gia_tri_lon_nhat: 10, ma_cau_hoi_cha: null, dieu_kien_hien_thi: null },
      { ma_cau_hoi: '6', ma_mau: '3', ma_phan: '3', ma_code: 'SYM_CHOICE', noi_dung: 'Mức độ biểu hiện', loai_cau_hoi: 'CHON_MOT', bat_buoc: false, thu_tu: 3, don_vi: null, gia_tri_nho_nhat: null, gia_tri_lon_nhat: null, ma_cau_hoi_cha: null, dieu_kien_hien_thi: null },
      { ma_cau_hoi: '7', ma_mau: '3', ma_phan: '3', ma_code: 'DETAIL_IF_NANG', noi_dung: 'Chi tiết triệu chứng nặng', loai_cau_hoi: 'CHU', bat_buoc: false, thu_tu: 4, don_vi: null, gia_tri_nho_nhat: null, gia_tri_lon_nhat: null, ma_cau_hoi_cha: '6', dieu_kien_hien_thi: { op: 'eq', value: 'NANG' } },
      { ma_cau_hoi: '8', ma_mau: '4', ma_phan: '4', ma_code: 'PRIVATE_Q', noi_dung: 'Ghi chú mật riêng tư BS1', loai_cau_hoi: 'CHU', bat_buoc: false, thu_tu: 1, don_vi: null, gia_tri_nho_nhat: null, gia_tri_lon_nhat: null, ma_cau_hoi_cha: null, dieu_kien_hien_thi: null },
    ],
    luachon: [
      { ma_lua_chon: '1', ma_cau_hoi: '3', loai_cau_hoi: 'CHON_MOT', ma_code: 'TOT', noi_dung: 'Hài lòng', thu_tu: 1 },
      { ma_lua_chon: '2', ma_cau_hoi: '3', loai_cau_hoi: 'CHON_MOT', ma_code: 'TB', noi_dung: 'Bình thường', thu_tu: 2 },
      { ma_lua_chon: '3', ma_cau_hoi: '6', loai_cau_hoi: 'CHON_MOT', ma_code: 'NHE', noi_dung: 'Nhẹ', thu_tu: 1 },
      { ma_lua_chon: '4', ma_cau_hoi: '6', loai_cau_hoi: 'CHON_MOT', ma_code: 'NANG', noi_dung: 'Nặng', thu_tu: 2 },
    ],
    hosobenhan: [
      { ma_ho_so: '100', ma_benh_nhan: '6', loai_benh_an: 'MAN', trang_thai: 'in_progress', ma_mau_ban_dau: null, thoi_diem_kham_lan_dau: '2026-12-20T03:00:00.000Z', ngay_bat_dau_dieu_tri_ngoai_tru: '2026-12-20', ngay_ket_thuc_dieu_tri_ngoai_tru: null, thoi_gian_khoi_phat_tuan: 12, tien_su_gia_dinh: 'Khong', tien_su_gia_dinh_ghi_ro: null, da_dieu_tri_truoc_kham: true, thoi_diem_huy: null, ma_nguoi_huy: null, ly_do_huy: null },
      { ma_ho_so: '101', ma_benh_nhan: '7', loai_benh_an: 'CAP', trang_thai: 'in_progress', ma_mau_ban_dau: null, thoi_diem_kham_lan_dau: '2026-12-20T04:00:00.000Z', ngay_bat_dau_dieu_tri_ngoai_tru: '2026-12-20', ngay_ket_thuc_dieu_tri_ngoai_tru: null, thoi_gian_khoi_phat_tuan: 1, tien_su_gia_dinh: 'Khong', tien_su_gia_dinh_ghi_ro: null, da_dieu_tri_truoc_kham: false, thoi_diem_huy: null, ma_nguoi_huy: null, ly_do_huy: null },
      { ma_ho_so: '102', ma_benh_nhan: '6', loai_benh_an: 'MAN', trang_thai: 'completed', ma_mau_ban_dau: null, thoi_diem_kham_lan_dau: '2026-12-10T03:00:00.000Z', ngay_bat_dau_dieu_tri_ngoai_tru: '2026-12-10', ngay_ket_thuc_dieu_tri_ngoai_tru: '2026-12-15', thoi_gian_khoi_phat_tuan: 8, tien_su_gia_dinh: 'Khong', tien_su_gia_dinh_ghi_ro: null, da_dieu_tri_truoc_kham: false, thoi_diem_huy: null, ma_nguoi_huy: null, ly_do_huy: null },
      { ma_ho_so: '103', ma_benh_nhan: '6', loai_benh_an: 'TUY_CHINH', trang_thai: 'in_progress', ma_mau_ban_dau: '4', thoi_diem_kham_lan_dau: '2026-12-21T03:00:00.000Z', ngay_bat_dau_dieu_tri_ngoai_tru: null, ngay_ket_thuc_dieu_tri_ngoai_tru: null, thoi_gian_khoi_phat_tuan: null, tien_su_gia_dinh: null, tien_su_gia_dinh_ghi_ro: null, da_dieu_tri_truoc_kham: null, thoi_diem_huy: null, ma_nguoi_huy: null, ly_do_huy: null },
    ],
    benhanmaydaycap: [
      { ma_ho_so: '101', cd_soc_phan_ve: false, cd_phan_ve: false, cd_may_day_cap_nang: false, cd_may_day_cap_thong_thuong: true },
    ],
    benhanmaydayman: [
      { ma_ho_so: '100', chan_doan_chinh: 'CSU', phan_nhom_csu: 'Type I' },
      { ma_ho_so: '102', chan_doan_chinh: 'CSU', phan_nhom_csu: 'Type IIb' },
    ],
    phienkham: [
      { ma_phien_kham: '200', ma_ho_so: '100', ma_bac_si: '3', ma_phong_kham: '100', loai_benh_an: 'MAN', ma_mau: null, ngay_kham: '2026-12-20', lan_kham_thu: 1, ngay_hen_tai_kham: '2027-01-10', dan_do: 'Uống thuốc đều hàng ngày' },
      { ma_phien_kham: '201', ma_ho_so: '101', ma_bac_si: '4', ma_phong_kham: '101', loai_benh_an: 'CAP', ma_mau: null, ngay_kham: '2026-12-20', lan_kham_thu: 1, ngay_hen_tai_kham: null, dan_do: 'Theo dõi dị ứng' },
      { ma_phien_kham: '202', ma_ho_so: '102', ma_bac_si: '3', ma_phong_kham: '100', loai_benh_an: 'MAN', ma_mau: null, ngay_kham: '2026-12-10', lan_kham_thu: 1, ngay_hen_tai_kham: null, dan_do: 'Đã hoàn tất đợt khám' },
      { ma_phien_kham: '203', ma_ho_so: '103', ma_bac_si: '3', ma_phong_kham: '100', loai_benh_an: 'TUY_CHINH', ma_mau: '4', ngay_kham: '2026-12-21', lan_kham_thu: 1, ngay_hen_tai_kham: null, dan_do: 'Khám theo mẫu riêng' },
    ],
    phienkhamcap: [
      { ma_phien_kham: '201' },
    ],
    phienkhamman: [
      { ma_phien_kham: '200', diem_aas7: 14 },
      { ma_phien_kham: '202', diem_aas7: null },
    ],
    tiensubanthan: [],
    benhsucacdotbenhtruoc: [],
    hoancanhkhoiphatdiung: [],
    tinhtrangnhiemtrung: [],
    dauhieusinhton: [
      { ma_dau_hieu_sinh_ton: '250', ma_phien_kham: '200', ma_bac_si: null, mach: 78, nhiet_do: '36.8', huyet_ap_tam_thu: 120, huyet_ap_tam_truong: 80, nhip_tho: 18, can_nang: '65.0' },
    ],
    chitiettonthuongcaptinh: [],
    chitiettonthuongsanphu: [
      { ma_chi_tiet_ton_thuong: '260', ma_phien_kham: '200', ma_dac_diem_san_phu: '1', tinh_trang_dung_thuoc: 'KHONG_DUNG_THUOC', so_luong_san_phu: '20-50' },
    ],
    donthuoc: [
      { ma_don_thuoc: '270', ma_ho_so: '100', ma_phien_kham: '200', ngay_ke_don: '2026-12-20', ghi_chu_dieu_tri: 'Dùng sau ăn tối', trang_thai_don: 'DANG_DIEU_TRI', ngung_thuoc_lan_sau: true, thuoc_can_ngung_truoc_tai_kham: 'Cetirizine 10mg', thoi_diem_tao: now, thoi_diem_cap_nhat: now },
    ],
    chitietdonthuoc: [
      { ma_chi_tiet_don_thuoc: '271', ma_don_thuoc: '270', ma_thuoc: 'CET10', ten_thuoc_bo_sung: null, lieu_dung: '1 viên/ngày', thoi_gian_dung: '14 ngày', ma_ke_hoach_dieu_tri: 'BUOC_1_SGAH1_CHUAN' },
    ],
    chidanngungthuoc: [
      { ma_chi_dan_ngung: '272', ma_don_thuoc: '270', thuoc_can_ngung: 'Cetirizine 10mg', ngung_tu_ngay: '2027-01-07', thoi_gian_ngung_ngay: 3, muc_dich: 'Lam test', muc_dich_khac_ghi_ro: null },
    ],
    ketquacanlamsang: [],
    ketquacanlamsangcap: [],
    ketquacanlamsangman: [],
    chidinhcanlamsang: [],
    chitietchidinhcanlamsang: [],
    chukytheodoiuas7: [],
    nhatkyuashangngay: [],
    danhgiamucdohoatdongbenh: [
      { ma_danh_gia_hoat_dong: '280', ma_phien_kham_man: '200', du_du_lieu_7_ngay: true, ma_nguoi_danh_gia: '3', thoi_diem_danh_gia: '2026-12-20T03:30:00.000Z', hss7_san_phu_khong_dung_thuoc: null, hss7_san_phu_dung_thuoc_deu: 10, hss7_san_phu_dung_thuoc_khong_deu: null, iss7_ngua_khong_dung_thuoc: null, iss7_ngua_dung_thuoc_deu: 8, iss7_ngua_dung_thuoc_khong_deu: null, uas7_tong_khong_dung_thuoc: null, uas7_tong_dung_thuoc_deu: 18, uas7_tong_dung_thuoc_khong_deu: null, ghi_chu: 'Trung bình' },
    ],
    ketquaproms: [
      { ma_ket_qua_proms: '290', ma_phien_kham_man: '200', uct_diem: 12, aect_diem: 14, act_diem_legacy: 15, dlqi_diem: 6, cu_q2ol_diem: '22.50', thoi_diem_cap_nhat: now },
    ],
    nhatkyaashangngay: [],
    phiennghiemphapkichthich: [],
    chitietketquanghiemphap: [],
    sanglocbaodongdo: [],
    dottonthuongda: [],
    vitritonthuong: [],
    anhchuptonthuong: [],
    tepdinhkem: [],
    thongbao: [],
    thietbinhanthongbao: [],
    phieutraloi: [
      { ma_phieu: '295', ma_mau: '4', loai_mau: 'BENH_AN', ma_benh_nhan: '6', ma_ho_so: '103', ma_phien_kham: '203', ma_nguoi_tra_loi: '3', trang_thai: 'DANG_TRA_LOI', thoi_diem_tao: now, thoi_diem_nop: null, answers: { PRIVATE_Q: 'Ghi chú mật của BS1' } },
    ],
    phieuphanloai: [],
  };
}

function createStatefulDb() {
  let committed = createInitialState();
  const locks = new Map();
  const queryLog = [];

  async function acquireLock(lockKey, heldSet) {
    if (heldSet.has(lockKey)) return;
    while (locks.has(lockKey)) {
      await locks.get(lockKey);
    }
    let release;
    const p = new Promise((resolve) => { release = resolve; });
    locks.set(lockKey, p);
    heldSet.set(lockKey, () => {
      locks.delete(lockKey);
      release();
    });
  }

  function releaseAllLocks(heldSet) {
    for (const release of heldSet.values()) {
      release();
    }
    heldSet.clear();
  }

  function nextId(state, table) {
    state.seq[table] = (state.seq[table] || 1000) + 1;
    return String(state.seq[table]);
  }

  async function executeSql(rawSql, params = [], ctx) {
    const sql = String(rawSql?.text ?? rawSql).trim();
    assertNoNulBytes(params);
    queryLog.push({ sql: sql.slice(0, 140), paramsCount: params?.length || 0 });

    if (/^SELECT\s+set_config\('mayday\.ma_nguoi'/i.test(sql)) {
      ctx.guc.ma_nguoi = params[0] ? String(params[0]) : '';
      return { rows: [{ set_config: ctx.guc.ma_nguoi }], rowCount: 1 };
    }

    const dbHelpers = {
      state: ctx.state,
      guc: ctx.guc,
      nextId: (table) => nextId(ctx.state, table),
      lock: (key) => (ctx.inTx ? acquireLock(key, ctx.locks) : Promise.resolve()),
      pgError,
      todayVn,
      assertValidPgTimestamp,
    };

    const r1 = await handleAuthAdminSql(sql, params, dbHelpers);
    if (r1 !== undefined) return r1;

    const r2 = await handleClinicalSql(sql, params, dbHelpers);
    if (r2 !== undefined) return r2;

    throw new Error(`Unhandled E2E SQL: ${sql}`);
  }

  const pool = {
    async query(rawSql, params = []) {
      const ctx = { state: committed, guc: { ma_nguoi: '' }, inTx: false, locks: new Map() };
      return executeSql(rawSql, params, ctx);
    },

    async connect() {
      let txState = null;
      let readOnly = false;
      let inTx = false;
      const savepoints = new Map();
      const heldLocks = new Map();
      const guc = { ma_nguoi: '' };

      return {
        async query(rawSql, params = []) {
          const sql = String(rawSql?.text ?? rawSql).trim();
          if (/^BEGIN(\s+ISOLATION\s+LEVEL\s+READ\s+COMMITTED)?$/i.test(sql)) {
            inTx = true;
            readOnly = false;
            txState = cloneState(committed);
            savepoints.clear();
            guc.ma_nguoi = '';
            return { rows: [], rowCount: 0 };
          }
          if (/^BEGIN\s+TRANSACTION\s+READ\s+ONLY$/i.test(sql)) {
            inTx = true;
            readOnly = true;
            txState = cloneState(committed);
            savepoints.clear();
            guc.ma_nguoi = '';
            return { rows: [], rowCount: 0 };
          }
          if (/^COMMIT$/i.test(sql)) {
            if (inTx && !readOnly && txState) {
              committed = txState;
            }
            inTx = false;
            readOnly = false;
            txState = null;
            savepoints.clear();
            releaseAllLocks(heldLocks);
            return { rows: [], rowCount: 0 };
          }
          if (/^ROLLBACK$/i.test(sql)) {
            inTx = false;
            readOnly = false;
            txState = null;
            savepoints.clear();
            releaseAllLocks(heldLocks);
            return { rows: [], rowCount: 0 };
          }
          const spMatch = /^SAVEPOINT\s+(\w+)$/i.exec(sql);
          if (spMatch) {
            if (!inTx) throw pgError('25P01', 'SAVEPOINT can only be used in transaction blocks');
            savepoints.set(spMatch[1], cloneState(txState));
            return { rows: [], rowCount: 0 };
          }
          const rbSpMatch = /^ROLLBACK\s+TO\s+SAVEPOINT\s+(\w+)$/i.exec(sql);
          if (rbSpMatch) {
            const snap = savepoints.get(rbSpMatch[1]);
            if (snap) txState = cloneState(snap);
            return { rows: [], rowCount: 0 };
          }
          const relSpMatch = /^RELEASE\s+SAVEPOINT\s+(\w+)$/i.exec(sql);
          if (relSpMatch) {
            savepoints.delete(relSpMatch[1]);
            return { rows: [], rowCount: 0 };
          }

          if (inTx && readOnly && /^(INSERT|UPDATE|DELETE)\b/i.test(sql)) {
            throw pgError('25006', 'cannot execute write in a read-only transaction');
          }

          // When a FOR UPDATE lock is acquired mid-transaction, refresh the working copy
          // for the locked entity from latest committed state (READ COMMITTED semantics).
          const activeState = inTx ? txState : committed;
          const ctx = {
            state: activeState,
            guc,
            inTx,
            locks: heldLocks,
            refreshFromCommitted: () => {
              if (inTx && !readOnly && txState) {
                Object.assign(txState, cloneState(committed));
              }
            },
          };
          // Serialize FOR UPDATE on key tables to test real concurrency races!
          if (inTx && /\bFOR\s+UPDATE\b/i.test(sql)) {
            let lockKey = null;
            if (/FROM\s+public\.hosobenhan\b/i.test(sql) && params[0]) lockKey = `hosobenhan:${params[0]}`;
            else if (/FROM\s+public\.benhnhan\b/i.test(sql) && params[0]) lockKey = `benhnhan:${params[0]}`;
            else if (/FROM\s+public\.taikhoan\b/i.test(sql) && params[0]) lockKey = `taikhoan:${params[0]}`;
            else if (/FROM\s+public\.vaitro\b/i.test(sql) && params[0]) lockKey = `vaitro:${params[0]}`;
            if (lockKey && !heldLocks.has(lockKey)) {
              const wasContended = locks.has(lockKey);
              await acquireLock(lockKey, heldLocks);
              if (wasContended) {
                txState = cloneState(committed);
                ctx.state = txState;
              }
            }
          }
          return executeSql(sql, params, ctx);
        },
        release() {
          if (inTx) {
            inTx = false;
            txState = null;
            releaseAllLocks(heldLocks);
          }
        },
      };
    },
  };

  return {
    pool,
    get state() { return committed; },
    reset() {
      committed = createInitialState();
      queryLog.length = 0;
    },
    queryLog,
    DEFAULT_PASSWORD,
  };
}

module.exports = { createStatefulDb, DEFAULT_PASSWORD, todayVn, pgError };
