const { HttpError } = require('../../shared/errors');
const { identifier } = require('./clinical.validation');

const fail = (code, message) => new HttpError(400, code, message);
const missing = (value) => value === undefined || value === null || (typeof value === 'string' && !value.trim());
const BODY_FIELDS = ['medical_record_id', 'note', 'items'];
const ITEM_FIELDS = ['medicine_name', 'dosage', 'duration'];
// Sheet fields with no column in chitietdonthuoc (see doc/slide-gaps.md): refused, not dropped.
const UNSUPPORTED_ITEM_FIELDS = ['frequency', 'instruction'];

function requiredText(value, max, label) {
  if (missing(value)) throw fail('2001', 'Missing required parameter');
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) throw fail('2003', `${label} is invalid`);
  return value.trim();
}

// rx01 body. Empty or missing items -> 8001, missing medicine_name -> 8002 (detailed code table); other missing fields -> 2001. dosage and duration are required because the DB columns are NOT NULL.
function createPrescriptionInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail('2007', 'Request body invalid');
  if (Object.keys(body).some((key) => !BODY_FIELDS.includes(key))) throw fail('2003', 'Invalid parameter value');
  if (missing(body.medical_record_id)) throw fail('2001', 'Missing required parameter');
  if (!Array.isArray(body.items) || body.items.length < 1) throw fail('8001', 'Medicines list cannot be empty');
  if (body.items.length > 50) throw fail('2003', 'Too many items');
  if (body.note != null && (typeof body.note !== 'string' || body.note.length > 8000 || body.note.includes('\0'))) throw fail('2003', 'note is invalid');
  const items = body.items.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw fail('2003', 'Invalid parameter value');
    for (const field of UNSUPPORTED_ITEM_FIELDS) if (Object.hasOwn(item, field)) throw fail('2003', `${field} is not supported by the database schema`);
    if (Object.keys(item).some((key) => !ITEM_FIELDS.includes(key))) throw fail('2003', 'Invalid parameter value');
    if (missing(item.medicine_name)) throw fail('8002', 'Medicine name is required');
    return { ma_thuoc: null, ten_thuoc_bo_sung: requiredText(item.medicine_name, 255, 'medicine_name'),
      lieu_dung: requiredText(item.dosage, 100, 'dosage'), thoi_gian_dung: requiredText(item.duration, 100, 'duration') };
  });
  return { recordId: identifier(body.medical_record_id), note: typeof body.note === 'string' && body.note.trim() ? body.note.trim() : null, items };
}

module.exports = { createPrescriptionInput };
