const { HttpError } = require('../../shared/errors');
const { identifier } = require('./clinical.validation');
const { date } = require('./clinical-write.validation');

const fail = (code, message, status = 400) => new HttpError(status, code, message);
const FIELDS = ['medical_record_id', 'score_date', 'iss7', 'hss7', 'note'];

// ISS7/HSS7 arrive as strings "0".."3" (integers are tolerated); anything else is out of range.
function score(value, code, label) {
  const text = typeof value === 'number' ? String(value) : value;
  if (typeof text !== 'string' || !/^[0-3]$/.test(text)) throw fail(code, `${label} must be an integer from 0 to 3`);
  return Number(text);
}
const missing = (value) => value === undefined || value === null || value === '';

// uas702 body. Check order: shape, required fields (5005 for score_date), unsupported note, value ranges (5003 iss7, 5004 hss7), date.
function createScoreInput(body, today) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail('2007', 'Request body invalid');
  if (Object.keys(body).some((key) => !FIELDS.includes(key))) throw fail('2003', 'Invalid parameter value');
  if (missing(body.medical_record_id) || missing(body.iss7) || missing(body.hss7)) throw fail('2001', 'Missing required parameter');
  if (missing(body.score_date)) throw fail('5005', 'Score date is required');
  // nhatkyuashangngay has no note column (see doc/slide-gaps.md): refuse instead of silently dropping.
  if (Object.hasOwn(body, 'note')) throw fail('2003', 'note is not supported by the database schema');
  const iss7 = score(body.iss7, '5003', 'iss7'), hss7 = score(body.hss7, '5004', 'hss7');
  const day = date(body.score_date);
  // The daily diary only accepts today's score (same rule as the existing POST /uas/daily).
  if (day !== today()) throw fail('2003', 'Score date must be today');
  return { recordId: identifier(body.medical_record_id), day, iss7, hss7 };
}

module.exports = { createScoreInput };
