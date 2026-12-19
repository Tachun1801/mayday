const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('../src/app/app');
const { readConfig } = require('../src/config/env');
const { HttpError } = require('../src/shared/errors');
const { createErrorHandler } = require('../src/shared/http');
const { createDatabasePool } = require('../src/database/pool');
const { publicCode: pc } = require('../src/shared/response-codes');

const absentEnv = '/tmp/mayday-foundation-missing-env-file';

test('configuration rejects invalid ports and hides invalid connection details', () => {
  for (const port of ['0', '-1', '3.5', '65536', '3000junk']) {
    assert.throws(() => readConfig({ PORT: port }, absentEnv), /PORT/);
  }
  assert.throws(() => readConfig({ NODE_ENV: 'invalid' }, absentEnv), /NODE_ENV/);
  assert.throws(() => readConfig({ DATABASE_URL: 'private-invalid-value' }, absentEnv), {
    message: 'DATABASE_URL must be a PostgreSQL URL; use sslmode=verify-full for TLS or explicitly approved sslmode=disable',
  });
  assert.equal(readConfig({ PORT: '3456' }, absentEnv).port, 3456);
  assert.throws(() => readConfig({ DATABASE_ENABLED: 'yes' }, absentEnv), /DATABASE_ENABLED/);
  assert.throws(() => readConfig({ DATABASE_ENABLED: 'true' }, absentEnv), /DATABASE_URL/);
  assert.equal(readConfig({ DATABASE_ENABLED: 'true', DATABASE_URL: 'postgresql://unused:unused@localhost/unused?sslmode=disable' }, absentEnv).databaseEnabled, true);
  assert.throws(() => readConfig({ DATABASE_ENABLED: 'true', DATABASE_URL: 'postgresql://unused:unused@localhost/unused?sslmode=unknown' }, absentEnv), /DATABASE_URL/);
  assert.equal(readConfig({ DATABASE_URL: 'postgresql://unused:unused@localhost/unused?sslmode=disable' }, absentEnv).databaseEnabled, false);
});

test('database is optional and creating a pool makes no connections', async () => {
  assert.equal(createDatabasePool({}), null);
  const pool = createDatabasePool({ databaseEnabled: true, databaseUrl: 'postgresql://unused:unused@localhost:1/unused?sslmode=require' });
  assert.equal(pool.totalCount, 0);
  assert.equal(pool.options.statement_timeout, undefined);
  assert.equal(pool.options.ssl.rejectUnauthorized, true);
  assert.doesNotMatch(pool.options.connectionString, /sslmode/);
  await pool.end();
  const plainPool = createDatabasePool({ databaseEnabled: true, databaseUrl: 'postgresql://unused:unused@localhost:1/unused?sslmode=disable' });
  assert.equal(plainPool.options.ssl, false);
  assert.equal(plainPool.totalCount, 0);
  await plainPool.end();
});

test('HTTP health, missing route and malformed JSON are controlled', async (t) => {
  const server = createApp().listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const health = await fetch(`${base}/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });
  assert.equal(health.headers.get('x-powered-by'), null);
  assert.equal(health.headers.get('cache-control'), 'no-store');
  assert.equal((await fetch(`${base}/api/v1/patients`)).status, 404);
  const invalid = await fetch(`${base}/health`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{private-input',
  });
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { code: pc('2007'), message: 'Request body invalid', data: null });
  const large = await fetch(`${base}/health`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'x'.repeat(110000) }),
  });
  assert.equal(large.status, 413);
});

test('unexpected and 503 errors log only allowlisted metadata and never expose internal details', async (t) => {
  const entries = [];
  const handler = createErrorHandler({ logger: (entry) => entries.push(entry) });
  const response = {
    status(value) { this.statusCode = value; return this; },
    json(value) { this.body = value; return this; },
  };
  const leakedError = Object.assign(new Error('postgresql://user:secret@host/db?patient=NguyenVanA'), {
    code: '23505',
    stack: 'secret-stack-trace',
  });
  handler(leakedError, {
    method: 'POST',
    baseUrl: '/api/v1/medical-records/99999/attachments',
    route: { path: '/:attachmentId/content' },
    originalUrl: '/api/v1/medical-records/99999/attachments/888?token=secret-jwt',
    headers: { authorization: 'Bearer secret-jwt', 'x-request-id': 'spoofed-client-id' },
    body: { full_name: 'Private Patient' },
  }, response, () => {});
  assert.equal(response.statusCode, 500);
  assert.deepEqual(response.body, { code: pc('9901'), message: 'Internal server error', data: null });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].method, 'POST');
  assert.equal(entries[0].route, '/api/v1/medical-records/:param/attachments/:attachmentId/content');
  assert.equal(entries[0].status, 500);
  assert.equal(entries[0].error_name, 'Error');
  assert.equal(entries[0].error_code, '23505');
  assert.notEqual(entries[0].request_id, 'spoofed-client-id');
  assert.doesNotMatch(JSON.stringify(entries), /secret|NguyenVanA|Private Patient|99999|888|spoofed/);

  const appEntries = [];
  const pool = {
    async query() {
      throw new HttpError(503, '9902', 'Database connection unavailable');
    },
  };
  const app = createApp({
    pool,
    databaseWriteEnabled: true,
    authConfig: { jwtSecret: 'synthetic-foundation-secret-at-least-32-bytes' },
    logger: (entry) => appEntries.push(entry),
    createRequestId: () => 'server-generated-req-1',
  });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Request-Id': 'client-supplied-id' },
    body: JSON.stringify({ username: 'private-user', password: 'private-password-123' }),
  });
  assert.equal(res.status, 503);
  assert.equal(appEntries.length, 1);
  assert.deepEqual(appEntries[0], {
    request_id: 'server-generated-req-1',
    method: 'POST',
    route: '/api/v1/auth/login',
    status: 503,
    error_name: 'Error',
    error_code: '9902',
  });
  assert.doesNotMatch(JSON.stringify(appEntries), /private-user|private-password|client-supplied-id/);
});

test('Task 4: CORS preflight allows attachment metadata and blur-score headers', async (t) => {
  const app = createApp({
    pool: null,
    corsOrigins: ['https://clinic.example.com'],
    logger() {},
  });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/medical-records/1/attachments`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://clinic.example.com',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization, content-type, x-file-name, x-file-category, x-file-description, x-file-blur-score',
    },
  });
  assert.equal(res.status, 204);
  const allowedHeaders = (res.headers.get('access-control-allow-headers') || '').toLowerCase();
  assert.match(allowedHeaders, /x-file-category/);
  assert.match(allowedHeaders, /x-file-description/);
  assert.match(allowedHeaders, /x-file-blur-score/);
});
