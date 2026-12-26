const CODE_RE = /^[A-Z0-9_]+$/

export const QUESTION_TYPES = Object.freeze([
  ['CHU', 'Văn bản'],
  ['SO', 'Số'],
  ['NGAY', 'Ngày'],
  ['CO_KHONG', 'Có / Không'],
  ['CHON_MOT', 'Chọn một'],
  ['CHON_NHIEU', 'Chọn nhiều'],
])

const STATUS_LABELS = new Map([
  ['NHAP', 'Bản nháp (có thể sửa)'],
  ['DANG_DUNG', 'Đang phát hành (khóa sửa cấu trúc)'],
  ['NGUNG_DUNG', 'Ngừng sử dụng'],
])

const VISIBILITY_LABELS = new Map([
  ['RIENG_TU', 'Riêng tư'],
  ['CONG_KHAI', 'Công khai'],
])

const TYPE_LABELS = new Map(QUESTION_TYPES)

export function templateStatusLabel(status) {
  return STATUS_LABELS.get(status) || String(status || '')
}

export function templateVisibilityLabel(visibility) {
  return VISIBILITY_LABELS.get(visibility) || 'Riêng tư'
}

export function questionTypeLabel(type) {
  return TYPE_LABELS.get(type) || String(type || '')
}

function cleanPositiveInt(raw, label) {
  const text = String(raw ?? '').trim()
  if (!/^\d+$/.test(text) || Number(text) < 1) throw new Error(`${label} phải là số nguyên dương.`)
  return Number(text)
}

export function buildTemplatePayload({
  code,
  name,
  type = 'PHAN_LOAI',
  version = 1,
  description = '',
  visibility = 'RIENG_TU',
}) {
  const upper = String(code ?? '').trim().toUpperCase()
  if (!upper || upper.length > 50 || !CODE_RE.test(upper)) {
    throw new Error('Mã mẫu chỉ gồm chữ in hoa, số và dấu gạch dưới (VD: PHAN_LOAI_V1).')
  }
  const cleanName = String(name ?? '').trim()
  if (!cleanName || cleanName.length > 200) throw new Error('Vui lòng nhập tên biểu mẫu (tối đa 200 ký tự).')
  const cleanType = String(type || 'PHAN_LOAI').trim().toUpperCase()
  if (!CODE_RE.test(cleanType)) throw new Error('Loại biểu mẫu không hợp lệ.')
  const parsedVersion = cleanPositiveInt(version, 'Phiên bản')
  const payload = { code_template: upper, name: cleanName, type: cleanType, version: parsedVersion }
  const desc = String(description ?? '').trim()
  if (desc) payload.description = desc
  if (cleanType === 'BENH_AN') {
    const cleanVis = String(visibility || 'RIENG_TU').trim().toUpperCase()
    if (!VISIBILITY_LABELS.has(cleanVis)) throw new Error('Chế độ chia sẻ mẫu bệnh án không hợp lệ.')
    payload.visibility = cleanVis
  }
  return payload
}

export function buildTemplateCopyPayload({ code = '' } = {}) {
  const trimmed = String(code ?? '').trim()
  if (!trimmed) return {}
  const upper = trimmed.toUpperCase()
  if (upper.length > 50 || !CODE_RE.test(upper)) {
    throw new Error('Mã bản sao chỉ gồm chữ in hoa, số và dấu gạch dưới (tối đa 50 ký tự).')
  }
  return { code: upper }
}

export function buildSectionPayload({ title, order, description = '' }) {
  const cleanTitle = String(title ?? '').trim()
  if (!cleanTitle || cleanTitle.length > 200) throw new Error('Vui lòng nhập tiêu đề phần (tối đa 200 ký tự).')
  const parsedOrder = cleanPositiveInt(order, 'Thứ tự phần')
  const payload = { title: cleanTitle, order: parsedOrder }
  const desc = String(description ?? '').trim()
  if (desc) payload.description = desc
  return payload
}

function parseQuestionConstraints({
  cleanType,
  unit = '',
  minValue = '',
  maxValue = '',
  optionsText = '',
  parentQuestionId = '',
  displayConditionText = '',
  allowClear = false,
}) {
  const extra = {}
  const cleanParent = String(parentQuestionId ?? '').trim()
  const cleanCond = String(displayConditionText ?? '').trim()
  if (cleanParent) {
    if (!/^[1-9]\d*$/.test(cleanParent)) throw new Error('Mã câu hỏi cha không hợp lệ.')
    extra.parent_question_id = cleanParent
  } else if (allowClear) {
    extra.parent_question_id = null
  }
  if (cleanCond) {
    if (!cleanParent) throw new Error('Cần chọn câu hỏi cha khi thiết lập điều kiện hiển thị.')
    let parsedCond
    try {
      parsedCond = JSON.parse(cleanCond)
    } catch {
      throw new Error('Điều kiện hiển thị phải là JSON object hợp lệ (VD: {"equals":"CO"}).')
    }
    if (!parsedCond || typeof parsedCond !== 'object' || Array.isArray(parsedCond)) {
      throw new Error('Điều kiện hiển thị phải là JSON object.')
    }
    extra.display_condition = parsedCond
  } else if (allowClear) {
    extra.display_condition = null
  }
  if (cleanType === 'SO') {
    const cleanUnit = String(unit ?? '').trim()
    if (cleanUnit) extra.unit = cleanUnit
    else if (allowClear) extra.unit = null

    const minStr = String(minValue ?? '').trim()
    const maxStr = String(maxValue ?? '').trim()
    if (minStr !== '') {
      const parsedMin = Number(minStr)
      if (!Number.isFinite(parsedMin)) throw new Error('Giá trị nhỏ nhất không hợp lệ.')
      extra.min_value = parsedMin
    } else if (allowClear) {
      extra.min_value = null
    }
    if (maxStr !== '') {
      const parsedMax = Number(maxStr)
      if (!Number.isFinite(parsedMax)) throw new Error('Giá trị lớn nhất không hợp lệ.')
      extra.max_value = parsedMax
    } else if (allowClear) {
      extra.max_value = null
    }
    if (
      extra.min_value !== undefined && extra.min_value !== null
      && extra.max_value !== undefined && extra.max_value !== null
      && extra.min_value > extra.max_value
    ) {
      throw new Error('Giá trị nhỏ nhất phải nhỏ hơn hoặc bằng giá trị lớn nhất.')
    }
  }
  if (cleanType === 'CHON_MOT' || cleanType === 'CHON_NHIEU') {
    const lines = String(optionsText ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
    if (!lines.length) throw new Error('Câu hỏi trắc nghiệm cần ít nhất một lựa chọn (dạng MA_CODE|Nội dung).')
    extra.options = lines.map((line, index) => {
      const [rawCode, ...rest] = line.split('|')
      const optCode = String(rawCode ?? '').trim().toUpperCase()
      const optContent = rest.join('|').trim() || optCode
      if (!optCode || !CODE_RE.test(optCode)) throw new Error(`Mã lựa chọn không hợp lệ ở dòng ${index + 1}.`)
      return { code: optCode, content: optContent, order: index + 1 }
    })
  }
  return extra
}

export function buildTemplateUpdatePayload({ name, description = '', visibility }) {
  const cleanName = String(name ?? '').trim()
  if (!cleanName || cleanName.length > 200) throw new Error('Vui lòng nhập tên biểu mẫu (tối đa 200 ký tự).')
  const payload = {
    name: cleanName,
    description: String(description ?? '').trim(),
  }
  if (visibility !== undefined && visibility !== null && visibility !== '') {
    const cleanVis = String(visibility).trim().toUpperCase()
    if (!VISIBILITY_LABELS.has(cleanVis)) throw new Error('Chế độ chia sẻ mẫu bệnh án không hợp lệ.')
    payload.visibility = cleanVis
  }
  return payload
}

export function buildSectionUpdatePayload({ title, order, description = '' }) {
  const cleanTitle = String(title ?? '').trim()
  if (!cleanTitle || cleanTitle.length > 200) throw new Error('Vui lòng nhập tiêu đề phần (tối đa 200 ký tự).')
  const parsedOrder = cleanPositiveInt(order, 'Thứ tự phần')
  return {
    title: cleanTitle,
    order: parsedOrder,
    description: String(description ?? '').trim(),
  }
}

export function buildQuestionUpdatePayload({
  type,
  content,
  required = true,
  order,
  unit = '',
  minValue = '',
  maxValue = '',
  optionsText = '',
  parentQuestionId = '',
  displayConditionText = '',
}) {
  const cleanContent = String(content ?? '').trim()
  if (!cleanContent) throw new Error('Vui lòng nhập nội dung câu hỏi.')
  const cleanType = String(type ?? '').trim().toUpperCase()
  if (!TYPE_LABELS.has(cleanType)) throw new Error('Loại câu hỏi không hợp lệ.')
  const parsedOrder = cleanPositiveInt(order, 'Thứ tự câu hỏi')
  return {
    content: cleanContent,
    required: Boolean(required),
    order: parsedOrder,
    ...parseQuestionConstraints({
      cleanType,
      unit,
      minValue,
      maxValue,
      optionsText,
      parentQuestionId,
      displayConditionText,
      allowClear: true,
    }),
  }
}

export function buildQuestionPayload({
  code,
  content,
  type,
  required = true,
  order,
  unit = '',
  minValue = '',
  maxValue = '',
  optionsText = '',
  parentQuestionId = '',
  displayConditionText = '',
}) {
  const upper = String(code ?? '').trim().toUpperCase()
  if (!upper || upper.length > 50 || !CODE_RE.test(upper)) {
    throw new Error('Mã câu hỏi chỉ gồm chữ in hoa, số và dấu gạch dưới.')
  }
  const cleanContent = String(content ?? '').trim()
  if (!cleanContent) throw new Error('Vui lòng nhập nội dung câu hỏi.')
  const cleanType = String(type ?? '').trim().toUpperCase()
  if (!TYPE_LABELS.has(cleanType)) throw new Error('Loại câu hỏi không hợp lệ.')
  const parsedOrder = cleanPositiveInt(order, 'Thứ tự câu hỏi')
  return {
    code: upper,
    content: cleanContent,
    type: cleanType,
    required: Boolean(required),
    order: parsedOrder,
    ...parseQuestionConstraints({
      cleanType,
      unit,
      minValue,
      maxValue,
      optionsText,
      parentQuestionId,
      displayConditionText,
      allowClear: false,
    }),
  }
}

export function slugifyUpperCode(rawText = '', maxLen = 50) {
  return String(rawText || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen)
}

export function parseConditionToUi(cond) {
  if (!cond || typeof cond !== 'object' || Array.isArray(cond)) return { operator: 'equals', value: '' }
  if (Object.hasOwn(cond, 'equals')) return { operator: 'equals', value: String(cond.equals ?? '') }
  if (Object.hasOwn(cond, 'value')) return { operator: 'equals', value: String(cond.value ?? '') }
  if (Object.hasOwn(cond, 'notEquals')) return { operator: 'notEquals', value: String(cond.notEquals ?? '') }
  if (Array.isArray(cond.in)) return { operator: 'in', value: cond.in.map((v) => String(v)).join(', ') }
  return { operator: 'equals', value: '' }
}

export function buildConditionFromUi({ operator = 'equals', value = '' } = {}) {
  const clean = String(value ?? '').trim()
  if (!clean) return ''
  if (operator === 'in') {
    const items = clean.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)
    return items.length ? JSON.stringify({ in: items }) : ''
  }
  if (operator === 'notEquals') return JSON.stringify({ notEquals: clean })
  return JSON.stringify({ equals: clean })
}

function matchesExpectedValue(actual, expected) {
  if (actual === undefined || actual === null || actual === '') return false
  if (Array.isArray(actual)) {
    return actual.map((item) => String(item)).includes(String(expected))
  }
  return String(actual) === String(expected)
}

export function isQuestionVisible(question, values = {}, allQuestions = null, visited = null) {
  const parentCode = question?.ma_code_cau_hoi_cha
  const cond = question?.dieu_kien_hien_thi
  if (!parentCode || !cond || typeof cond !== 'object' || Array.isArray(cond)) return true
  if (Array.isArray(allQuestions)) {
    const seen = visited || new Set()
    const selfCode = question?.ma_code
    if (selfCode) seen.add(selfCode)
    if (seen.has(parentCode)) return false
    const parentQuestion = allQuestions.find((q) => q?.ma_code === parentCode)
    if (parentQuestion && !isQuestionVisible(parentQuestion, values, allQuestions, new Set(seen))) {
      return false
    }
  }
  const parentValue = values?.[parentCode]
  if (Object.hasOwn(cond, 'equals')) {
    return matchesExpectedValue(parentValue, cond.equals)
  }
  if (Object.hasOwn(cond, 'value')) {
    return matchesExpectedValue(parentValue, cond.value)
  }
  if (Object.hasOwn(cond, 'notEquals')) {
    if (parentValue === undefined || parentValue === null || parentValue === '') return false
    return !matchesExpectedValue(parentValue, cond.notEquals)
  }
  if (Array.isArray(cond.in)) {
    return cond.in.some((item) => matchesExpectedValue(parentValue, item))
  }
  if (Object.hasOwn(cond, parentCode)) {
    const target = cond[parentCode]
    return Array.isArray(target)
      ? target.some((item) => matchesExpectedValue(parentValue, item))
      : matchesExpectedValue(parentValue, target)
  }
  return true
}

export function buildAnswersPayload({ formId = null, templateId = null, visitId = null, questions = [], values = {} }) {
  const answers = {}
  for (const question of questions) {
    if (!isQuestionVisible(question, values, questions)) continue
    const code = question.ma_code
    const raw = values[code]
    if (raw === undefined || raw === null || raw === '') continue
    if (question.loai === 'SO') {
      const num = Number(raw)
      if (!Number.isFinite(num)) throw new Error(`Giá trị số không hợp lệ cho câu ${code}.`)
      answers[code] = num
    } else if (question.loai === 'CO_KHONG') {
      if (raw === true || raw === 'true') answers[code] = true
      else if (raw === false || raw === 'false') answers[code] = false
    } else if (question.loai === 'CHON_NHIEU') {
      if (Array.isArray(raw) && raw.length > 0) answers[code] = raw
    } else {
      const text = String(raw).trim()
      if (text) answers[code] = text
    }
  }
  if (!Object.keys(answers).length) throw new Error('Vui lòng nhập ít nhất một câu trả lời trước khi lưu.')
  const payload = { answers }
  if (formId) payload.form_id = String(formId)
  else if (templateId) payload.template_id = String(templateId)
  if (visitId) payload.visit_id = String(visitId)
  return payload
}

export function describeExcludedBenhAnNotice(forms, excludeBenhAn) {
  if (!excludeBenhAn || !Array.isArray(forms) || forms.length === 0) return null
  const benhAnForms = forms.filter((f) => f && (f.type === 'BENH_AN' || f.loai_mau === 'BENH_AN'))
  if (benhAnForms.length === 0) return null
  const labels = benhAnForms
    .map((f) => (f.form_id ? `Phiếu #${f.form_id}` : null))
    .filter(Boolean)
  const refText = labels.length ? ` (${labels.join(', ')})` : ''
  return `Phiếu bệnh án chuyên khoa chính${refText} đang được nhập và nộp chính thức tại Tab B — Bệnh án & Khám lâm sàng. Hiện chưa có biểu mẫu bổ sung khác.`
}

export function findTemplatesReplacedByPublish(targetTemplate, allTemplates = []) {
  if (!targetTemplate || !Array.isArray(allTemplates)) return []
  const targetId = String(targetTemplate.id ?? targetTemplate.ma_mau ?? '')
  const targetCode = String(targetTemplate.code ?? targetTemplate.ma_code ?? '')
  const targetType = String(targetTemplate.type ?? targetTemplate.loai_mau ?? '')
  return allTemplates.filter((item) => {
    if (!item) return false
    const itemStatus = item.status ?? item.trang_thai
    const itemId = String(item.id ?? item.ma_mau ?? '')
    const itemCode = String(item.code ?? item.ma_code ?? '')
    const itemType = String(item.type ?? item.loai_mau ?? '')
    if (itemStatus !== 'DANG_DUNG' || itemId === targetId) return false
    return itemCode === targetCode || (targetType === 'PHAN_LOAI' && itemType === 'PHAN_LOAI')
  })
}
