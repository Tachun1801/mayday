const { HttpError } = require('../../shared/errors');

function createTelegramOtpSender(config, { fetchImpl = globalThis.fetch, timeoutMs = 10000 } = {}) {
  if (!config) return null;
  const endpoint = `https://api.telegram.org/bot${config.botToken}/sendMessage`;

  return {
    channel: 'TELEGRAM',
    async sendOtp({ to, code }) {
      const phone = String(to || '').trim();
      if (!phone) {
        throw new HttpError(503, '9903', 'Unable to deliver verification code');
      }
      const mappedChatId = config.phoneChatMap && Object.hasOwn(config.phoneChatMap, phone)
        ? config.phoneChatMap[phone]
        : null;
      const targetChatId = mappedChatId || (config.allowSharedChatFallback ? config.chatId : null);
      if (!targetChatId) {
        throw new HttpError(503, '9903', 'Unable to deliver verification code');
      }

      const payload = JSON.stringify({
        chat_id: targetChatId,
        text: `DrMayDay OTP cho SĐT ${to}: ${code}\nMã có hiệu lực trong 5 phút (tối đa 5 lần nhập sai).`,
      });

      let response;
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        throw new HttpError(503, '9903', 'Unable to deliver verification code');
      }
      if (!response?.ok) {
        throw new HttpError(503, '9903', 'Unable to deliver verification code');
      }
      try {
        const body = await response.json();
        if (body && body.ok === false) throw new Error('Telegram API rejected message');
      } catch {
        throw new HttpError(503, '9903', 'Unable to deliver verification code');
      }
    },
  };
}

module.exports = { createTelegramOtpSender };
