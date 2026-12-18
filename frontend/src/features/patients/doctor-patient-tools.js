import { isValidClientPassword } from '../auth/session.js'
import { CAREER_OPTIONS } from '../auth/profile-payload.js'

const VN_PHONE = /^0[35789]\d{8}$/
const CAREER_VALUES = new Set(CAREER_OPTIONS.map(([v]) => v))
const OPTIONAL_TEXT_KEYS = [
  'gender',
  'career',
  'ethnic',
  'hamlet_address',
  'commune_address',
  'city_address',
  'health_insurance_number',
  'health_insurance_validate',
  'next_of_kin_name',
  'next_of_kin_phone',
]

export function buildDoctorSearchPath(filters = {}, page = 1, limit = 20) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) })
  const kw = String(filters.keyword || '').trim()
  const gender = String(filters.gender || '').trim()
  const minYear = String(filters.min_year || '').trim()
  const maxYear = String(filters.max_year || '').trim()
  if (kw) params.set('keyword', kw)
  if (gender) {
    if (!['male', 'female', 'other'].includes(gender)) return { path: '', error: 'Giới tính lọc chỉ nhận Nam, Nữ hoặc Khác.' }
    params.set('gender', gender)
  }
  if (minYear) {
    if (!/^\d{4}$/.test(minYear) || Number(minYear) < 1900 || Number(minYear) > 2100) return { path: '', error: 'Năm sinh bắt đầu phải nằm trong khoảng 1900–2100.' }
    params.set('min_year', minYear)
  }
  if (maxYear) {
    if (!/^\d{4}$/.test(maxYear) || Number(maxYear) < 1900 || Number(maxYear) > 2100) return { path: '', error: 'Năm sinh kết thúc phải nằm trong khoảng 1900–2100.' }
    params.set('max_year', maxYear)
  }
  if (minYear && maxYear && Number(minYear) > Number(maxYear)) {
    return { path: '', error: 'Năm sinh bắt đầu không được lớn hơn năm sinh kết thúc.' }
  }
  return { path: `/doctor/patients/search?${params.toString()}`, error: '' }
}

export function buildDoctorCreatePatientPayload(raw = {}) {
  const fullName = String(raw.full_name || '').trim()
  const phone = String(raw.phone || '').trim()
  const password = String(raw.password || '')
  const confirm = String(raw.confirm_password || '')
  if (!fullName || [...fullName].length > 150) return { payload: null, error: 'Họ tên không hợp lệ.' }
  if (!VN_PHONE.test(phone)) return { payload: null, error: 'Số điện thoại phải đúng chuẩn di động Việt Nam (10 số bắt đầu 03/05/07/08/09).' }
  if (!isValidClientPassword(password)) return { payload: null, error: 'Mật khẩu phải từ 6 đến 72 ký tự hợp lệ và không chứa ký tự rỗng.' }
  if (password !== confirm) return { payload: null, error: 'Xác nhận mật khẩu chưa khớp.' }
  const payload = { full_name: fullName, phone, password, confirm_password: confirm }
  for (const key of OPTIONAL_TEXT_KEYS) {
    const text = String(raw[key] || '').trim()
    if (!text) continue
    if (key === 'gender' && !['male', 'female', 'other'].includes(text)) return { payload: null, error: 'Giới tính không hợp lệ.' }
    if (key === 'career' && !CAREER_VALUES.has(text)) return { payload: null, error: 'Nghề nghiệp không hợp lệ.' }
    if (key === 'next_of_kin_phone' && !/^\d{10}$/.test(text)) return { payload: null, error: 'SĐT người liên hệ phải gồm đúng 10 chữ số.' }
    payload[key] = text
  }
  return { payload, error: '' }
}

const ADMIN_PATIENT_GENDERS = { male: 'Nam', female: 'Nu', Nam: 'Nam', Nu: 'Nu' }

export function buildAdminCreatePatientUserPayload(raw = {}, patientRoleId = '4') {
  const fullName = String(raw.full_name || '').trim()
  const phone = String(raw.phone || '').trim()
  const password = String(raw.password || '')
  const confirm = String(raw.confirm_password || '')
  const gender = String(raw.gender || '').trim()
  if (!fullName || [...fullName].length > 150) return { payload: null, error: 'Họ tên không hợp lệ.' }
  if (!VN_PHONE.test(phone)) return { payload: null, error: 'Số điện thoại phải đúng chuẩn di động Việt Nam (10 số bắt đầu 03/05/07/08/09).' }
  if (!isValidClientPassword(password)) return { payload: null, error: 'Mật khẩu phải từ 6 đến 72 ký tự và không chứa ký tự rỗng.' }
  if (password !== confirm) return { payload: null, error: 'Xác nhận mật khẩu chưa khớp.' }
  const payload = {
    full_name: fullName,
    phone,
    username: phone,
    password,
    role_id: String(patientRoleId || '4'),
  }
  if (gender) {
    if (!['male', 'female', 'other', 'Nam', 'Nu'].includes(gender)) return { payload: null, error: 'Giới tính không hợp lệ.' }
    if (ADMIN_PATIENT_GENDERS[gender]) payload.gender = ADMIN_PATIENT_GENDERS[gender]
  }
  return { payload, error: '' }
}
