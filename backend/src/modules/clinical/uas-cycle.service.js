const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { identifier } = require('./clinical.validation');
const { invalid } = require('./clinical-write.validation');
const { lockPatientRecord } = require('./uas.repository');
const { scoreDate } = require('./uas.service');
const { validateCreateCycleInput } = require('./uas-cycle.validation');
const { lockPatientForCycles, findOverlappingCycles, insertCycle } = require('./uas-cycle.repository');

function createUasCycleService({ pool, today = scoreDate }) {
  return {
    async create(principal, recordId, body) {
      if (!principal?.patient_id) throw new HttpError(403, '3101', 'Permission denied');
      const patientId = identifier(String(principal.patient_id));
      const manRecordId = identifier(recordId);
      const { ngay_bat_dau, ngay_ket_thuc } = validateCreateCycleInput(body, today());
      if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
      try {
        return await withTransaction(pool, async (client) => {
          const patient = await lockPatientForCycles(client, patientId);
          if (!patient) throw new HttpError(404, '4001', 'Medical record not found');
          const record = await lockPatientRecord(client, manRecordId, patientId);
          if (!record) throw new HttpError(404, '4001', 'Medical record not found');
          if (!['draft', 'in_progress'].includes(record.status)) {
            throw new HttpError(409, record.status === 'completed' ? '4003' : '4009', 'Medical record is not writable');
          }
          const overlaps = await findOverlappingCycles(client, patientId, ngay_bat_dau, ngay_ket_thuc);
          if (overlaps.length > 0) {
            throw new HttpError(409, '2003', 'Overlapping UAS7 cycle already exists');
          }
          return insertCycle(client, patientId, ngay_bat_dau, ngay_ket_thuc);
        });
      } catch (error) {
        if (error.code === '23505') throw new HttpError(409, '2003', 'Overlapping UAS7 cycle already exists');
        if (['40001', '40P01'].includes(error.code)) throw new HttpError(409, '2003', 'UAS7 cycle data changed or conflicts');
        if (['23503', '23514', '23502', '22007', '22008'].includes(error.code)) throw invalid();
        throw error;
      }
    },
  };
}

module.exports = { createUasCycleService };
