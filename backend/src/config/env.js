const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { parseEnv } = require('node:util');

function readConfig(env = process.env, filePath = resolve(__dirname, '../../.env')) {
  let local = {};
  try {
    const content = readFileSync(filePath, 'utf8').split(/\r?\n/)
      .filter((line) => !line.trim().startsWith('#')).join('\n').trim();
    // Preserve the existing local URI file without rewriting or logging it.
    local = /^postgres(?:ql)?:\/\//.test(content)
      ? { DATABASE_URL: content }
      : parseEnv(content);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      // Do not retain a parser error that could contain private configuration.
      // eslint-disable-next-line preserve-caught-error
      throw new Error('Cannot read backend environment configuration');
    }
  }
  const values = { ...local, ...env };
  const nodeEnv = values.NODE_ENV || 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test or production');
  }
  const portText = values.PORT || '3000';
  if (!/^\d+$/.test(portText) || Number(portText) < 1 || Number(portText) > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }
  const enabledText = values.DATABASE_ENABLED || 'false';
  if (!['true', 'false'].includes(enabledText)) throw new Error('DATABASE_ENABLED must be true or false');
  const databaseEnabled = enabledText === 'true';
  const writeText = values.DATABASE_WRITE_ENABLED ?? 'false';
  if (!['true', 'false'].includes(writeText)) throw new Error('DATABASE_WRITE_ENABLED must be true or false');
  const databaseWriteEnabled = writeText === 'true';
  const databaseUrl = values.DATABASE_URL || undefined;
  if (databaseEnabled && !databaseUrl) throw new Error('DATABASE_URL is required when DATABASE_ENABLED=true');
  if (databaseUrl) {
    try {
      const url = new URL(databaseUrl);
      if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.pathname.slice(1)) {
        throw new Error();
      }
      // sslmode=disable is an explicit exception approved for the existing server.
      if (databaseEnabled && url.searchParams.has('sslmode') && !['disable', 'require', 'verify-full'].includes(url.searchParams.get('sslmode'))) {
        throw new Error();
      }
    } catch {
      throw new Error('DATABASE_URL must be a PostgreSQL URL; use sslmode=verify-full for TLS or explicitly approved sslmode=disable');
    }
  }
  const corsOrigins = (values.CORS_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean);
  for (const origin of corsOrigins) {
    let valid = false;
    try {
      const url = new URL(origin);
      valid = !origin.includes('*') && ['http:', 'https:'].includes(url.protocol) && url.origin === origin &&
        (nodeEnv !== 'production' || url.protocol === 'https:');
    } catch { /* Invalid origins fail closed without logging configuration. */ }
    if (!valid) throw new Error('CORS_ORIGINS must contain exact HTTP(S) origins without paths; production requires HTTPS');
  }
  const cleanupText = values.SESSION_CLEANUP_INTERVAL_MINUTES || '0';
  if (!/^\d{1,4}$/.test(cleanupText) || Number(cleanupText) > 1440) throw new Error('SESSION_CLEANUP_INTERVAL_MINUTES must be an integer between 0 and 1440 (0 disables the job)');
  const retainText = values.SESSION_CLEANUP_RETAIN_DAYS || '7';
  if (!/^\d{1,3}$/.test(retainText) || Number(retainText) < 1 || Number(retainText) > 365) throw new Error('SESSION_CLEANUP_RETAIN_DAYS must be an integer between 1 and 365');
  const proxyText = values.TRUST_PROXY_HOPS || '0';
  if (!/^[0-8]$/.test(proxyText)) throw new Error('TRUST_PROXY_HOPS must be an integer between 0 and 8');
  const webSessionCookieSecure = (values.WEB_SESSION_COOKIE_SECURE || 'auto').trim().toLowerCase();
  if (!['auto', 'true', 'false'].includes(webSessionCookieSecure) || (nodeEnv === 'production' && webSessionCookieSecure === 'false')) {
    throw new Error('WEB_SESSION_COOKIE_SECURE must be auto, true or false (false is disallowed in production)');
  }
  const graceText = values.REFRESH_REUSE_GRACE_SECONDS == null || values.REFRESH_REUSE_GRACE_SECONDS === '' ? '0' : String(values.REFRESH_REUSE_GRACE_SECONDS).trim();
  if (!/^\d{1,2}$/.test(graceText) || Number(graceText) > 30) {
    throw new Error('REFRESH_REUSE_GRACE_SECONDS must be an integer between 0 and 30');
  }
  return Object.freeze({
    nodeEnv, host: values.HOST || (nodeEnv === 'production' ? '0.0.0.0' : '127.0.0.1'),
    port: Number(portText), databaseEnabled, databaseWriteEnabled, databaseUrl, corsOrigins,
    sessionCleanupIntervalMinutes: Number(cleanupText), sessionCleanupRetainDays: Number(retainText), trustProxyHops: Number(proxyText),
    webSessionCookieSecure, refreshReuseGraceSeconds: Number(graceText),
  });
}

function readAiConfig(env = process.env, filePath = resolve(__dirname, '../../.env')) {
  let local = {};
  try {
    const content = readFileSync(filePath, 'utf8').split(/\r?\n/)
      .filter((line) => !line.trim().startsWith('#')).join('\n').trim();
    if (content && !/^postgres(?:ql)?:\/\//.test(content)) local = parseEnv(content);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      // eslint-disable-next-line preserve-caught-error
      throw new Error('Cannot read AI integration configuration');
    }
  }
  const values = { ...local, ...env };
  const rawUrl = (values.AI_PREDICT_URL || '').trim();
  const timeoutText = (values.AI_PREDICT_TIMEOUT_MS || '5000').trim();
  if (!/^\d+$/.test(timeoutText) || Number(timeoutText) < 500 || Number(timeoutText) > 30000) {
    throw new Error('AI_PREDICT_TIMEOUT_MS must be an integer between 500 and 30000');
  }
  if (!rawUrl) return null;
  const nodeEnv = values.NODE_ENV || 'development';
  let parsed;
  try {
    parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) {
      throw new Error();
    }
  } catch {
    throw new Error('AI_PREDICT_URL must be a valid HTTP(S) URL');
  }
  const loopbackHosts = ['127.0.0.1', 'localhost', '[::1]', '::1'];
  if (parsed.protocol === 'http:' && (nodeEnv === 'production' || !loopbackHosts.includes(parsed.hostname.toLowerCase()))) {
    throw new Error('AI_PREDICT_URL must be HTTPS (or HTTP loopback outside production)');
  }
  return Object.freeze({
    predictUrl: rawUrl,
    timeoutMs: Number(timeoutText),
  });
}

module.exports = { readConfig, readAiConfig };
