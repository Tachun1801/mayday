const { lockPatientRecord, insertDailyScore } = require('./uas.repository');
const { lockOwnedCycle, findCycleBoundRecord } = require('./uas-cycle.repository');
const { cycleDayIndex, validateOptionalCycleId, validateOptionalMedicationStatus } = require('./uas-cycle.validation');
const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { identifier } = require('./clinical.validation');
const { object, date, invalid } = require('./clinical-write.validation');
function scoreDate() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
function createDailyUasService(pool, { today = scoreDate } = {}) {
  return async (principal, body) => {
    if (!principal?.patient_id) throw new HttpError(403, '3101', 'Permission denied');
    const patientId = identifier(String(principal.patient_id));
    object(body, ['ma_ho_so_man', 'ngay_cham_diem', 'diem_san_phu_hss', 'diem_ngua_iss', 'ma_chu_ky', 'trang_thai_dung_thuoc']);
    const recordId = identifier(body.ma_ho_so_man);
    const day = date(body.ngay_cham_diem);
    if (day !== today()) throw invalid();
    for (const value of [body.diem_san_phu_hss, body.diem_ngua_iss]) if (!Number.isInteger(value) || value < 0 || value > 3) throw invalid();
    const cycleId = validateOptionalCycleId(body.ma_chu_ky);
    const medicationStatus = validateOptionalMedicationStatus(body.trang_thai_dung_thuoc);
    if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
    try {
      return await withTransaction(pool, async (client) => {
        const record = await lockPatientRecord(client, recordId, patientId);
        if (!record) throw new HttpError(404, '4001', 'Medical record not found');
        if (!['draft', 'in_progress'].includes(record.status)) throw new HttpError(409, record.status === 'completed' ? '4003' : '4009', 'Medical record is not writable');
        if (!cycleId) return insertDailyScore(client, recordId, patientId, body, null, medicationStatus);
        const cycle = await lockOwnedCycle(client, cycleId, patientId);
        if (!cycle) throw new HttpError(404, '4001', 'UAS cycle not found');
        if (cycle.trang_thai_chu_ky !== 'DANG_THEO_DOI') throw new HttpError(409, '2003', 'UAS cycle is not active');
        if (day < cycle.ngay_bat_dau || day > cycle.ngay_ket_thuc) throw new HttpError(409, '2003', 'Score date is outside UAS cycle range');
        const boundRecordId = await findCycleBoundRecord(client, cycleId, patientId);
        if (boundRecordId && boundRecordId !== recordId) {
          throw new HttpError(409, '2003', 'UAS cycle is already linked to another medical record');
        }
        const dayIndex = cycleDayIndex(cycle.ngay_bat_dau, day);
        if (!Number.isInteger(dayIndex) || dayIndex < 1 || dayIndex > 7) throw new HttpError(409, '2003', 'Score date is outside UAS cycle range');
        return insertDailyScore(client, recordId, patientId, body, { cycleId, dayIndex }, medicationStatus);
      });
    } catch (error) {
      if (error.code === '23505') throw new HttpError(409, '5002', 'Daily UAS score already exists');
      if (['23503', '23514', '23502'].includes(error.code)) throw invalid();
      throw error;
    }
  };
}
module.exports = { createDailyUasService, scoreDate };
