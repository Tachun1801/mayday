const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { identifier } = require('./clinical.validation');
const { lockPatientRecord, insertDailyScore } = require('./uas.repository');
const { scoreDate } = require('./uas.service');
const repository = require('./sheet-uas.repository');
const { createScoreInput, weekRange } = require('./sheet-uas.validation');

function createSheetUasService(pool, { today = scoreDate } = {}) {
  const db = () => { if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable'); return pool; };
  const patientOnly = (auth) => { if (!auth?.patient_id) throw new HttpError(403, '3104', 'Patient role required'); return String(auth.patient_id); };
  async function resolveReadScope(auth, patientId) {
    if (auth?.patient_id && String(auth.patient_id) === patientId) return null;
    if (auth?.staff_id) {
      const staffId = String(auth.staff_id);
      if (!await repository.hasAssignedPatientRecord(db(), patientId, staffId)) {
        throw new HttpError(403, '3105', 'Doctor not assigned to this record');
      }
      return staffId;
    }
    throw new HttpError(403, '3106', "Cannot access another user's data");
  }
  return {
    // uas701: eligible = the patient has a chronic (MAN) record that is still open; same rule as the daily-score write path.
    async eligibility(auth) {
      const patientId = patientOnly(auth);
      const record = await repository.findActiveChronicRecord(db(), patientId);
      return record ? { eligible: 'true', medical_record_id: record.id } : { eligible: 'false' };
    },
    // uas702: one score per patient per day (DB UNIQUE ma_benh_nhan + ngay_cham_diem -> 5002). Returns the created row.
    async create(auth, body) {
      const patientId = patientOnly(auth);
      const input = createScoreInput(body, today);
      try {
        return await withTransaction(db(), async (client) => {
          const owner = await repository.findRecordOwner(client, input.recordId);
          if (!owner) throw new HttpError(404, '4001', 'Medical record not found');
          if (owner.patient_id !== patientId) throw new HttpError(403, '3106', "Cannot access another user's data");
          if (owner.kind !== 'MAN') throw new HttpError(409, '5001', 'Patient is not eligible for UAS7 scoring');
          const record = await lockPatientRecord(client, input.recordId, patientId);
          if (!record) throw new HttpError(404, '4001', 'Medical record not found');
          if (!['draft', 'in_progress'].includes(record.status)) throw new HttpError(409, '5001', 'Patient is not eligible for UAS7 scoring');
          const created = await insertDailyScore(client, input.recordId, patientId,
            { ngay_cham_diem: input.day, diem_san_phu_hss: input.hss7, diem_ngua_iss: input.iss7 }, null, null);
          return repository.findScore(client, created.id);
        });
      } catch (error) {
        if (error.code === '23505') throw new HttpError(409, '5002', 'UAS7 score for this date already submitted');
        if (['23503', '23514', '23502'].includes(error.code)) throw new HttpError(400, '2003', 'Invalid parameter value');
        throw error;
      }
    },
    // uas704: assigned doctor for their assigned chronic records, or the patient for their own data (3105/3106 otherwise).
    async historyOf(auth, rawPatientId) {
      const patientId = identifier(rawPatientId);
      const staffId = await resolveReadScope(auth, patientId);
      return repository.listScores(db(), patientId, staffId);
    },
    // Sheet `GET /api/uas7-scores/week/:patientId`: 7-day UAS7 sum and severity label.
    async weekOf(auth, rawPatientId, query) {
      const patientId = identifier(rawPatientId);
      const staffId = await resolveReadScope(auth, patientId);
      const { startDate, endDate } = weekRange(query, today);
      const rows = await repository.listScoresInRange(db(), patientId, startDate, endDate, staffId);
      const weekScore = rows.reduce((sum, row) => sum + Number(row.diem_uas_ngay ?? 0), 0);
      return { patientId, weekScore, completedDays: rows.length };
    },
  };
}

module.exports = { createSheetUasService };
