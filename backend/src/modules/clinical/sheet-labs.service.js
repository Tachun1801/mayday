const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const repository = require('./sheet-labs.repository');
const { idValue, labCode, createLabRequestInput, catalogScope, cancelLabInput, linkResultInput } = require('./sheet-labs.validation');
const { publishPatientNotificationSafely } = require('../notifications/notifications.publisher');
const { assertTreatingDoctorRole } = require('./record-access');

function mapDbError(error) {
  if (['40001', '40P01'].includes(error.code)) return new HttpError(409, '2003', 'Conflicting laboratory request data');
  if (error.code === 'P0001') {
    const msg = error.message || '';
    if (/đã có kết quả|mục cuối cùng|đã hủy|đã hoàn thành|da hoan thanh/i.test(msg)) return new HttpError(409, '4009', 'Invalid laboratory request state transition');
    return new HttpError(400, '2003', 'Invalid laboratory request parameter');
  }
  if (['23503', '23514', '23502', '22001'].includes(error.code)) return new HttpError(400, '2003', 'Invalid parameter value');
  return error;
}

function createSheetLabService(pool) {
  const db = () => { if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable'); return pool; };

  async function requireAssignedRequest(client, rawId, staffId) {
    const labRequestId = idValue(rawId, '2001');
    const existing = await repository.findLabRequest(client, labRequestId);
    if (!existing) throw new HttpError(404, '8103', 'Lab request not found');
    const record = await repository.lockRecord(client, existing.record_id);
    if (!record) throw new HttpError(404, '4001', 'Medical record not found');
    const mine = await repository.isAssignedDoctor(client, existing.record_id, staffId);
    if (!mine) throw new HttpError(403, '3105', 'Doctor not assigned to this record');
    if (String(existing.doctor_id) !== staffId) {
      throw new HttpError(403, '3105', 'Doctor not assigned to this lab request');
    }
    if (!existing.visit_id || !await repository.doctorVisitFor(client, existing.record_id, staffId, existing.visit_id)) {
      throw new HttpError(403, '3105', 'Doctor not assigned to this lab request');
    }
    if (!['draft', 'in_progress'].includes(record.status)) {
      throw new HttpError(409, record.status === 'completed' ? '4003' : '4009', 'Medical record is not writable');
    }
    return { ...existing, patient_id: record.patient_id ?? null };
  }

  return {
    async listCatalog(query) {
      const scope = catalogScope(query?.scope);
      const items = await repository.listCatalog(db(), scope);
      return { items };
    },

    async create(auth, body) {
      if (!auth?.staff_id) throw new HttpError(403, '3103', 'Doctor role required');
      assertTreatingDoctorRole(auth);
      const staffId = String(auth.staff_id);
      const input = createLabRequestInput(body);
      if (!await repository.findRecord(db(), input.recordId)) throw new HttpError(404, '4001', 'Medical record not found');
      try {
        return await withTransaction(db(), async (client) => {
          const record = await repository.lockRecord(client, input.recordId);
          if (!record) throw new HttpError(404, '4001', 'Medical record not found');
          const visit = await repository.doctorVisitFor(client, input.recordId, staffId, input.visitId);
          if (!visit) {
            if (input.visitId && await repository.isAssignedDoctor(client, input.recordId, staffId)) {
              throw new HttpError(400, '2003', 'Visit does not belong to this assigned doctor on this record');
            }
            throw new HttpError(403, '3105', 'Doctor not assigned to this record');
          }
          if (!['draft', 'in_progress'].includes(record.status)) {
            throw new HttpError(409, record.status === 'completed' ? '4003' : '4009', 'Medical record is not writable');
          }
          if (record.kind === 'TUY_CHINH') {
            throw new HttpError(400, '2003', 'Laboratory requests are only supported for CAP and MAN records');
          }
          const id = await repository.createLabRequest(client, {
            visitId: visit.id,
            staffId,
            codes: input.codes,
            priority: input.priority,
            reason: input.reason,
            note: input.note,
          });
          return repository.readLabRequestDetail(client, id);
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async getResultsForRecord(auth, rawRecordId) {
      const recordId = idValue(rawRecordId, '2001');
      const record = await repository.findRecord(db(), recordId);
      if (!record) throw new HttpError(404, '4001', 'Medical record not found');
      const isOwnPatient = Boolean(auth?.patient_id && String(auth.patient_id) === String(record.patient_id));
      if (!isOwnPatient) {
        if (auth?.staff_id) {
          if (!await repository.isAssignedDoctor(db(), recordId, String(auth.staff_id))) {
            throw new HttpError(403, '3105', 'Doctor not assigned to this record');
          }
        } else {
          throw new HttpError(403, '3106', "Cannot access another user's data");
        }
      }
      const [requests, results] = await Promise.all([
        repository.listLabRequestsByRecord(db(), recordId),
        repository.listLabResultsByRecord(db(), recordId),
      ]);
      return { medical_record_id: recordId, requests, results };
    },

    async cancelRequest(auth, rawId, body) {
      if (!auth?.staff_id) throw new HttpError(403, '3103', 'Doctor role required');
      assertTreatingDoctorRole(auth);
      const staffId = String(auth.staff_id);
      const actorPersonId = String(auth.person_id || auth.staff_id);
      const { reason } = cancelLabInput(body);
      try {
        return await withTransaction(db(), async (client) => {
          const existing = await requireAssignedRequest(client, rawId, staffId);
          const cancelled = await repository.cancelLabRequest(client, { labRequestId: existing.id, actorPersonId, reason });
          if (!cancelled) throw new HttpError(409, '4009', 'Lab request is already cancelled');
          return { lab_request_id: existing.id, status: 'HUY' };
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async cancelItem(auth, rawId, rawCode) {
      if (!auth?.staff_id) throw new HttpError(403, '3103', 'Doctor role required');
      assertTreatingDoctorRole(auth);
      const staffId = String(auth.staff_id);
      const code = labCode(rawCode);
      try {
        return await withTransaction(db(), async (client) => {
          const existing = await requireAssignedRequest(client, rawId, staffId);
          const cancelled = await repository.cancelLabItem(client, { labRequestId: existing.id, code });
          if (!cancelled) throw new HttpError(409, '4009', 'Lab item cannot be cancelled');
          return { lab_request_id: existing.id, code, status: 'HUY' };
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async linkResult(auth, rawId, body) {
      if (!auth?.staff_id) throw new HttpError(403, '3103', 'Doctor role required');
      assertTreatingDoctorRole(auth);
      const staffId = String(auth.staff_id);
      const { resultId, codes } = linkResultInput(body);
      try {
        return await withTransaction(db(), async (client) => {
          const existing = await requireAssignedRequest(client, rawId, staffId);
          const resultRow = await repository.findLabResultForRecord(client, resultId, existing.record_id);
          if (!resultRow) throw new HttpError(400, '2003', 'Lab result does not belong to this medical record');
          if (String(resultRow.visit_id) !== String(existing.visit_id)) {
            throw new HttpError(400, '2003', 'Lab result does not belong to this lab request visit');
          }
          const linked = await repository.linkLabResult(client, { labRequestId: existing.id, resultId, codes });
          if (linked > 0) {
            await publishPatientNotificationSafely(client, {
              patientId: existing.patient_id,
              type: 'KET_QUA_CAN_LAM_SANG',
              title: 'Đã có kết quả cận lâm sàng',
              data: { medical_record_id: existing.record_id, lab_request_id: existing.id, result_id: resultId },
            });
          }
          return { lab_request_id: existing.id, result_id: resultId, linked_items: linked };
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },
  };
}

module.exports = { createSheetLabService };
