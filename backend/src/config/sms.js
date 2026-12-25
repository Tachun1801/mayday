const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { parseEnv } = require('node:util');

function parseTelegramPhoneChatMap(raw) {
  if (!raw) return {};
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Invalid TELEGRAM_PHONE_CHAT_MAP configuration');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid TELEGRAM_PHONE_CHAT_MAP configuration');
  }
  const map = {};
  for (const [rawPhone, rawChatId] of Object.entries(parsed)) {
    const phone = String(rawPhone).trim();
    const chatId = String(rawChatId ?? '').trim();
    if (!/^\d{10}$/.test(phone) || !/^-?\d{1,20}$/.test(chatId)) {
      throw new Error('Invalid TELEGRAM_PHONE_CHAT_MAP configuration');
    }
    map[phone] = chatId;
  }
  return map;
}

function readSmsConfig(env = process.env, filePath = resolve(__dirname, '../../.env')) {
  let local = {};
  try {
    const content = readFileSync(filePath, 'utf8').split(/\r?\n/)
      .filter((line) => !line.trim().startsWith('#')).join('\n').trim();
    if (content && !/^postgres(?:ql)?:\/\//.test(content)) local = parseEnv(content);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      // eslint-disable-next-line preserve-caught-error
      throw new Error('Cannot read OTP delivery provider configuration');
    }
  }
  const values = { ...local, ...env };

  const botToken = (values.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (values.TELEGRAM_CHAT_ID || '').trim();
  const rawPhoneChatMap = (values.TELEGRAM_PHONE_CHAT_MAP || '').trim();
  const phoneChatMap = parseTelegramPhoneChatMap(rawPhoneChatMap);
  const hasPhoneMap = Object.keys(phoneChatMap).length > 0;
  const hasAnyTarget = Boolean(chatId) || hasPhoneMap;
  if ((botToken && !hasAnyTarget) || (!botToken && (hasAnyTarget || Boolean(rawPhoneChatMap)))) {
    throw new Error('Incomplete Telegram OTP configuration: set TELEGRAM_BOT_TOKEN with TELEGRAM_CHAT_ID or TELEGRAM_PHONE_CHAT_MAP');
  }
  if (!botToken) return null;
  if (!/^\d{5,20}:[A-Za-z0-9_-]{20,100}$/.test(botToken) || (chatId && !/^-?\d{1,20}$/.test(chatId))) {
    throw new Error('Invalid Telegram OTP configuration');
  }
  const nodeEnv = (values.NODE_ENV || 'development').trim();
  const allowSharedChatFallback = values.TELEGRAM_ALLOW_SHARED_CHAT_FALLBACK === 'true' && nodeEnv !== 'production';
  return Object.freeze({
    provider: 'telegram',
    botToken,
    chatId: chatId || null,
    phoneChatMap: Object.freeze(phoneChatMap),
    allowSharedChatFallback,
  });
}

module.exports = { readSmsConfig };
