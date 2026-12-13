export function buildPatientUserPatch(user, raw = {}, { isSelf = false } = {}) {
  const fullName = String(raw.full_name || '').trim()
  if (!fullName || [...fullName].length > 150) {
    return { patch: null, error: 'Họ tên không hợp lệ.' }
  }
  const patch = {}
  if (fullName !== (user?.full_name || '')) patch.full_name = fullName
  if (!isSelf && raw.is_active !== undefined) {
    const isActive = raw.is_active === true || raw.is_active === 'true'
    if (isActive !== Boolean(user?.is_active)) patch.is_active = isActive
  }
  if (!Object.keys(patch).length) {
    return { patch: null, error: 'Chưa có thay đổi để lưu.' }
  }
  return { patch, error: '' }
}
