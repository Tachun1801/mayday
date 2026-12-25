const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { lockVisit, insertPrescription } = require('./clinical-write.repository');
const { scoreDate } = require('./uas.service');
const repository = require('./sheet-prescriptions.repository');
const { createPrescriptionInput } = require('./sheet-prescriptions.validation');
const { publishPatientNotificationSafely } = require('../notifications/notifications.publisher');
const { assertTreatingDoctorRole } = require('./record-access');

function createSheetPrescriptionService(pool, { today = scoreDate } = {}) {
  const db = () => { if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable'); return pool; };
  return {
    // rx01: header (donthuoc) + items (chitietdonthuoc) in one transaction. The prescription is attached to the doctor's latest visit on the record.
    async create(auth, body) {
      if (!auth?.staff_id) throw new HttpError(403, '3103', 'Doctor role required');
      assertTreatingDoctorRole(auth);
      const staffId = String(auth.staff_id);
      const input = createPrescriptionInput(body);
      if (!await repository.findRecord(db(), input.recordId)) throw new HttpError(404, '4001', 'Medical record not found');
      try {
        return await withTransaction(db(), async (client) => {
          const record = await repository.lockRecord(client, input.recordId);
          if (!record) throw new HttpError(404, '4001', 'Medical record not found');
          const visit = await repository.latestVisitOf(client, input.recordId, staffId);
          if (!visit) throw new HttpError(403, '3105', 'Doctor not assigned to this record');
          if (!['draft', 'in_progress'].includes(record.status)) throw new HttpError(409, record.status === 'completed' ? '4003' : '4009', 'Medical record is not writable');
          await lockVisit(client, input.recordId, visit.id, staffId);
          const id = await insertPrescription(client, input.recordId, visit.id,
            { ngay_ke_don: today(), ghi_chu_dieu_tri: input.note, items: input.items, stop_instructions: [] });
          await publishPatientNotificationSafely(client, {
            patientId: record.patient_id,
            type: 'DON_THUOC',
            title: 'Bạn có đơn thuốc mới',
            content: input.note || null,
            data: { medical_record_id: input.recordId, prescription_id: String(id) },
          });
          return repository.readPrescription(client, id);
        });
      } catch (error) {
        if (['40001', '40P01'].includes(error.code)) throw new HttpError(409, '2003', 'Conflicting clinical data');
        if (['23503', '23514', '23502', '22001'].includes(error.code)) throw new HttpError(400, '2003', 'Invalid parameter value');
        throw error;
      }
    },
  };
}

module.exports = { createSheetPrescriptionService };
