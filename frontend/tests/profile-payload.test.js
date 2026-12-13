import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CAREER_OPTIONS, buildExtendedProfilePatch } from '../src/features/auth/profile-payload.js'

test('CAREER_OPTIONS exposes exact 5 DDL values', () => {
  assert.deepEqual(CAREER_OPTIONS.map(([v]) => v), [
    'Cong nhan', 'Nong dan', 'Hoc sinh - Sinh vien', 'Can bo cong chuc', 'Khac',
  ])
})

test('staff profile patch omits patient-only fields and unsupported schema fields', () => {
  const { patch, error } = buildExtendedProfilePatch(
    { hamlet_address: null, commune_address: null, city_address: 'Ha Noi' },
    { hamlet_address: '12 Pho Hue', commune_address: '', city_address: 'Ha Noi', career: 'Khac', work_place: 'HUST', year_of_birth: '1995' },
    false,
  )
  assert.equal(error, '')
  assert.deepEqual(patch, { hamlet_address: '12 Pho Hue' })
})

test('patient profile patch converts cleared nullable fields to null and validates 10-digit next_of_kin_phone', () => {
  const bad = buildExtendedProfilePatch({}, { next_of_kin_phone: '12345' }, true)
  assert.ok(bad.error)
  const good = buildExtendedProfilePatch(
    { ethnic: 'Kinh', career: 'Khac', next_of_kin_phone: '0912345678' },
    { ethnic: '', career: 'Hoc sinh - Sinh vien', next_of_kin_phone: '0987654321' },
    true,
  )
  assert.equal(good.error, '')
  assert.deepEqual(good.patch, { ethnic: null, career: 'Hoc sinh - Sinh vien', next_of_kin_phone: '0987654321' })
})
