const { HttpError } = require('../../shared/errors');

const invalid = (message = 'Invalid parameter value', code = '2003') => new HttpError(400, code, message);
const RECORD_STATUSES = ['pending', 'in_progress', 'completed', 'cancelled'];

function object(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid('Request body invalid', '2007');
  if (Object.keys(body).some((key) => !allowed.includes(key))) throw invalid();
}
function year(value) {
  if (value === undefined || value === '' || value === '0') return null;
  if (typeof value !== 'string' || !/^\d{4}$/.test(value)) throw invalid();
  const parsed = Number(value);
  if (parsed < 1900 || parsed > 2100) throw invalid();
  return parsed;
}
// docpat01 query: gender, min_year and/or max_year (each bound is applied independently).
function patientSearchFilters(query) {
  const { gender } = query;
  if (gender !== undefined && !['male', 'female', 'other'].includes(gender)) throw invalid();
  const min = year(query.min_year), max = year(query.max_year);
  if (min && max && min > max) throw invalid();
  return { gender, minYear: min, maxYear: max };
}
function listStatus(value) {
  if (value === undefined) return undefined;
  if (!RECORD_STATUSES.includes(value)) throw invalid('Invalid medical record status', '4009');
  return value;
}
function reasonText(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.includes('\0') || value.length > 1000) throw invalid();
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}
// PUT /:id and PATCH /:id/status bodies: `fields` lists the keys the route accepts, `statuses` the target statuses it allows.
function closeInput(body, { fields, statuses }) {
  const { status, instructions, reason } = body ?? {};
  object(body, fields);
  if (status == null) throw invalid('Missing required parameter', '2001');
  if (!statuses.includes(status)) throw invalid('Invalid medical record status', '4009');
  if (instructions != null && (typeof instructions !== 'string' || instructions.length > 8000 || instructions.includes('\0'))) throw invalid();
  if (reason !== undefined && status !== 'cancelled') throw invalid();
  return { status, instructions, reason: reasonText(reason) };
}
function removeInput(body) {
  if (body === undefined || body === null) return { reason: null };
  object(body, ['reason']);
  return { reason: reasonText(body.reason) };
}

module.exports = { invalid, object, patientSearchFilters, listStatus, closeInput, removeInput };
