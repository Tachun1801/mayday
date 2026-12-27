const test = require('node:test');
const assert = require('node:assert/strict');
const { recordScope, findAccessibleRecord, assertPatientManagerRole } = require('../src/modules/clinical/record-access');
const { createClinicalWriteService } = require('../src/modules/clinical/clinical-write.service');
const sheetRepository = require('../src/modules/clinical/sheet-records.repository');

const NURSE = { staff_id: '31', role_name: 'dieu_duong' };
const DOCTOR = { staff_id: '21', role_name: 'bac_si' };
const PATIENT = { patient_id: '41' };
const BRANCH_CLAUSE = 'branch_d.ma_chi_nhanh';

test('recordScope widens reads to the nurse branch but leaves doctor and patient scope unchanged', () => {
  const nurse = recordScope(NURSE, []);
  assert.ok(nurse.includes(BRANCH_CLAUSE), 'nurse read scope must include the branch clause');
  assert.ok(nurse.includes('scope_v.ma_bac_si'), 'nurse still keeps the own-visit clause');
  assert.equal(recordScope(DOCTOR, []).includes(BRANCH_CLAUSE), false);
  assert.equal(recordScope(PATIENT, []).includes(BRANCH_CLAUSE), false);
  assert.equal(recordScope({ ...NURSE, role_name: 'admin' }, []).includes(BRANCH_CLAUSE), false);
});

test('recordScope with forWrite keeps the strict own-visit scope even for nurses', () => {
  assert.equal(recordScope(NURSE, [], 'h', { forWrite: true }).includes(BRANCH_CLAUSE), false);
});

test('findAccessibleRecord, the lookup behind media uploads and lesion writes, never uses the branch scope', async () => {
  const queries = [];
  const db = { async query(sql) { queries.push(sql); return { rows: [] }; } };
  assert.equal(await findAccessibleRecord(db, '5', NURSE, true), null);
  assert.equal(queries.length, 1);
  assert.equal(queries[0].includes(BRANCH_CLAUSE), false);
});

test('sheet repository adds the branch clause to patient search, list and history only for nurses', async () => {
  const seen = [];
  const db = { async query(sql) { seen.push(sql); return { rows: [] }; } };
  const base = { limit: 20, offset: 0, staffId: '31' };
  await sheetRepository.searchPatients(db, { ...base, nurse: true });
  await sheetRepository.searchPatients(db, { ...base, nurse: false });
  await sheetRepository.listRecords(db, { ...base, nurse: true });
  await sheetRepository.listRecords(db, { ...base, nurse: false });
  await sheetRepository.recordsOfPatient(db, '9', '31', true);
  await sheetRepository.recordsOfPatient(db, '9', '31', false);
  assert.deepEqual(seen.map((sql) => sql.includes(BRANCH_CLAUSE)), [true, false, true, false, true, false]);
  assert.ok(seen[0].includes('WHERE (EXISTS'), 'nurse patient scope stays parenthesized so later filters still apply with AND');
});

test('patient administration is open to doctors and nurses only', () => {
  assertPatientManagerRole(DOCTOR);
  assertPatientManagerRole(NURSE);
  for (const principal of [{ staff_id: '1', role_name: 'admin' }, { staff_id: '1' }, PATIENT, null]) {
    assert.throws(() => assertPatientManagerRole(principal), (err) => err.status === 403 && err.code === '3103');
  }
});

test('updatePatient locks by branch for nurses and by own active visit for doctors', async () => {
  const statements = [];
  const client = {
    async query(sql) {
      statements.push(sql);
      if (/FOR NO KEY UPDATE OF p/.test(sql)) return { rows: [{ ma_benh_nhan: '11' }] };
      if (/FOR UPDATE OF h/.test(sql)) return { rows: [{ id: '3' }] };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const service = createClinicalWriteService({ async connect() { return client; } });
  const body = { person: { dia_chi_tinh_tp: 'Ha Noi' } };
  await service.updatePatient(NURSE, '11', body).catch(() => {});
  assert.ok(statements.some((sql) => sql.includes(BRANCH_CLAUSE) && /FOR NO KEY UPDATE OF p/.test(sql)), 'nurse uses the branch lock');
  statements.length = 0;
  await service.updatePatient(DOCTOR, '11', body).catch(() => {});
  assert.equal(statements.some((sql) => sql.includes(BRANCH_CLAUSE)), false, 'doctor keeps the own-visit lock');
});
