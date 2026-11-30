const identifier = (value) => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n
const NON_NEGATIVE_UNITS = ['phut', 'kg', 'nm', 'diem']

function canonicalDecimal(value) {
  if (value === null) return null
  if (typeof value !== 'string' || !/^-?\d+(?:\.\d+)?$/.test(value)) throw new Error('Numeric readback không hợp lệ.')
  const negative = value.startsWith('-')
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.')
  const normalized = `${whole.replace(/^0+(?=\d)/, '')}${fraction.replace(/0+$/, '') ? `.${fraction.replace(/0+$/, '')}` : ''}`
  return negative && normalized !== '0' ? `-${normalized}` : normalized
}

async function provocationDigest(value) {
  const boolKeys = ['ngung_khang_histamine', 'ngung_corticoid']
  const decimalKeys = ['thoi_gian_ngung_histamine', 'thoi_gian_ngung_corticoid']
  const itemKeys = ['loai_nghiem_phap', 'ket_qua', 'nguong_gia_tri_so', 'nguong_gia_tri_chu', 'don_vi_do', 'diem_ngua_nrs', 'diem_bong_rat_nrs', 'diem_dau_nrs', 'can_nguyen_khac_ten']
  if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > 50) throw new Error('Readback thiếu dòng nghiệm pháp.')
  const projection = {}
  for (const key of boolKeys) {
    if (value[key] !== null && typeof value[key] !== 'boolean') throw new Error('Readback thiếu điều kiện nghiệm pháp.')
    projection[key] = value[key]
  }
  for (const key of decimalKeys) projection[key] = canonicalDecimal(value[key])
  projection.items = value.items.map((item) => JSON.stringify(itemKeys.map((key) => {
    if (!Object.hasOwn(item, key)) throw new Error('Readback thiếu chi tiết nghiệm pháp.')
    return key === 'nguong_gia_tri_so' ? canonicalDecimal(item[key]) : item[key]
  }))).sort()
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(projection)))
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function buildProvocationRecoveryContext(recordId, visitId, payload) {
  if (!identifier(String(recordId)) || !identifier(String(visitId))) throw new Error('Phạm vi nghiệm pháp không hợp lệ.')
  return { record_id: String(recordId), visit_id: String(visitId), item_count: payload.items.length, digest: await provocationDigest(payload) }
}

export async function matchProvocationReadback(items, context, recordId, visitId) {
  if (!Array.isArray(items) || context?.record_id !== String(recordId) || context?.visit_id !== String(visitId)) return null
  const candidates = items.filter((row) => identifier(String(row?.ma_phien_nghiem_phap ?? '')) && String(row.ma_phien_kham) === context.visit_id)
  if (candidates.length !== 1 || candidates[0].items?.length !== context.item_count) return null
  try { return await provocationDigest(candidates[0]) === context.digest ? candidates[0] : null } catch { return null }
}

export function matchPromsCandidates(items, context, visitId) {
  if (!Array.isArray(items) || context?.visit_id !== String(visitId)) return null
  const fields = ['uct_diem', 'aect_diem', 'act_diem_legacy', 'dlqi_diem', 'cu_q2ol_diem']
  const rows = items.filter((row) => identifier(String(row?.ma_ket_qua_proms ?? '')) && String(row.ma_phien_kham_man) === context.visit_id && fields.every((key) => {
    try { return key === 'cu_q2ol_diem' ? canonicalDecimal(row[key]) === canonicalDecimal(context.payload[key]) : row[key] === context.payload[key] } catch { return false }
  }))
  return rows.length ? rows : null
}

function parseOptionalBoundedInt(raw, min, max, label) {
  const text = String(raw ?? '').trim()
  if (text === '') return null
  if (!/^-?\d+$/.test(text)) throw new Error(`${label} phải là số nguyên.`)
  const parsed = Number(text)
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${label} phải nằm trong khoảng ${min} đến ${max}.`)
  }
  return parsed
}

function parseOptionalDecimalString(raw, { precision, scale, nonNegative = false, label }) {
  const text = String(raw ?? '').trim()
  if (text === '') return null
  if (!/^-?\d+(?:\.\d+)?$/.test(text)) throw new Error(`${label} phải là số thập phân hợp lệ.`)
  const unsigned = text.replace(/^-/, '')
  const [whole, fraction = ''] = unsigned.split('.')
  if (fraction.length > scale || whole.replace(/^0+/, '').length > precision - scale) {
    throw new Error(`${label} vượt quá giới hạn chữ số cho phép.`)
  }
  if (nonNegative && text.startsWith('-') && /[1-9]/.test(whole + fraction)) {
    throw new Error(`${label} không được là số âm.`)
  }
  return text
}

export function buildPromsPayload(fields) {
  const payload = {
    uct_diem: parseOptionalBoundedInt(fields.uct_diem, 0, 16, 'Điểm UCT'),
    aect_diem: parseOptionalBoundedInt(fields.aect_diem, 0, 16, 'Điểm AE-CT'),
    act_diem_legacy: parseOptionalBoundedInt(fields.act_diem_legacy, 0, 16, 'Điểm ACT legacy'),
    dlqi_diem: parseOptionalBoundedInt(fields.dlqi_diem, 0, 30, 'Điểm DLQI'),
    cu_q2ol_diem: parseOptionalDecimalString(fields.cu_q2ol_diem, {
      precision: 5,
      scale: 2,
      nonNegative: true,
      label: 'Điểm CU-Q2oL',
    }),
  }
  if (Object.values(payload).every((value) => value === null)) {
    throw new Error('Cần nhập ít nhất một thang điểm PROMs trước khi lưu.')
  }
  return payload
}

export function buildProvocationPayload({
  ngungKhangHistamine = '',
  thoiGianNgungHistamine = '',
  ngungCorticoid = '',
  thoiGianNgungCorticoid = '',
  rows = [],
}) {
  const parseTriStateBool = (raw, label) => {
    const val = String(raw ?? '').trim()
    if (val === '') return null
    if (val === 'true') return true
    if (val === 'false') return false
    throw new Error(`${label} không hợp lệ.`)
  }

  const ngung_khang_histamine = parseTriStateBool(ngungKhangHistamine, 'Trạng thái ngừng kháng histamine')
  const ngung_corticoid = parseTriStateBool(ngungCorticoid, 'Trạng thái ngừng corticoid')
  const thoi_gian_ngung_histamine = parseOptionalDecimalString(thoiGianNgungHistamine, {
    precision: 8,
    scale: 2,
    nonNegative: true,
    label: 'Thời gian ngừng kháng histamine',
  })
  const thoi_gian_ngung_corticoid = parseOptionalDecimalString(thoiGianNgungCorticoid, {
    precision: 8,
    scale: 2,
    nonNegative: true,
    label: 'Thời gian ngừng corticoid',
  })
  if (thoi_gian_ngung_histamine !== null && ngung_khang_histamine !== true) {
    throw new Error('Chỉ nhập thời gian ngừng kháng histamine khi đã chọn ngừng kháng histamine (Có).')
  }
  if (thoi_gian_ngung_corticoid !== null && ngung_corticoid !== true) {
    throw new Error('Chỉ nhập thời gian ngừng corticoid khi đã chọn ngừng corticoid (Có).')
  }
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 50) {
    throw new Error('Phiên nghiệm pháp cần từ 1 đến 50 dòng kết quả.')
  }

  const items = rows.map((row, index) => {
    const labelPrefix = `Dòng nghiệm pháp ${index + 1}`
    const typeId = String(row.loai_nghiem_phap ?? '').trim()
    if (!identifier(typeId)) throw new Error(`${labelPrefix}: chọn mã loại nghiệm pháp hợp lệ.`)
    const ketQuaRaw = String(row.ket_qua ?? '').trim()
    if (ketQuaRaw !== '' && !['Duong tinh', 'Am tinh'].includes(ketQuaRaw)) {
      throw new Error(`${labelPrefix}: kết quả phải là Dương tính hoặc Âm tính.`)
    }
    const nguongSo = parseOptionalDecimalString(row.nguong_gia_tri_so, {
      precision: 12,
      scale: 4,
      nonNegative: false,
      label: `${labelPrefix}: ngưỡng số`,
    })
    const nguongChuRaw = String(row.nguong_gia_tri_chu ?? '').trim()
    const nguongChu = nguongChuRaw === '' ? null : nguongChuRaw
    if (nguongSo !== null && nguongChu !== null) {
      throw new Error(`${labelPrefix}: chỉ nhập ngưỡng giá trị số hoặc ngưỡng giá trị chữ, không nhập đồng thời cả hai.`)
    }
    const donViRaw = String(row.don_vi_do ?? '').trim()
    const donVi = donViRaw === '' ? null : donViRaw
    if (donVi !== null && donVi.length > 30) {
      throw new Error(`${labelPrefix}: đơn vị đo tối đa 30 ký tự.`)
    }
    if ((nguongSo !== null || nguongChu !== null) && donVi === null) {
      throw new Error(`${labelPrefix}: cần nhập đơn vị đo khi có ngưỡng giá trị.`)
    }
    if (donVi !== null && NON_NEGATIVE_UNITS.includes(donVi) && nguongSo !== null && nguongSo.startsWith('-') && /[1-9]/.test(nguongSo)) {
      throw new Error(`${labelPrefix}: ngưỡng số không được âm với đơn vị ${donVi}.`)
    }
    const otherCauseRaw = String(row.can_nguyen_khac_ten ?? '').trim()
    const canNguyenKhacTen = otherCauseRaw === '' ? null : otherCauseRaw
    if (row.la_can_nguyen_khac === true && canNguyenKhacTen === null) {
      throw new Error(`${labelPrefix}: cần ghi tên căn nguyên khác cho loại nghiệm pháp đã chọn.`)
    }
    if (row.la_can_nguyen_khac === false && canNguyenKhacTen !== null) {
      throw new Error(`${labelPrefix}: không nhập tên căn nguyên khác cho loại nghiệm pháp chuẩn này.`)
    }
    return {
      loai_nghiem_phap: typeId,
      ket_qua: ketQuaRaw || null,
      nguong_gia_tri_so: nguongSo,
      nguong_gia_tri_chu: nguongChu,
      don_vi_do: donVi,
      diem_ngua_nrs: parseOptionalBoundedInt(row.diem_ngua_nrs, 0, 10, `${labelPrefix}: NRS ngứa`),
      diem_bong_rat_nrs: parseOptionalBoundedInt(row.diem_bong_rat_nrs, 0, 10, `${labelPrefix}: NRS bỏng rát`),
      diem_dau_nrs: parseOptionalBoundedInt(row.diem_dau_nrs, 0, 10, `${labelPrefix}: NRS đau`),
      can_nguyen_khac_ten: canNguyenKhacTen,
    }
  })

  return {
    ngung_khang_histamine,
    thoi_gian_ngung_histamine,
    ngung_corticoid,
    thoi_gian_ngung_corticoid,
    items,
  }
}
