const identifier = (value) => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n
export function ownRecord(record, patientId) {
  return identifier(patientId) && identifier(record?.ma_ho_so) && String(record?.ma_benh_nhan) === patientId
}
export function activeRecord(record) { return ['draft', 'in_progress'].includes(record?.trang_thai) }
export function parseRequestedRecordId(raw) {
  const value = typeof raw === 'string' ? raw.trim() : ''
  return identifier(value) ? value : null
}
export function isEligibleUasRecord(record, patientId) {
  return ownRecord(record, String(patientId || '')) && record?.loai_benh_an === 'MAN' && activeRecord(record)
}
export function todayInVietnam(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}
export function msUntilNextVietnamDay(now = new Date()) {
  const vnOffsetMs = 7 * 60 * 60 * 1000
  const dayMs = 24 * 60 * 60 * 1000
  const vnMs = now.getTime() + vnOffsetMs
  const nextMidnightVnMs = (Math.floor(vnMs / dayMs) + 1) * dayMs
  return Math.max(50, nextMidnightVnMs - vnMs)
}
export const UAS_MEDICATION_STATUSES = ['KHONG_DUNG_THUOC', 'DUNG_THUOC_DEU', 'DUNG_THUOC_KHONG_DEU']
export function dailyPayload(recordId, day, hss, iss, cycleId = '', medicationStatus = '') {
  if (!identifier(recordId) || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^[0-3]$/.test(hss) || !/^[0-3]$/.test(iss)) throw new Error('Chọn hồ sơ và cả hai điểm từ 0 đến 3.')
  const normalizedCycle = cycleId == null ? '' : String(cycleId).trim()
  if (normalizedCycle !== '' && !identifier(normalizedCycle)) throw new Error('Mã chu kỳ UAS7 không hợp lệ.')
  const normalizedMedication = medicationStatus == null ? '' : String(medicationStatus).trim()
  if (normalizedMedication !== '' && !UAS_MEDICATION_STATUSES.includes(normalizedMedication)) throw new Error('Trạng thái dùng thuốc không hợp lệ.')
  const payload = { ma_ho_so_man: recordId, ngay_cham_diem: day, diem_san_phu_hss: Number(hss), diem_ngua_iss: Number(iss) }
  if (normalizedCycle !== '') payload.ma_chu_ky = normalizedCycle
  if (normalizedMedication !== '') payload.trang_thai_dung_thuoc = normalizedMedication
  return payload
}
export function dailyAasPayload({
  recordId,
  day,
  coDotSungPhu,
  thoiDiemXuatHien = '',
  mucKhoChiu = '',
  hanCheHoatDong = '',
  anhHuongNgoaiHinh = '',
  doNangTongThe = '',
}) {
  if (!identifier(String(recordId ?? '').trim()) || !/^\d{4}-\d{2}-\d{2}$/.test(String(day ?? ''))) {
    throw new Error('Hồ sơ mề đay mạn hoặc ngày theo dõi AAS không hợp lệ.')
  }
  if (typeof coDotSungPhu !== 'boolean') {
    throw new Error('Vui lòng chọn có hay không có đợt sưng phù hôm nay.')
  }
  const timeText = String(thoiDiemXuatHien ?? '').trim()
  if (timeText.length > 50) {
    throw new Error('Khung giờ xuất hiện tối đa 50 ký tự.')
  }
  if (!coDotSungPhu) {
    return {
      ma_ho_so_man: String(recordId),
      ngay_theo_doi: day,
      co_dot_sung_phu: false,
      thoi_diem_xuat_hien: null,
      muc_kho_chiu: null,
      han_che_hoat_dong: null,
      anh_huong_ngoai_hinh: null,
      do_nang_tong_the: null,
    }
  }
  const scoreMap = [
    ['muc_kho_chiu', mucKhoChiu, 'Mức khó chịu'],
    ['han_che_hoat_dong', hanCheHoatDong, 'Hạn chế hoạt động'],
    ['anh_huong_ngoai_hinh', anhHuongNgoaiHinh, 'Ảnh hưởng ngoại hình'],
    ['do_nang_tong_the', doNangTongThe, 'Độ nặng tổng thể'],
  ]
  const parsedScores = {}
  for (const [key, raw, label] of scoreMap) {
    const val = String(raw ?? '').trim()
    if (!/^[0-3]$/.test(val)) {
      throw new Error(`Khi có đợt sưng phù, cần chọn đủ 4 điểm từ 0 đến 3 (${label}).`)
    }
    parsedScores[key] = Number(val)
  }
  return {
    ma_ho_so_man: String(recordId),
    ngay_theo_doi: day,
    co_dot_sung_phu: true,
    thoi_diem_xuat_hien: timeText || null,
    ...parsedScores,
  }
}
export const RED_FLAG_QUESTIONS = [
  ['co_kho_tho_kho_khe_nghen_hong', 'Khó thở, thở khò khè hoặc cảm giác nghẹn họng.'],
  ['co_chong_mat_tuc_nguc_sap_ngat', 'Chóng mặt, xây xẩm mặt mày, tức ngực hoặc cảm thấy sắp ngất.'],
  ['co_sung_moi_luoi_co_hong', 'Sưng nề nhanh ở môi, lưỡi hoặc cổ họng.'],
  ['co_dau_bung_non_lien_tuc', 'Đau bụng quặn hoặc nôn mửa liên tục.'],
]
export function applyEmergencyCallButtonClick({ nowIso = new Date().toISOString(), emergencyPhone = '115' } = {}) {
  return {
    confirmCall: 'true',
    pressedCall: true,
    phoneInput: String(emergencyPhone || '115').trim() || '115',
    pressedAt: nowIso,
  }
}
export function aasSeverityPillTone(rawScore) {
  const num = Number(rawScore)
  if (!Number.isFinite(num) || num <= 0) return 'info'
  if (num <= 6) return 'warn'
  return 'danger'
}
export function matchDailyAasReadback(items, snapshot, recordId) {
  if (!Array.isArray(items) || !snapshot || snapshot.ma_ho_so_man !== String(recordId)) return null
  const keys = ['ma_ho_so_man', 'ngay_theo_doi', 'co_dot_sung_phu', 'thoi_diem_xuat_hien', 'muc_kho_chiu', 'han_che_hoat_dong', 'anh_huong_ngoai_hinh', 'do_nang_tong_the']
  const matches = items.filter((row) => identifier(String(row?.ma_nhat_ky_aas ?? '')) && keys.every((key) => row[key] === snapshot[key]))
  return matches.length === 1 ? matches[0] : null
}
export function redFlagScreeningPayload({
  answers,
  xacNhanGoi = '',
  daNhanNutGoi = false,
  soDienThoaiCapCuu = '',
  thoiDiemNhanNutGoi = '',
  applicationSessionId = null,
}) {
  const normalizedFlags = {}
  for (const [key] of RED_FLAG_QUESTIONS) {
    if (typeof answers?.[key] !== 'boolean') throw new Error('Vui lòng trả lời đủ bốn câu hỏi Có/Không.')
    normalizedFlags[key] = answers[key]
  }
  if (applicationSessionId !== null) {
    if (typeof applicationSessionId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(applicationSessionId)) {
      throw new Error('UUID lượt sàng lọc không hợp lệ.')
    }
    normalizedFlags.ma_phien_ung_dung = applicationSessionId.toLowerCase()
  }
  const hasDanger = RED_FLAG_QUESTIONS.some(([key]) => normalizedFlags[key])

  if (!hasDanger) {
    return {
      ...normalizedFlags,
      xac_nhan_muon_goi_cap_cuu: null,
      da_nhan_nut_goi_cap_cuu: false,
      so_dien_thoai_cap_cuu: null,
      thoi_diem_nhan_nut_goi: null,
    }
  }

  if (xacNhanGoi !== 'true' && xacNhanGoi !== 'false') {
    throw new Error('Khi có ít nhất một dấu hiệu cảnh báo, vui lòng xác nhận Có hoặc Không về việc gọi cấp cứu.')
  }
  const confirmCall = xacNhanGoi === 'true'
  const pressed = Boolean(daNhanNutGoi)
  if (pressed && !confirmCall) {
    throw new Error('Chỉ ghi nhận đã bấm gọi cấp cứu khi đã xác nhận muốn gọi cấp cứu.')
  }
  const phoneText = String(soDienThoaiCapCuu ?? '').trim()
  if (pressed) {
    if (!phoneText || phoneText.length > 20) {
      throw new Error('Vui lòng tự nhập số điện thoại cấp cứu hợp lệ đã liên hệ (tối đa 20 ký tự).')
    }
    const pressedAt = String(thoiDiemNhanNutGoi || new Date().toISOString()).trim()
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(pressedAt) || !Number.isFinite(Date.parse(pressedAt))) {
      throw new Error('Thời điểm ghi nhận thao tác gọi cấp cứu không hợp lệ.')
    }
    return {
      ...normalizedFlags,
      xac_nhan_muon_goi_cap_cuu: true,
      da_nhan_nut_goi_cap_cuu: true,
      so_dien_thoai_cap_cuu: phoneText,
      thoi_diem_nhan_nut_goi: pressedAt,
    }
  }

  return {
    ...normalizedFlags,
    xac_nhan_muon_goi_cap_cuu: confirmCall,
    da_nhan_nut_goi_cap_cuu: false,
    so_dien_thoai_cap_cuu: null,
    thoi_diem_nhan_nut_goi: null,
  }
}
export function matchScreeningReadback(items, snapshot, patientId) {
  const payload = snapshot?.payload
  if (!Array.isArray(items) || !identifier(String(patientId ?? '')) || snapshot?.patient_id !== String(patientId) || !payload?.ma_phien_ung_dung) return null
  const keys = [...RED_FLAG_QUESTIONS.map(([key]) => key), 'xac_nhan_muon_goi_cap_cuu', 'da_nhan_nut_goi_cap_cuu', 'so_dien_thoai_cap_cuu']
  const danger = RED_FLAG_QUESTIONS.some(([key]) => payload[key] === true)
  const matches = items.filter((row) => identifier(String(row?.ma_luot_sang_loc ?? '')) &&
    row.ma_phien_ung_dung === payload.ma_phien_ung_dung &&
    row.phien_ban_bo_cau_hoi === 'APP_GD1_V1' &&
    keys.every((key) => row[key] === payload[key]) &&
    (payload.thoi_diem_nhan_nut_goi === null ? row.thoi_diem_nhan_nut_goi === null : Date.parse(row.thoi_diem_nhan_nut_goi) === Date.parse(payload.thoi_diem_nhan_nut_goi)) &&
    row.co_nguy_co_phan_ve === danger && row.ket_qua_dieu_huong === (danger ? 'NGUY_CO_PHAN_VE' : 'CHUYEN_BUOC_1'))
  return matches.length === 1 ? matches[0] : null
}
export function createCyclePayload(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Ngày bắt đầu chu kỳ không hợp lệ.')
  return { ngay_bat_dau: day }
}
export function addCalendarDays(dateString, days) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString) || !Number.isInteger(days)) throw new Error('Ngày lịch không hợp lệ.')
  const [year, month, day] = dateString.split('-').map(Number)
  const utc = new Date(Date.UTC(year, month - 1, day + days))
  const y = String(utc.getUTCFullYear()).padStart(4, '0')
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0')
  const d = String(utc.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
export function buildCycleRecoveryContext(recordId, patientId, startDate) {
  const normRecordId = String(recordId ?? '').trim()
  const normPatientId = String(patientId ?? '').trim()
  if (!identifier(normRecordId) || !identifier(normPatientId) || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    throw new Error('Ngữ cảnh tạo chu kỳ UAS7 không hợp lệ.')
  }
  return {
    record_id: normRecordId,
    patient_id: normPatientId,
    ngay_bat_dau: startDate,
    ngay_ket_thuc: addCalendarDays(startDate, 6),
  }
}
export function isValidCycleDto(item, expectedStart = null, expectedEnd = null, expectedPatientId = null) {
  if (!item || typeof item !== 'object') return false
  const rawId = String(item.ma_chu_ky ?? item.cycle_id ?? '').trim()
  if (!identifier(rawId)) return false
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(item.ngay_bat_dau ?? ''))) return false
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(item.ngay_ket_thuc ?? ''))) return false
  if (item.ngay_ket_thuc !== addCalendarDays(item.ngay_bat_dau, 6)) return false
  if (item.trang_thai_chu_ky !== 'DANG_THEO_DOI') return false
  if (expectedStart && item.ngay_bat_dau !== expectedStart) return false
  if (expectedEnd && item.ngay_ket_thuc !== expectedEnd) return false
  if (expectedPatientId && item.ma_benh_nhan !== undefined && String(item.ma_benh_nhan) !== String(expectedPatientId)) return false
  return true
}
export function matchCycleReadback(items, snapshot) {
  if (!Array.isArray(items) || !snapshot || typeof snapshot !== 'object') return null
  const { record_id: recordId, patient_id: patientId, ngay_bat_dau: startDate, ngay_ket_thuc: endDate } = snapshot
  if (!identifier(String(recordId ?? '')) || !identifier(String(patientId ?? ''))) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(startDate ?? '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(endDate ?? ''))) return null
  if (endDate !== addCalendarDays(startDate, 6)) return null
  const matches = items.filter((row) => isValidCycleDto(row, startDate, endDate, patientId))
  return matches.length === 1 ? matches[0] : null
}
export function matchCycleConflictReadback(items, snapshot) {
  if (!Array.isArray(items) || !snapshot || typeof snapshot !== 'object') return null
  const { ngay_bat_dau: startDate, ngay_ket_thuc: endDate } = snapshot
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(startDate ?? '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(endDate ?? ''))) return null
  return items.find((row) => {
    const rawId = String(row?.ma_chu_ky ?? row?.cycle_id ?? '').trim()
    return identifier(rawId) &&
      /^\d{4}-\d{2}-\d{2}$/.test(String(row?.ngay_bat_dau ?? '')) &&
      /^\d{4}-\d{2}-\d{2}$/.test(String(row?.ngay_ket_thuc ?? '')) &&
      row.ngay_bat_dau <= endDate &&
      row.ngay_ket_thuc >= startDate
  }) || null
}
export function eligibleCyclesForDay(cycles, day) {
  if (!Array.isArray(cycles) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return []
  return cycles.filter((item) => isValidCycleDto(item) && item.ngay_bat_dau <= day && day <= item.ngay_ket_thuc)
}
export function recordStatus(status, hasVisit) {
  if (status === 'draft') {
    if (hasVisit === false) return 'Chờ bác sĩ tiếp nhận'
    if (hasVisit === true) return 'Đã tiếp nhận · chờ bắt đầu khám'
    return 'Đã tạo hồ sơ'
  }
  return { in_progress: 'Đang theo dõi', completed: 'Đã hoàn tất', pending: 'Đang chờ', cancelled: 'Đã hủy' }[status] || 'Trạng thái khác'
}

export const PERSONAL_HISTORY_GROUPS = [
  ['co_dia', 'Tiền sử cơ địa'],
  ['tuyen_giap', 'Tiền sử bệnh tuyến giáp'],
  ['tu_mien', 'Tiền sử bệnh tự miễn'],
  ['di_ung', 'Tiền sử dị ứng'],
  ['phan_ve', 'Tiền sử phản vệ'],
  ['viem_nhiem_man', 'Tiền sử viêm nhiễm mạn'],
  ['benh_khac', 'Tiền sử bệnh khác'],
]

export function buildConsultationPayload(raw, { requireType = true } = {}) {
  const record = {}
  if (requireType) {
    if (!['CAP', 'MAN'].includes(raw.loai_benh_an)) {
      throw new Error('Vui lòng chọn mẫu khai báo Mề đay cấp (CAP) hoặc Mề đay mạn (MAN).')
    }
    record.loai_benh_an = raw.loai_benh_an
  }
  const duration = String(raw.thoi_gian_khoi_phat_tuan ?? '').trim()
  if (duration !== '') {
    const [whole] = duration.split('.')
    if (!/^\d+(?:\.\d{1,2})?$/.test(duration) || whole.replace(/^0+/, '').length > 10) {
      throw new Error('Thời gian khởi phát (tuần) phải là số không âm tối đa 10 chữ số nguyên và 2 chữ số thập phân.')
    }
    record.thoi_gian_khoi_phat_tuan = duration
  } else if (!requireType) {
    record.thoi_gian_khoi_phat_tuan = null
  }

  const familyChoice = String(raw.tien_su_gia_dinh ?? '').trim()
  const familyDetail = String(raw.tien_su_gia_dinh_ghi_ro ?? '').trim()
  if (familyChoice) {
    if (!['Co', 'Khong', 'Khong ro'].includes(familyChoice)) {
      throw new Error('Lựa chọn tiền sử gia đình không hợp lệ.')
    }
    if (familyChoice === 'Co' && !familyDetail) {
      throw new Error('Vui lòng ghi rõ chi tiết khi chọn tiền sử gia đình là Có.')
    }
    if (familyChoice !== 'Co' && familyDetail) {
      throw new Error('Chỉ nhập chi tiết tiền sử gia đình khi chọn Có.')
    }
    record.tien_su_gia_dinh = familyChoice
    record.tien_su_gia_dinh_ghi_ro = familyChoice === 'Co' ? familyDetail : null
  } else if (!requireType) {
    if (familyDetail) throw new Error('Chỉ nhập chi tiết tiền sử gia đình khi chọn Có.')
    record.tien_su_gia_dinh = null
    record.tien_su_gia_dinh_ghi_ro = null
  } else if (familyDetail) {
    throw new Error('Vui lòng chọn Tiền sử gia đình là Có trước khi nhập chi tiết.')
  }

  const treated = String(raw.da_dieu_tri_truoc_kham ?? '').trim()
  if (treated === 'true' || treated === 'false') {
    record.da_dieu_tri_truoc_kham = treated === 'true'
  } else if (!requireType) {
    record.da_dieu_tri_truoc_kham = null
  }

  const personal_history = {}
  for (const [suffix, label] of PERSONAL_HISTORY_GROUPS) {
    const flagKey = `tien_su_${suffix}`
    const detailKey = `tien_su_${suffix}_ghi_ro`
    const flagRaw = String(raw[flagKey] ?? '').trim()
    const detailRaw = String(raw[detailKey] ?? '').trim()
    if (flagRaw === 'true') {
      if (!detailRaw) throw new Error(`Vui lòng ghi rõ chi tiết cho mục "${label}" khi chọn Có.`)
      personal_history[flagKey] = true
      personal_history[detailKey] = detailRaw
    } else if (flagRaw === 'false') {
      if (detailRaw) throw new Error(`Hãy xóa chi tiết ở mục "${label}" khi chọn Không.`)
      personal_history[flagKey] = false
      personal_history[detailKey] = null
    } else if (detailRaw) {
      throw new Error(`Vui lòng chọn Có ở mục "${label}" nếu muốn ghi chi tiết.`)
    } else if (!requireType) {
      personal_history[flagKey] = null
      personal_history[detailKey] = null
    }
  }

  return Object.keys(personal_history).length ? { record, personal_history } : { record }
}

export function buildConsultationPatchPayload(raw, initialRecord = {}, initialHistory = {}) {
  const full = buildConsultationPayload(raw, { requireType: false })
  const record = {}
  for (const key of ['thoi_gian_khoi_phat_tuan', 'da_dieu_tri_truoc_kham']) {
    const nextVal = full.record[key] ?? null
    const prevVal = initialRecord?.[key] == null ? null : String(initialRecord[key])
    const normalizedNext = nextVal == null ? null : String(nextVal)
    if (normalizedNext !== prevVal) {
      record[key] = nextVal
    }
  }
  const nextFam = full.record.tien_su_gia_dinh ?? null
  const nextFamDetail = full.record.tien_su_gia_dinh_ghi_ro ?? null
  const prevFam = initialRecord?.tien_su_gia_dinh ?? null
  const prevFamDetail = initialRecord?.tien_su_gia_dinh_ghi_ro ?? null
  if (nextFam !== prevFam || nextFamDetail !== prevFamDetail) {
    record.tien_su_gia_dinh = nextFam
    record.tien_su_gia_dinh_ghi_ro = nextFamDetail
  }

  const personal_history = {}
  const fullHistory = full.personal_history || {}
  for (const [suffix] of PERSONAL_HISTORY_GROUPS) {
    const flagKey = `tien_su_${suffix}`
    const detailKey = `tien_su_${suffix}_ghi_ro`
    const nextFlag = fullHistory[flagKey] ?? null
    const nextDetail = fullHistory[detailKey] ?? null
    const prevFlag = initialHistory?.[flagKey] ?? null
    const prevDetail = initialHistory?.[detailKey] ?? null
    if (nextFlag !== prevFlag || nextDetail !== prevDetail) {
      personal_history[flagKey] = nextFlag
      personal_history[detailKey] = nextDetail
    }
  }

  const payload = {}
  if (Object.keys(record).length) payload.record = record
  if (Object.keys(personal_history).length) payload.personal_history = personal_history
  if (!Object.keys(payload).length) {
    throw new Error('Chưa có thay đổi để lưu.')
  }
  return payload
}
