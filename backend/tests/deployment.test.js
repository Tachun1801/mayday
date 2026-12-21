const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('../src/app/app');
const { readConfig } = require('../src/config/env');
const { withSessions } = require('./session-fake');
const { publicCode: pc } = require('../src/shared/response-codes');

const absentEnv = '/tmp/mayday-deployment-missing-env-file';
const origin = 'https://frontend.example';

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

test('production binds all interfaces and respects platform PORT; local remains loopback', () => {
  assert.equal(readConfig({}, absentEnv).host, '127.0.0.1');
  assert.equal(readConfig({}, absentEnv).port, 3000);
  const production = readConfig({ NODE_ENV: 'production', PORT: '10000' }, absentEnv);
  assert.equal(production.host, '0.0.0.0');
  assert.equal(production.port, 10000);
  assert.equal(readConfig({ NODE_ENV: 'production', HOST: '127.0.0.1' }, absentEnv).host, '127.0.0.1');
});

test('CORS configuration only accepts exact origins and HTTPS in production', () => {
  assert.deepEqual(readConfig({ CORS_ORIGINS: ` ${origin},https://preview.example ` }, absentEnv).corsOrigins,
    [origin, 'https://preview.example']);
  for (const value of ['*', 'null', `${origin}/`, `${origin}/path`, `${origin}?query=1`, 'https://user:pass@frontend.example', 'https://*.vercel.app', 'invalid']) {
    assert.throws(() => readConfig({ CORS_ORIGINS: value }, absentEnv), /CORS_ORIGINS/);
  }
  assert.throws(() => readConfig({ NODE_ENV: 'production', CORS_ORIGINS: 'http://frontend.example' }, absentEnv), /CORS_ORIGINS/);
  assert.deepEqual(readConfig({ CORS_ORIGINS: 'http://127.0.0.1:5173' }, absentEnv).corsOrigins, ['http://127.0.0.1:5173']);
  for (const value of ['true', '-1', '1.5', '9']) {
    assert.throws(() => readConfig({ TRUST_PROXY_HOPS: value }, absentEnv), /TRUST_PROXY_HOPS/);
  }
  assert.equal(readConfig({ TRUST_PROXY_HOPS: '1' }, absentEnv).trustProxyHops, 1);
});

test('CORS permits JSON, Bearer and media preflight without bypassing authentication', async (t) => {
  const pool = { query() { throw new Error('No database query expected'); } };
  const base = await serve(t, createApp({ pool: withSessions(pool), databaseWriteEnabled: true, authConfig: { jwtSecret: 'synthetic-deployment-secret-32-bytes' }, corsOrigins: [origin] }));
  for (const [path, method, headers] of [
    ['/api/v1/auth/login', 'POST', 'content-type'],
    ['/api/v1/medical-records/1/status', 'PATCH', 'Authorization, Content-Type'],
    ['/api/v1/medical-records/1/attachments', 'POST', 'authorization,content-type,x-file-name'],
  ]) {
    const response = await fetch(`${base}${path}`, { method: 'OPTIONS', headers: {
      Origin: origin, 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': headers,
    } });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
    assert.equal(response.headers.get('access-control-allow-credentials'), null);
    assert.match(response.headers.get('access-control-allow-headers'), /x-file-name/);
    assert.match(response.headers.get('vary'), /Origin/);
  }
  const denied = await fetch(`${base}/api/v1/auth/me`, { headers: { Origin: origin } });
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.get('access-control-allow-origin'), origin);
  assert.equal((await denied.json()).code, pc('3003'));
  const webHeaders = { Origin: origin, 'X-Mayday-Web-Session': '1' };
  const webPreflight = await fetch(`${base}/api/v1/auth/web-session`, { method: 'OPTIONS', headers: {
    Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'x-mayday-web-session',
  } });
  assert.equal(webPreflight.headers.get('access-control-allow-credentials'), 'true');
  const web = await fetch(`${base}/api/v1/auth/web-session`, { headers: webHeaders });
  assert.equal(web.status, 401);
  assert.equal(web.headers.get('access-control-allow-credentials'), 'true');
  const changePwPreflight = await fetch(`${base}/api/v1/auth/change-password`, { method: 'OPTIONS', headers: {
    Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization, content-type, x-mayday-web-session',
  } });
  assert.equal(changePwPreflight.status, 204);
  assert.equal(changePwPreflight.headers.get('access-control-allow-credentials'), 'true');
  const sessionRevokePreflight = await fetch(`${base}/api/v1/auth/sessions/77`, { method: 'OPTIONS', headers: {
    Origin: origin, 'Access-Control-Request-Method': 'DELETE', 'Access-Control-Request-Headers': 'authorization, x-mayday-web-session',
  } });
  assert.equal(sessionRevokePreflight.status, 204);
  assert.equal(sessionRevokePreflight.headers.get('access-control-allow-credentials'), 'true');
  const bearerOnly = await fetch(`${base}/api/v1/auth/me`, { headers: webHeaders });
  assert.equal(bearerOnly.headers.get('access-control-allow-credentials'), null);
  const malformed = await fetch(`${base}/api/v1/auth/login`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{',
  });
  assert.equal(malformed.status, 400);
  assert.equal(malformed.headers.get('access-control-allow-origin'), origin);
});

test('unknown origins/headers/methods are not granted browser access; local proxy requests still work', async (t) => {
  const base = await serve(t, createApp({ corsOrigins: [origin] }));
  for (const headers of [
    { Origin: 'https://unapproved.example', 'Access-Control-Request-Method': 'GET' },
    { Origin: origin, 'Access-Control-Request-Method': 'TRACE' },
    { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'x-unapproved' },
  ]) {
    assert.equal((await fetch(`${base}/health`, { method: 'OPTIONS', headers })).status, 403);
  }
  const unapproved = await fetch(`${base}/health`, { headers: { Origin: 'https://unapproved.example' } });
  assert.equal(unapproved.headers.get('access-control-allow-origin'), null);
  const local = await fetch(`${base}/health`, { headers: { Origin: 'http://127.0.0.1:5173' } });
  assert.equal(local.status, 200);
  assert.deepEqual(await local.json(), { status: 'ok' });
  const defaultBase = await serve(t, createApp());
  assert.equal((await fetch(`${defaultBase}/health`, { headers: { Origin: origin } })).headers.get('access-control-allow-origin'), null);
});

test('proxy trust is opt-in and selects the nearest untrusted address rather than client spoofed prefix', async (t) => {
  for (const [hops, spoofPrefix, expected] of [[0, false, 429], [1, false, 400], [1, true, 429]]) {
    const base = await serve(t, createApp({
      trustProxyHops: hops, databaseWriteEnabled: true, pool: { query() { throw new Error('No database query expected'); } },
      authConfig: { jwtSecret: 'synthetic-deployment-secret-32-bytes' },
    }));
    let response;
    for (let index = 1; index <= 11; index++) {
      const forwarded = spoofPrefix ? `198.51.100.${index}, 192.0.2.10` : `198.51.100.99, 192.0.2.${index}`;
      response = await fetch(`${base}/api/v1/auth/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': forwarded }, body: '{}',
      });
      await response.arrayBuffer();
    }
    assert.equal(response.status, expected);
  }
});
