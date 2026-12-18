import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildDoctorSearchPath, buildDoctorCreatePatientPayload, buildAdminCreatePatientUserPayload } from '../src/features/patients/doctor-patient-tools.js'

test('buildDoctorSearchPath encodes valid filters and rejects inverted year range', () => {
  const ok = buildDoctorSearchPath({ keyword: 'An', gender: 'male', min_year: '1990', max_year: '2000' }, 2, 20)
  assert.equal(ok.error, '')
  assert.equal(ok.path, '/doctor/patients/search?page=2&limit=20&keyword=An&gender=male&min_year=1990&max_year=2000')
  const bad = buildDoctorSearchPath({ min_year: '2005', max_year: '1995' })
  assert.ok(bad.error)
})

test('buildDoctorCreatePatientPayload validates VN phone, password policy and strips unsupported fields', () => {
  assert.ok(buildDoctorCreatePatientPayload({ full_name: 'A', phone: '0123456789', password: 'secret', confirm_password: 'secret' }).error)
  assert.ok(buildDoctorCreatePatientPayload({ full_name: 'A', phone: '0912345678', password: '123', confirm_password: '123' }).error)
  assert.ok(buildDoctorCreatePatientPayload({ full_name: 'A', phone: '0912345678', password: 'secret', confirm_password: 'other' }).error)
  const res = buildDoctorCreatePatientPayload({
    full_name: ' Nguyễn Văn A ',
    phone: '0912345678',
    password: 'secret',
    confirm_password: 'secret',
    gender: 'male',
    career: 'Khac',
    city_address: 'Ha Noi',
    ethnic: '',
    work_place: 'HUST',
    year_of_birth: '1995',
  })
  assert.equal(res.error, '')
  assert.deepEqual(res.payload, {
    full_name: 'Nguyễn Văn A',
    phone: '0912345678',
    password: 'secret',
    confirm_password: 'secret',
    gender: 'male',
    career: 'Khac',
    city_address: 'Ha Noi',
  })
})


test('buildDoctorSearchPath allows gender=other and rejects year 0000', () => {
  const other = buildDoctorSearchPath({ gender: 'other', min_year: '1990' })
  assert.equal(other.error, '')
  assert.match(other.path, /gender=other/)
  assert.match(other.path, /min_year=1990/)
  assert.ok(buildDoctorSearchPath({ min_year: '0000' }).error)
})

test('buildAdminCreatePatientUserPayload builds valid /admin/users body for patient accounts without patients.write', () => {
  const res = buildAdminCreatePatientUserPayload({
    full_name: ' Nguyễn Thị Lan ',
    phone: '0988811223',
    password: 'Password123!',
    confirm_password: 'Password123!',
    gender: 'female',
  }, '4')
  assert.equal(res.error, '')
  assert.deepEqual(res.payload, {
    full_name: 'Nguyễn Thị Lan',
    phone: '0988811223',
    username: '0988811223',
    password: 'Password123!',
    role_id: '4',
    gender: 'Nu',
  })
})
