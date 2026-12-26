import { editorFields } from '../medical-records/editor-fields.js'
import { inputValue } from '../medical-records/clinical-form.js'
import { formatLabRatio } from '../../shared/ui/format-value.js'
import {
  ACUTE_DIAGNOSIS_KEYS,
  CINDU_FLAG_KEYS,
  formatEnumDisplay,
  interpretDlqi,
  interpretUas7,
  interpretUct,
  summarizeAcuteDiagnosis,
  summarizeCinduSubtypes,
} from '../../shared/ui/clinical-labels.js'

export const EMR_DRAFT_STORAGE_PREFIX = 'drmayday_emr_draft:'

export const PATIENT_SELF_REPORT_PATHS = Object.freeze([
  'record.common.thoi_gian_khoi_phat_tuan',
  'record.common.da_dieu_tri_truoc_kham',
  'record.common.tien_su_gia_dinh',
  'record.common.tien_su_gia_dinh_ghi_ro',
  'history.personal_history.tien_su_co_dia',
  'history.personal_history.tien_su_co_dia_ghi_ro',
  'history.personal_history.tien_su_tuyen_giap',
  'history.personal_history.tien_su_tuyen_giap_ghi_ro',
  'history.personal_history.tien_su_tu_mien',
  'history.personal_history.tien_su_tu_mien_ghi_ro',
  'history.personal_history.tien_su_di_ung',
  'history.personal_history.tien_su_di_ung_ghi_ro',
  'history.personal_history.tien_su_phan_ve',
  'history.personal_history.tien_su_phan_ve_ghi_ro',
  'history.personal_history.tien_su_viem_nhiem_man',
  'history.personal_history.tien_su_viem_nhiem_man_ghi_ro',
  'history.personal_history.tien_su_benh_khac',
  'history.personal_history.tien_su_benh_khac_ghi_ro',
])

const PERSONAL_HISTORY_PAIRS = Object.freeze([
  ['tien_su_co_dia', 'tien_su_co_dia_ghi_ro'],
  ['tien_su_tuyen_giap', 'tien_su_tuyen_giap_ghi_ro'],
  ['tien_su_tu_mien', 'tien_su_tu_mien_ghi_ro'],
  ['tien_su_di_ung', 'tien_su_di_ung_ghi_ro'],
  ['tien_su_phan_ve', 'tien_su_phan_ve_ghi_ro'],
  ['tien_su_viem_nhiem_man', 'tien_su_viem_nhiem_man_ghi_ro'],
  ['tien_su_benh_khac', 'tien_su_benh_khac_ghi_ro'],
])

const ALLERGY_CONTEXT_HISTORY_PAIRS = Object.freeze([
  ['thuc_an_tung_bi', 'thuc_an_tien_su_ghi_ro'],
  ['thuoc_tung_bi', 'thuoc_tien_su_ghi_ro'],
  ['con_trung_tung_bi', 'con_trung_tien_su_ghi_ro'],
  ['khac_tung_bi', 'khac_tien_su_ghi_ro'],
])

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj))
}

function pickTableFields(table, source) {
  const schema = editorFields[table] || {}
  const out = {}
  for (const [key, rule] of Object.entries(schema)) {
    const val = source?.[key]
    if (val === undefined || val === null) {
      out[key] = rule.type === 'boolean' ? null : ''
    } else if (rule.type === 'boolean') {
      out[key] = Boolean(val)
    } else if (rule.type === 'integer') {
      out[key] = Number.isInteger(val) ? String(val) : String(val ?? '')
    } else if (rule.type === 'interval') {
      out[key] = inputValue(val, rule)
    } else {
      out[key] = String(val)
    }
  }
  return out
}

function toWireValue(rule, rawVal) {
  if (rawVal === undefined || rawVal === null) return null
  if (rule.type === 'boolean') {
    return typeof rawVal === 'boolean' ? rawVal : null
  }
  const str = String(rawVal).trim()
  if (!str) return null
  if (rule.type === 'integer') {
    if (!/^-?\d+$/.test(str)) return null
    return Number.parseInt(str, 10)
  }
  return str
}

function diffTableFields(table, currentObj, baselineObj) {
  const schema = editorFields[table] || {}
  const patch = {}
  for (const [key, rule] of Object.entries(schema)) {
    const nextVal = toWireValue(rule, currentObj?.[key])
    const baseVal = toWireValue(rule, baselineObj?.[key])
    if (nextVal !== baseVal) {
      patch[key] = nextVal
    }
  }
  return patch
}

export function hydrateEmrDraft(snapshot, requestedVisitId = null) {
  const rec = snapshot?.record || {}
  const recordType = rec.loai_benh_an || 'MAN'
  const visits = Array.isArray(snapshot?.visits) ? snapshot.visits : []
  const selectedVisit = (requestedVisitId
    ? visits.find((v) => String(v.ma_phien_kham) === String(requestedVisitId))
    : null) || visits.at(-1) || null
  const visitId = selectedVisit ? String(selectedVisit.ma_phien_kham) : null

  const recordSubtypeTable = recordType === 'CAP' ? 'benhanmaydaycap' : recordType === 'MAN' ? 'benhanmaydayman' : null
  const visitSubtypeTable = recordType === 'CAP' ? 'phienkhamcap' : recordType === 'MAN' ? 'phienkhamman' : null
  const labSubtypeTable = recordType === 'CAP' ? 'ketquacanlamsangcap' : recordType === 'MAN' ? 'ketquacanlamsangman' : null

  const vitalsRow = selectedVisit?.latest_vitals
    || (Array.isArray(snapshot?.vitals) ? snapshot.vitals : [])
      .find((row) => String(row.ma_phien_kham) === visitId)
    || null

  const visitLesions = Array.isArray(selectedVisit?.lesion_details) ? selectedVisit.lesion_details : null
  const chronicLesions = recordType === 'MAN'
    ? (visitLesions || (Array.isArray(snapshot?.chronic_lesions) ? snapshot.chronic_lesions : [])
      .filter((row) => String(row.ma_phien_kham) === visitId))
    : []
  const lesionMatrix = {}
  for (const row of chronicLesions) {
    if (row.tinh_trang_dung_thuoc && row.dang_ton_thuong) {
      lesionMatrix[`${row.tinh_trang_dung_thuoc}::${row.dang_ton_thuong}`] = {
        checked: true,
        kich_thuoc: row.kich_thuoc != null ? String(row.kich_thuoc) : '',
        thoi_gian_ton_tai: row.thoi_gian_ton_tai != null ? String(row.thoi_gian_ton_tai) : '',
        so_luong: row.so_luong != null ? String(row.so_luong) : '',
        vi_tri: row.vi_tri != null ? String(row.vi_tri) : '',
      }
    }
  }

  const acuteRow = recordType === 'CAP'
    ? ((visitLesions && visitLesions[0])
      || (Array.isArray(snapshot?.acute_lesions) ? snapshot.acute_lesions : [])
        .find((row) => String(row.ma_phien_kham) === visitId)
      || null)
    : null

  const uasList = Array.isArray(snapshot?.chronic?.uas_assessments)
    ? snapshot.chronic.uas_assessments
    : (Array.isArray(snapshot?.uas_assessments) ? snapshot.uas_assessments : [])
  const uasRow = uasList.find((row) => String(row.ma_phien_kham_man) === visitId) || null

  const promsList = Array.isArray(snapshot?.chronic?.proms)
    ? snapshot.chronic.proms
    : (Array.isArray(snapshot?.proms) ? snapshot.proms : [])
  const promsRow = promsList.find((row) => String(row.ma_phien_kham_man) === visitId) || null

  const provList = Array.isArray(snapshot?.chronic?.provocation_tests)
    ? snapshot.chronic.provocation_tests
    : (Array.isArray(snapshot?.provocation_tests) ? snapshot.provocation_tests : [])
  const provRow = provList.find((row) => String(row.ma_phien_kham) === visitId) || null

  const labRow = (Array.isArray(snapshot?.labs) ? snapshot.labs : [])
    .find((row) => String(row.ma_phien_kham) === visitId) || null
  const hasOpenLabOrders = Array.isArray(snapshot?.lab_requests)
    && snapshot.lab_requests.some((req) => ['CHO_KET_QUA', 'MOT_PHAN'].includes(req?.status))

  const formRows = Array.isArray(snapshot?.forms?.items)
    ? snapshot.forms.items
    : (Array.isArray(snapshot?.form_answers) ? snapshot.form_answers : [])
  const benhAnForms = formRows.filter((f) => f && (f.type || f.loai_mau) === 'BENH_AN')
  const matchedForm = visitId
    ? (benhAnForms.find((f) => f.visit_id != null && String(f.visit_id) === visitId && f.status === 'DANG_TRA_LOI')
      || benhAnForms.find((f) => f.visit_id != null && String(f.visit_id) === visitId)
      || null)
    : null
  const activeTemplateId = matchedForm?.template_id
    ? String(matchedForm.template_id)
    : (selectedVisit?.ma_mau
      ? String(selectedVisit.ma_mau)
      : (rec.ma_mau_ban_dau
        ? String(rec.ma_mau_ban_dau)
        : (snapshot?.active_template_structure?.ma_mau
          ? String(snapshot.active_template_structure.ma_mau)
          : null)))

  const core = {
    visitId,
    patient: {
      id: snapshot?.patient?.ma_benh_nhan ? String(snapshot.patient.ma_benh_nhan) : String(rec.ma_benh_nhan || ''),
      person: pickTableFields('nguoi', snapshot?.patient),
      patient: pickTableFields('benhnhan', snapshot?.patient),
    },
    record: {
      id: rec.ma_ho_so ? String(rec.ma_ho_so) : '',
      type: recordType,
      status: rec.trang_thai || 'draft',
      assigned: Boolean(rec.assigned_to_current_doctor),
      initial_template_id: rec.ma_mau_ban_dau ? String(rec.ma_mau_ban_dau) : null,
      common: pickTableFields('hosobenhan', rec),
      detail: recordSubtypeTable ? pickTableFields(recordSubtypeTable, rec.chi_tiet) : {},
    },
    visit: {
      id: visitId,
      doctor_id: selectedVisit?.ma_bac_si ? String(selectedVisit.ma_bac_si) : null,
      lan_kham_thu: selectedVisit?.lan_kham_thu ?? 1,
      ngay_kham: selectedVisit?.ngay_kham || '',
      ma_phong_kham: selectedVisit?.ma_phong_kham ? String(selectedVisit.ma_phong_kham) : '',
      template_id: selectedVisit?.ma_mau ? String(selectedVisit.ma_mau) : null,
      common: pickTableFields('phienkham', selectedVisit),
      detail: visitSubtypeTable ? pickTableFields(visitSubtypeTable, selectedVisit?.chi_tiet) : {},
    },
    history: {
      personal_history: pickTableFields('tiensubanthan', snapshot?.history?.personal_history),
      previous_episodes: recordType === 'MAN'
        ? pickTableFields('benhsucacdotbenhtruoc', snapshot?.history?.previous_episodes)
        : {},
      allergy_context: pickTableFields('hoancanhkhoiphatdiung', snapshot?.history?.allergy_context),
      infections: recordType === 'CAP'
        ? pickTableFields('tinhtrangnhiemtrung', snapshot?.history?.infections)
        : {},
    },
    vitals: pickTableFields('dauhieusinhton', vitalsRow),
    lesionMatrix,
    acuteLesion: recordType === 'CAP' ? pickTableFields('chitiettonthuongcaptinh', acuteRow) : {},
    uasAssessment: {
      existed: Boolean(uasRow),
      du_du_lieu_7_ngay: uasRow?.du_du_lieu_7_ngay ?? true,
      hss7_san_phu_khong_dung_thuoc: uasRow?.hss7_san_phu_khong_dung_thuoc != null ? String(uasRow.hss7_san_phu_khong_dung_thuoc) : '',
      hss7_san_phu_dung_thuoc_deu: uasRow?.hss7_san_phu_dung_thuoc_deu != null ? String(uasRow.hss7_san_phu_dung_thuoc_deu) : '',
      hss7_san_phu_dung_thuoc_khong_deu: uasRow?.hss7_san_phu_dung_thuoc_khong_deu != null ? String(uasRow.hss7_san_phu_dung_thuoc_khong_deu) : '',
      iss7_ngua_khong_dung_thuoc: uasRow?.iss7_ngua_khong_dung_thuoc != null ? String(uasRow.iss7_ngua_khong_dung_thuoc) : '',
      iss7_ngua_dung_thuoc_deu: uasRow?.iss7_ngua_dung_thuoc_deu != null ? String(uasRow.iss7_ngua_dung_thuoc_deu) : '',
      iss7_ngua_dung_thuoc_khong_deu: uasRow?.iss7_ngua_dung_thuoc_khong_deu != null ? String(uasRow.iss7_ngua_dung_thuoc_khong_deu) : '',
      ghi_chu: uasRow?.ghi_chu || '',
    },
    proms: {
      existed: Boolean(promsRow),
      uct_diem: promsRow?.uct_diem != null ? String(promsRow.uct_diem) : '',
      aect_diem: promsRow?.aect_diem != null ? String(promsRow.aect_diem) : '',
      dlqi_diem: promsRow?.dlqi_diem != null ? String(promsRow.dlqi_diem) : '',
      cu_q2ol_diem: promsRow?.cu_q2ol_diem != null ? String(promsRow.cu_q2ol_diem) : '',
    },
    provocation: {
      existed: Boolean(provRow),
      ngung_khang_histamine: provRow?.ngung_khang_histamine ?? null,
      thoi_gian_ngung_histamine: provRow?.thoi_gian_ngung_histamine != null ? String(provRow.thoi_gian_ngung_histamine) : '',
      ngung_corticoid: provRow?.ngung_corticoid ?? null,
      thoi_gian_ngung_corticoid: provRow?.thoi_gian_ngung_corticoid != null ? String(provRow.thoi_gian_ngung_corticoid) : '',
      items: Array.isArray(provRow?.items)
        ? provRow.items.map((item) => ({
            loai_nghiem_phap: String(item.loai_nghiem_phap),
            ket_qua: item.ket_qua || '',
            nguong_gia_tri_so: item.nguong_gia_tri_so != null ? String(item.nguong_gia_tri_so) : '',
            nguong_gia_tri_chu: item.nguong_gia_tri_chu || '',
            don_vi_do: item.don_vi_do || '',
            diem_ngua_nrs: item.diem_ngua_nrs != null ? String(item.diem_ngua_nrs) : '',
            diem_bong_rat_nrs: item.diem_bong_rat_nrs != null ? String(item.diem_bong_rat_nrs) : '',
            diem_dau_nrs: item.diem_dau_nrs != null ? String(item.diem_dau_nrs) : '',
            can_nguyen_khac_ten: item.can_nguyen_khac_ten || '',
          }))
        : [],
    },
    labResult: {
      existed: Boolean(labRow),
      autoFulfillOrders: hasOpenLabOrders,
      result: pickTableFields('ketquacanlamsang', labRow),
      detail: labSubtypeTable ? pickTableFields(labSubtypeTable, labRow?.chi_tiet) : {},
      readonlyComputed: {
        nlr: labRow?.chi_tiet?.nlr ?? null,
        plr: labRow?.chi_tiet?.plr ?? null,
      },
    },
    formAnswers: {
      form_id: matchedForm?.form_id ? String(matchedForm.form_id) : null,
      template_id: activeTemplateId,
      status: matchedForm?.status || 'DANG_TRA_LOI',
      answers: matchedForm?.answers && typeof matchedForm.answers === 'object' ? deepClone(matchedForm.answers) : {},
    },
  }

  return {
    ...core,
    baseline: deepClone(core),
  }
}

export function normalizeDraftCompanions(draft) {
  const next = deepClone(draft)
  const recordType = next.record?.type || 'MAN'
  if (next.record?.common && next.record.common.tien_su_gia_dinh !== 'Co') {
    next.record.common.tien_su_gia_dinh_ghi_ro = ''
  }
  if (recordType === 'MAN' && next.record?.detail) {
    const dx = next.record.detail.chan_doan_chinh || ''
    if (['CIndU', 'Phu mach don thuan'].includes(dx)) {
      next.record.detail.phan_nhom_csu = ''
    }
    if (['CSU', 'Phu mach don thuan'].includes(dx)) {
      for (const flagKey of CINDU_FLAG_KEYS) {
        if (next.record.detail[flagKey] === true) {
          next.record.detail[flagKey] = null
        }
      }
      next.record.detail.may_day_cam_ung_khac_ghi_ro = ''
    }
    if (next.record.detail.may_day_cam_ung_khac !== true) {
      next.record.detail.may_day_cam_ung_khac_ghi_ro = ''
    }
  }
  if (recordType === 'CAP' && next.record?.detail && next.record.detail.co_nghi_ngo_dot_nay !== true) {
    next.record.detail.ten_yeu_to_nghi_ngo = ''
  }
  if (next.visit?.common && next.visit.common.sot !== true) {
    next.visit.common.sot_nhiet_do_c = ''
  }
  if (recordType === 'MAN' && next.visit?.detail && next.visit.detail.phu_vi_tri_khac !== true) {
    next.visit.detail.phu_vi_tri_khac_ghi_ro = ''
  }
  if (next.history?.personal_history) {
    for (const [flagKey, detailKey] of PERSONAL_HISTORY_PAIRS) {
      if (next.history.personal_history[flagKey] !== true) {
        next.history.personal_history[detailKey] = ''
      }
    }
  }
  if (next.history?.allergy_context) {
    for (const [flagKey, detailKey] of ALLERGY_CONTEXT_HISTORY_PAIRS) {
      if (next.history.allergy_context[flagKey] !== true) {
        next.history.allergy_context[detailKey] = ''
      }
    }
  }
  if (recordType === 'MAN' && next.history?.previous_episodes && next.history.previous_episodes.da_tung_nhap_vien !== true) {
    next.history.previous_episodes.so_lan_nhap_vien = ''
  }
  if (next.vitals && next.vitals.bat_thuong_co_quan_khac !== true) {
    next.vitals.bat_thuong_co_quan_khac_ghi_ro = ''
  }
  if (recordType === 'CAP' && next.acuteLesion && next.acuteLesion.dang_ton_thuong !== 'Khac') {
    next.acuteLesion.dang_ton_thuong_khac = ''
  }
  if (
    recordType === 'MAN'
    && next.labResult?.detail
    && next.labResult.detail.test_huyet_thanh_tu_than !== 'Duong tinh'
  ) {
    next.labResult.detail.asst_duong_kinh_mm = ''
  }
  if (next.provocation) {
    if (next.provocation.ngung_khang_histamine !== true) {
      next.provocation.thoi_gian_ngung_histamine = ''
    }
    if (next.provocation.ngung_corticoid !== true) {
      next.provocation.thoi_gian_ngung_corticoid = ''
    }
  }
  return next
}

function parseIntOrNull(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null
  const num = Number.parseInt(String(raw).trim(), 10)
  return Number.isInteger(num) ? num : null
}

function buildChronicLesionsArray(lesionMatrix) {
  const rows = []
  for (const [compositeKey, val] of Object.entries(lesionMatrix || {})) {
    if (!val?.checked) continue
    const [tinh_trang_dung_thuoc, dang_ton_thuong] = compositeKey.split('::')
    rows.push({
      tinh_trang_dung_thuoc,
      dang_ton_thuong,
      kich_thuoc: String(val.kich_thuoc || '').trim() || null,
      thoi_gian_ton_tai: String(val.thoi_gian_ton_tai || '').trim() || null,
      so_luong: parseIntOrNull(val.so_luong),
      vi_tri: String(val.vi_tri || '').trim() || null,
    })
  }
  return rows
}

function getByDotPath(obj, dotPath) {
  return String(dotPath)
    .split('.')
    .reduce((acc, part) => (acc == null ? undefined : acc[part]), obj)
}

function isFieldFilled(val) {
  if (val === undefined || val === null) return false
  if (typeof val === 'boolean') return true
  if (typeof val === 'number') return !Number.isNaN(val)
  if (Array.isArray(val)) return val.length > 0
  return String(val).trim() !== ''
}

const ADMIN_PROGRESS_PATHS = [
  'patient.person.ho_ten',
  'patient.person.ngay_sinh',
  'patient.person.gioi_tinh',
  'patient.person.so_dien_thoai',
  'patient.person.dia_chi_tinh_tp',
  'patient.patient.nghe_nghiep',
  'patient.patient.bhyt_so_the',
  'record.common.chan_doan_ban_dau_phong_kham',
]

const MAN_PROGRESS_STEP_DEFS = [
  [
    '1',
    'Khởi phát & Huyết thanh',
    (d) => [
      d.record?.common?.thoi_gian_khoi_phat_tuan,
      d.record?.common?.da_dieu_tri_truoc_kham,
      d.visit?.common?.luu_huyet_thanh,
    ],
  ],
  [
    '2.1',
    'Biểu hiện bệnh',
    (d) => [
      d.record?.detail?.bieu_hien_qua_trinh_benh,
    ],
  ],
  [
    '2.2',
    'Đặc điểm sẩn phù',
    (d) => [
      d.visit?.detail?.hien_tai_co_san_phu,
      d.visit?.detail?.yeu_to_lam_nang_sa_phu,
      d.visit?.detail?.hoan_canh_xuat_hien_san_phu,
      Object.values(d.lesionMatrix || {}).some((row) => row?.checked) ? true : null,
    ],
  ],
  [
    '2.3',
    'Đặc điểm phù mạch',
    (d) => [
      [
        'phu_mi_mat',
        'phu_moi',
        'phu_luoi',
        'phu_vung_mat_khac',
        'phu_thanh_quan',
        'phu_ban_tay',
        'phu_ban_chan',
        'phu_sinh_duc',
        'phu_vi_tri_khac',
      ].some((k) => d.visit?.detail?.[k] === true) ? true : null,
      d.visit?.detail?.so_lan_phu_mach_dot_nay,
      d.visit?.detail?.thoi_gian_ton_tai_phu_mach_khong_dung_thuoc,
    ],
  ],
  [
    '2.4',
    'Hoạt động bệnh UAS7',
    (d) => [
      d.uasAssessment?.hss7_san_phu_khong_dung_thuoc,
      d.uasAssessment?.iss7_ngua_khong_dung_thuoc,
      d.uasAssessment?.hss7_san_phu_dung_thuoc_deu,
      d.uasAssessment?.iss7_ngua_dung_thuoc_deu,
    ],
  ],
  [
    '2.5',
    'Thang điểm PROMs',
    (d) => [
      d.proms?.uct_diem,
      d.proms?.aect_diem,
      d.proms?.dlqi_diem,
      d.proms?.cu_q2ol_diem,
    ],
  ],
  [
    '3',
    'Bệnh sử đợt trước',
    (d) => [
      d.history?.previous_episodes?.tung_co_dot_tuong_tu,
      d.history?.previous_episodes?.tuoi_khoi_phat,
      d.history?.previous_episodes?.da_tung_nhap_vien,
    ],
  ],
  [
    '4',
    'Tiền sử cá nhân & GĐ',
    (d) => [
      d.history?.personal_history?.tien_su_co_dia,
      d.history?.allergy_context?.thuc_an_tung_bi,
      d.record?.common?.tien_su_gia_dinh,
    ],
  ],
  [
    '5',
    'Khám toàn thân',
    (d) => [
      d.visit?.common?.sot,
      d.vitals?.bat_thuong_co_quan_khac,
    ],
  ],
  [
    '6',
    'Dấu hiệu sinh tồn',
    (d) => [
      d.vitals?.mach,
      d.vitals?.huyet_ap_tam_thu,
      d.vitals?.nhiet_do,
      d.vitals?.spo2,
    ],
  ],
  [
    '7',
    'Cận lâm sàng mạn',
    (d) => [
      d.labResult?.detail?.test_huyet_thanh_tu_than,
      d.labResult?.result?.wbc,
      d.labResult?.result?.crp,
      d.labResult?.result?.ige_toan_phan,
      d.labResult?.detail?.tsh,
      d.labResult?.detail?.anti_tpo,
    ],
  ],
  [
    '8',
    'Nghiệm pháp kích thích',
    (d) => [
      d.provocation?.ngung_khang_histamine,
      d.provocation?.ngung_corticoid,
      (d.provocation?.items || []).length > 0 ? true : null,
    ],
  ],
  [
    '9',
    'Chẩn đoán & Kết luận',
    (d) => [
      d.record?.detail?.chan_doan_chinh,
      d.visit?.common?.tom_tat_buoi_kham,
      d.visit?.common?.ngay_hen_tai_kham,
    ],
  ],
]

const CAP_PROGRESS_STEP_DEFS = [
  [
    '1',
    'Sàng lọc phản vệ & Cơ quan',
    (d) => [
      d.visit?.detail?.trieu_chung_da,
      d.visit?.detail?.trieu_chung_ho_hap,
      d.visit?.detail?.trieu_chung_tuan_hoan,
      d.visit?.detail?.trieu_chung_tieu_hoa,
    ],
  ],
  [
    '2',
    'Yếu tố nghi ngờ khởi phát',
    (d) => [
      d.record?.detail?.co_nghi_ngo_dot_nay,
      d.record?.detail?.nhom_yeu_to_nghi_ngo,
      d.record?.detail?.ten_yeu_to_nghi_ngo,
      d.record?.detail?.thoi_gian_tiep_xuc_den_khoi_phat,
      d.record?.detail?.thoi_gian_keo_dai_tb,
      d.record?.detail?.dot_gan_nhat_cach,
    ],
  ],
  [
    '3',
    'Ổ nhiễm trùng cấp',
    (d) => [
      [
        'ho_hap_ho',
        'ho_hap_dau_hong',
        'ho_hap_hat_hoi',
        'ho_hap_so_mui',
        'tiet_nieu_tieu_rat',
        'tiet_nieu_tieu_buot',
        'da_mun',
        'da_nhot',
      ].some((k) => d.history?.infections?.[k] === true) ? true : null,
    ],
  ],
  [
    '4',
    'Sinh hiệu & Tổn thương cấp',
    (d) => [
      d.vitals?.mach,
      d.vitals?.huyet_ap_tam_thu,
      d.acuteLesion?.dang_ton_thuong,
      d.acuteLesion?.vi_tri,
    ],
  ],
  [
    '5',
    'Xét nghiệm cấp & NLR/PLR',
    (d) => [
      d.labResult?.result?.wbc,
      d.labResult?.detail?.neu,
      d.labResult?.detail?.lym,
      d.labResult?.result?.crp,
    ],
  ],
  [
    '6',
    'Chẩn đoán & Xử trí',
    (d) => [
      [
        'cd_soc_phan_ve',
        'cd_phan_ve',
        'cd_may_day_cap_nang',
        'cd_may_day_cap_thong_thuong',
        'nhap_vien',
      ].some((k) => d.record?.detail?.[k] === true) ? true : null,
      d.visit?.common?.tom_tat_buoi_kham,
      d.visit?.common?.ngay_hen_tai_kham,
    ],
  ],
]

export function hasEmrUnsavedChanges(rawDraft, options = {}) {
  if (!rawDraft || !rawDraft.baseline) return false
  const patch = buildWorkspacePatchPayload(rawDraft, rawDraft.baseline, options)
  return Object.keys(patch).length > 0
}

export function computeEmrProgress(draft, templateStructure = null) {
  if (!draft) {
    return {
      admin: { filled: 0, total: 0 },
      clinical: { filled: 0, total: 0, percent: 0, steps: {} },
    }
  }
  const adminFilled = ADMIN_PROGRESS_PATHS.filter((p) => isFieldFilled(getByDotPath(draft, p))).length
  const admin = { filled: adminFilled, total: ADMIN_PROGRESS_PATHS.length }

  const recordType = draft.record?.type || 'MAN'
  if (recordType === 'TUY_CHINH') {
    const sections = Array.isArray(templateStructure?.phan) ? templateStructure.phan : []
    if (!sections.length) {
      return { admin, clinical: { filled: 0, total: 0, percent: 0, steps: {} } }
    }
    const answers = draft.formAnswers?.answers || {}
    const steps = {}
    let filled = 0
    let total = 0
    sections.forEach((sec, idx) => {
      const key = String(sec.ma_phan ?? idx + 1)
      const qs = Array.isArray(sec.cau_hoi) ? sec.cau_hoi : []
      const secTotal = qs.length
      const secFilled = qs.filter((q) => isFieldFilled(answers[q.ma_code])).length
      filled += secFilled
      total += secTotal
      steps[key] = {
        label: sec.tieu_de || `Phần ${idx + 1}`,
        filled: secFilled,
        total: secTotal,
        skipped: false,
        complete: secTotal > 0 && secFilled === secTotal,
      }
    })
    const percent = total > 0 ? Math.round((filled / total) * 100) : 0
    return { admin, clinical: { filled, total, percent, steps } }
  }

  const expr = draft.record?.detail?.bieu_hien_qua_trinh_benh || ''
  const skipWheal = recordType === 'MAN' && expr === 'Chi phu mach'
  const skipAngio = recordType === 'MAN' && expr === 'Chi san phu'
  const defs = recordType === 'CAP' ? CAP_PROGRESS_STEP_DEFS : MAN_PROGRESS_STEP_DEFS
  const steps = {}
  let totalFilled = 0
  let totalCount = 0

  for (const [key, label, extract] of defs) {
    const skipped = (key === '2.2' && skipWheal) || (key === '2.3' && skipAngio)
    if (skipped) {
      steps[key] = { label, filled: 0, total: 0, skipped: true, complete: false }
      continue
    }
    const values = extract(draft)
    const stepTotal = values.length
    const stepFilled = values.filter(isFieldFilled).length
    totalFilled += stepFilled
    totalCount += stepTotal
    steps[key] = {
      label,
      filled: stepFilled,
      total: stepTotal,
      skipped: false,
      complete: stepTotal > 0 && stepFilled === stepTotal,
    }
  }
  const percent = totalCount > 0 ? Math.round((totalFilled / totalCount) * 100) : 0
  return {
    admin,
    clinical: { filled: totalFilled, total: totalCount, percent, steps },
  }
}

export function getAdjacentEmrStep(recordType, currentStep, draft) {
  if (recordType === 'CAP') {
    const idx = CAP_PROGRESS_STEP_DEFS.findIndex(([k]) => k === currentStep)
    if (idx === -1) return { prev: null, next: null }
    return {
      prev: idx > 0 ? { key: CAP_PROGRESS_STEP_DEFS[idx - 1][0], label: CAP_PROGRESS_STEP_DEFS[idx - 1][1] } : null,
      next: idx < CAP_PROGRESS_STEP_DEFS.length - 1 ? { key: CAP_PROGRESS_STEP_DEFS[idx + 1][0], label: CAP_PROGRESS_STEP_DEFS[idx + 1][1] } : null,
    }
  }
  if (recordType !== 'MAN') {
    return { prev: null, next: null }
  }
  const expr = draft?.record?.detail?.bieu_hien_qua_trinh_benh || ''
  const skipWheal = expr === 'Chi phu mach'
  const skipAngio = expr === 'Chi san phu'
  const visible = MAN_PROGRESS_STEP_DEFS.filter(
    ([k]) => !((k === '2.2' && skipWheal) || (k === '2.3' && skipAngio)),
  )
  const idx = visible.findIndex(([k]) => k === currentStep)
  if (idx === -1) return { prev: null, next: null }
  return {
    prev: idx > 0 ? { key: visible[idx - 1][0], label: visible[idx - 1][1] } : null,
    next: idx < visible.length - 1 ? { key: visible[idx + 1][0], label: visible[idx + 1][1] } : null,
  }
}

export function buildWorkspacePatchPayload(
  rawDraft,
  rawBaseline = rawDraft?.baseline,
  { canPatientsWrite = false, canEditVisit = true } = {},
) {
  const draft = normalizeDraftCompanions(rawDraft)
  const base = rawBaseline || draft.baseline || draft
  const recordType = draft.record?.type || 'MAN'
  const payload = {}

  if (canPatientsWrite) {
    const personPatch = diffTableFields('nguoi', draft.patient?.person, base.patient?.person)
    const patientPatch = diffTableFields('benhnhan', draft.patient?.patient, base.patient?.patient)
    if (Object.keys(personPatch).length || Object.keys(patientPatch).length) {
      payload.patient = {
        ...(Object.keys(personPatch).length ? { person: personPatch } : {}),
        ...(Object.keys(patientPatch).length ? { patient: patientPatch } : {}),
      }
    }
  }

  const recCommon = diffTableFields('hosobenhan', draft.record?.common, base.record?.common)
  if (draft.record?.common?.tien_su_gia_dinh !== 'Co' && recCommon.tien_su_gia_dinh !== undefined) {
    recCommon.tien_su_gia_dinh_ghi_ro = null
  }
  const recSubTable = recordType === 'CAP' ? 'benhanmaydaycap' : recordType === 'MAN' ? 'benhanmaydayman' : null
  const recDetail = recSubTable ? diffTableFields(recSubTable, draft.record?.detail, base.record?.detail) : {}
  if (recordType === 'MAN') {
    const dx = draft.record?.detail?.chan_doan_chinh || ''
    if (['CIndU', 'Phu mach don thuan'].includes(dx) && base.record?.detail?.phan_nhom_csu) {
      recDetail.phan_nhom_csu = null
    }
    if (['CSU', 'Phu mach don thuan'].includes(dx)) {
      for (const flagKey of CINDU_FLAG_KEYS) {
        if (base.record?.detail?.[flagKey] === true) {
          recDetail[flagKey] = null
        }
      }
      if (base.record?.detail?.may_day_cam_ung_khac_ghi_ro) {
        recDetail.may_day_cam_ung_khac_ghi_ro = null
      }
    }
    if (draft.record?.detail?.may_day_cam_ung_khac !== true && recDetail.may_day_cam_ung_khac !== undefined) {
      recDetail.may_day_cam_ung_khac_ghi_ro = null
    }
  }
  if (recordType === 'CAP' && draft.record?.detail?.co_nghi_ngo_dot_nay !== true && recDetail.co_nghi_ngo_dot_nay !== undefined) {
    recDetail.ten_yeu_to_nghi_ngo = null
  }
  if (Object.keys(recCommon).length || Object.keys(recDetail).length) {
    payload.record = {
      ...(Object.keys(recCommon).length ? { record: recCommon } : {}),
      ...(Object.keys(recDetail).length ? { detail: recDetail } : {}),
    }
  }

  const historyPayload = {}
  const personalPatch = diffTableFields('tiensubanthan', draft.history?.personal_history, base.history?.personal_history)
  for (const [flagKey, detailKey] of PERSONAL_HISTORY_PAIRS) {
    if (draft.history?.personal_history?.[flagKey] !== true && personalPatch[flagKey] !== undefined) {
      personalPatch[detailKey] = null
    }
  }
  if (Object.keys(personalPatch).length) historyPayload.personal_history = personalPatch
  if (recordType === 'MAN') {
    const prevPatch = diffTableFields('benhsucacdotbenhtruoc', draft.history?.previous_episodes, base.history?.previous_episodes)
    if (draft.history?.previous_episodes?.da_tung_nhap_vien !== true && prevPatch.da_tung_nhap_vien !== undefined) {
      prevPatch.so_lan_nhap_vien = null
    }
    if (Object.keys(prevPatch).length) historyPayload.previous_episodes = prevPatch
  }
  const allergyPatch = diffTableFields('hoancanhkhoiphatdiung', draft.history?.allergy_context, base.history?.allergy_context)
  for (const [flagKey, detailKey] of ALLERGY_CONTEXT_HISTORY_PAIRS) {
    if (draft.history?.allergy_context?.[flagKey] !== true && allergyPatch[flagKey] !== undefined) {
      allergyPatch[detailKey] = null
    }
  }
  if (Object.keys(allergyPatch).length) historyPayload.allergy_context = allergyPatch
  if (recordType === 'CAP') {
    const infPatch = diffTableFields('tinhtrangnhiemtrung', draft.history?.infections, base.history?.infections)
    if (Object.keys(infPatch).length) historyPayload.infections = infPatch
  }
  if (Object.keys(historyPayload).length) {
    payload.history = historyPayload
  }

  if (canEditVisit && draft.visitId) {
    const visitCommon = diffTableFields('phienkham', draft.visit?.common, base.visit?.common)
    if (draft.visit?.common?.sot !== true && visitCommon.sot !== undefined) {
      visitCommon.sot_nhiet_do_c = null
    }
    const visSubTable = recordType === 'CAP' ? 'phienkhamcap' : recordType === 'MAN' ? 'phienkhamman' : null
    const visitDetail = visSubTable ? diffTableFields(visSubTable, draft.visit?.detail, base.visit?.detail) : {}
    if (recordType === 'MAN' && draft.visit?.detail?.phu_vi_tri_khac !== true && visitDetail.phu_vi_tri_khac !== undefined) {
      visitDetail.phu_vi_tri_khac_ghi_ro = null
    }
    if (Object.keys(visitCommon).length || Object.keys(visitDetail).length) {
      payload.visit = {
        ...(Object.keys(visitCommon).length ? { visit: visitCommon } : {}),
        ...(Object.keys(visitDetail).length ? { detail: visitDetail } : {}),
      }
    }

    const vitalsPatch = diffTableFields('dauhieusinhton', draft.vitals, base.vitals)
    if (draft.vitals?.bat_thuong_co_quan_khac !== true && vitalsPatch.bat_thuong_co_quan_khac !== undefined) {
      vitalsPatch.bat_thuong_co_quan_khac_ghi_ro = null
    }
    if (Object.keys(vitalsPatch).length) {
      payload.vitals = vitalsPatch
    }

    if (recordType === 'MAN') {
      const nextLesions = buildChronicLesionsArray(draft.lesionMatrix)
      const baseLesions = buildChronicLesionsArray(base.lesionMatrix)
      if (JSON.stringify(nextLesions) !== JSON.stringify(baseLesions)) {
        payload.lesion_details = { chronic: nextLesions }
      }

      // UAS7 3-col assessment
      const u = draft.uasAssessment || {}
      const h0 = parseIntOrNull(u.hss7_san_phu_khong_dung_thuoc)
      const i0 = parseIntOrNull(u.iss7_ngua_khong_dung_thuoc)
      const h1 = parseIntOrNull(u.hss7_san_phu_dung_thuoc_deu)
      const i1 = parseIntOrNull(u.iss7_ngua_dung_thuoc_deu)
      const h2 = parseIntOrNull(u.hss7_san_phu_dung_thuoc_khong_deu)
      const i2 = parseIntOrNull(u.iss7_ngua_dung_thuoc_khong_deu)
      const note = String(u.ghi_chu || '').trim() || null
      const hasUasValue = [h0, i0, h1, i1, h2, i2, note].some((v) => v !== null)
      if (JSON.stringify(u) !== JSON.stringify(base.uasAssessment)) {
        if (hasUasValue) {
          payload.uas_assessment = {
            du_du_lieu_7_ngay: Boolean(u.du_du_lieu_7_ngay),
            hss7_san_phu_khong_dung_thuoc: h0,
            iss7_ngua_khong_dung_thuoc: i0,
            uas7_tong_khong_dung_thuoc: h0 !== null && i0 !== null ? h0 + i0 : (h0 ?? i0),
            hss7_san_phu_dung_thuoc_deu: h1,
            iss7_ngua_dung_thuoc_deu: i1,
            uas7_tong_dung_thuoc_deu: h1 !== null && i1 !== null ? h1 + i1 : (h1 ?? i1),
            hss7_san_phu_dung_thuoc_khong_deu: h2,
            iss7_ngua_dung_thuoc_khong_deu: i2,
            uas7_tong_dung_thuoc_khong_deu: h2 !== null && i2 !== null ? h2 + i2 : (h2 ?? i2),
            ghi_chu: note,
          }
        } else if (base.uasAssessment?.existed) {
          payload.uas_assessment = null
        }
      }

      // PROMs
      const p = draft.proms || {}
      const uct = parseIntOrNull(p.uct_diem)
      const aect = parseIntOrNull(p.aect_diem)
      const dlqi = parseIntOrNull(p.dlqi_diem)
      const cuq = String(p.cu_q2ol_diem || '').trim() || null
      if (JSON.stringify(p) !== JSON.stringify(base.proms)) {
        if ([uct, aect, dlqi, cuq].some((v) => v !== null)) {
          payload.proms = {
            uct_diem: uct,
            aect_diem: aect,
            dlqi_diem: dlqi,
            cu_q2ol_diem: cuq,
          }
        } else if (base.proms?.existed) {
          payload.proms = null
        }
      }

      // Provocation tests
      const prov = draft.provocation || {}
      if (JSON.stringify(prov) !== JSON.stringify(base.provocation) && (prov.items?.length || prov.existed)) {
        payload.provocation_test = {
          ngung_khang_histamine: prov.ngung_khang_histamine,
          thoi_gian_ngung_histamine: prov.ngung_khang_histamine === true
            ? (String(prov.thoi_gian_ngung_histamine || '').trim() || null)
            : null,
          ngung_corticoid: prov.ngung_corticoid,
          thoi_gian_ngung_corticoid: prov.ngung_corticoid === true
            ? (String(prov.thoi_gian_ngung_corticoid || '').trim() || null)
            : null,
          items: (prov.items || []).map((item) => ({
            loai_nghiem_phap: String(item.loai_nghiem_phap),
            ket_qua: item.ket_qua || null,
            nguong_gia_tri_so: String(item.nguong_gia_tri_so || '').trim() || null,
            nguong_gia_tri_chu: String(item.nguong_gia_tri_chu || '').trim() || null,
            don_vi_do: String(item.don_vi_do || '').trim() || null,
            diem_ngua_nrs: parseIntOrNull(item.diem_ngua_nrs),
            diem_bong_rat_nrs: parseIntOrNull(item.diem_bong_rat_nrs),
            diem_dau_nrs: parseIntOrNull(item.diem_dau_nrs),
            can_nguyen_khac_ten: String(item.can_nguyen_khac_ten || '').trim() || null,
          })),
        }
      }
    } else if (recordType === 'CAP') {
      const acutePatch = diffTableFields('chitiettonthuongcaptinh', draft.acuteLesion, base.acuteLesion)
      if (Object.keys(acutePatch).length) {
        const fullAcute = {}
        for (const [key, rule] of Object.entries(editorFields.chitiettonthuongcaptinh)) {
          fullAcute[key] = toWireValue(rule, draft.acuteLesion?.[key])
        }
        payload.lesion_details = { acute: fullAcute }
      }
    }

    if (recordType !== 'TUY_CHINH') {
      const labSubTable = recordType === 'CAP' ? 'ketquacanlamsangcap' : 'ketquacanlamsangman'
      const labCommon = diffTableFields('ketquacanlamsang', draft.labResult?.result, base.labResult?.result)
      const labDetail = diffTableFields(labSubTable, draft.labResult?.detail, base.labResult?.detail)
      if (
        recordType === 'MAN'
        && draft.labResult?.detail?.test_huyet_thanh_tu_than !== 'Duong tinh'
        && labDetail.test_huyet_thanh_tu_than !== undefined
      ) {
        labDetail.asst_duong_kinh_mm = null
      }
      if (Object.keys(labCommon).length || Object.keys(labDetail).length) {
        payload.lab_result = {
          ...(Object.keys(labCommon).length ? { result: labCommon } : {}),
          ...(Object.keys(labDetail).length ? { detail: labDetail } : {}),
          ...(draft.labResult?.autoFulfillOrders === true ? { auto_fulfill_orders: true } : {}),
        }
      }
    }

    if (
      draft.formAnswers?.status === 'DANG_TRA_LOI'
      && JSON.stringify(draft.formAnswers?.answers || {}) !== JSON.stringify(base.formAnswers?.answers || {})
      && Object.keys(draft.formAnswers?.answers || {}).length > 0
    ) {
      payload.form_answers = {
        ...(draft.formAnswers.form_id ? { form_id: draft.formAnswers.form_id } : {}),
        ...(draft.formAnswers.template_id ? { template_id: draft.formAnswers.template_id } : {}),
        visit_id: draft.visitId,
        answers: draft.formAnswers.answers,
      }
    }

    if (
      payload.visit
      || payload.vitals
      || payload.lesion_details
      || Object.hasOwn(payload, 'uas_assessment')
      || Object.hasOwn(payload, 'proms')
      || payload.provocation_test
      || payload.lab_result
      || payload.form_answers
    ) {
      payload.visit_id = draft.visitId
    }
  }

  return payload
}

function getByPath(obj, dotPath) {
  return dotPath.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), obj)
}

function setByPath(obj, dotPath, value) {
  const clone = deepClone(obj)
  const parts = dotPath.split('.')
  let cur = clone
  for (let i = 0; i < parts.length - 1; i += 1) {
    cur[parts[i]] = cur[parts[i]] ? { ...cur[parts[i]] } : {}
    cur = cur[parts[i]]
  }
  cur[parts[parts.length - 1]] = value
  return clone
}

export function computeProvenanceDiff(draft, baseline = draft?.baseline, hasPatientSelfReport = false) {
  if (!hasPatientSelfReport || !draft || !baseline) {
    return { patientFields: [], editedFields: [] }
  }
  const patientFields = []
  const editedFields = []
  for (const path of PATIENT_SELF_REPORT_PATHS) {
    const baseVal = getByPath(baseline, path)
    const curVal = getByPath(draft, path)
    const hadBaseline = baseVal !== null && baseVal !== undefined && baseVal !== ''
    if (hadBaseline) patientFields.push(path)
    if (hadBaseline && JSON.stringify(curVal) !== JSON.stringify(baseVal)) {
      editedFields.push(path)
    }
  }
  return { patientFields, editedFields }
}

export function revertField(draft, dotPath) {
  const baseVal = getByPath(draft?.baseline, dotPath)
  return setByPath(draft, dotPath, baseVal !== undefined ? deepClone(baseVal) : '')
}

export function computePrimaryUasSummary(uasAssessment = {}) {
  const pairs = [
    ['hss7_san_phu_dung_thuoc_deu', 'iss7_ngua_dung_thuoc_deu', 'Dùng thuốc đều'],
    ['hss7_san_phu_khong_dung_thuoc', 'iss7_ngua_khong_dung_thuoc', 'Không dùng thuốc'],
    ['hss7_san_phu_dung_thuoc_khong_deu', 'iss7_ngua_dung_thuoc_khong_deu', 'Không đều'],
  ]
  for (const [hKey, iKey, label] of pairs) {
    const h = parseIntOrNull(uasAssessment[hKey])
    const i = parseIntOrNull(uasAssessment[iKey])
    if (h !== null || i !== null) {
      const total = (h ?? 0) + (i ?? 0)
      return { hss7: h, iss7: i, uas7: total, groupLabel: label, interp: interpretUas7(total) }
    }
  }
  return null
}

export function validateBeforeComplete(draft, recordType = draft?.record?.type || 'MAN') {
  const hardErrors = []
  const softWarnings = []
  if (!draft?.visitId) {
    hardErrors.push('Hồ sơ chưa có phiên khám của bác sĩ.')
  }
  if (recordType === 'MAN') {
    const dx = String(draft?.record?.detail?.chan_doan_chinh || '').trim()
    const expr = String(draft?.record?.detail?.bieu_hien_qua_trinh_benh || '').trim()
    if (!dx) {
      hardErrors.push('Thiếu Chẩn đoán chính (CSU / CIndU / CSU + CIndU / Phù mạch đơn thuần) ở Bước 9.')
    }
    if (dx === 'Phu mach don thuan' && expr === 'Chi san phu') {
      hardErrors.push('Mâu thuẫn chẩn đoán: Không thể chốt "Phù mạch đơn thuần" khi biểu hiện bệnh ở Bước 2.1 là "Chỉ có sẩn phù".')
    }
    if (['CSU', 'CIndU', 'CSU + CIndU'].includes(dx) && expr === 'Chi phu mach') {
      softWarnings.push('Biểu hiện bệnh ở Bước 2.1 là "Chỉ có phù mạch" nhưng chẩn đoán chính không phải "Phù mạch đơn thuần" — vui lòng đối chiếu lại.')
    }
    if (['CIndU', 'CSU + CIndU'].includes(dx)) {
      if (summarizeCinduSubtypes(draft?.record?.detail).length === 0) {
        hardErrors.push('Chẩn đoán có CIndU nhưng chưa chọn phân nhóm mày đay cảm ứng cụ thể ở Bước 9.')
      }
      if (
        draft?.record?.detail?.may_day_cam_ung_khac === true
        && !String(draft?.record?.detail?.may_day_cam_ung_khac_ghi_ro || '').trim()
      ) {
        hardErrors.push('Đã chọn "Mày đay cảm ứng khác" nhưng chưa ghi rõ tác nhân (VD: nóng, áp lực chậm, rung, tiếp xúc) ở Bước 9.')
      }
    }
    if (!expr) {
      softWarnings.push('Chưa chọn Biểu hiện quá trình bệnh (Chỉ sẩn phù / Chỉ phù mạch / Sẩn phù + phù mạch) ở Bước 2.1.')
    }
    if (!computePrimaryUasSummary(draft?.uasAssessment) && parseIntOrNull(draft?.proms?.uct_diem) === null) {
      softWarnings.push('Chưa ghi nhận điểm hoạt động bệnh UAS7 hoặc thang kiểm soát UCT.')
    }
  } else if (recordType === 'CAP') {
    const d = draft?.record?.detail || {}
    const trueAcuteCount = ACUTE_DIAGNOSIS_KEYS.filter((k) => d[k] === true).length
    if (trueAcuteCount > 1) {
      hardErrors.push('Chỉ chọn 1 mức độ chẩn đoán mề đay cấp / phản vệ chính (không chọn đồng thời nhiều mức độ loại trừ nhau).')
    }
    if (trueAcuteCount === 0 && !String(draft?.record?.common?.chan_doan_ban_dau_phong_kham || '').trim()) {
      hardErrors.push('Thiếu phân loại chẩn đoán mề đay cấp tính / phản vệ.')
    }
  }
  if (!String(draft?.visit?.common?.tom_tat_buoi_kham || '').trim()) {
    softWarnings.push('Chưa điền Tóm tắt buổi khám.')
  }
  if (!String(draft?.visit?.common?.ngay_hen_tai_kham || '').trim()) {
    softWarnings.push('Chưa đặt Ngày hẹn tái khám.')
  }
  return { hardErrors, softWarnings }
}

const PROV_NON_NEGATIVE_UNITS = new Set(['phut', 'kg', 'nm', 'diem'])

function isValidDecimalString(value, { precision, scale, nonNegative = false }) {
  if (typeof value !== 'string' || value.length > 80 || !/^-?\d+(?:\.\d+)?$/.test(value)) return false
  if (nonNegative && value.startsWith('-')) return false
  const unsigned = value.replace(/^-/, '')
  const [whole, fraction = ''] = unsigned.split('.')
  if (fraction.length > scale) return false
  if (whole.replace(/^0+/, '').length > precision - scale) return false
  return true
}

export function validateProvocationDraft(provocation, provCatalog = []) {
  const errors = []
  if (!provocation || typeof provocation !== 'object') return errors
  const items = Array.isArray(provocation.items) ? provocation.items : []
  const hasStopFlag = provocation.ngung_khang_histamine === true
    || provocation.ngung_khang_histamine === false
    || provocation.ngung_corticoid === true
    || provocation.ngung_corticoid === false

  if (hasStopFlag && items.length === 0) {
    errors.push('Bước 8: Vui lòng thêm ít nhất 1 dòng nghiệm pháp để lưu thông tin ngừng kháng Histamine / Corticoid.')
    return errors
  }

  if (provocation.ngung_khang_histamine === true) {
    const dur = String(provocation.thoi_gian_ngung_histamine ?? '').trim()
    if (dur !== '' && !isValidDecimalString(dur, { precision: 8, scale: 2, nonNegative: true })) {
      errors.push('Bước 8: Thời gian ngừng kháng Histamine phải là số không âm hợp lệ (tối đa 2 chữ số thập phân).')
    }
  }
  if (provocation.ngung_corticoid === true) {
    const dur = String(provocation.thoi_gian_ngung_corticoid ?? '').trim()
    if (dur !== '' && !isValidDecimalString(dur, { precision: 8, scale: 2, nonNegative: true })) {
      errors.push('Bước 8: Thời gian ngừng Corticoid phải là số không âm hợp lệ (tối đa 2 chữ số thập phân).')
    }
  }

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i] || {}
    const rowLabel = `Bước 8 (dòng ${i + 1})`
    const typeId = String(item.loai_nghiem_phap ?? '').trim()
    if (!typeId) {
      errors.push(`${rowLabel}: Vui lòng chọn loại nghiệm pháp.`)
      continue
    }
    const meta = provCatalog.find((pt) => String(pt.ma_nghiem_phap ?? pt.ma_loai_nghiem_phap) === typeId)
    if (meta?.la_can_nguyen_khac && !String(item.can_nguyen_khac_ten || '').trim()) {
      errors.push(`${rowLabel}: Vui lòng nhập tên căn nguyên khác cho nghiệm pháp đã chọn.`)
    }
    const numStr = String(item.nguong_gia_tri_so ?? '').trim()
    const txtStr = String(item.nguong_gia_tri_chu ?? '').trim()
    const unitStr = String(item.don_vi_do ?? '').trim()

    if (numStr && txtStr) {
      errors.push(`${rowLabel}: Chỉ nhập một trong hai trường Ngưỡng số hoặc Ngưỡng chữ.`)
    }
    if ((numStr || txtStr) && !unitStr) {
      errors.push(`${rowLabel}: Khi đã nhập ngưỡng phản ứng, vui lòng chọn hoặc nhập đơn vị đo.`)
    }
    if (numStr) {
      if (!isValidDecimalString(numStr, { precision: 12, scale: 4, nonNegative: false })) {
        errors.push(`${rowLabel}: Ngưỡng số phải là số hợp lệ (tối đa 8 chữ số nguyên và 4 chữ số thập phân).`)
      } else if (PROV_NON_NEGATIVE_UNITS.has(unitStr.toLowerCase()) && Number(numStr) < 0) {
        errors.push(`${rowLabel}: Ngưỡng số với đơn vị "${unitStr}" phải là số không âm.`)
      }
    }
    for (const nrsKey of ['diem_ngua_nrs', 'diem_bong_rat_nrs', 'diem_dau_nrs']) {
      const raw = item[nrsKey]
      if (raw === '' || raw === null || raw === undefined) continue
      const parsed = Number(raw)
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10) {
        errors.push(`${rowLabel}: Điểm NRS nghiệm pháp phải là số nguyên từ 0 đến 10.`)
        break
      }
    }
  }
  return errors
}

export function buildAcceptQueueVisitPayload({ examDate = '', roomId = '', fallbackDate = '' } = {}) {
  const cleanDate = String(examDate || fallbackDate || '').trim()
  const cleanRoom = String(roomId || '').trim() || null
  return {
    visit: {
      ngay_kham: cleanDate,
      ma_phong_kham: cleanRoom,
    },
  }
}

export function computeLiveAcuteRatios(labDetail = {}, readonlyComputed = {}) {
  const parsePos = (raw) => {
    if (raw === null || raw === undefined || raw === '') return null
    const n = Number(raw)
    return Number.isFinite(n) && n >= 0 ? n : null
  }
  const neu = parsePos(labDetail?.neu)
  const lym = parsePos(labDetail?.lym)
  const plt = parsePos(labDetail?.plt)
  const savedNlr = formatLabRatio(readonlyComputed?.nlr)
  const savedPlr = formatLabRatio(readonlyComputed?.plr)

  if (lym !== null && lym > 0) {
    const calcNlr = neu !== null ? formatLabRatio(neu / lym) : null
    const calcPlr = plt !== null ? formatLabRatio(plt / lym) : null
    const finalNlr = calcNlr ?? savedNlr
    const finalPlr = calcPlr ?? savedPlr
    const matchesSaved = (calcNlr === null || calcNlr === savedNlr) && (calcPlr === null || calcPlr === savedPlr)
    if (finalNlr !== null || finalPlr !== null) {
      return {
        nlr: finalNlr,
        plr: finalPlr,
        isPreview: !matchesSaved,
      }
    }
  }
  return {
    nlr: lym === 0 ? null : savedNlr,
    plr: lym === 0 ? null : savedPlr,
    isPreview: false,
  }
}

export function generateClinicalSummary(draft, recordType = draft?.record?.type || 'MAN') {
  const parts = []
  const name = draft?.patient?.person?.ho_ten || 'Bệnh nhân'
  const onset = draft?.record?.common?.thoi_gian_khoi_phat_tuan
  if (recordType === 'MAN') {
    const dxRaw = draft?.record?.detail?.chan_doan_chinh
    const dx = dxRaw ? formatEnumDisplay('chan_doan_chinh', dxRaw) : 'Mày đay mạn tính'
    const sub = ['CSU', 'CSU + CIndU'].includes(dxRaw) ? draft?.record?.detail?.phan_nhom_csu : ''
    const cinduList = ['CIndU', 'CSU + CIndU'].includes(dxRaw) ? summarizeCinduSubtypes(draft?.record?.detail) : []
    const expr = draft?.record?.detail?.bieu_hien_qua_trinh_benh
    const followUpDx = String(draft?.visit?.detail?.chan_doan_tai_kham || '').trim()
    parts.push(
      `${name}${onset ? `, khởi phát ${onset} tuần` : ''}, chẩn đoán: ${dx}${sub ? ` (${formatEnumDisplay('phan_nhom_csu', sub)})` : ''}${cinduList.length ? ` [CIndU: ${cinduList.join(', ')}]` : ''}${expr ? `, biểu hiện ${formatEnumDisplay('bieu_hien_qua_trinh_benh', expr).toLowerCase()}` : ''}.`,
    )
    if (followUpDx) {
      parts.push(`Chẩn đoán phiên khám: ${followUpDx}.`)
    }
    const uas = computePrimaryUasSummary(draft?.uasAssessment)
    if (uas) {
      parts.push(
        `Hoạt động bệnh (${uas.groupLabel}): HSS7 sẩn phù ${uas.hss7 ?? '—'}/21, ISS7 ngứa ${uas.iss7 ?? '—'}/21, tổng UAS7 ${uas.uas7}/42 (${uas.interp?.text || ''}).`,
      )
    }
    const uct = parseIntOrNull(draft?.proms?.uct_diem)
    const dlqi = parseIntOrNull(draft?.proms?.dlqi_diem)
    if (uct !== null || dlqi !== null) {
      const promBits = []
      if (uct !== null) promBits.push(`UCT ${uct}/16 (${interpretUct(uct)?.text || ''})`)
      if (dlqi !== null) promBits.push(`DLQI ${dlqi}/30 (${interpretDlqi(dlqi)?.text || ''})`)
      parts.push(`PROMs: ${promBits.join('; ')}.`)
    }
    if (draft?.visit?.detail?.phu_thanh_quan) {
      parts.push('LƯU Ý ĐỎ: Có ghi nhận phù thanh quản — cần theo dõi sát đường thở.')
    }
  } else if (recordType === 'CAP') {
    const d = draft?.record?.detail || {}
    const acuteLabel = summarizeAcuteDiagnosis(d, draft?.record?.common?.chan_doan_ban_dau_phong_kham) || 'Mề đay cấp tính'
    parts.push(`${name}${onset ? `, khởi phát ${onset} tuần` : ''}, chẩn đoán: ${acuteLabel}.`)
    if (String(d.benh_phu || '').trim()) {
      parts.push(`Bệnh kèm theo: ${String(d.benh_phu).trim()}.`)
    }
    if (d.ten_yeu_to_nghi_ngo) {
      parts.push(`Yếu tố nghi ngờ khởi phát: ${d.ten_yeu_to_nghi_ngo}.`)
    }
  } else {
    parts.push(`${name} — khám theo biểu mẫu chuyên khoa tùy chỉnh.`)
  }
  const v = draft?.vitals || {}
  if (v.mach || v.huyet_ap_tam_thu) {
    parts.push(
      `Sinh hiệu: Mạch ${v.mach || '—'} l/p, HA ${v.huyet_ap_tam_thu || '—'}/${v.huyet_ap_tam_truong || '—'} mmHg${v.spo2 ? `, SpO2 ${v.spo2}%` : ''}.`,
    )
  }
  return parts.join(' ')
}

function resolveStorage(explicitStorage) {
  if (explicitStorage) return explicitStorage
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

export function saveSessionDraft(accountId, recordId, draft, explicitStorage = null) {
  const storage = resolveStorage(explicitStorage)
  if (!storage || !accountId || !recordId || !draft) return false
  try {
    const serializable = { ...draft }
    delete serializable.baseline
    storage.setItem(
      `${EMR_DRAFT_STORAGE_PREFIX}${accountId}:${recordId}`,
      JSON.stringify({ savedAt: Date.now(), draft: serializable }),
    )
    return true
  } catch {
    return false
  }
}

export function loadSessionDraft(accountId, recordId, explicitStorage = null) {
  const storage = resolveStorage(explicitStorage)
  if (!storage || !accountId || !recordId) return null
  try {
    const raw = storage.getItem(`${EMR_DRAFT_STORAGE_PREFIX}${accountId}:${recordId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed?.draft || null
  } catch {
    return null
  }
}

export function removeSessionDraft(accountId, recordId, explicitStorage = null) {
  const storage = resolveStorage(explicitStorage)
  if (!storage || !accountId || !recordId) return
  try {
    storage.removeItem(`${EMR_DRAFT_STORAGE_PREFIX}${accountId}:${recordId}`)
  } catch {
    // Ignore storage removal errors
  }
}

export function mergeRestoredSessionDraft(freshHydrated, cachedDraft) {
  if (!freshHydrated) return null
  if (!cachedDraft || typeof cachedDraft !== 'object') return freshHydrated
  const sameVisit = String(cachedDraft.visitId || '') === String(freshHydrated.visitId || '')
  const sameFormId = !cachedDraft.formAnswers?.form_id
    || String(cachedDraft.formAnswers.form_id) === String(freshHydrated.formAnswers?.form_id || '')
  const canRestoreFormAnswers = Boolean(
    sameVisit
    && sameFormId
    && freshHydrated.formAnswers?.status === 'DANG_TRA_LOI'
    && cachedDraft.formAnswers?.answers
    && typeof cachedDraft.formAnswers.answers === 'object',
  )
  return {
    ...freshHydrated,
    patient: cachedDraft.patient ? { ...freshHydrated.patient, person: { ...freshHydrated.patient?.person, ...cachedDraft.patient.person }, patient: { ...freshHydrated.patient?.patient, ...cachedDraft.patient.patient } } : freshHydrated.patient,
    record: {
      ...freshHydrated.record,
      common: { ...freshHydrated.record?.common, ...(cachedDraft.record?.common || {}) },
      detail: { ...freshHydrated.record?.detail, ...(cachedDraft.record?.detail || {}) },
    },
    visit: {
      ...freshHydrated.visit,
      common: { ...freshHydrated.visit?.common, ...(cachedDraft.visit?.common || {}) },
      detail: { ...freshHydrated.visit?.detail, ...(cachedDraft.visit?.detail || {}) },
    },
    history: cachedDraft.history ? { ...freshHydrated.history, ...cachedDraft.history } : freshHydrated.history,
    vitals: cachedDraft.vitals ? { ...freshHydrated.vitals, ...cachedDraft.vitals } : freshHydrated.vitals,
    lesionMatrix: cachedDraft.lesionMatrix || freshHydrated.lesionMatrix,
    acuteLesion: cachedDraft.acuteLesion ? { ...freshHydrated.acuteLesion, ...cachedDraft.acuteLesion } : freshHydrated.acuteLesion,
    uasAssessment: cachedDraft.uasAssessment ? { ...freshHydrated.uasAssessment, ...cachedDraft.uasAssessment, existed: freshHydrated.uasAssessment?.existed } : freshHydrated.uasAssessment,
    proms: cachedDraft.proms ? { ...freshHydrated.proms, ...cachedDraft.proms, existed: freshHydrated.proms?.existed } : freshHydrated.proms,
    provocation: cachedDraft.provocation ? { ...freshHydrated.provocation, ...cachedDraft.provocation, existed: freshHydrated.provocation?.existed } : freshHydrated.provocation,
    labResult: cachedDraft.labResult ? {
      ...freshHydrated.labResult,
      ...cachedDraft.labResult,
      existed: freshHydrated.labResult?.existed,
      readonlyComputed: freshHydrated.labResult?.readonlyComputed,
    } : freshHydrated.labResult,
    formAnswers: canRestoreFormAnswers ? {
      ...freshHydrated.formAnswers,
      answers: { ...(freshHydrated.formAnswers?.answers || {}), ...cachedDraft.formAnswers.answers },
    } : freshHydrated.formAnswers,
    baseline: freshHydrated.baseline,
  }
}

export function commitDraftBaseline(currentDraft) {
  if (!currentDraft) return currentDraft
  const nextBase = deepClone(currentDraft)
  delete nextBase.baseline
  return { ...currentDraft, baseline: nextBase }
}

export function computePendingLabColumnBadges(labRequests = [], labCatalog = []) {
  const badgeByColumn = {}
  let pendingCount = 0
  const openRequests = (Array.isArray(labRequests) ? labRequests : [])
    .filter((req) => req && ['CHO_KET_QUA', 'MOT_PHAN'].includes(req.status))
  if (!openRequests.length) {
    return { badgeByColumn, hasPendingOrders: false }
  }
  const columnsByCode = new Map()
  for (const cat of Array.isArray(labCatalog) ? labCatalog : []) {
    if (cat?.code && Array.isArray(cat.result_columns)) {
      columnsByCode.set(String(cat.code), cat.result_columns)
    }
  }
  for (const req of openRequests) {
    const isUrgent = req.priority === 'KHAN'
    const pendingCodes = Array.isArray(req.items) && req.items.length > 0
      ? req.items.filter((it) => it?.status === 'CHO_KET_QUA').map((it) => it.code)
      : (Array.isArray(req.pending_codes) ? req.pending_codes : [])
    for (const code of pendingCodes) {
      pendingCount += 1
      const cols = columnsByCode.get(String(code)) || []
      for (const rawCol of cols) {
        const col = String(rawCol || '').trim().split('.').pop()
        if (!col) continue
        const prev = badgeByColumn[col]
        const urgent = Boolean(prev?.urgent || isUrgent)
        badgeByColumn[col] = {
          urgent,
          label: urgent ? '🚨 Chỉ định KHẨN' : '⏳ Đã chỉ định',
        }
      }
    }
  }
  return { badgeByColumn, hasPendingOrders: pendingCount > 0 }
}

export function countEmrFollowUpItems(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return 0
  const rxCount = (Array.isArray(snapshot.prescriptions) ? snapshot.prescriptions : [])
    .filter((rx) => rx?.trang_thai_don !== 'HUY')
    .length
  const labReqCount = (Array.isArray(snapshot.lab_requests) ? snapshot.lab_requests : [])
    .filter((req) => req?.status !== 'HUY')
    .length
  const labsCount = Array.isArray(snapshot.labs) ? snapshot.labs.length : 0
  const clsCount = labReqCount > 0 ? labReqCount : labsCount
  const visitsCount = Array.isArray(snapshot.visits) ? snapshot.visits.length : 0
  return rxCount + clsCount + Math.max(0, visitsCount - 1)
}

export function clearEmrSessionDrafts(explicitStorage = null) {
  const storage = resolveStorage(explicitStorage)
  if (!storage) return
  try {
    const keysToRemove = []
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i)
      if (key && key.startsWith(EMR_DRAFT_STORAGE_PREFIX)) {
        keysToRemove.push(key)
      }
    }
    for (const key of keysToRemove) {
      storage.removeItem(key)
    }
  } catch {
    // Ignore storage cleanup errors
  }
}
