const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { createProfileRepository, PATIENT_COLUMNS } = require('./profile.repository');

const CAREERS = ['Cong nhan', 'Nong dan', 'Hoc sinh - Sinh vien', 'Can bo cong chuc', 'Khac'];
const GENDERS = { Nam: 'Nam', Nu: 'Nu', male: 'Nam', female: 'Nu', other: null };
const ALLOWED = ['full_name', 'gender', 'career', 'ethnic', 'hamlet_address', 'commune_address', 'city_address',
  'health_insurance_number', 'health_insurance_validate', 'next_of_kin_name', 'next_of_kin_phone'];
// In the Sheet but without a column (see doc/slide-gaps.md): a client sending them gets an explicit error, never a silent drop.
const UNSUPPORTED = ['work_place', 'year_of_birth'];
const LIMITS = { ethnic: 50, hamlet_address: 255, commune_address: 100, city_address: 100, health_insurance_number: 30, next_of_kin_name: 1000 };
const bad = (message = 'Invalid parameter value', code = '2003') => new HttpError(400, code, message);

function validatePatch(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad('Request body invalid', '2007');
  const keys = Object.keys(input);
  if (keys.some((key) => UNSUPPORTED.includes(key))) throw bad('Field is not supported by the database schema');
  if (keys.some((key) => !ALLOWED.includes(key))) throw bad();
  if (!keys.length) throw bad('Missing required parameter', '2001');
  const changes = {};
  for (const key of keys) {
    const value = input[key];
    if (value === null && key !== 'full_name') { changes[key] = null; continue; }
    if (typeof value !== 'string') throw bad('Invalid parameter type', '2002');
    const text = value.trim();
    if (!text || value.includes('\0')) throw bad();
    if (key === 'full_name') { if ([...text].length > 150) throw bad(); changes[key] = text; }
    else if (key === 'gender') { if (!Object.hasOwn(GENDERS, text)) throw bad(); changes[key] = GENDERS[text]; }
    else if (key === 'career') { if (!CAREERS.includes(text)) throw bad(); changes[key] = text; }
    else if (key === 'next_of_kin_phone') { if (!/^\d{10}$/.test(text)) throw bad('Invalid phone number format', '2004'); changes[key] = text; }
    else if (key === 'health_insurance_validate') {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(text) && !text.startsWith('0000') ? new Date(`${text}T00:00:00Z`) : null;
      if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) throw bad('Invalid date format', '2006');
      changes[key] = text;
    } else { if ([...text].length > LIMITS[key]) throw bad(); changes[key] = text; }
  }
  return changes;
}

const genderOut = (value) => (value === 'Nam' ? 'male' : value === 'Nu' ? 'female' : null);
function present(principal, row) {
  const out = {
    user_id: principal.account_id, full_name: row.full_name, phone: row.phone, role_id: principal.role_id, gender: genderOut(row.gender),
    year_of_birth: row.birth_date ? Number(row.birth_date.slice(0, 4)) : null,
    hamlet_address: row.hamlet_address, commune_address: row.commune_address, city_address: row.city_address,
  };
  if (principal.patient_id) {
    Object.assign(out, {
      career: row.career, ethnic: row.ethnic, health_insurance_number: row.health_insurance_number,
      health_insurance_validate: row.health_insurance_validate, next_of_kin_name: row.next_of_kin_name,
      next_of_kin_phone: row.next_of_kin_phone,
      first_visit: row.first_visit instanceof Date ? row.first_visit.toISOString() : row.first_visit ?? null,
    });
  }
  return out;
}

function createProfileService(pool) {
  const repository = createProfileRepository(pool);
  async function read(principal) {
    const row = await repository.read(principal.person_id);
    if (!row) throw new HttpError(401, '3001', 'Token is invalid');
    return present(principal, row);
  }
  return {
    read,
    async update(principal, input) {
      const changes = validatePatch(input);
      if (!principal.patient_id && Object.keys(changes).some((key) => Object.hasOwn(PATIENT_COLUMNS, key))) {
        throw new HttpError(403, '3104', 'Patient role required');
      }
      await withTransaction(pool, (client) => repository.write(client, principal.person_id, changes));
      return read(principal);
    },
  };
}

module.exports = { createProfileService, validatePatch, present };
