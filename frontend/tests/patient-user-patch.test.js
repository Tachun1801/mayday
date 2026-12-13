import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildPatientUserPatch } from '../src/features/admin/patient-user-patch.js'

test('buildPatientUserPatch edits full_name and is_active without ever sending phone to PUT /admin/users/:id', () => {
  const existing = { user_id: '15', full_name: 'Nguyễn Văn A', phone: '0912345678', is_active: 1 }
  const renamed = buildPatientUserPatch(existing, { full_name: 'Nguyễn Văn B', phone: '0987654321', is_active: 'true' })
  assert.equal(renamed.error, '')
  assert.deepEqual(renamed.patch, { full_name: 'Nguyễn Văn B' })
  assert.equal('phone' in renamed.patch, false)

  const locked = buildPatientUserPatch(existing, { full_name: 'Nguyễn Văn A', is_active: 'false' })
  assert.equal(locked.error, '')
  assert.deepEqual(locked.patch, { is_active: false })

  const unchanged = buildPatientUserPatch(existing, { full_name: 'Nguyễn Văn A', is_active: 'true' })
  assert.equal(unchanged.patch, null)
  assert.match(unchanged.error, /Chưa có thay đổi/)

  const selfLocked = buildPatientUserPatch(existing, { full_name: 'Nguyễn Văn A', is_active: 'false' }, { isSelf: true })
  assert.equal(selfLocked.patch, null)
})
