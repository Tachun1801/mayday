export const CAREER_OPTIONS = Object.freeze([
  ['Cong nhan', 'Công nhân'],
  ['Nong dan', 'Nông dân'],
  ['Hoc sinh - Sinh vien', 'Học sinh - Sinh viên'],
  ['Can bo cong chuc', 'Cán bộ công chức'],
  ['Khac', 'Khác'],
])

const COMMON_KEYS = ['hamlet_address', 'commune_address', 'city_address']
const PATIENT_KEYS = [
  'career',
  'ethnic',
  'health_insurance_number',
  'health_insurance_validate',
  'next_of_kin_name',
  'next_of_kin_phone',
]
const CAREER_VALUES = new Set(CAREER_OPTIONS.map(([value]) => value))

export function buildExtendedProfilePatch(initial = {}, formValues = {}, isPatient = false) {
  const keys = isPatient ? [...COMMON_KEYS, ...PATIENT_KEYS] : COMMON_KEYS
  const patch = {}
  for (const key of keys) {
    const raw = formValues[key]
    const normalized = raw == null ? null : String(raw).trim() || null
    if (key === 'next_of_kin_phone' && normalized !== null && !/^\d{10}$/.test(normalized)) {
      return { patch: null, error: 'Số điện thoại người liên hệ phải gồm đúng 10 chữ số.' }
    }
    if (key === 'career' && normalized !== null && !CAREER_VALUES.has(normalized)) {
      return { patch: null, error: 'Nghề nghiệp không nằm trong danh mục hợp lệ.' }
    }
    const previous = initial?.[key] == null ? null : String(initial[key]).trim() || null
    if (normalized !== previous) {
      patch[key] = normalized
    }
  }
  if (!Object.keys(patch).length) {
    return { patch: null, error: 'Chưa có thay đổi để lưu.' }
  }
  return { patch, error: '' }
}
