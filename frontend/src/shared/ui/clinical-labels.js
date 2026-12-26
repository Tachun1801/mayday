export const LAB_REFERENCE_RANGES = Object.freeze({
  wbc: { min: 4, max: 10, unit: 'G/L', label: 'WBC' },
  neu: { min: 1.8, max: 7.5, unit: 'G/L', label: 'NEU' },
  lym: { min: 1.0, max: 4.0, unit: 'G/L', label: 'LYM' },
  plt: { min: 150, max: 450, unit: 'G/L', label: 'PLT' },
  eo: { min: 0, max: 0.5, unit: 'G/L', label: 'EO' },
  ba_bach_cau: { min: 0, max: 0.1, unit: 'G/L', label: 'BA' },
  crp: { min: 0, max: 5, unit: 'mg/L', label: 'CRP' },
  mau_lang_1h: { min: 0, max: 20, unit: 'mm', label: 'Máu lắng 1h' },
  mau_lang_2h: { min: 0, max: 30, unit: 'mm', label: 'Máu lắng 2h' },
  ft3: { min: 3.1, max: 6.8, unit: 'pmol/L', label: 'FT3' },
  ft4: { min: 12, max: 22, unit: 'pmol/L', label: 'FT4' },
  tsh: { min: 0.27, max: 4.2, unit: 'μU/mL', label: 'TSH' },
  ige_toan_phan: { min: 0, max: 100, unit: 'IU/mL', label: 'Total IgE' },
  anti_tpo: { min: 0, max: 34, unit: 'IU/mL', label: 'IgG Anti-TPO' },
  tryptase_cap: { min: 0, max: 11.4, unit: 'ng/mL', label: 'Tryptase cấp' },
  tryptase_nen: { min: 0, max: 11.4, unit: 'ng/mL', label: 'Tryptase nền' },
})

export function evaluateLabFlag(field, rawValue) {
  const ref = LAB_REFERENCE_RANGES[field]
  if (!ref) return { flag: null, label: '', rangeText: '' }
  const rangeText = `${ref.min}–${ref.max} ${ref.unit}`
  if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') {
    return { flag: null, label: '', rangeText }
  }
  const num = Number(rawValue)
  if (!Number.isFinite(num)) return { flag: null, label: '', rangeText }
  if (num > ref.max) return { flag: 'hi', label: '↑ Cao', rangeText }
  if (num < ref.min) return { flag: 'lo', label: '↓ Thấp', rangeText }
  return { flag: null, label: 'Bình thường', rangeText }
}

export function interpretUas7(rawScore) {
  if (rawScore === null || rawScore === undefined || rawScore === '') return null
  const score = Number(rawScore)
  if (!Number.isFinite(score) || score < 0 || score > 42) return null
  if (score === 0) return { text: 'Không triệu chứng', tone: 'ok' }
  if (score <= 6) return { text: 'Kiểm soát tốt', tone: 'ok' }
  if (score <= 15) return { text: 'Nhẹ', tone: 'warn' }
  if (score <= 27) return { text: 'Trung bình', tone: 'warn' }
  return { text: 'Nặng', tone: 'danger' }
}

export function interpretUct(rawScore) {
  if (rawScore === null || rawScore === undefined || rawScore === '') return null
  const score = Number(rawScore)
  if (!Number.isFinite(score) || score < 0 || score > 16) return null
  if (score === 16) return { text: 'Kiểm soát hoàn toàn', tone: 'ok' }
  if (score >= 12) return { text: 'Kiểm soát tốt', tone: 'ok' }
  return { text: 'Chưa kiểm soát', tone: 'danger' }
}

export function interpretAect(rawScore) {
  if (rawScore === null || rawScore === undefined || rawScore === '') return null
  const score = Number(rawScore)
  if (!Number.isFinite(score) || score < 0 || score > 16) return null
  if (score >= 10) return { text: 'Kiểm soát tốt', tone: 'ok' }
  return { text: 'Chưa kiểm soát', tone: 'danger' }
}

export function interpretDlqi(rawScore) {
  if (rawScore === null || rawScore === undefined || rawScore === '') return null
  const score = Number(rawScore)
  if (!Number.isFinite(score) || score < 0 || score > 30) return null
  if (score <= 1) return { text: 'Không ảnh hưởng', tone: 'ok' }
  if (score <= 5) return { text: 'Ảnh hưởng nhẹ', tone: 'ok' }
  if (score <= 10) return { text: 'Ảnh hưởng trung bình', tone: 'warn' }
  if (score <= 20) return { text: 'Ảnh hưởng rất lớn', tone: 'danger' }
  return { text: 'Ảnh hưởng cực kỳ lớn', tone: 'danger' }
}

export function interpretCuQ2ol(rawScore) {
  if (rawScore === null || rawScore === undefined || String(rawScore).trim() === '') return null
  const score = Number(rawScore)
  if (!Number.isFinite(score) || score < 0) return null
  return { text: 'Điểm càng cao, CLCS càng giảm', tone: 'info' }
}

export const WHEAL_MORPHOLOGIES = Object.freeze([
  { code: 'Hinh vong', key: 'vong', title: 'Hình vòng', subtitle: 'Bờ rõ' },
  { code: 'Hinh dut doan', key: 'dut_doan', title: 'Hình đứt đoạn', subtitle: 'Bờ rõ' },
  { code: 'Hinh ban do', key: 'ban_do', title: 'Hình bản đồ', subtitle: 'Bờ rõ' },
  { code: 'Hinh tron', key: 'tron', title: 'Hình tròn', subtitle: 'Bờ rõ' },
  { code: 'Dat san', key: 'dat_san', title: 'Dát sẩn', subtitle: 'Bờ không rõ' },
  { code: 'Hinh cham', key: 'cham', title: 'Hình chấm', subtitle: 'Kích thước nhỏ' },
  { code: 'Hinh halo', key: 'halo', title: 'Hình halo', subtitle: 'Quầng nhạt quanh sẩn' },
  { code: 'Hinh dai', key: 'dai', title: 'Hình dải', subtitle: 'Theo vệt gãi / tỳ đè' },
])

export const TRIGGER_TO_PROVOCATION = Object.freeze({
  'Gãi / chà xát': { key: 'dermographism', label: 'Test da vẽ nổi (FricTest)' },
  'Ra mồ hôi / vận động': { key: 'cholinergic', label: 'Test gắng sức (Cholinergic)' },
  'Lạnh': { key: 'cold', label: 'Test lạnh (TempTest / cục đá)' },
  'Áp lực / tỳ đè': { key: 'delayed_pressure', label: 'Test áp lực chậm' },
  'Nắng / ánh sáng': { key: 'solar', label: 'Test ánh sáng' },
  'Nóng': { key: 'heat', label: 'Test nhiệt nóng' },
  'Nước': { key: 'aquagenic', label: 'Test tiếp xúc nước' },
  'Xúc động / stress': { key: 'adrenergic', label: 'Đánh giá mày đay Adrenergic' },
})

export const PROVOCATION_TO_CINDU_FIELDS = Object.freeze({
  dermographism: { flagField: 'chung_da_ve_noi', label: 'Chứng da vẽ nổi có triệu chứng', unit: 'diem' },
  cholinergic: { flagField: 'may_day_cholinergic', label: 'Mày đay Cholinergic', unit: 'phut' },
  cold: { flagField: 'may_day_do_lanh', label: 'Mày đay do lạnh', unit: '°C' },
  adrenergic: { flagField: 'may_day_adrenergic', label: 'Mày đay Adrenergic', unit: 'diem' },
  solar: { flagField: 'may_day_do_anh_sang', label: 'Mày đay do ánh sáng', unit: 'nm' },
  aquagenic: { flagField: 'may_day_do_nuoc', label: 'Mày đay do nước', unit: 'phut' },
  heat: { flagField: 'may_day_cam_ung_khac', detailText: 'Mày đay do nóng', label: 'Mày đay do nóng', unit: '°C' },
  delayed_pressure: {
    flagField: 'may_day_cam_ung_khac',
    detailText: 'Mày đay do áp lực chậm',
    label: 'Mày đay do áp lực chậm',
    unit: 'kg',
  },
  vibration: {
    flagField: 'may_day_cam_ung_khac',
    detailText: 'Phù mạch / mày đay do rung',
    label: 'Mày đay / phù mạch do rung',
    unit: 'phut',
  },
  contact: {
    flagField: 'may_day_cam_ung_khac',
    detailText: 'Mày đay tiếp xúc',
    label: 'Mày đay tiếp xúc',
    unit: 'phut',
  },
})

export const CINDU_SUBTYPE_ITEMS = Object.freeze([
  ['chung_da_ve_noi', 'Chứng da vẽ nổi có triệu chứng'],
  ['may_day_cholinergic', 'Mày đay Cholinergic'],
  ['may_day_do_lanh', 'Mày đay do lạnh'],
  ['may_day_adrenergic', 'Mày đay Adrenergic'],
  ['may_day_do_anh_sang', 'Mày đay do ánh sáng'],
  ['may_day_do_nuoc', 'Mày đay do nước'],
  ['may_day_cam_ung_khac', 'Mày đay cảm ứng khác'],
])

export const CINDU_FLAG_KEYS = Object.freeze(CINDU_SUBTYPE_ITEMS.map(([k]) => k))

export const ACUTE_DIAGNOSIS_ITEMS = Object.freeze([
  ['cd_soc_phan_ve', 'Sốc phản vệ', true],
  ['cd_phan_ve', 'Phản vệ', true],
  ['cd_may_day_cap_nang', 'Mề đay cấp nặng', true],
  ['cd_may_day_cap_thong_thuong', 'Mề đay cấp thông thường', false],
])

export const ACUTE_DIAGNOSIS_KEYS = Object.freeze(ACUTE_DIAGNOSIS_ITEMS.map(([k]) => k))

export function summarizeCinduSubtypes(detail = {}) {
  if (!detail || typeof detail !== 'object') return []
  const items = []
  for (const [flagKey, label] of CINDU_SUBTYPE_ITEMS) {
    if (detail[flagKey] !== true) continue
    if (flagKey === 'may_day_cam_ung_khac') {
      const extra = String(detail.may_day_cam_ung_khac_ghi_ro || '').trim()
      items.push(extra ? `Mày đay cảm ứng khác (${extra})` : label)
    } else {
      items.push(label)
    }
  }
  return items
}

export function summarizeAcuteDiagnosis(detail = {}, fallbackText = '') {
  const safeDetail = detail && typeof detail === 'object' ? detail : {}
  const labels = ACUTE_DIAGNOSIS_ITEMS
    .filter(([key]) => safeDetail[key] === true)
    .map(([, label]) => label)
  return labels.join(', ') || String(fallbackText || '').trim() || ''
}

export function parseCommaTokens(rawText = '') {
  return String(rawText || '')
    .split(/[,;]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function hasCommaToken(rawText = '', token = '') {
  const needle = String(token || '').trim().toLowerCase()
  if (!needle) return false
  return parseCommaTokens(rawText).some((item) => item.toLowerCase() === needle)
}

export function toggleCommaToken(rawText = '', token = '') {
  const cleanToken = String(token || '').trim()
  if (!cleanToken) return parseCommaTokens(rawText).join(', ')
  const needle = cleanToken.toLowerCase()
  const items = parseCommaTokens(rawText)
  const exists = items.some((item) => item.toLowerCase() === needle)
  const nextItems = exists
    ? items.filter((item) => item.toLowerCase() !== needle)
    : [...items, cleanToken]
  return nextItems.join(', ')
}

function stripVietnameseDiacritics(rawText = '') {
  return String(rawText || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
}

export function matchWhealMorphology(rawName = '') {
  const norm = stripVietnameseDiacritics(rawName).trim()
  if (!norm) return null
  if (/dut doan|khong lien tuc|cung/.test(norm)) return 'dut_doan'
  if (/ban do|dia ly|geograph/.test(norm)) return 'ban_do'
  if (/halo|quang trang|quang nhat/.test(norm)) return 'halo'
  if (/dat san|mang|ban/.test(norm)) return 'dat_san'
  if (/cham|nho li ti|diem/.test(norm)) return 'cham'
  if (/dai|vet|thang|da ve/.test(norm)) return 'dai'
  if (/vong|khuyen|annular/.test(norm)) return 'vong'
  if (/tron|bau duc|oval/.test(norm)) return 'tron'
  return null
}

export function matchWhealColorSwatch(rawName = '') {
  const norm = stripVietnameseDiacritics(rawName).trim()
  if (!norm) return null
  if (/do tuoi|do tham|do dam|do sam/.test(norm)) return { hex: '#dc2626', label: 'Đỏ đậm' }
  if (/hong nhat|hong phan/.test(norm)) return { hex: '#f9a8d4', label: 'Hồng nhạt' }
  if (/do hong|hong do|hong|do\b/.test(norm)) return { hex: '#f43f5e', label: 'Đỏ / Hồng' }
  if (/trang|nhat mau|suong/.test(norm)) return { hex: '#f1f5f9', label: 'Trắng / Nhạt màu' }
  if (/tim|bam|xam/.test(norm)) return { hex: '#7c3aed', label: 'Tím / Bầm' }
  if (/vang|nau/.test(norm)) return { hex: '#d97706', label: 'Vàng / Nâu' }
  return null
}

export function inferCinduKeyFromProvocationName(rawName = '') {
  const norm = stripVietnameseDiacritics(rawName)
  if (!norm.trim()) return null
  if (/da ve noi|frictest|dermograph/.test(norm)) return 'dermographism'
  if (/cholinergic|gang suc/.test(norm)) return 'cholinergic'
  if (/lanh|temptest|cuc da|ice/.test(norm)) return 'cold'
  if (/adrenergic/.test(norm)) return 'adrenergic'
  if (/anh sang|solar|\buv\b/.test(norm)) return 'solar'
  if (/nuoc|aquagenic/.test(norm)) return 'aquagenic'
  if (/nong|nhiet|heat/.test(norm)) return 'heat'
  if (/ap luc|ty de|pressure/.test(norm)) return 'delayed_pressure'
  if (/rung|vibrat/.test(norm)) return 'vibration'
  if (/tiep xuc|contact/.test(norm)) return 'contact'
  return null
}

const EAACI_PROVOCATION_DEFAULT_MINUTES = Object.freeze({
  dermographism: 10,
  cold: 5,
  heat: 5,
  cholinergic: 15,
  delayed_pressure: 15,
  solar: 10,
  aquagenic: 20,
  vibration: 10,
  adrenergic: 15,
  contact: 20,
})

export function getStandardProvocationMinutes(provType) {
  if (!provType || typeof provType !== 'object') return { minutes: null, source: null }
  const dbMinutes = Number(provType.thoi_gian_chuan)
  if (Number.isFinite(dbMinutes) && dbMinutes > 0) {
    return { minutes: dbMinutes, source: 'db' }
  }
  const combined = `${provType.ten_nghiem_phap || ''} ${provType.phuong_phap_thuc_hien || ''}`
  const key = inferCinduKeyFromProvocationName(combined)
  if (key && EAACI_PROVOCATION_DEFAULT_MINUTES[key]) {
    return { minutes: EAACI_PROVOCATION_DEFAULT_MINUTES[key], source: 'eaaci_reference' }
  }
  return { minutes: null, source: null }
}

export function suggestCsuEndotypeFromLabs({ asst, bat, totalIge, antiTpo } = {}) {
  const markers = []
  if (asst === 'Duong tinh' || asst === 'Am tinh') {
    markers.push(`ASST: ${asst === 'Duong tinh' ? 'Dương tính' : 'Âm tính'}`)
  }
  if (bat === 'Duong tinh' || bat === 'Am tinh') {
    markers.push(`BAT: ${bat === 'Duong tinh' ? 'Dương tính' : 'Âm tính'}`)
  }
  const igeStr = totalIge !== '' && totalIge != null ? String(totalIge).trim() : ''
  const igeNum = igeStr !== '' ? Number(igeStr) : NaN
  if (Number.isFinite(igeNum)) {
    markers.push(`IgE toàn phần: ${igeStr} IU/mL`)
  }
  const tpoStr = antiTpo !== '' && antiTpo != null ? String(antiTpo).trim() : ''
  const tpoNum = tpoStr !== '' ? Number(tpoStr) : NaN
  if (Number.isFinite(tpoNum)) {
    markers.push(`IgG Anti-TPO: ${tpoStr} IU/mL`)
  }

  const hasAutoimmuneIIb = asst === 'Duong tinh' || bat === 'Duong tinh' || (Number.isFinite(tpoNum) && tpoNum > 34)
  const hasHighIge = Number.isFinite(igeNum) && igeNum > 100

  if ((asst === 'Duong tinh' || bat === 'Duong tinh') && hasHighIge) {
    return {
      markers,
      suggestedCode: 'Chong lap Type I + Type IIb',
      hintText: 'Gợi ý đối chiếu: Có dấu ấn tự miễn (ASST/BAT +) kèm Total IgE tăng cao — cân nhắc Chồng lấp Type I + Type IIb.',
    }
  }
  if (hasAutoimmuneIIb && (!Number.isFinite(igeNum) || igeNum <= 100)) {
    return {
      markers,
      suggestedCode: 'CSU Type IIb',
      hintText: 'Gợi ý đối chiếu: Dấu ấn tự miễn dương tính (ASST/BAT + hoặc IgG Anti-TPO > 34 IU/mL) với IgE không cao — định hướng CSU Type IIb (Tự miễn qua IgG).',
    }
  }
  if (hasHighIge && asst !== 'Duong tinh' && bat !== 'Duong tinh') {
    return {
      markers,
      suggestedCode: 'CSU Type I',
      hintText: 'Gợi ý đối chiếu: Total IgE tăng > 100 IU/mL, chưa ghi nhận ASST/BAT dương tính — định hướng CSU Type I (Tự dị ứng qua IgE).',
    }
  }
  return {
    markers,
    suggestedCode: null,
    hintText: 'Tham chiếu EAACI: Type I (tự dị ứng IgE, Total IgE thường cao) · Type IIb (tự miễn IgG: ASST+, BAT+, IgG Anti-TPO cao, Total IgE thấp < 40 IU/mL).',
  }
}

const ENUM_DISPLAY_MAP = Object.freeze({
  Co: 'Có',
  Khong: 'Không',
  'Khong ro': 'Không rõ',
  Nam: 'Nam',
  Nu: 'Nữ',
  'Duong tinh': 'Dương tính',
  'Am tinh': 'Âm tính',
  'Chua lam': 'Chưa làm',
  'Khoi benh': 'Khỏi bệnh',
  Do: 'Đỡ / Giảm',
  'Khong do': 'Không thay đổi',
  'Nang hon': 'Nặng hơn',
  Chet: 'Tử vong',
  'Bien chung': 'Biến chứng',
  CSU: 'Mày đay mạn tính tự phát (CSU)',
  CIndU: 'Mày đay mạn tính cảm ứng (CIndU)',
  'CSU + CIndU': 'Phối hợp CSU + CIndU',
  'Phu mach don thuan': 'Phù mạch đơn thuần',
  'CSU Type I': 'CSU Type I (Tự dị ứng qua IgE)',
  'CSU Type IIb': 'CSU Type IIb (Tự miễn qua IgG)',
  'Chong lap Type I + Type IIb': 'Chồng lấp Type I + Type IIb',
  'Khong xac dinh': 'Chưa xác định phân nhóm',
  'Chi san phu': 'Chỉ có sẩn phù',
  'Chi phu mach': 'Chỉ có phù mạch',
  'San phu + phu mach': 'Sẩn phù kèm phù mạch',
  'Cong nhan': 'Công nhân',
  'Nong dan': 'Nông dân',
  'Hoc sinh - Sinh vien': 'Học sinh – Sinh viên',
  'Can bo cong chuc': 'Cán bộ / Công chức',
  Khac: 'Khác',
  male: 'Nam',
  female: 'Nữ',
  other: 'Khác',
  'Test huyet thanh tu than': 'Test huyết thanh tự thân (ASST)',
  'Test kich thich': 'Test kích thích (CIndU)',
  'Chuyen khoa': 'Chuyên khoa',
  KHAM_BENH: 'Khám bệnh',
  NGHIEM_PHAP: 'Nghiệm pháp',
  CAN_LAM_SANG: 'Cận lâm sàng',
  DIEU_TRI: 'Điều trị',
  KHONG_DUNG_THUOC: 'Không dùng thuốc',
  CO_DUNG_THUOC: 'Có dùng thuốc',
  DUNG_THUOC_DEU: 'Dùng thuốc đều',
  DUNG_THUOC_KHONG_DEU: 'Dùng thuốc không đều',
  ANH_TON_THUONG: 'Ảnh tổn thương da',
  KET_QUA_XET_NGHIEM: 'Kết quả xét nghiệm',
  DON_THUOC_CU: 'Đơn thuốc / Hồ sơ cũ',
  TAI_LIEU_KHAC: 'Tài liệu khác',
  CAP: 'Mề đay cấp tính',
  MAN: 'Mề đay mạn tính',
  TUY_CHINH: 'Chuyên khoa tùy chỉnh',
  draft: 'Nháp',
  pending: 'Chờ tiếp nhận',
  in_progress: 'Đang khám',
  completed: 'Hoàn tất',
  cancelled: 'Đã hủy',
  NGUY_CO_PHAN_VE: 'Nguy cơ phản vệ (Cấp cứu)',
  CHUYEN_BUOC_1: 'Chuyển khai báo bước 1',
  MOI_KE: 'Mới kê',
  DANG_DIEU_TRI: 'Đang điều trị',
  DA_HOAN_THANH: 'Đã hoàn thành',
  HUY: 'Đã hủy',
  DANG_THEO_DOI: 'Đang theo dõi',
  bac_si: 'Bác sĩ',
  dieu_duong: 'Điều dưỡng',
  admin: 'Quản trị viên',
  benh_nhan: 'Bệnh nhân',
  HOP_LE: 'Hợp lệ',
  KHONG_HOP_LE: 'Không hợp lệ',
  DA_KIEM_DUYET: 'Đã kiểm duyệt',
  BENH_AN: 'Bệnh án chuyên khoa',
  PHAN_LOAI: 'Phân loại bệnh án',
  DANG_TRA_LOI: 'Đang trả lời (nháp)',
  DA_NOP: 'Đã nộp chính thức',
  TON_THUONG: 'Ảnh tổn thương da',
  XET_NGHIEM: 'Kết quả xét nghiệm',
  KHAC: 'Tài liệu khác',
  start: 'Khởi phát',
  peak: 'Đỉnh điểm',
  normal: 'Bình thường',
  morning: 'Buổi sáng',
  afternoon: 'Buổi chiều',
  evening: 'Buổi tối',
  night: 'Ban đêm',
  'Khang histamine H1 TH2': 'Kháng histamine H1 thế hệ 2',
  'Sinh hoc/dich': 'Sinh học / đích',
  'Uc che mien dich': 'Ức chế miễn dịch',
  'Corticosteroid toan than': 'Corticosteroid toàn thân',
})

const FIELD_SPECIFIC_ENUMS = Object.freeze({
  chan_doan_chinh: {
    CSU: 'CSU (Tự phát)',
    CIndU: 'CIndU (Cảm ứng)',
    'CSU + CIndU': 'CSU + CIndU',
    'Phu mach don thuan': 'Phù mạch đơn thuần',
  },
  don_vi_do: {
    phut: 'phút',
    do_c: '°C',
    diem: 'điểm',
    gio: 'giờ',
    ngay: 'ngày',
    kg: 'kg',
    nm: 'nm',
  },
})

export function formatEnumDisplay(field, rawValue) {
  if (rawValue === null || rawValue === undefined || rawValue === '') return '—'
  const key = String(rawValue)
  if (field && FIELD_SPECIFIC_ENUMS[field]?.[key]) {
    return FIELD_SPECIFIC_ENUMS[field][key]
  }
  return ENUM_DISPLAY_MAP[key] || key
}

export function formatBytes(rawBytes) {
  const bytes = Number(rawBytes)
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function calculateAgeFromBirthDate(birthDateStr, referenceYear = new Date().getFullYear()) {
  if (!birthDateStr || typeof birthDateStr !== 'string') return null
  const year = Number(birthDateStr.slice(0, 4))
  if (!Number.isFinite(year) || year < 1900 || year > referenceYear) return null
  return referenceYear - year
}

export const RED_FLAG_SYMPTOM_LABELS = Object.freeze([
  ['co_kho_tho_kho_khe_nghen_hong', 'Khó thở / khò khè / nghẹn họng'],
  ['co_chong_mat_tuc_nguc_sap_ngat', 'Chóng mặt / tức ngực / sắp ngất'],
  ['co_sung_moi_luoi_co_hong', 'Sưng môi / lưỡi / cổ họng'],
  ['co_dau_bung_non_lien_tuc', 'Đau bụng / nôn liên tục'],
])

export function summarizeRedFlagSymptoms(screening) {
  if (!screening || typeof screening !== 'object') return []
  return RED_FLAG_SYMPTOM_LABELS
    .filter(([field]) => screening[field] === true)
    .map(([, label]) => label)
}

export const EAACI_TREATMENT_STEPS = Object.freeze([
  {
    code: 'BUOC_1_SGAH1_CHUAN',
    shortLabel: 'Bước 1 · sgAH1 liều chuẩn',
    label: 'Bước 1: Kháng Histamin H1 thế hệ 2 liều chuẩn',
  },
  {
    code: 'BUOC_2_SGAH1_TANG_LIEU',
    shortLabel: 'Bước 2 · Tăng liều sgAH1 (x2–x4)',
    label: 'Bước 2: Tăng liều sgAH1 gấp 2–4 lần',
  },
  {
    code: 'BUOC_3_OMALIZUMAB',
    shortLabel: 'Bước 3 · Phối hợp Omalizumab',
    label: 'Bước 3: Phối hợp sinh học Omalizumab',
  },
  {
    code: 'BUOC_4_CYCLOSPORINE',
    shortLabel: 'Bước 4 · Phối hợp Cyclosporine',
    label: 'Bước 4: Phối hợp Cyclosporine',
  },
  {
    code: 'CAT_DOT_NGAN_NGAY',
    shortLabel: 'Cắt đợt cấp ngắn ngày',
    label: 'Cắt đợt cấp ngắn ngày (Corticoid ngắn ngày)',
  },
])

export function formatTreatmentStepLabel(rawCode) {
  if (rawCode === null || rawCode === undefined) return null
  const trimmed = String(rawCode).trim()
  if (!trimmed) return null
  const normalized = trimmed === 'BUOC_2_SGAH1_TANG_LIEU_2_4' ? 'BUOC_2_SGAH1_TANG_LIEU' : trimmed
  const found = EAACI_TREATMENT_STEPS.find((item) => item.code === normalized)
  return found ? found.shortLabel : trimmed
}

export function formatUploaderRoleBadge(rawRole) {
  const norm = String(rawRole || '').trim().toLowerCase()
  if (!norm) return null
  if (norm === 'patient' || norm === 'benh_nhan') {
    return { label: 'BN tải', tone: 'patient' }
  }
  if (['staff', 'bac_si', 'dieu_duong', 'admin'].includes(norm)) {
    return { label: 'BS chụp', tone: 'edited' }
  }
  return null
}

export function formatAttachmentChoiceLabel(item) {
  if (!item || typeof item !== 'object') return 'Không có tên'
  const base = `#${item.id ?? '?'} · ${item.ten_tep_goc || 'Không có tên'}`
  const desc = String(item.mo_ta_tep || '').trim()
  return desc ? `${base} — ${desc.slice(0, 60)}` : base
}
