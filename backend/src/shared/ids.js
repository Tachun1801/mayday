// Positive PostgreSQL BIGINT as a decimal string (account, session, role and other identifiers).
function isBigintId(value) {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

module.exports = { isBigintId };
