const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('../src/app/app');
const { DEFAULT_ACTION_PERMISSIONS } = require('../src/config/auth');
const { withSessions } = require('./session-fake');
const { createCatalogWriteService, createCatalogDeleteService } = require('../src/modules/clinical/catalog-write.service');
function fixture({ branch = '9', found = true, failure = '', constraint } = {}) {
  const calls = [], client = { async query(sql, values) {
    calls.push({ sql, values });
    if (failure && sql.startsWith(failure)) throw Object.assign(new Error('synthetic private error'), { code: '23505', constraint });
    if (sql.startsWith('SELECT ma_chi_nhanh')) return { rows: branch ? [{ id: branch }] : [] };
    return { rows: /^(INSERT|UPDATE)/.test(sql) && found ? [{ id: '9007199254740993' }] : [] };
  }, release() { calls.push({ sql: 'release' }); } };
  return { calls, save: createCatalogWriteService({ async connect() { return client; } }) };
}
test('facility create injects branch, does not accept organization identifiers, and binds fields', async () => {
  const db = fixture(); await db.save({ staff_id: '7' }, 'departments', null, { ten_khoa_phong: 'Synthetic Department', loai_khoa: 'Synthetic type' });
  const insert = db.calls.find(({ sql }) => sql.startsWith('INSERT'));
  assert.match(insert.sql, /ma_chi_nhanh/); assert.equal(insert.values.at(-1), '9'); assert.ok(!insert.sql.includes('Synthetic'));
  for (const input of [{ ten_phong_kham: 'Synthetic', ma_chi_nhanh: '99' }, { ten_phong_kham: 'Synthetic', ma_khoa_phong: 'invalid' }]) {
    const other = fixture(); await assert.rejects(other.save({ staff_id: '7' }, 'rooms', null, input), (error) => error.status === 400); assert.equal(other.calls.length, 0);
  }
});
test('facility updates retain branch scope and missing/wrong branch returns 404', async () => {
  const db = fixture(); await db.save({ staff_id: '7' }, 'rooms', '21', { ten_phong_kham: 'Synthetic Room' });
  const update = db.calls.find(({ sql }) => sql.startsWith('UPDATE')); assert.match(update.sql, /AND ma_chi_nhanh = \$3/); assert.deepEqual(update.values, ['21', 'Synthetic Room', '9']);
  const other = fixture({ found: false }); await assert.rejects(other.save({ staff_id: '7' }, 'rooms', '21', { ten_phong_kham: 'Synthetic Room' }), (error) => error.status === 404); assert.equal(other.calls.at(-2).sql, 'ROLLBACK');
});
test('catalog writes reject patient-only, unknown resources, branch creation and invalid drug groups', async () => {
  for (const [principal, kind, id, input] of [
    [{ patient_id: '7' }, 'rooms', null, { ten_phong_kham: 'Synthetic' }],
    [{ staff_id: '7' }, 'unknown; DROP', null, {}],
    [{ staff_id: '7' }, 'branches', null, { ten_chi_nhanh: 'Synthetic' }],
    [{ staff_id: '7' }, 'drugs', null, { ma_thuoc: 'SYNTHETIC', ten_thuoc: 'Synthetic', nhom_dieu_tri: 'invented' }],
  ]) { const db = fixture(); await assert.rejects(db.save(principal, kind, id, input), (error) => [400, 403].includes(error.status)); assert.equal(db.calls.length, 0); }
});
test('duplicate catalog keys map to conflict and roll back without raw SQL leakage', async () => {
  const db = fixture({ failure: 'INSERT' });
  await assert.rejects(db.save({ staff_id: '7' }, 'drugs', null, { ma_thuoc: 'SYNTHETIC', ten_thuoc: 'Synthetic' }), (error) => error.status === 409 && !error.message.includes('private'));
  assert.equal(db.calls.at(-2).sql, 'ROLLBACK');
});
test('duplicate drug codes return the existing public duplicate code', async () => {
  const db = fixture({ failure: 'INSERT', constraint: 'pk_thuoc' });
  await assert.rejects(db.save({ staff_id: '7' }, 'drugs', null, { ma_thuoc: 'SYNTHETIC', ten_thuoc: 'Synthetic' }),
    (error) => error.status === 409 && error.code === '3006');
  assert.equal(db.calls.at(-2).sql, 'ROLLBACK');
});
test('S3-06: createCatalogDeleteService deletes unused drugs/wheal entries and maps missing->404 and FK->409', async () => {
  function deleteFixture({ found = true, fkError = false } = {}) {
    const calls = [];
    const client = {
      async query(sql, values) {
        calls.push({ sql, values });
        if (sql.startsWith('SELECT ma_chi_nhanh')) return { rows: [{ id: '9' }] };
        if (sql.startsWith('DELETE')) {
          if (fkError) throw Object.assign(new Error('fk violation'), { code: '23503' });
          return { rows: found ? [{ id: String(values[0]) }] : [] };
        }
        return { rows: [] };
      },
      release() {},
    };
    return { calls, remove: createCatalogDeleteService({ async connect() { return client; } }) };
  }
  const okDrug = deleteFixture();
  assert.deepEqual(await okDrug.remove({ staff_id: '7' }, 'drugs', 'THUOC_QA'), { id: 'THUOC_QA', deleted: true });
  const okWheal = deleteFixture();
  assert.deepEqual(await okWheal.remove({ staff_id: '7' }, 'wheal-characteristics', '12'), { id: '12', deleted: true });
  await assert.rejects(deleteFixture({ found: false }).remove({ staff_id: '7' }, 'drugs', 'MISSING'), { status: 404 });
  await assert.rejects(deleteFixture({ fkError: true }).remove({ staff_id: '7' }, 'drugs', 'USED_DRUG'), { status: 409, code: '2003' });
  await assert.rejects(deleteFixture().remove({ staff_id: '7' }, 'rooms', '1'), { status: 400 });
});

test('S3-06 HTTP: DELETE /api/v1/catalogs/drugs/:id and wheal-characteristics/:id enforce auth/RBAC and merged error codes', async (t) => {
  const account = {
    account_id: '1', person_id: '7', staff_id: '7', patient_id: null, role_id: '2', role_name: 'bac_si', branch_id: '9',
    username: 'synthetic-doc', full_name: 'Synthetic Doctor', is_active: true, password_hash: 'synthetic-internal', permissions: ['manage_clinical'],
  };
  let mode = 'ok';
  const client = {
    async query(sql, values) {
      if (sql.startsWith('SELECT ma_chi_nhanh')) return { rows: [{ id: '9' }] };
      if (sql.startsWith('DELETE')) {
        if (mode === 'fk') throw Object.assign(new Error('fk'), { code: '23503' });
        if (mode === 'missing') return { rows: [] };
        return { rows: [{ id: String(values[0]) }] };
      }
      return { rows: [] };
    },
    release() {},
  };
  const basePool = {
    async query(sql) {
      if (sql.includes('a.mat_khau_ma_hoa AS password_hash')) return { rows: [account] };
      return { rows: [] };
    },
    async connect() { return client; },
  };
  const server = createApp({
    pool: withSessions(basePool),
    databaseWriteEnabled: true,
    authConfig: {
      jwtSecret: 'synthetic-catalog-delete-http-secret',
      passwordVerifier: async () => true,
      actionPermissions: DEFAULT_ACTION_PERMISSIONS,
    },
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;

  const loginRes = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: account.username, password: 'synthetic-password' }),
  });
  const headers = { Authorization: `Bearer ${(await loginRes.json()).data.token}` };

  const okDrug = await fetch(`${base}/catalogs/drugs/THUOC_QA`, { method: 'DELETE', headers });
  assert.equal(okDrug.status, 200);
  assert.deepEqual(await okDrug.json(), { code: '1000', message: 'OK', data: { id: 'THUOC_QA', deleted: true } });

  const okWheal = await fetch(`${base}/catalogs/wheal-characteristics/12`, { method: 'DELETE', headers });
  assert.equal(okWheal.status, 200);
  assert.deepEqual(await okWheal.json(), { code: '1000', message: 'OK', data: { id: '12', deleted: true } });

  mode = 'fk';
  const fkRes = await fetch(`${base}/catalogs/drugs/USED_DRUG`, { method: 'DELETE', headers });
  assert.equal(fkRes.status, 409);
  assert.equal((await fkRes.json()).code, '1004');

  mode = 'missing';
  const missRes = await fetch(`${base}/catalogs/wheal-characteristics/999`, { method: 'DELETE', headers });
  assert.equal(missRes.status, 404);
  assert.equal((await missRes.json()).code, '9992');

  account.permissions = [];
  const deniedRes = await fetch(`${base}/catalogs/drugs/THUOC_QA`, { method: 'DELETE', headers });
  assert.equal(deniedRes.status, 403);
  assert.equal((await deniedRes.json()).code, '1009');
});
