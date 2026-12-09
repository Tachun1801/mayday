const bcrypt = require('bcryptjs');
const { isBigintId } = require('../../shared/ids');
const { HttpError } = require('../../shared/errors');
const { BCRYPT_COST } = require('../../shared/password-policy');
const { withTransaction } = require('../../database/transaction');
const { validateSignup } = require('./signup.validation');
const { signupRole, insertPatientAccount } = require('./signup.repository');
function createSignupService(pool, roleId, { hashPassword = (password) => bcrypt.hash(password, BCRYPT_COST) } = {}) {
  if (!isBigintId(roleId)) throw new Error('Patient registration requires a configured role identifier');
  return async (body) => {
    const input = validateSignup(body);
    if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
    const hash = await hashPassword(input.password);
    try {
      return await withTransaction(pool, async (client) => {
        if (!await signupRole(client, roleId)) throw new Error('Patient registration role unavailable');
        // Always create a fresh person/subtype. Shared phone numbers never
        // link to existing clinical identities or authenticate another patient.
        const created = await insertPatientAccount(client, roleId, input, hash);
        const createdAt = created.created_at instanceof Date ? created.created_at.toISOString() : created.created_at ?? null;
        // Sheet `1.1 signup` output fields are added next to the existing account_id/patient_id.
        return {
          account_id: created.account_id, patient_id: created.patient_id, user_id: created.account_id,
          full_name: input.full_name, phone: input.phone, gender: input.gender_label,
          role_id: String(roleId), is_active: true, created_at: createdAt,
        };
      });
    } catch (error) {
      if (error.code === '23505') throw new HttpError(409, '3006', 'User phone or email already exists');
      if (['23503', '23514', '23502', '22001'].includes(error.code)) throw new HttpError(400, '2003', 'Invalid registration request');
      throw error;
    }
  };
}
module.exports = { createSignupService };
