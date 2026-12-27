const { HttpError } = require('../../shared/errors');
const { identifier } = require('./clinical.validation');
const { object, date, text, invalid } = require('./clinical-write.validation');

const PROVOCATION_RESULTS = Object.freeze(['Duong tinh', 'Am tinh']);
const NON_NEGATIVE_UNITS = Object.freeze(['phut', 'kg', 'nm', 'diem']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function decimal(value, { precision, scale, nonNegative = false }) {
  if (typeof value !== 'string' || value.length > 80 || !/^-?\d+(?:\.\d+)?$/.test(value)) throw invalid();
  const unsigned = value.replace(/^-/, '');
  const [whole, fraction = ''] = unsigned.split('.');
  if (fraction.length > scale || whole.replace(/^0+/, '').length > precision - scale) throw invalid();
  if (nonNegative && value.startsWith('-')) throw invalid();
  return value;
}

function optionalBoundedInt(value, min, max) {
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || value < min || value > max) throw invalid();
  return value;
}

function optionalTrimmedText(value, max) {
  if (value === undefined || value === null) return null;
  const checked = text(value, max);
  const trimmed = checked.trim();
  if (!trimmed) throw invalid();
  return trimmed;
}

function timestamp(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw invalid();
  }
  const tz = /([+-])(\d{2}):(\d{2})$/.exec(value);
  if (tz && (Number(tz[2]) > 15 || Number(tz[3]) > 59)) throw invalid();
  date(value.slice(0, 10));
  return value;
}

function validatePromsInput(body) {
  object(body, ['uct_diem', 'aect_diem', 'act_diem_legacy', 'dlqi_diem', 'cu_q2ol_diem']);
  const uct_diem = optionalBoundedInt(body.uct_diem, 0, 16);
  const aect_diem = optionalBoundedInt(body.aect_diem, 0, 16);
  const act_diem_legacy = optionalBoundedInt(body.act_diem_legacy, 0, 16);
  const dlqi_diem = optionalBoundedInt(body.dlqi_diem, 0, 30);
  const cu_q2ol_diem = body.cu_q2ol_diem === undefined || body.cu_q2ol_diem === null
    ? null
    : decimal(body.cu_q2ol_diem, { precision: 5, scale: 2, nonNegative: true });
  const result = { uct_diem, aect_diem, act_diem_legacy, dlqi_diem, cu_q2ol_diem };
  if (Object.values(result).every((value) => value === null)) throw invalid();
  return result;
}

function validateDailyAasInput(body, todayDate) {
  object(body, [
    'ma_ho_so_man',
    'ngay_theo_doi',
    'co_dot_sung_phu',
    'thoi_diem_xuat_hien',
    'muc_kho_chiu',
    'han_che_hoat_dong',
    'anh_huong_ngoai_hinh',
    'do_nang_tong_the',
  ]);
  const ma_ho_so_man = identifier(body.ma_ho_so_man);
  const ngay_theo_doi = date(body.ngay_theo_doi);
  if (ngay_theo_doi !== todayDate) throw invalid();
  if (typeof body.co_dot_sung_phu !== 'boolean') throw invalid();
  const thoi_diem_xuat_hien = body.thoi_diem_xuat_hien === undefined || body.thoi_diem_xuat_hien === null
    ? null
    : (typeof body.thoi_diem_xuat_hien === 'string' && !body.thoi_diem_xuat_hien.trim()
      ? null
      : text(body.thoi_diem_xuat_hien, 50));
  const scoreKeys = ['muc_kho_chiu', 'han_che_hoat_dong', 'anh_huong_ngoai_hinh', 'do_nang_tong_the'];
  const scores = {};
  if (body.co_dot_sung_phu) {
    for (const key of scoreKeys) {
      if (!Number.isInteger(body[key]) || body[key] < 0 || body[key] > 3) throw invalid();
      scores[key] = body[key];
    }
  } else {
    if (thoi_diem_xuat_hien !== null) throw invalid();
    for (const key of scoreKeys) {
      if (body[key] !== undefined && body[key] !== null) throw invalid();
      scores[key] = null;
    }
  }
  return {
    ma_ho_so_man,
    ngay_theo_doi,
    co_dot_sung_phu: body.co_dot_sung_phu,
    thoi_diem_xuat_hien,
    ...scores,
  };
}

function validateProvocationInput(body) {
  object(body, [
    'ngung_khang_histamine',
    'thoi_gian_ngung_histamine',
    'ngung_corticoid',
    'thoi_gian_ngung_corticoid',
    'items',
  ]);
  const optionalBool = (value) => {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'boolean') throw invalid();
    return value;
  };
  const ngung_khang_histamine = optionalBool(body.ngung_khang_histamine);
  const ngung_corticoid = optionalBool(body.ngung_corticoid);
  const thoi_gian_ngung_histamine = body.thoi_gian_ngung_histamine === undefined || body.thoi_gian_ngung_histamine === null
    ? null
    : decimal(body.thoi_gian_ngung_histamine, { precision: 8, scale: 2, nonNegative: true });
  const thoi_gian_ngung_corticoid = body.thoi_gian_ngung_corticoid === undefined || body.thoi_gian_ngung_corticoid === null
    ? null
    : decimal(body.thoi_gian_ngung_corticoid, { precision: 8, scale: 2, nonNegative: true });
  if (thoi_gian_ngung_histamine !== null && ngung_khang_histamine !== true) throw invalid();
  if (thoi_gian_ngung_corticoid !== null && ngung_corticoid !== true) throw invalid();
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) throw invalid();

  const items = body.items.map((item) => {
    object(item, [
      'loai_nghiem_phap',
      'ket_qua',
      'nguong_gia_tri_so',
      'nguong_gia_tri_chu',
      'don_vi_do',
      'diem_ngua_nrs',
      'diem_bong_rat_nrs',
      'diem_dau_nrs',
      'can_nguyen_khac_ten',
    ]);
    const loai_nghiem_phap = identifier(item.loai_nghiem_phap);
    const ket_qua = item.ket_qua === undefined || item.ket_qua === null ? null : item.ket_qua;
    if (ket_qua !== null && !PROVOCATION_RESULTS.includes(ket_qua)) throw invalid();
    const nguong_gia_tri_so = item.nguong_gia_tri_so === undefined || item.nguong_gia_tri_so === null
      ? null
      : decimal(item.nguong_gia_tri_so, { precision: 12, scale: 4, nonNegative: false });
    const nguong_gia_tri_chu = optionalTrimmedText(item.nguong_gia_tri_chu, 8000);
    if (nguong_gia_tri_so !== null && nguong_gia_tri_chu !== null) throw invalid();
    const don_vi_do = optionalTrimmedText(item.don_vi_do, 30);
    if ((nguong_gia_tri_so !== null || nguong_gia_tri_chu !== null) && don_vi_do === null) throw invalid();
    if (don_vi_do !== null && NON_NEGATIVE_UNITS.includes(don_vi_do) && nguong_gia_tri_so !== null && nguong_gia_tri_so.startsWith('-') && /[1-9]/.test(nguong_gia_tri_so)) {
      throw invalid();
    }
    return {
      loai_nghiem_phap,
      ket_qua,
      nguong_gia_tri_so,
      nguong_gia_tri_chu,
      don_vi_do,
      diem_ngua_nrs: optionalBoundedInt(item.diem_ngua_nrs, 0, 10),
      diem_bong_rat_nrs: optionalBoundedInt(item.diem_bong_rat_nrs, 0, 10),
      diem_dau_nrs: optionalBoundedInt(item.diem_dau_nrs, 0, 10),
      can_nguyen_khac_ten: optionalTrimmedText(item.can_nguyen_khac_ten, 8000),
    };
  });

  return {
    ngung_khang_histamine,
    thoi_gian_ngung_histamine,
    ngung_corticoid,
    thoi_gian_ngung_corticoid,
    items,
  };
}

function validateRedFlagScreeningInput(body) {
  object(body, [
    'ma_phien_ung_dung',
    'co_kho_tho_kho_khe_nghen_hong',
    'co_chong_mat_tuc_nguc_sap_ngat',
    'co_sung_moi_luoi_co_hong',
    'co_dau_bung_non_lien_tuc',
    'xac_nhan_muon_goi_cap_cuu',
    'da_nhan_nut_goi_cap_cuu',
    'so_dien_thoai_cap_cuu',
    'thoi_diem_nhan_nut_goi',
  ]);
  const flags = [
    'co_kho_tho_kho_khe_nghen_hong',
    'co_chong_mat_tuc_nguc_sap_ngat',
    'co_sung_moi_luoi_co_hong',
    'co_dau_bung_non_lien_tuc',
  ];
  for (const key of flags) {
    if (typeof body[key] !== 'boolean') throw invalid();
  }
  let ma_phien_ung_dung = null;
  if (body.ma_phien_ung_dung !== undefined && body.ma_phien_ung_dung !== null) {
    if (typeof body.ma_phien_ung_dung !== 'string' || !UUID_PATTERN.test(body.ma_phien_ung_dung)) throw invalid();
    ma_phien_ung_dung = body.ma_phien_ung_dung.toLowerCase();
  }
  const hasDanger = flags.some((key) => body[key] === true);
  const confirmCall = body.xac_nhan_muon_goi_cap_cuu === undefined ? null : body.xac_nhan_muon_goi_cap_cuu;
  if (hasDanger) {
    if (typeof confirmCall !== 'boolean') throw invalid();
  } else if (confirmCall !== null) {
    throw invalid();
  }

  const pressedCall = body.da_nhan_nut_goi_cap_cuu === undefined ? false : body.da_nhan_nut_goi_cap_cuu;
  if (typeof pressedCall !== 'boolean') throw invalid();
  const phone = optionalTrimmedText(body.so_dien_thoai_cap_cuu, 20);
  const pressedAt = timestamp(body.thoi_diem_nhan_nut_goi);

  if (pressedCall) {
    if (!hasDanger || confirmCall !== true || phone === null || pressedAt === null) throw invalid();
  } else if (phone !== null || pressedAt !== null) {
    throw invalid();
  }

  return {
    ma_phien_ung_dung,
    co_kho_tho_kho_khe_nghen_hong: body.co_kho_tho_kho_khe_nghen_hong,
    co_chong_mat_tuc_nguc_sap_ngat: body.co_chong_mat_tuc_nguc_sap_ngat,
    co_sung_moi_luoi_co_hong: body.co_sung_moi_luoi_co_hong,
    co_dau_bung_non_lien_tuc: body.co_dau_bung_non_lien_tuc,
    xac_nhan_muon_goi_cap_cuu: confirmCall,
    da_nhan_nut_goi_cap_cuu: pressedCall,
    so_dien_thoai_cap_cuu: phone,
    thoi_diem_nhan_nut_goi: pressedAt,
  };
}

function validateUasAssessmentInput(body) {
  object(body, [
    'du_du_lieu_7_ngay',
    'hss7_san_phu_khong_dung_thuoc',
    'hss7_san_phu_dung_thuoc_deu',
    'hss7_san_phu_dung_thuoc_khong_deu',
    'iss7_ngua_khong_dung_thuoc',
    'iss7_ngua_dung_thuoc_deu',
    'iss7_ngua_dung_thuoc_khong_deu',
    'uas7_tong_khong_dung_thuoc',
    'uas7_tong_dung_thuoc_deu',
    'uas7_tong_dung_thuoc_khong_deu',
    'ghi_chu',
  ]);
  let du_du_lieu_7_ngay = true;
  if (body.du_du_lieu_7_ngay !== undefined && body.du_du_lieu_7_ngay !== null) {
    if (typeof body.du_du_lieu_7_ngay !== 'boolean') throw invalid();
    du_du_lieu_7_ngay = body.du_du_lieu_7_ngay;
  }
  const hss7_san_phu_khong_dung_thuoc = optionalBoundedInt(body.hss7_san_phu_khong_dung_thuoc, 0, 21);
  const hss7_san_phu_dung_thuoc_deu = optionalBoundedInt(body.hss7_san_phu_dung_thuoc_deu, 0, 21);
  const hss7_san_phu_dung_thuoc_khong_deu = optionalBoundedInt(body.hss7_san_phu_dung_thuoc_khong_deu, 0, 21);
  const iss7_ngua_khong_dung_thuoc = optionalBoundedInt(body.iss7_ngua_khong_dung_thuoc, 0, 21);
  const iss7_ngua_dung_thuoc_deu = optionalBoundedInt(body.iss7_ngua_dung_thuoc_deu, 0, 21);
  const iss7_ngua_dung_thuoc_khong_deu = optionalBoundedInt(body.iss7_ngua_dung_thuoc_khong_deu, 0, 21);
  const uas7_tong_khong_dung_thuoc = optionalBoundedInt(body.uas7_tong_khong_dung_thuoc, 0, 42);
  const uas7_tong_dung_thuoc_deu = optionalBoundedInt(body.uas7_tong_dung_thuoc_deu, 0, 42);
  const uas7_tong_dung_thuoc_khong_deu = optionalBoundedInt(body.uas7_tong_dung_thuoc_khong_deu, 0, 42);
  const ghi_chu = body.ghi_chu === undefined || body.ghi_chu === null || (typeof body.ghi_chu === 'string' && !body.ghi_chu.trim())
    ? null
    : text(body.ghi_chu, 4000).trim();

  const valuesToCheck = [
    hss7_san_phu_khong_dung_thuoc,
    hss7_san_phu_dung_thuoc_deu,
    hss7_san_phu_dung_thuoc_khong_deu,
    iss7_ngua_khong_dung_thuoc,
    iss7_ngua_dung_thuoc_deu,
    iss7_ngua_dung_thuoc_khong_deu,
    uas7_tong_khong_dung_thuoc,
    uas7_tong_dung_thuoc_deu,
    uas7_tong_dung_thuoc_khong_deu,
    ghi_chu,
  ];
  if (valuesToCheck.every((v) => v === null)) throw invalid();

  for (const [hss, iss, uas] of [
    [hss7_san_phu_khong_dung_thuoc, iss7_ngua_khong_dung_thuoc, uas7_tong_khong_dung_thuoc],
    [hss7_san_phu_dung_thuoc_deu, iss7_ngua_dung_thuoc_deu, uas7_tong_dung_thuoc_deu],
    [hss7_san_phu_dung_thuoc_khong_deu, iss7_ngua_dung_thuoc_khong_deu, uas7_tong_dung_thuoc_khong_deu],
  ]) {
    if (hss !== null && iss !== null && uas !== null && uas !== hss + iss) throw invalid();
    if (uas !== null && hss !== null && (uas < hss || uas - hss > 21)) throw invalid();
    if (uas !== null && iss !== null && (uas < iss || uas - iss > 21)) throw invalid();
  }

  return {
    du_du_lieu_7_ngay,
    hss7_san_phu_khong_dung_thuoc,
    hss7_san_phu_dung_thuoc_deu,
    hss7_san_phu_dung_thuoc_khong_deu,
    iss7_ngua_khong_dung_thuoc,
    iss7_ngua_dung_thuoc_deu,
    iss7_ngua_dung_thuoc_khong_deu,
    uas7_tong_khong_dung_thuoc,
    uas7_tong_dung_thuoc_deu,
    uas7_tong_dung_thuoc_khong_deu,
    ghi_chu,
  };
}

function invalidOtherCause() {
  return new HttpError(400, '2003', 'Invalid provocation type details');
}

module.exports = {
  PROVOCATION_RESULTS,
  NON_NEGATIVE_UNITS,
  validatePromsInput,
  validateDailyAasInput,
  validateProvocationInput,
  validateRedFlagScreeningInput,
  validateUasAssessmentInput,
  invalidOtherCause,
};
