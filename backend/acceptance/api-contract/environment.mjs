import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { validateTarget } from './helpers.mjs';

const require = createRequire(import.meta.url);
const { Pool } = require('pg');
const { createApp } = require('../../src/app/app');
const { DEFAULT_ACTION_PERMISSIONS } = require('../../src/config/auth');
const { COLUMNS } = require('../../scripts/verify-database');
const { parseSchema, compareColumns } = require('../../scripts/schema-contract');
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLzQAAAAASUVORK5CYII=', 'base64');
export const unsupported = [
  'B01: dynamic templates/questions/answers — schema chưa có persistence',
  'B02/E02: tự khai đầy đủ và draft/snapshot độc lập — hiện chỉ kiểm các field đã hỗ trợ',
  'B03/B04: OTP/FCM/notification history — thiếu persistence/provider',
  'B05: logout thu hồi từng JWT — chưa có session/token storage',
  'B06/B07: phiếu chỉ định riêng, DB endpoint mapping/hierarchy — chưa có persistence',
  'U05/E01/E05: assessment gắn cycle, durable idempotency/audit — chưa có persistence',
  'Group isolation trên DB chung, live deployment, provider ảnh thật và AI — chưa được suite này kiểm chứng',
];

export async function schemaSnapshot(client) {
  const queries = [
    [COLUMNS, ['public']],
    ["SELECT conrelid::regclass::text AS relation,conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE connamespace='public'::regnamespace ORDER BY 1,2"],
    ["SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY 1,2"],
    ["SELECT tgrelid::regclass::text AS relation,tgname,pg_get_triggerdef(oid) AS definition FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace) ORDER BY 1,2"],
    ["SELECT viewname,definition FROM pg_views WHERE schemaname='public' ORDER BY 1"],
    ["SELECT oid::regprocedure::text AS name,pg_get_functiondef(oid) AS definition FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind='f' ORDER BY 1"],
  ];
  const results = [];
  for (const [sql, params] of queries) results.push((await client.query(sql, params)).rows);
  return { columns: results[0], fingerprint: createHash('sha256').update(JSON.stringify(results)).digest('hex') };
}

export async function openEnvironment(config, report) {
  // Config and secrets are explicit, never loaded through backend/.env.
  delete process.env.DATABASE_URL;
  const credentials = JSON.parse(await readFile(resolve(config.scratchDir, 'local_secrets.json'), 'utf8'));
  const actors = JSON.parse(await readFile(resolve(config.scratchDir, 'test_actors.json'), 'utf8'));
  const manifest = JSON.parse(await readFile(resolve(config.scratchDir, 'manifest.json'), 'utf8'));
  validateTarget(credentials.databaseUrl, manifest);
  const secrets = new Set([credentials.databaseUrl, credentials.appPassword, credentials.jwtSecret, actors.password].filter(Boolean));
  const pool = new Pool({ connectionString: credentials.databaseUrl, max: 8, connectionTimeoutMillis: 5000, query_timeout: 10000 });
  const servers = [], fixtures = new Map();
  const assets = new Map();
  const state = { failMedia: false };
  const storage = {
    newId: () => `mayday/${randomUUID()}`,
    async upload(buffer, info, id) {
      if (state.failMedia) throw new Error('Synthetic provider unavailable');
      const locator = `cloudinary://synthetic/image/authenticated/${id}.png`;
      assets.set(locator, { buffer, mime: info.mime });
      return { locator, bytes: buffer.length, format: info.format };
    },
    async download(locator) { const asset = assets.get(locator); if (!asset) throw new Error('Synthetic asset absent'); return asset; },
    async destroy(id) { for (const key of assets.keys()) if (key.includes(id)) assets.delete(key); },
  };
  const ctx = { pool, secrets, state, requests: [], ids: report.fixtures, patients: [], today: new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date()) };
  async function serve(options = {}) {
    const server = createApp({ pool, databaseWriteEnabled: true, mediaStorage: storage, logger() {},
      authConfig: { jwtSecret: credentials.jwtSecret, actionPermissions: DEFAULT_ACTION_PERMISSIONS, patientSignupRoleId: '4' }, ...options }).listen(0, '127.0.0.1');
    servers.push(server);
    await once(server, 'listening');
    return `http://127.0.0.1:${server.address().port}/api/v1`;
  }
  ctx.request = async (path, token, options = {}) => {
    assert.match(path, /^\/(?!\/)/);
    const method = options.method || 'GET';
    const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers };
    if (options.body !== undefined && !options.raw) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${options.base || ctx.base}${path}`, { method, headers,
      ...(options.body === undefined ? {} : { body: options.raw ? options.body : JSON.stringify(options.body) }), signal: AbortSignal.timeout(15000) });
    const bytes = Buffer.from(await response.arrayBuffer());
    const body = response.headers.get('content-type')?.includes('application/json') ? JSON.parse(bytes.toString('utf8')) : null;
    const evidence = { method, path, status: response.status, ...(body?.code ? { code: body.code } : {}) };
    ctx.requests.push(evidence);
    if (body?.data?.token) secrets.add(body.data.token);
    if (response.status === 201 && body?.data && typeof body.data === 'object') {
      const ids = Object.fromEntries(Object.entries(body.data).filter(([key, value]) =>
        (key === 'id' || key.endsWith('_id')) && typeof value === 'string' && /^[1-9]\d*$/.test(value)));
      if (Object.keys(ids).length) {
        report.fixtures.created ??= [];
        report.fixtures.created.push({ method, path, ids });
      }
    }
    return { status: response.status, body, bytes, headers: response.headers, evidence };
  };
  ctx.api = async (path, token, options = {}) => {
    const result = await ctx.request(path, token, options);
    result.evidence.expectedStatus = options.status ?? 200;
    result.evidence.expectedCode = options.code === null ? null : options.code ?? (result.status < 300 ? '1000' : '2003');
    assert.equal(result.status, options.status ?? 200, `${options.method || 'GET'} ${path}: HTTP status`);
    if (options.code === null) assert.equal(result.body?.code, undefined, 'This existing error contract omits the business code');
    else assert.equal(result.body?.code, options.code ?? (result.status < 300 ? '1000' : '2003'), 'Business code');
    assert.equal(typeof result.body?.message, 'string');
    assert.ok(Object.hasOwn(result.body, 'data'));
    return result.body.data;
  };
  ctx.login = async (username, password = actors.password) => ctx.api('/auth/login', null, { method: 'POST', body: { username, password } });
  ctx.need = (value) => { if (!value) throw Object.assign(new Error('Prerequisite case did not create its fixture'), { code: 'FIXTURE_BLOCKED' }); return value; };
  ctx.all = async (path, token) => {
    const items = [];
    for (let page = 1; page <= 100; page += 1) {
      const data = await ctx.api(`${path}${path.includes('?') ? '&' : '?'}page=${page}&limit=100`, token);
      assert.ok(Array.isArray(data.items)); assert.equal(data.page, page);
      items.push(...data.items);
      if (items.length >= data.total) return items;
      assert.ok(data.items.length > 0, 'Incomplete list');
    }
    throw new Error('Fixture list too large');
  };
  ctx.newClient = async (mode) => {
    if (mode === 'readonly') return serve({ databaseWriteEnabled: false });
    if (mode === 'no-records-write') return serve({ authConfig: { jwtSecret: credentials.jwtSecret, patientSignupRoleId: '4',
      actionPermissions: { ...DEFAULT_ACTION_PERMISSIONS, 'records.write': ['__ungranted_api_suite_permission__'] } } });
    throw new Error('Unsupported internal client mode');
  };
  ctx.resetLimiter = async () => { ctx.base = await serve(); };
  ctx.password = actors.password;
  ctx.record = (type, name = type) => {
    if (!fixtures.has(name)) fixtures.set(name, (async () => {
      const row = await ctx.api('/patient-consultations', ctx.patient.token, { method: 'POST', body: { record: { loai_benh_an: type } }, status: 201 });
      const owned = { type, name, recordId: row.record_id };
      ctx.ids.records.push(owned);
      const accepted = await ctx.api(`/patient-consultations/${row.record_id}/accept`, ctx.doctor.token, { method: 'POST', body: { visit: { ngay_kham: ctx.today } }, status: 201 });
      await ctx.api(`/medical-records/${row.record_id}/status`, ctx.doctor.token, { method: 'PATCH', body: { status: 'in_progress' } });
      const value = { id: row.record_id, visitId: accepted.visit_id, path: `/medical-records/${row.record_id}`, visitPath: `/medical-records/${row.record_id}/visits/${accepted.visit_id}` };
      owned.visitId = value.visitId;
      return value;
    })().catch(() => { throw Object.assign(new Error('Required record fixture unavailable'), { code: 'FIXTURE_BLOCKED' }); }));
    return fixtures.get(name);
  };
  ctx.close = async () => {
    try {
      const after = await pool.connect();
      try {
        await after.query('BEGIN READ ONLY');
        report.schemaAfter = (await schemaSnapshot(after)).fingerprint;
        report.schemaUnchanged = report.schemaAfter === report.schemaBefore;
        await after.query('ROLLBACK');
      } finally { after.release(); }
    } finally {
      await Promise.all(servers.map((server) => new Promise((done) => server.close(done))));
      await pool.end();
    }
  };
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN READ ONLY');
      const identity = (await client.query(`SELECT current_database() AS db,current_user AS username,host(inet_server_addr()) AS address,inet_server_port() AS port,
        current_setting('transaction_read_only') AS mode,(SELECT rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls FROM pg_roles WHERE rolname=current_user) AS elevated`)).rows[0];
      assert.deepEqual(identity, { db: manifest.target.dbName, username: manifest.target.appUser, address: '127.0.0.1', port: 5432, mode: 'on', elevated: false });
      const snapshot = await schemaSnapshot(client);
      const baseline = parseSchema((await readFile(new URL('../../../doc/mayday.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'));
      assert.deepEqual(compareColumns(baseline, snapshot.columns), []);
      report.schemaBefore = snapshot.fingerprint;
      report.preflight = { status: 'PASS', tables: new Set(snapshot.columns.map((row) => row.table_name)).size, columns: snapshot.columns.length, nonElevatedRole: true };
      await client.query('ROLLBACK');
    } finally { client.release(); }
    ctx.base = await serve();
    ctx.doctor = await ctx.login(actors.staff.DOCTOR_A1.username);
    ctx.otherDoctor = await ctx.login(actors.staff.DOCTOR_A2.username);
    ctx.admin = await ctx.login(actors.staff.ADMIN_A.username);
    ctx.ids.records = [];
    for (let index = 0; index < 2; index += 1) {
      const username = `api_${report.runId.slice(0, 8)}_${index}`;
      const created = await ctx.api('/auth/signup', null, { method: 'POST', status: 201,
        body: { username, password: actors.password, full_name: `Synthetic API ${index}`, phone: '0000000000', gender: 'Nu' } });
      const logged = await ctx.login(username);
      ctx.patients.push({ username, ...logged });
      report.fixtures.patients.push({ accountId: logged.user_info.account_id, patientId: logged.user_info.patient_id });
      assert.ok(created);
    }
    [ctx.patient, ctx.outsider] = ctx.patients;
    return ctx;
  } catch (error) {
    await Promise.all(servers.map((server) => new Promise((done) => server.close(done))));
    await pool.end();
    throw Object.assign(new Error('Private database preflight or fixture setup failed'), { code: error.code || 'SETUP_FAILED' });
  }
}
