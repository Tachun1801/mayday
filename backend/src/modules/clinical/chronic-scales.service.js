const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { identifier } = require('./clinical.validation');
const { invalid } = require('./clinical-write.validation');
const { lockVisit } = require('./clinical-write.repository');
const { lockAssignedRecord } = require('./record-workflow.repository');
const { assertTreatingDoctorRole } = require('./record-access');
const { lockPatientRecord } = require('./uas.repository');
const { scoreDate } = require('./uas.service');
const { serialize } = require('./clinical.service');
const {
  validatePromsInput,
  validateDailyAasInput,
  validateProvocationInput,
  validateRedFlagScreeningInput,
  validateUasAssessmentInput,
  invalidOtherCause,
} = require('./chronic-scales.validation');
const repository = require('./chronic-scales.repository');

function createChronicScalesService(pool, { today = scoreDate } = {}) {
  function requirePool() {
    if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
  }

  async function inTx(operation) {
    requirePool();
    try {
      return serialize(await withTransaction(pool, operation));
    } catch (error) {
      if (error.code === '23505') throw new HttpError(409, '2003', 'Conflicting clinical record');
      if (['23503', '23514', '23502', '22001', '22003', '22007', '22008', '22P02'].includes(error.code)) {
        throw invalid();
      }
      throw error;
    }
  }

  async function lockAssignedManVisit(client, principal, recordId, visitId) {
    if (!principal?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
    const staffId = identifier(String(principal.staff_id));
    const recId = identifier(recordId);
    const visId = identifier(visitId);
    const record = await lockAssignedRecord(client, recId, staffId);
    if (!record) throw new HttpError(404, '4001', 'Medical record not found');
    if (!['draft', 'in_progress'].includes(record.status)) {
      throw new HttpError(409, record.status === 'completed' ? '4003' : '4009', 'Medical record is not writable');
    }
    if (record.loai_benh_an !== 'MAN') throw invalid();
    await lockVisit(client, recId, visId, staffId);
    return { recordId: recId, visitId: visId };
  }

  return {
    async listProvocationTypes(paging) {
      requirePool();
      return serialize(await repository.listProvocationTypes(pool, paging));
    },

    async addProms(principal, recordId, visitId, body) {
      if (!principal?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
      assertTreatingDoctorRole(principal);
      identifier(String(principal.staff_id));
      identifier(recordId);
      identifier(visitId);
      const input = validatePromsInput(body);
      return inTx(async (client) => {
        const scope = await lockAssignedManVisit(client, principal, recordId, visitId);
        const created = await repository.insertProms(client, scope.visitId, input);
        return { prom_id: created.prom_id, record_id: scope.recordId, visit_id: scope.visitId };
      });
    },

    async addUasAssessment(principal, recordId, visitId, body) {
      if (!principal?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
      assertTreatingDoctorRole(principal);
      const assessorId = identifier(String(principal.person_id || principal.staff_id));
      identifier(recordId);
      identifier(visitId);
      const input = validateUasAssessmentInput(body);
      return inTx(async (client) => {
        const scope = await lockAssignedManVisit(client, principal, recordId, visitId);
        const created = await repository.insertUasAssessment(client, scope.visitId, assessorId, input);
        return { assessment_id: created.assessment_id, record_id: scope.recordId, visit_id: scope.visitId };
      });
    },

    async recordDailyAas(principal, body) {
      if (!principal?.patient_id) throw new HttpError(403, '3101', 'Permission denied');
      const patientId = identifier(String(principal.patient_id));
      const input = validateDailyAasInput(body, today());
      return inTx(async (client) => {
        const record = await lockPatientRecord(client, input.ma_ho_so_man, patientId);
        if (!record) throw new HttpError(404, '4001', 'Medical record not found');
        if (!['draft', 'in_progress'].includes(record.status)) {
          throw new HttpError(409, record.status === 'completed' ? '4003' : '4009', 'Medical record is not writable');
        }
        return repository.insertDailyAas(client, input.ma_ho_so_man, patientId, input);
      });
    },

    async addProvocationTest(principal, recordId, visitId, body) {
      if (!principal?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
      assertTreatingDoctorRole(principal);
      identifier(String(principal.staff_id));
      identifier(recordId);
      identifier(visitId);
      const input = validateProvocationInput(body);
      return inTx(async (client) => {
        const scope = await lockAssignedManVisit(client, principal, recordId, visitId);
        const uniqueTypeIds = [...new Set(input.items.map((item) => item.loai_nghiem_phap))];
        const typeRows = await repository.findProvocationTypesByIds(client, uniqueTypeIds);
        const typeMap = new Map(typeRows.map((row) => [String(row.id), Boolean(row.la_can_nguyen_khac)]));
        const enrichedItems = input.items.map((item) => {
          if (!typeMap.has(item.loai_nghiem_phap)) throw invalidOtherCause();
          const isOther = typeMap.get(item.loai_nghiem_phap);
          if (isOther && item.can_nguyen_khac_ten === null) throw invalidOtherCause();
          if (!isOther && item.can_nguyen_khac_ten !== null) throw invalidOtherCause();
          return { ...item, la_can_nguyen_khac: isOther };
        });
        const created = await repository.insertProvocationSession(client, scope.visitId, {
          ...input,
          items: enrichedItems,
        });
        return { provocation_id: created.provocation_id, record_id: scope.recordId, visit_id: scope.visitId };
      });
    },

    async createRedFlagScreening(principal, body) {
      if (!principal?.patient_id) throw new HttpError(403, '3101', 'Permission denied');
      const patientId = identifier(String(principal.patient_id));
      const input = validateRedFlagScreeningInput(body);
      return inTx(async (client) => {
        const created = await repository.insertRedFlagScreening(client, patientId, input);
        if (created) return created;
        if (input.ma_phien_ung_dung !== null) {
          const existing = await repository.findRedFlagScreeningBySession(client, patientId, input.ma_phien_ung_dung);
          if (existing) return existing;
        }
        throw new HttpError(409, '2003', 'Conflicting clinical record');
      });
    },

    async listOwnRedFlagScreenings(principal, paging) {
      if (!principal?.patient_id) throw new HttpError(403, '3101', 'Permission denied');
      const patientId = identifier(String(principal.patient_id));
      requirePool();
      return serialize(await repository.listPatientRedFlagScreenings(pool, patientId, paging));
    },
  };
}

module.exports = { createChronicScalesService };
