const BCRYPT_COST = 12;
// Precomputed cost-12 bcrypt hash for constant-work verification when an account is absent.
const DUMMY_BCRYPT_HASH = '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW';

function isValidNewPassword(value) {
  return typeof value === 'string' &&
    !value.includes('\0') &&
    value.trim().length > 0 &&
    Buffer.byteLength(value) >= 12 &&
    Buffer.byteLength(value) <= 72;
}

module.exports = { BCRYPT_COST, DUMMY_BCRYPT_HASH, isValidNewPassword };
