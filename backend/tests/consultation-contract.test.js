const { test } = require('node:test');
const assert = require('node:assert/strict');
const { assertConsultationPorts } = require('../src/modules/clinical/consultation.contract');
const {
  toAcceptedConsultationDto,
  toCreatedConsultationDto,
  toDomainRecord,
  toQueuePageDto,
} = require('../src/modules/clinical/consultation.mapper');
const { createConsultationService } = require('../src/modules/clinical/consultation.service');
const { createConsultationUow } = require('../src/modules/clinical/consultation.uow');
const { createRecordWorkflowService } = require('../src/modules/clinical/record-workflow.service');

test('consultation contract and mapper work with pure in-memory ports without loading pg or env', async () => {
  assert.throws(() => assertConsultationPorts({}), /reads\.listQueue/);
  assert.throws(() => assertConsultationPorts({ reads: { listQueue: async () => ({}) } }), /uow\.run/);

  const mapped = toDomainRecord({
    ma_ho_so: 9007199254740993n,
    ma_benh_nhan: 11n,
    loai_benh_an: 'CAP',
    trang_thai: 'draft',
    thoi_diem_kham_lan_dau: new Date('2026-11-28T10:00:00.000Z'),
    has_visit: false,
  });
  assert.deepEqual(mapped, {
    id: '9007199254740993',
    patientId: '11',
    kind: 'CAP',
    status: 'draft',
    firstExamAt: '2026-11-28T10:00:00.000Z',
    hasVisit: false,
  });
  assert.deepEqual(toCreatedConsultationDto(mapped), { record_id: '9007199254740993', status: 'draft' });
  assert.deepEqual(
    toAcceptedConsultationDto({ patientId: 11n, recordId: 9007199254740993n, visitId: 55n, status: 'draft' }),
    { patient_id: '11', record_id: '9007199254740993', visit_id: '55', status: 'draft' },
  );
  assert.deepEqual(
    toQueuePageDto({
      items: [{ ma_ho_so: '21', ma_benh_nhan: '11', ho_ten: 'Synthetic Patient', loai_benh_an: 'MAN', trang_thai: 'draft' }],
      total: 1,
      page: 1,
      limit: 20,
    }),
    {
      items: [{ record_id: '21', patient_id: '11', full_name: 'Synthetic Patient', loai_benh_an: 'MAN', status: 'draft' }],
      total: 1,
      page: 1,
      limit: 20,
    },
  );

  // Pure port double for record-workflow service
  const workflow = createRecordWorkflowService({
    uow: {
      async run(work) {
        return work({
          lockAssigned: async (recordId, staffId) => ({ id: recordId, status: 'draft', staffId }),
          updateAssignedStatus: async (recordId, _staffId, _prev, target) => ({ id: recordId, status: target }),
        });
      },
    },
  });
  assert.deepEqual(await workflow({ staff_id: '7', role_name: 'bac_si' }, '21', { status: 'in_progress' }), { id: '21', status: 'in_progress' });
});

test('consultation UoW commits before resolving and rolls back + releases on work or COMMIT failure', async () => {
  const calls = [];
  const makePool = (failCommit = false) => ({
    async connect() {
      return {
        async query(sql) {
          calls.push(sql);
          if (sql === 'COMMIT' && failCommit) {
            throw Object.assign(new Error('synthetic commit failure'), { code: '40001' });
          }
          return { rows: [] };
        },
        release() {
          calls.push('RELEASE');
        },
      };
    },
  });

  const uowOk = createConsultationUow(makePool(false), {
    createRepositories: () => ({
      records: {
        createDraft: async ({ patientId, kind }) => ({ id: '301', patientId, kind, status: 'draft', firstExamAt: null }),
      },
      histories: { patchPersonal: async () => {} },
    }),
  });
  const service = createConsultationService({
    reads: { listQueue: async () => ({ items: [], total: 0, page: 1, limit: 20 }) },
    uow: uowOk,
  });
  const created = await service.create({ patient_id: '11' }, { record: { loai_benh_an: 'CAP' } });
  assert.deepEqual(created, { record_id: '301', status: 'draft' });
  assert.deepEqual(calls, ['BEGIN', 'COMMIT', 'RELEASE']);

  calls.length = 0;
  const uowFail = createConsultationUow(makePool(true), {
    createRepositories: () => ({
      records: {
        createDraft: async ({ patientId, kind }) => ({ id: '302', patientId, kind, status: 'draft', firstExamAt: null }),
      },
      histories: { patchPersonal: async () => {} },
    }),
  });
  const serviceFail = createConsultationService({
    reads: { listQueue: async () => ({ items: [], total: 0, page: 1, limit: 20 }) },
    uow: uowFail,
  });
  await assert.rejects(
    serviceFail.create({ patient_id: '11' }, { record: { loai_benh_an: 'CAP' } }),
    (error) => error.status === 409 && error.code === '2003',
  );
  assert.deepEqual(calls, ['BEGIN', 'COMMIT', 'ROLLBACK', 'RELEASE']);
});
