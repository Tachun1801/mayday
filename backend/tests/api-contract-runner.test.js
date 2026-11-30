const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const helpers = () => import(pathToFileURL(resolve(__dirname, '../acceptance/api-contract/helpers.mjs')).href);

test('API runner permits listing without DB but requires explicit opt-in for execution', async () => {
  const { parseArgs } = await helpers();
  assert.equal(parseArgs(['--list'], {}).list, true);
  assert.throws(() => parseArgs([], {}), /opt-in/);
  assert.throws(() => parseArgs(['--run-isolated-pg', '--scratch-dir', 'private'], {}), /opt-in/);
  const config = parseArgs(['--run-isolated-pg', '--scratch-dir', 'private', '--suite', 'auth'], { MAYDAY_ISOLATED_PG_HARNESS: '1' });
  assert.deepEqual(config.suites, ['auth']);
  assert.throws(() => parseArgs(['--list', '--suite', 'typo'], {}), /suite/);
  assert.throws(() => parseArgs(['--list', '--base-url', 'https://remote.example'], {}), /Unknown/);
});

test('API runner rejects every unverified target before opening a socket', async () => {
  const { validateTarget } = await helpers();
  const valid = 'postgresql://mayday_app_20261129_2238:synthetic@127.0.0.1:5432/mayday_test_20261129_2238';
  const manifest = { target: { dbName: 'mayday_test_20261129_2238', appUser: 'mayday_app_20261129_2238', port: 5432 } };
  assert.doesNotThrow(() => validateTarget(valid, manifest));
  assert.doesNotThrow(() => validateTarget(`${valid}?sslmode=disable`, manifest));
  assert.throws(() => validateTarget(`${valid}?host=shared.example`, manifest), /private/);
  for (const bad of [valid.replace('127.0.0.1', 'shared.example'), valid.replace('5432', '5433'), valid.replace('/mayday_test_', '/production_'), valid.replace('mayday_app_', 'postgres_'), 'malformed-secret']) {
    assert.throws(() => validateTarget(bad, manifest), /private/);
  }
  assert.throws(() => validateTarget(valid, { target: { ...manifest.target, dbName: 'another' } }), /private/);
});

test('HTML reports escape markup and reports refuse secret material', async () => {
  const { renderHtml, safeJson } = await helpers();
  const report = { summary: { passed: 1 }, cases: [{ id: 'AUTH-001', title: '<script>alert(1)</script>', status: 'PASS' }], unsupported: [] };
  const html = renderHtml(report);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.throws(() => safeJson({ message: 'secret-value' }, new Set(['secret-value'])), /secret/);
  assert.throws(() => safeJson({ Authorization: 'Bearer synthetic' }, new Set()), /secret/);
  assert.doesNotThrow(() => safeJson({ title: 'Login returns an expiring Bearer token' }, new Set()));
  assert.match(safeJson(report, new Set()), /AUTH-001/);
});
