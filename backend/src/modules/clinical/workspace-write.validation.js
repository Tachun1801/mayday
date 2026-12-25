const { identifier } = require('./clinical.validation');
const validate = require('./clinical-write.validation');
const {
  validatePromsInput,
  validateProvocationInput,
  validateUasAssessmentInput,
} = require('./chronic-scales.validation');
const { putAnswersInput } = require('../forms/forms.validation');

const CANONICAL_WHEAL_MORPHOLOGIES = Object.freeze([
  'Hinh vong',
  'Hinh dut doan',
  'Hinh ban do',
  'Hinh tron',
  'Dat san',
  'Hinh cham',
  'Hinh halo',
  'Hinh dai',
]);

const CANONICAL_MEDICATION_STATES = Object.freeze([
  'KHONG_DUNG_THUOC',
  'CO_DUNG_THUOC',
]);

const DIARY_REMINDER_KINDS = Object.freeze(['UAS7', 'AAS', 'CA_HAI']);

const WORKSPACE_TOP_KEYS = Object.freeze([
  'visit_id',
  'patient',
  'record',
  'visit',
  'history',
  'vitals',
  'lesion_details',
  'uas_assessment',
  'provocation_test',
  'proms',
  'lab_result',
  'form_answers',
]);

const PERSONAL_HISTORY_PAIRS = Object.freeze([
  ['tien_su_co_dia', 'tien_su_co_dia_ghi_ro'],
  ['tien_su_tuyen_giap', 'tien_su_tuyen_giap_ghi_ro'],
  ['tien_su_tu_mien', 'tien_su_tu_mien_ghi_ro'],
  ['tien_su_di_ung', 'tien_su_di_ung_ghi_ro'],
  ['tien_su_phan_ve', 'tien_su_phan_ve_ghi_ro'],
  ['tien_su_viem_nhiem_man', 'tien_su_viem_nhiem_man_ghi_ro'],
  ['tien_su_benh_khac', 'tien_su_benh_khac_ghi_ro'],
]);

const ALLERGY_CONTEXT_HISTORY_PAIRS = Object.freeze([
  ['thuc_an_tung_bi', 'thuc_an_tien_su_ghi_ro'],
  ['thuoc_tung_bi', 'thuoc_tien_su_ghi_ro'],
  ['con_trung_tung_bi', 'con_trung_tien_su_ghi_ro'],
  ['khac_tung_bi', 'khac_tien_su_ghi_ro'],
]);

function normalizeRecordCommon(raw) {
  const copy = { ...raw };
  if (Object.hasOwn(copy, 'tien_su_gia_dinh') && copy.tien_su_gia_dinh !== 'Co') {
    copy.tien_su_gia_dinh_ghi_ro = null;
  }
  return copy;
}

const CINDU_FLAG_KEYS = Object.freeze([
  'chung_da_ve_noi',
  'may_day_cholinergic',
  'may_day_do_lanh',
  'may_day_adrenergic',
  'may_day_do_nuoc',
  'may_day_do_anh_sang',
  'may_day_cam_ung_khac',
]);

const ACUTE_DIAGNOSIS_KEYS = Object.freeze([
  'cd_soc_phan_ve',
  'cd_phan_ve',
  'cd_may_day_cap_nang',
  'cd_may_day_cap_thong_thuong',
]);

function normalizeRecordDetail(type, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const copy = { ...raw };
  if (type === 'MAN') {
    if (Object.hasOwn(copy, 'chan_doan_chinh') && typeof copy.chan_doan_chinh === 'string') {
      if (['CIndU', 'Phu mach don thuan'].includes(copy.chan_doan_chinh)) {
        copy.phan_nhom_csu = null;
      }
      if (['CSU', 'Phu mach don thuan'].includes(copy.chan_doan_chinh)) {
        for (const flagKey of CINDU_FLAG_KEYS) {
          copy[flagKey] = null;
        }
        copy.may_day_cam_ung_khac_ghi_ro = null;
      }
    }
    if (Object.hasOwn(copy, 'may_day_cam_ung_khac') && copy.may_day_cam_ung_khac !== true) {
      copy.may_day_cam_ung_khac_ghi_ro = null;
    }
  }
  if (type === 'CAP') {
    const trueAcuteKeys = ACUTE_DIAGNOSIS_KEYS.filter((k) => copy[k] === true);
    if (trueAcuteKeys.length > 1) {
      throw validate.invalid();
    }
    if (trueAcuteKeys.length === 1) {
      const selectedKey = trueAcuteKeys[0];
      for (const flagKey of ACUTE_DIAGNOSIS_KEYS) {
        if (flagKey !== selectedKey) {
          copy[flagKey] = false;
        }
      }
    }
    if (Object.hasOwn(copy, 'co_nghi_ngo_dot_nay') && copy.co_nghi_ngo_dot_nay !== true) {
      copy.ten_yeu_to_nghi_ngo = null;
    }
  }
  return copy;
}

function normalizeVisitCommon(raw) {
  const copy = { ...raw };
  if (Object.hasOwn(copy, 'sot') && copy.sot !== true) {
    copy.sot_nhiet_do_c = null;
  }
  return copy;
}

function normalizeVisitDetail(type, raw) {
  const copy = { ...raw };
  if (type === 'MAN' && Object.hasOwn(copy, 'phu_vi_tri_khac') && copy.phu_vi_tri_khac !== true) {
    copy.phu_vi_tri_khac_ghi_ro = null;
  }
  return copy;
}

function normalizePersonalHistory(raw) {
  const copy = { ...raw };
  for (const [flagKey, detailKey] of PERSONAL_HISTORY_PAIRS) {
    if (Object.hasOwn(copy, flagKey) && copy[flagKey] !== true) {
      copy[detailKey] = null;
    }
  }
  return copy;
}

function normalizeAllergyContext(raw) {
  const copy = { ...raw };
  for (const [flagKey, detailKey] of ALLERGY_CONTEXT_HISTORY_PAIRS) {
    if (Object.hasOwn(copy, flagKey) && copy[flagKey] !== true) {
      copy[detailKey] = null;
    }
  }
  return copy;
}

function normalizePreviousEpisodes(raw) {
  const copy = { ...raw };
  if (Object.hasOwn(copy, 'da_tung_nhap_vien') && copy.da_tung_nhap_vien !== true) {
    copy.so_lan_nhap_vien = null;
  }
  return copy;
}

function normalizeVitals(raw) {
  const copy = { ...raw };
  if (Object.hasOwn(copy, 'bat_thuong_co_quan_khac') && copy.bat_thuong_co_quan_khac !== true) {
    copy.bat_thuong_co_quan_khac_ghi_ro = null;
  }
  return copy;
}

function normalizeLabDetail(type, raw) {
  const copy = { ...raw };
  if (
    type === 'MAN'
    && Object.hasOwn(copy, 'test_huyet_thanh_tu_than')
    && copy.test_huyet_thanh_tu_than !== 'Duong tinh'
  ) {
    copy.asst_duong_kinh_mm = null;
  }
  return copy;
}

function normalizeProvocation(raw) {
  validate.object(raw, [
    'ngung_khang_histamine',
    'thoi_gian_ngung_histamine',
    'ngung_corticoid',
    'thoi_gian_ngung_corticoid',
    'items',
  ]);
  const copy = { ...raw };
  if (copy.ngung_khang_histamine !== true) {
    copy.thoi_gian_ngung_histamine = null;
  }
  if (copy.ngung_corticoid !== true) {
    copy.thoi_gian_ngung_corticoid = null;
  }
  if (Array.isArray(copy.items) && copy.items.length === 0) {
    const optionalBool = (value) => {
      if (value === undefined || value === null) return null;
      if (typeof value !== 'boolean') throw validate.invalid();
      return value;
    };
    return {
      ngung_khang_histamine: optionalBool(copy.ngung_khang_histamine),
      thoi_gian_ngung_histamine: null,
      ngung_corticoid: optionalBool(copy.ngung_corticoid),
      thoi_gian_ngung_corticoid: null,
      items: [],
    };
  }
  return validateProvocationInput(copy);
}

function validateChronicLesionItems(items) {
  if (!Array.isArray(items) || items.length > 16) throw validate.invalid();
  const seen = new Set();
  return items.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw validate.invalid();
    const { ma_dac_diem_san_phu: rawCharId, ...rest } = item;
    const patched = validate.patch('chitiettonthuongsanphu', rest, false);
    if (!CANONICAL_MEDICATION_STATES.includes(patched.tinh_trang_dung_thuoc)) throw validate.invalid();
    if (!CANONICAL_WHEAL_MORPHOLOGIES.includes(patched.dang_ton_thuong)) throw validate.invalid();
    const compositeKey = `${patched.tinh_trang_dung_thuoc}::${patched.dang_ton_thuong}`;
    if (seen.has(compositeKey)) throw validate.invalid();
    seen.add(compositeKey);
    const ma_dac_diem_san_phu = rawCharId === undefined || rawCharId === null ? null : identifier(rawCharId);
    return {
      ...patched,
      ma_dac_diem_san_phu,
    };
  });
}

function normalizeAcuteLesionRow(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw validate.invalid();
  const copy = { ...raw };
  if (Object.hasOwn(copy, 'dang_ton_thuong') && copy.dang_ton_thuong !== 'Khac') {
    copy.dang_ton_thuong_khac = null;
  }
  return copy;
}

function validateAcuteLesionPayload(acute) {
  if (Array.isArray(acute)) {
    if (acute.length > 20) throw validate.invalid();
    return acute.map((row) => validate.patch('chitiettonthuongcaptinh', normalizeAcuteLesionRow(row), false));
  }
  return [validate.patch('chitiettonthuongcaptinh', normalizeAcuteLesionRow(acute), false)];
}

function parseWorkspaceEnvelope(body) {
  validate.object(body, WORKSPACE_TOP_KEYS);
  const visitId = body.visit_id === undefined || body.visit_id === null ? null : identifier(body.visit_id);
  const hasAnySection = WORKSPACE_TOP_KEYS
    .filter((key) => key !== 'visit_id')
    .some((key) => body[key] !== undefined);
  if (!hasAnySection) throw validate.invalid();
  return { visitId, raw: body };
}

function validatePatientBranch(branch) {
  validate.object(branch, ['person', 'patient']);
  const person = validate.patch('nguoi', branch.person ?? {}, true);
  const patient = validate.patch('benhnhan', branch.patient ?? {}, true);
  if (!Object.keys(person).length && !Object.keys(patient).length) throw validate.invalid();
  return { person, patient };
}

function validateRecordBranch(recordType, branch) {
  validate.object(branch, ['record', 'detail']);
  const common = validate.patch('hosobenhan', normalizeRecordCommon(branch.record ?? {}), true);
  if (recordType === 'TUY_CHINH') {
    if (Object.keys(branch.detail ?? {}).length) throw validate.invalid();
    if (!Object.keys(common).length) throw validate.invalid();
    return { common, detail: {}, subtypeTable: null };
  }
  const subtypeTable = recordType === 'CAP' ? 'benhanmaydaycap' : 'benhanmaydayman';
  const detail = validate.patch(subtypeTable, normalizeRecordDetail(recordType, branch.detail ?? {}), true);
  if (!Object.keys(common).length && !Object.keys(detail).length) throw validate.invalid();
  return { common, detail, subtypeTable };
}

function validateVisitBranch(recordType, branch) {
  validate.object(branch, ['visit', 'detail']);
  const common = validate.patch('phienkham', normalizeVisitCommon(branch.visit ?? {}), true);
  if (recordType === 'TUY_CHINH') {
    if (Object.keys(branch.detail ?? {}).length) throw validate.invalid();
    if (!Object.keys(common).length) throw validate.invalid();
    return { common, detail: {}, subtypeTable: null };
  }
  const subtypeTable = recordType === 'CAP' ? 'phienkhamcap' : 'phienkhamman';
  const detail = validate.patch(subtypeTable, normalizeVisitDetail(recordType, branch.detail ?? {}), true);
  if (!Object.keys(common).length && !Object.keys(detail).length) throw validate.invalid();
  return { common, detail, subtypeTable };
}

function validateHistoryBranch(recordType, branch) {
  validate.object(branch, [
    'personal_history',
    'previous_episodes',
    'allergy_context',
    'infections',
  ]);
  const sections = [];
  if (branch.personal_history !== undefined) {
    sections.push({
      table: 'tiensubanthan',
      key: 'ma_tien_su_ban_than',
      fields: validate.patch('tiensubanthan', normalizePersonalHistory(branch.personal_history)),
    });
  }
  if (branch.previous_episodes !== undefined) {
    if (recordType !== 'MAN') throw validate.invalid();
    sections.push({
      table: 'benhsucacdotbenhtruoc',
      key: 'ma_tien_su',
      fields: validate.patch('benhsucacdotbenhtruoc', normalizePreviousEpisodes(branch.previous_episodes)),
    });
  }
  if (branch.allergy_context !== undefined) {
    sections.push({
      table: 'hoancanhkhoiphatdiung',
      key: 'ma_hoan_canh_khoi_phat',
      fields: validate.patch('hoancanhkhoiphatdiung', normalizeAllergyContext(branch.allergy_context)),
    });
  }
  if (branch.infections !== undefined) {
    if (recordType !== 'CAP') throw validate.invalid();
    sections.push({
      table: 'tinhtrangnhiemtrung',
      key: 'ma_tinh_trang_nhiem_trung',
      fields: validate.patch('tinhtrangnhiemtrung', branch.infections),
    });
  }
  if (!sections.length) throw validate.invalid();
  return sections;
}

function validateVitalsBranch(branch) {
  return validate.patch('dauhieusinhton', normalizeVitals(branch));
}

function validateLesionDetailsBranch(recordType, branch) {
  validate.object(branch, ['chronic', 'acute']);
  if (branch.chronic !== undefined) {
    if (recordType !== 'MAN' || branch.acute !== undefined) throw validate.invalid();
    return { kind: 'MAN', items: validateChronicLesionItems(branch.chronic) };
  }
  if (branch.acute !== undefined) {
    if (recordType !== 'CAP') throw validate.invalid();
    return { kind: 'CAP', items: validateAcuteLesionPayload(branch.acute) };
  }
  throw validate.invalid();
}

function validateLabResultBranch(recordType, branch) {
  if (recordType === 'TUY_CHINH') throw validate.invalid();
  validate.object(branch, ['result', 'detail', 'auto_fulfill_orders']);
  let autoFulfillOrders = false;
  if (branch.auto_fulfill_orders !== undefined && branch.auto_fulfill_orders !== null) {
    if (typeof branch.auto_fulfill_orders !== 'boolean') throw validate.invalid();
    autoFulfillOrders = branch.auto_fulfill_orders;
  }
  const subtypeTable = recordType === 'CAP' ? 'ketquacanlamsangcap' : 'ketquacanlamsangman';
  const common = validate.patch('ketquacanlamsang', branch.result ?? {}, true);
  const detail = validate.patch(subtypeTable, normalizeLabDetail(recordType, branch.detail ?? {}), true);
  if (!Object.keys(common).length && !Object.keys(detail).length) throw validate.invalid();
  return { common, detail, subtypeTable, autoFulfillOrders };
}

function validateDiaryReminderInput(body = {}) {
  validate.object(body, ['kind', 'note']);
  const kind = body.kind === undefined || body.kind === null ? 'UAS7' : body.kind;
  if (!DIARY_REMINDER_KINDS.includes(kind)) throw validate.invalid();
  const rawNote = body.note === undefined || body.note === null ? null : validate.text(body.note, 500);
  const note = rawNote && rawNote.trim() ? rawNote.trim() : null;
  return { kind, note };
}

module.exports = {
  CANONICAL_WHEAL_MORPHOLOGIES,
  CANONICAL_MEDICATION_STATES,
  DIARY_REMINDER_KINDS,
  parseWorkspaceEnvelope,
  validatePatientBranch,
  validateRecordBranch,
  validateVisitBranch,
  validateHistoryBranch,
  validateVitalsBranch,
  validateLesionDetailsBranch,
  validateLabResultBranch,
  validateUasAssessmentBranch: (raw) => (raw === null ? { clear: true } : validateUasAssessmentInput(raw)),
  validatePromsBranch: (raw) => (raw === null ? { clear: true } : validatePromsInput(raw)),
  validateProvocationBranch: normalizeProvocation,
  validateFormAnswersBranch: putAnswersInput,
  validateDiaryReminderInput,
};
