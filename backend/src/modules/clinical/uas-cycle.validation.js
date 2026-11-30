const { identifier } = require('./clinical.validation');
const { object, date, invalid } = require('./clinical-write.validation');

function parseCalendarParts(value) {
  const [year, month, day] = value.split('-').map(Number);
  return { year, month, day };
}

function formatUtcDate(utcDate) {
  const year = String(utcDate.getUTCFullYear()).padStart(4, '0');
  const month = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addCalendarDays(dateString, days) {
  const { year, month, day } = parseCalendarParts(dateString);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return formatUtcDate(next);
}

function calendarDayDiff(startDate, targetDate) {
  const start = parseCalendarParts(startDate);
  const target = parseCalendarParts(targetDate);
  const startMs = Date.UTC(start.year, start.month - 1, start.day);
  const targetMs = Date.UTC(target.year, target.month - 1, target.day);
  return Math.trunc((targetMs - startMs) / 86400000);
}

function cycleDayIndex(startDate, scoreDate) {
  return calendarDayDiff(startDate, scoreDate) + 1;
}

function validateCreateCycleInput(body, todayDate) {
  object(body, ['ngay_bat_dau']);
  const startDate = date(body.ngay_bat_dau);
  if (startDate !== todayDate) throw invalid();
  return {
    ngay_bat_dau: startDate,
    ngay_ket_thuc: addCalendarDays(startDate, 6),
  };
}

const UAS_MEDICATION_STATUSES = Object.freeze([
  'KHONG_DUNG_THUOC',
  'DUNG_THUOC_DEU',
  'DUNG_THUOC_KHONG_DEU',
]);

function validateOptionalCycleId(value) {
  if (value === undefined || value === null) return null;
  return identifier(value);
}

function validateOptionalMedicationStatus(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !UAS_MEDICATION_STATUSES.includes(value)) throw invalid();
  return value;
}

module.exports = {
  UAS_MEDICATION_STATUSES,
  addCalendarDays,
  calendarDayDiff,
  cycleDayIndex,
  validateCreateCycleInput,
  validateOptionalCycleId,
  validateOptionalMedicationStatus,
};
