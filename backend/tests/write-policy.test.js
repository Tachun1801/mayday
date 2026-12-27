const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { resolve } = require('node:path');
const { createApp } = require('../src/app/app');
const { readConfig } = require('../src/config/env');
const { publicCode: pc } = require('../src/shared/response-codes');

test('write configuration defaults closed and accepts only literal true or false', () => {
  const absent = 'Z:/synthetic-missing-env';
  assert.equal(readConfig({}, absent).databaseWriteEnabled, false);
  assert.equal(readConfig({ DATABASE_WRITE_ENABLED: 'false' }, absent).databaseWriteEnabled, false);
  assert.equal(readConfig({ DATABASE_WRITE_ENABLED: 'true' }, absent).databaseWriteEnabled, true);
  for (const value of ['yes', 'TRUE', '1', '', true]) {
    assert.throws(() => readConfig({ DATABASE_WRITE_ENABLED: value }, absent), /DATABASE_WRITE_ENABLED/);
  }
});

test('development example explicitly enables business writes without enabling a database connection', () => {
  const config = readConfig({}, resolve(__dirname, '../.env.example'));
  assert.equal(config.databaseWriteEnabled, true);
  assert.equal(config.databaseEnabled, false);
});

test('database writes need the explicit flag but no longer a specific database (data writes on the shared DB are authorized; DDL is not done by the app)', () => {
  const absent = 'Z:/synthetic-missing-env';
  const url = 'postgresql://fixture:synthetic@192.0.2.1:5432/shared?sslmode=disable';
  assert.equal(readConfig({ DATABASE_ENABLED: 'true', DATABASE_URL: url }, absent).databaseWriteEnabled, false);
  assert.equal(readConfig({ DATABASE_ENABLED: 'true', DATABASE_URL: url, DATABASE_WRITE_ENABLED: 'true' }, absent).databaseWriteEnabled, true);
});

test('read-only application denies every mutation family before database and provider side effects', async (t) => {
  let queries = 0, providerCalls = 0;
  const pool = { async query() { queries++; throw new Error('synthetic read'); }, async connect() { queries++; throw new Error('unexpected connection'); } };
  const mediaStorage = { async upload() { providerCalls++; }, async destroy() { providerCalls++; } };
  const server = createApp({ pool, mediaStorage, authConfig: { jwtSecret: 'synthetic-write-policy-secret-longer-than-32', patientSignupRoleId: '4' }, logger() {} }).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const cases = [
    ['POST', '/auth/signup'], ['PUT', '/auth/me'], ['POST', '/auth/change-password'],
    ['POST', '/auth/forgot-password'], ['POST', '/auth/verify-otp'], ['POST', '/auth/reset-password'],
    ['POST', '/notifications/register_token'], ['PUT', '/notifications/read-all'], ['DELETE', '/notifications/10'],
    ['POST', '/lab-requests'], ['PATCH', '/lab-requests/5/cancel'],
    ['POST', '/templates'], ['POST', '/templates/1/publish'], ['PUT', '/medical_records/21/answers'], ['DELETE', '/medical_records/21'],
    ['POST', '/patient-consultations'], ['PATCH', '/patient-consultations/21'], ['POST', '/patient-consultations/21/accept'],
    ['POST', '/intakes'], ['POST', '/patients/11/intakes'], ['POST', '/patients/11/first-contact'], ['PATCH', '/patients/11'],
    ['PATCH', '/medical-records/21/status'], ['PATCH', '/medical-records/21/content'], ['POST', '/medical-records/21/visits'],
    ['PATCH', '/medical-records/21/visits/55'], ['POST', '/medical-records/21/visits/55/proms'], ['POST', '/medical-records/21/visits/55/provocation-tests'],
    ['POST', '/medical-records/21/visits/55/labs'], ['POST', '/medical-records/21/visits/55/prescriptions'],
    ['PATCH', '/medical-records/21/visits/55/prescriptions/77/cancel'], ['PATCH', '/medical-records/21/clinical/personal-history'],
    ['POST', '/uas/daily'], ['POST', '/aas/daily'], ['POST', '/red-flag-screenings'], ['POST', '/medical-records/21/uas-cycles'],
    ['POST', '/medical-records/21/lesions'], ['POST', '/medical-records/21/lesions/1/locations'], ['POST', '/medical-records/21/lesions/1/photos'],
    ['POST', '/medical-records/21/attachments'], ['POST', '/facilities/rooms'], ['PATCH', '/facilities/branches/9'],
    ['POST', '/catalogs/drugs'], ['PATCH', '/catalogs/wheal-characteristics/1'], ['POST', '/admin/staff'], ['PATCH', '/admin/accounts/1'],
    ['PUT', '/admin/users/57/assign'], ['POST', '/admin/roles'], ['PUT', '/admin/roles/3/permissions'], ['DELETE', '/future-resource'],
    ['PUT', '/auth/login'], ['PATCH', '/auth/logout'], ['POST', '/auth/login/extra'], ['POST', '/auth/%6cogin'], ['POST', '/uas/daily/?method=GET'],
    ['POST', '/ai/predict/image/extra'], ['POST', '/ai/%70redict/image'], ['POST', '/medical-records/21/attachments/31/ai-analyze/extra'],
  ];
  for (const [method, path] of cases) {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', 'X-HTTP-Method-Override': 'GET' }, body: '{}' });
    assert.equal(response.status, 403, `${method} ${path}`);
    assert.deepEqual(await response.json(), { code: pc('3101'), message: 'Writes are disabled in this environment', data: null });
  }
  assert.equal(queries, 0);
  assert.equal(providerCalls, 0);
  for (const path of ['/patients', '/auth/me']) {
    assert.equal((await fetch(base + path)).status, 401);
    assert.equal((await fetch(base + path, { method: 'HEAD' })).status, 401);
  }
  assert.notEqual((await fetch(base + '/patients', { method: 'OPTIONS' })).status, 403);
  for (const path of ['/patients/first-contact/lookup', '/ai/predict/image', '/medical-records/21/attachments/31/ai-analyze']) {
    assert.equal((await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401, path);
  }
  // Only the three session routes pass the read-only barrier; they still authenticate on their own.
  for (const path of ['/auth/login', '/auth/login/', '/auth/refresh-token', '/auth/logout']) {
    const response = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.notEqual(response.status, 403, path);
  }
  assert.equal((await fetch(base + '/auth/logout', { method: 'POST' })).status, 401);
});

test('explicit writable fake application still requires authentication and RBAC', async (t) => {
  const pool = { async query() { throw new Error('must authenticate first'); } };
  const server = createApp({ pool, databaseWriteEnabled: true, authConfig: { jwtSecret: 'synthetic-write-policy-secret-longer-than-32' } }).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  assert.equal((await fetch(`${base}/intakes`, { method: 'POST' })).status, 401);
  assert.equal((await fetch(`${base}/admin/users/57/assign`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ department_id: '18', room_id: '87' }) })).status, 401);
});
