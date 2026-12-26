const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createProfileService, validatePatch } = require('../src/modules/auth/profile.service');

const row = {
  full_name: 'Synthetic Patient', phone: '0912345678', gender: 'Nu', birth_date: '1990-05-17', hamlet_address: 'Thon 1',
  commune_address: 'Xa A', city_address: 'Tinh B', career: 'Nong dan', ethnic: 'Kinh', health_insurance_number: 'HS123',
  health_insurance_validate: '2027-01-31', next_of_kin_name: 'Nguoi nha', next_of_kin_phone: '0987654321',
  first_visit: new Date('2026-01-02T03:04:05Z'), first_visit_date: '2026-01-02',
};
const patient = { account_id: '10', person_id: '20', role_id: '4', patient_id: '20' };
const staff = { account_id: '11', person_id: '21', role_id: '3', patient_id: null };

function fixture() {
  const calls = [];
  const client = { async query(sql, values) { calls.push({ sql, values }); return { rows: [] }; }, release() {} };
  const pool = { async connect() { return client; }, async query(sql, values) { calls.push({ sql, values }); return { rows: [row] }; } };
  return { calls, service: createProfileService(pool) };
}

test('GET profile maps DDL columns to Sheet fields and omits unsupported work_place', async () => {
  const { service } = fixture();
  const data = await service.read(patient);
  assert.deepEqual(data, {
    user_id: '10', full_name: 'Synthetic Patient', phone: '0912345678', role_id: '4',
    role_name: null, role_display_name: null, user_type: 'patient', is_active: '1',
    has_avatar: false, avatar_url: null,
    gender: 'female', year_of_birth: 1990,
    hamlet_address: 'Thon 1', commune_address: 'Xa A', city_address: 'Tinh B', career: 'Nong dan', ethnic: 'Kinh',
    health_insurance_number: 'HS123', health_insurance_validate: '2027-01-31', next_of_kin_name: 'Nguoi nha',
    next_of_kin_phone: '0987654321', first_visit: '2026-01-02T03:04:05.000Z', first_visit_date: '2026-01-02',
    outpatient_start_date: null, outpatient_end_date: null,
    patient_info: {
      year_of_birth: '1990', career: 'Nong dan', ethnic: 'Kinh',
      hamlet_address: 'Thon 1', commune_address: 'Xa A', city_address: 'Tinh B',
      health_insurance_number: 'HS123', health_insurance_validate: '2027-01-31',
      next_of_kin_name: 'Nguoi nha', next_of_kin_phone: '0987654321',
      first_visit: '2026-01-02T03:04:05.000Z',
      first_visit_date: '2026-01-02',
      outpatient_start_date: null, outpatient_end_date: null,
    },
    staff_info: null,
  });
  assert.ok(!('work_place' in data));
  assert.ok(!('first_visit' in await service.read(staff)));
});

test('PUT profile validates Sheet fields and rejects columns the schema lacks', () => {
  for (const [body, code] of [
    [{}, '2001'], [null, '2007'], [{ work_place: 'x' }, '2003'], [{ year_of_birth: 1990 }, '2003'], [{ role_id: '1' }, '2003'],
    [{ career: 'Bac si' }, '2003'], [{ gender: 'x' }, '2003'], [{ full_name: '  ' }, '2003'], [{ full_name: null }, '2002'],
    [{ full_name: 5 }, '2002'], [{ next_of_kin_phone: '123' }, '2004'], [{ health_insurance_validate: '2026-02-30' }, '2006'],
    [{ ethnic: 'x'.repeat(51) }, '2003'], [{ city_address: 'x'.repeat(101) }, '2003'],
  ]) assert.throws(() => validatePatch(body), { status: 400, code });
  assert.deepEqual(validatePatch({ gender: 'male', career: 'Khac', ethnic: null, health_insurance_validate: '2027-01-31' }),
    { gender: 'Nam', career: 'Khac', ethnic: null, health_insurance_validate: '2027-01-31' });
  assert.equal(validatePatch({ gender: 'other' }).gender, null);
});

test('PUT profile writes person and patient columns in one transaction and returns the profile', async () => {
  const { service, calls } = fixture();
  const data = await service.update(patient, { full_name: ' New Name ', city_address: 'Hanoi', career: 'Khac', next_of_kin_phone: '0911111111' });
  assert.equal(data.user_id, '10');
  const sqls = calls.map(({ sql }) => sql);
  assert.equal(sqls[0], 'BEGIN');
  assert.match(sqls[1], /^UPDATE public\.nguoi SET ho_ten = \$1, dia_chi_tinh_tp = \$2 WHERE ma_nguoi = \$3$/);
  assert.deepEqual(calls[1].values, ['New Name', 'Hanoi', '20']);
  assert.match(sqls[2], /^UPDATE public\.benhnhan SET nghe_nghiep = \$1, nguoi_nha_so_dien_thoai = \$2 WHERE ma_benh_nhan = \$3$/);
  assert.deepEqual(calls[2].values, ['Khac', '0911111111', '20']);
  assert.equal(sqls[3], 'COMMIT');
});

test('staff may edit person fields but not patient-only fields (3104)', async () => {
  const { service, calls } = fixture();
  await assert.rejects(service.update(staff, { career: 'Khac' }), { status: 403, code: '3104' });
  assert.equal(calls.length, 0);
  await service.update(staff, { full_name: 'Staff Name' });
  assert.ok(!calls.some(({ sql }) => sql.includes('public.benhnhan SET')));
});

test('profile patch rejects year 0000 health_insurance_validate before SQL', async () => {
  const { service, calls } = fixture();
  await assert.rejects(service.update(patient, { health_insurance_validate: '0000-01-01' }), { status: 400, code: '2006' });
  assert.equal(calls.length, 0);
});
