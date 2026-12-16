const { HttpError } = require('../../shared/errors');
const { isBigintId } = require('../../shared/ids');
const { parseAnswersMap } = require('../forms/forms.validation');

const invalid = (message = 'Invalid parameter value', code = '2003') => new HttpError(400, code, message);
const RECORD_STATUSES = ['pending', 'in_progress', 'completed', 'cancelled'];
const TEMPLATE_CODE_RE = /^[A-Z0-9_]{1,50}$/;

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

function createRecordInput(body) {
  object(body, [
    'patient_id',
    'template_id', 'ma_mau',
    'room_id', 'ma_phong_kham',
    'classification_form_id',
    'answers',
  ]);
  const rawPatient = body.patient_id;
  let patientId = null;
  if (rawPatient !== undefined && rawPatient !== null && rawPatient !== '') {
    const p = String(rawPatient).trim();
    if (!isBigintId(p)) throw invalid();
    patientId = p;
  }

  const rawTemplate = body.template_id ?? body.ma_mau;
  if (rawTemplate === undefined || rawTemplate === null || rawTemplate === '') {
    throw invalid('Missing required parameter', '2001');
  }
  const templateText = String(rawTemplate).trim();
  let templateRef;
  if (isBigintId(templateText)) {
    templateRef = { by: 'id', value: templateText };
  } else {
    const upper = templateText.toUpperCase();
    if (upper === 'CAP' || upper === 'MAN') {
      templateRef = { by: 'builtin', value: upper };
    } else if (TEMPLATE_CODE_RE.test(upper)) {
      templateRef = { by: 'code', value: upper };
    } else {
      throw invalid();
    }
  }

  const rawRoom = body.room_id ?? body.ma_phong_kham;
  let roomId = null;
  if (rawRoom !== undefined && rawRoom !== null && rawRoom !== '') {
    const r = String(rawRoom).trim();
    if (!isBigintId(r)) throw invalid();
    roomId = r;
  }

  const rawClassForm = body.classification_form_id;
  let classificationFormId = null;
  if (rawClassForm !== undefined && rawClassForm !== null && rawClassForm !== '') {
    const cf = String(rawClassForm).trim();
    if (!isBigintId(cf)) throw invalid();
    classificationFormId = cf;
  }

  let answersMap = null;
  if (body.answers !== undefined && body.answers !== null) {
    const isEmptyArray = Array.isArray(body.answers) && body.answers.length === 0;
    const isEmptyObject = typeof body.answers === 'object' && !Array.isArray(body.answers) && Object.keys(body.answers).length === 0;
    if (!isEmptyArray && !isEmptyObject) {
      answersMap = parseAnswersMap(body.answers, { emptyCode: '2001' });
    }
  }

  return { patientId, templateRef, roomId, classificationFormId, answersMap };
}

module.exports = { invalid, object, patientSearchFilters, listStatus, closeInput, removeInput, createRecordInput };
