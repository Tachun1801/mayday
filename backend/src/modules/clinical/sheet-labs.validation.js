const { HttpError } = require('../../shared/errors');
const { isBigintId } = require('../../shared/ids');

const CODE_RE = /^[A-Z0-9_]+$/;
const PRIORITIES = new Set(['THUONG', 'KHAN']);
const SCOPES = new Set(['CAP', 'MAN', 'CA_HAI', 'TUY_CHINH']);
const fail = (status, code, message) => new HttpError(status, code, message);

function plainObject(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail(400, '2007', 'Request body invalid');
  if (Object.keys(body).some((key) => !allowed.includes(key))) throw fail(400, '2003', 'Invalid parameter value');
}

function idValue(raw, missingCode = '2001') {
  if (raw === undefined || raw === null || raw === '') throw fail(400, missingCode, 'Missing required identifier');
  const text = String(raw);
  if (!isBigintId(text)) throw fail(400, '2003', 'Invalid identifier');
  return text;
}

function labCode(raw) {
  if (raw === undefined || raw === null || raw === '') throw fail(400, '8102', 'Missing lab test code');
  if (typeof raw !== 'string') throw fail(400, '2002', 'Invalid lab test code type');
  const code = raw.trim().toUpperCase();
  if (!code || code.length > 30 || !CODE_RE.test(code)) throw fail(400, '2003', 'Invalid lab test code');
  return code;
}

function optionalText(raw, maxLen = 1000) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string' || raw.includes('\0') || raw.length > maxLen) throw fail(400, '2003', 'Invalid text parameter');
  const trimmed = raw.trim();
  return trimmed.length ? trimmed : null;
}

function createLabRequestInput(body) {
  plainObject(body, ['medical_record_id', 'visit_id', 'items', 'priority', 'reason', 'note']);
  const recordId = idValue(body.medical_record_id, '2001');
  const visitId = body.visit_id !== undefined && body.visit_id !== null ? idValue(body.visit_id, '2001') : null;
  if (!Array.isArray(body.items) || body.items.length === 0) throw fail(400, '8101', 'Lab request items are required');
  if (body.items.length > 50) throw fail(400, '2003', 'Too many lab request items');

  const codes = [];
  const seen = new Set();
  for (const item of body.items) {
    let rawCode;
    if (typeof item === 'string') {
      rawCode = item;
    } else if (item && typeof item === 'object' && !Array.isArray(item)) {
      plainObject(item, ['code', 'ma_can_lam_sang']);
      rawCode = item.code !== undefined ? item.code : item.ma_can_lam_sang;
    } else {
      throw fail(400, '2002', 'Invalid lab item');
    }
    const code = labCode(rawCode);
    if (!seen.has(code)) {
      seen.add(code);
      codes.push(code);
    }
  }

  const priority = body.priority === undefined || body.priority === null ? 'THUONG' : String(body.priority).trim().toUpperCase();
  if (!PRIORITIES.has(priority)) throw fail(400, '2003', 'Invalid priority');

  return {
    recordId,
    visitId,
    codes,
    priority,
    reason: optionalText(body.reason, 1000),
    note: optionalText(body.note, 2000),
  };
}

function catalogScope(raw) {
  if (raw === undefined || raw === '') return null;
  const scope = String(raw).trim().toUpperCase();
  if (!SCOPES.has(scope)) throw fail(400, '2003', 'Invalid scope filter');
  return scope;
}

function cancelLabInput(body) {
  if (body === undefined || body === null) return { reason: null };
  plainObject(body, ['reason']);
  return { reason: optionalText(body.reason, 1000) };
}

function linkResultInput(body) {
  plainObject(body, ['result_id', 'items']);
  const resultId = idValue(body.result_id, '2001');
  let codes = null;
  if (body.items !== undefined && body.items !== null) {
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) throw fail(400, '2003', 'Invalid items array');
    codes = [...new Set(body.items.map(labCode))];
  }
  return { resultId, codes };
}

module.exports = { idValue, labCode, createLabRequestInput, catalogScope, cancelLabInput, linkResultInput };
