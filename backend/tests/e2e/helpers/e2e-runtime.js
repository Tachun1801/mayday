const http = require('node:http');
const crypto = require('node:crypto');
const { createApp } = require('../../../src/app/app');
const { DEFAULT_ACTION_PERMISSIONS } = require('../../../src/config/auth');
const { createStatefulDb, DEFAULT_PASSWORD, todayVn } = require('./stateful-db');

// Valid minimal 1x1 PNG, JPEG, and static WebP buffers for real binary/multipart media E2E
const VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLzQAAAAASUVORK5CYII=',
  'base64',
);

const VALID_JPEG = (() => {
  // Minimal valid JPEG: SOI + SOF0 (1x1) + SOS + EOI
  const sof0 = Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof0, sos, Buffer.from([0xff, 0xd9])]);
})();

const VALID_WEBP = (() => {
  // Minimal VP8L static 1x1 WebP (30 bytes)
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8L', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  buf[20] = 0x2f; // VP8L signature byte
  buf.writeUInt32LE(0, 21); // 1x1 dimensions
  return buf;
})();

function createMemoryStorage() {
  const objects = new Map();
  let failNextUpload = false;
  let failNextDestroy = false;

  return {
    objects,
    setFailNextUpload(v) { failNextUpload = Boolean(v); },
    setFailNextDestroy(v) { failNextDestroy = Boolean(v); },
    newId() {
      return `mayday/${crypto.randomUUID()}`;
    },
    locator(publicId, format) {
      return `cloudinary://e2e-cloud/${publicId}.${format}`;
    },
    owns(locator) {
      return typeof locator === 'string' && locator.startsWith('cloudinary://e2e-cloud/mayday/');
    },
    async upload(buffer, info, publicId) {
      if (failNextUpload) {
        failNextUpload = false;
        throw new Error('Simulated Cloudinary upload failure');
      }
      const loc = this.locator(publicId, info.format);
      objects.set(loc, { buffer: Buffer.from(buffer), contentType: info.mime, format: info.format, bytes: buffer.length });
      return { locator: loc, format: info.format, bytes: buffer.length };
    },
    async download(locator) {
      const item = objects.get(locator);
      if (!item) throw new Error('Object not found in memory storage');
      return { buffer: Buffer.from(item.buffer), contentType: item.contentType, mime: item.contentType };
    },
    async destroy(publicId) {
      if (failNextDestroy) {
        failNextDestroy = false;
        throw new Error('Simulated Cloudinary destroy failure');
      }
      for (const key of [...objects.keys()]) {
        if (key.includes(`/${publicId}.`)) objects.delete(key);
      }
    },
    async destroyLocator(locator) {
      if (failNextDestroy) {
        failNextDestroy = false;
        throw new Error('Simulated Cloudinary destroy failure');
      }
      objects.delete(locator);
    },
  };
}

function createFakeSmsSender() {
  const sent = [];
  let failNext = false;
  return {
    channel: 'TELEGRAM',
    sent,
    setFailNext(v) { failNext = Boolean(v); },
    lastOtpFor(phone) {
      return [...sent].reverse().find((s) => s.phone === phone)?.otp || null;
    },
    async sendOtp({ to, code, phone, otp }) {
      if (failNext) {
        failNext = false;
        throw new Error('Simulated Telegram send failure');
      }
      sent.push({ phone: to || phone, otp: code || otp, at: Date.now() });
      return { delivered: true };
    },
  };
}

async function startFakeAiServer() {
  let mode = 'json'; // 'json' | 'error500' | 'image'
  const calls = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    calls.push({ url: req.url, method: req.method, bytes: Buffer.concat(chunks).length });
    if (mode === 'error500') {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Upstream AI failure' }));
      return;
    }
    if (mode === 'image') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(VALID_PNG);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ wheal_count: 14, hss_estimated: 2, auas_estimated: 4, confidence: 0.91 }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}/predict`,
    calls,
    setMode(m) { mode = m; },
    async close() { await new Promise((resolve) => server.close(resolve)); },
  };
}

function buildMultipart(fields = {}, files = []) {
  const boundary = `----MaydayE2EBoundary${crypto.randomBytes(6).toString('hex')}`;
  const parts = [];
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    parts.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`,
      'utf8',
    ));
  }
  for (const f of files) {
    parts.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${f.field}"; filename="${f.filename}"\r\nContent-Type: ${f.contentType}\r\n\r\n`,
      'utf8',
    ));
    parts.push(f.buffer);
    parts.push(Buffer.from('\r\n', 'utf8'));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return {
    body: Buffer.concat(parts),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

async function createE2eRuntime({
  databaseWriteEnabled = true,
  corsOrigins = ['http://127.0.0.1:5173', 'http://localhost:5173'],
  enableAi = true,
  enableSms = true,
  enableStorage = true,
  refreshReuseGraceSeconds = 0,
  patientSignupRoleId = '4',
} = {}) {
  const db = createStatefulDb();
  const storage = enableStorage ? createMemoryStorage() : null;
  const smsSender = enableSms ? createFakeSmsSender() : null;
  const aiServer = enableAi ? await startFakeAiServer() : null;
  const jwtSecret = 'e2e-test-jwt-secret-key-at-least-32-chars-long-2026';

  const app = createApp({
    pool: db.pool,
    authConfig: {
      jwtSecret,
      actionPermissions: DEFAULT_ACTION_PERMISSIONS,
      patientSignupRoleId,
    },
    mediaStorage: storage,
    smsSender,
    aiConfig: aiServer ? { predictUrl: aiServer.url, timeoutMs: 3000 } : null,
    databaseWriteEnabled,
    corsOrigins,
    trustProxyHops: 1,
    refreshReuseGraceSeconds,
    logger: (err) => {
      if (process.env.E2E_DEBUG) console.error('[E2E_ERR]', err);
    },
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  let ipCounter = 1;

  function nextSyntheticIp() {
    ipCounter += 1;
    return `10.10.${Math.floor(ipCounter / 250) % 250}.${(ipCounter % 250) + 1}`;
  }

  async function request(method, path, { token = null, body = undefined, headers = {}, rawBody = undefined, cookie = null, fixedIp = false } = {}) {
    const reqHeaders = { ...headers };
    if (!fixedIp && !Object.keys(reqHeaders).some((k) => k.toLowerCase() === 'x-forwarded-for')) {
      reqHeaders['X-Forwarded-For'] = nextSyntheticIp();
    }
    if (token) reqHeaders.Authorization = `Bearer ${token}`;
    if (cookie) reqHeaders.Cookie = cookie;
    let payload;
    if (rawBody !== undefined) {
      payload = rawBody;
    } else if (body !== undefined) {
      reqHeaders['Content-Type'] = reqHeaders['Content-Type'] || 'application/json';
      payload = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: payload,
    });
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    const ct = res.headers.get('content-type') || '';
    let json = null;
    let buffer = null;
    let text = null;
    if (ct.includes('application/json')) {
      text = await res.text();
      try { json = JSON.parse(text); } catch { json = null; }
    } else if (ct.startsWith('image/') || ct.includes('octet-stream')) {
      buffer = Buffer.from(await res.arrayBuffer());
    } else {
      text = await res.text();
    }
    return {
      status: res.status,
      headers: res.headers,
      setCookies,
      json,
      text,
      buffer,
    };
  }

  async function loginAs(username, password = DEFAULT_PASSWORD, extra = {}) {
    const { headers = {}, ...rest } = extra;
    const res = await request('POST', '/api/v1/auth/login', {
      body: { username, password, ...rest },
      headers,
    });
    if (res.status !== 200 || !res.json?.data?.token) {
      throw new Error(`E2E loginAs(${username}) failed: HTTP ${res.status} ${JSON.stringify(res.json)}`);
    }
    const cookieHeader = res.setCookies.map((c) => c.split(';')[0]).join('; ');
    return {
      token: res.json.data.token,
      refreshToken: res.json.data.refresh_token || null,
      user: res.json.data.user_info,
      cookies: res.setCookies,
      cookieHeader,
      res,
    };
  }

  async function close() {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    if (aiServer) await aiServer.close();
  }

  return {
    baseUrl,
    port,
    app,
    server,
    db,
    storage,
    smsSender,
    aiServer,
    jwtSecret,
    DEFAULT_PASSWORD,
    todayVn,
    request,
    loginAs,
    buildMultipart,
    VALID_PNG,
    VALID_JPEG,
    VALID_WEBP,
    close,
  };
}

module.exports = {
  createE2eRuntime,
  buildMultipart,
  VALID_PNG,
  VALID_JPEG,
  VALID_WEBP,
  DEFAULT_PASSWORD,
  todayVn,
};
