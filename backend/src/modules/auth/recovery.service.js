const crypto = require('node:crypto');
const { isIP } = require('node:net');
const bcrypt = require('bcryptjs');
const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { BCRYPT_COST } = require('../../shared/password-policy');
const { createRecoveryRepository } = require('./recovery.repository');
const { forgotPasswordInput, verifyOtpInput, resetPasswordInput } = require('./recovery.validation');

const defaultOtpGenerator = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const sha256 = (value) => crypto.createHash('sha256').update(value).digest();

function normalizeIp(rawIp) {
  if (!rawIp || typeof rawIp !== 'string') return null;
  const cleaned = rawIp.startsWith('::ffff:') ? rawIp.slice(7) : rawIp;
  return isIP(cleaned) ? cleaned : null;
}

function mapVerifyStatus(status) {
  if (status === 'OK') return;
  if (status === 'HET_HAN') throw new HttpError(400, '3005', 'Verification code has expired');
  if (status === 'HET_LUOT') throw new HttpError(429, '3004', 'Too many incorrect verification attempts');
  throw new HttpError(400, '3004', 'Verification code is incorrect');
}

function createRecoveryService({ pool, smsSender = null, otpGenerator = defaultOtpGenerator }) {
  const repository = createRecoveryRepository(pool);
  const requireDb = () => { if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable'); };

  async function resolveUsername(db, { username, phone }) {
    if (username) return username;
    const direct = await repository.findActiveByExactUsername(db, phone);
    const byPhone = await repository.findActiveUsernamesByPhone(db, phone);
    const candidates = new Map();
    for (const row of byPhone) {
      if (row && row.username) candidates.set(String(row.account_id || row.username), row.username);
    }
    if (direct && direct.username && direct.phone === phone) {
      candidates.set(String(direct.account_id || direct.username), direct.username);
    }
    const unique = Array.from(candidates.values());
    if (unique.length === 0) return null;
    if (unique.length === 1) return unique[0];
    throw new HttpError(400, '2003', 'Multiple accounts use this phone number; specify username');
  }

  return {
    async forgotPassword(body, { ip } = {}) {
      requireDb();
      const identity = forgotPasswordInput(body);
      if (!smsSender) throw new HttpError(503, '9903', 'OTP delivery service is not configured');

      const otp = otpGenerator();
      const hash = sha256(otp);
      const clientIp = normalizeIp(ip);

      return withTransaction(pool, async (client) => {
        const channel = smsSender.channel || 'SMS';
        const username = await resolveUsername(client, identity);
        if (!username) return { sent: true, channel, expires_in: 300 };
        const created = await repository.createRecoveryCode(client, { username, hash, ip: clientIp });
        if (created.ket_qua === 'KHONG_TIM_THAY') return { sent: true, channel, expires_in: 300 };
        if (created.ket_qua === 'CHO_GUI_LAI') throw new HttpError(429, '3101', 'Please wait before requesting a new verification code');
        if (created.ket_qua === 'QUA_GIOI_HAN') throw new HttpError(429, '3101', 'Too many verification code requests');
        if (created.ket_qua !== 'OK') throw new HttpError(500, '9901', 'Unable to issue verification code');
        if (created.kenh && created.kenh !== 'SMS') throw new HttpError(503, '9903', 'Unsupported recovery delivery channel');

        try {
          await smsSender.sendOtp({ to: created.dia_chi_gui, code: otp });
        } catch (error) {
          if (error instanceof HttpError) throw error;
          throw new HttpError(503, '9903', 'Unable to deliver verification code');
        }
        return { sent: true, channel: smsSender.channel || created.kenh || 'SMS', expires_in: 300 };
      });
    },

    async verifyOtp(body) {
      requireDb();
      const { phone, username, otp } = verifyOtpInput(body);
      const target = await resolveUsername(pool, { phone, username });
      if (!target) mapVerifyStatus('KHONG_HOP_LE');
      const status = await repository.checkRecoveryCode({ username: target, hash: sha256(otp) });
      mapVerifyStatus(status);
      return { valid: true };
    },

    async resetPassword(body) {
      requireDb();
      const { phone, username, otp, newPassword } = resetPasswordInput(body);
      const target = await resolveUsername(pool, { phone, username });
      if (!target) mapVerifyStatus('KHONG_HOP_LE');
      const passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
      const status = await repository.resetPassword({ username: target, hash: sha256(otp), passwordHash });
      mapVerifyStatus(status);
      return { reset: true };
    },
  };
}

module.exports = { createRecoveryService };
