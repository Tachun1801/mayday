const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');
const { DEFAULT_ACTION_PERMISSIONS, isActionAllowed } = require('../src/config/auth');

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLzQAAAAASUVORK5CYII=',
  'base64',
);

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => { server.closeAllConnections?.(); await new Promise((resolve) => server.close(resolve)); });
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

test('POST /api/v1/medical-records/:id/attachments/:attachmentId/ai-analyze enforces recordScope, short-circuits 503 before storage download when AI is unconfigured, and proxies JSON/image AI prediction', async (t) => {
  const { createMediaRouter } = require('../src/modules/media/media.routes');
  let downloadCalls = 0;
  let attachmentFound = false;

  const pool = {
    async query(sql) {
      if (sql.includes('FROM public.tepdinhkem t')) {
        return { rows: attachmentFound ? [{ locator: 'cloudinary://synthetic/image/authenticated/mayday/sample.png' }] : [] };
      }
      return { rows: [] };
    },
  };
  const mediaStorage = {
    async download() {
      downloadCalls += 1;
      return { buffer: PNG, mime: 'image/png' };
    },
  };
  const authenticate = (req, _res, next) => {
    req.auth = { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] };
    next();
  };
  const authorize = (action) => (req, _res, next) => {
    if (!isActionAllowed(req.auth?.permissions, DEFAULT_ACTION_PERMISSIONS[action])) {
      return next(Object.assign(new Error('Permission denied'), { status: 403, code: '3101', expose: true }));
    }
    return next();
  };

  // 1. Unconfigured AI service
  const unconfiguredApp = express();
  unconfiguredApp.use(express.json());
  unconfiguredApp.use(
    '/api/v1/medical-records/:id/attachments',
    createMediaRouter({ pool, mediaStorage, aiConfig: null, authenticate, authorize }),
  );
  unconfiguredApp.use(errorHandler);
  const base1 = await serve(t, unconfiguredApp);

  // Mismatched / inaccessible attachment -> 404 (9992)
  const miss = await fetch(`${base1}/api/v1/medical-records/21/attachments/99/ai-analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itch_severity: 2 }),
  });
  assert.equal(miss.status, 404);
  assert.equal((await miss.json()).code, pc('6005'));
  assert.equal(downloadCalls, 0);

  // Attachment exists, but AI predictUrl is unset -> 503 (9999) BEFORE calling mediaStorage.download
  attachmentFound = true;
  const unconf = await fetch(`${base1}/api/v1/medical-records/21/attachments/88/ai-analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itch_severity: 2 }),
  });
  assert.equal(unconf.status, 503);
  assert.equal((await unconf.json()).code, pc('9002'));
  assert.equal(downloadCalls, 0);

  // 2. Configured AI service returning structured JSON
  let receivedItch = null;
  const configuredApp = express();
  configuredApp.use(express.json());
  configuredApp.use(
    '/api/v1/medical-records/:id/attachments',
    createMediaRouter({
      pool,
      mediaStorage,
      aiConfig: {
        predictUrl: 'https://ai.example.test/predict',
        timeoutMs: 2000,
        async fetchImpl(_url, init) {
          receivedItch = init.body.get('itch_severity');
          const payload = JSON.stringify({ wheal_count: 14, local_auas: 2.5 });
          return new Response(payload, {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        },
      },
      authenticate,
      authorize,
    }),
  );
  configuredApp.use(errorHandler);
  const base2 = await serve(t, configuredApp);

  const ok = await fetch(`${base2}/api/v1/medical-records/21/attachments/88/ai-analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itch_severity: 3 }),
  });
  assert.equal(ok.status, 200);
  assert.equal(downloadCalls, 1);
  assert.equal(receivedItch, '3');
  const okBody = await ok.json();
  assert.equal(okBody.code, '1000');
  assert.equal(okBody.data.attachment_id, '88');
  assert.match(okBody.data.disclaimer, /tham khảo/i);
  assert.deepEqual(okBody.data.prediction, { wheal_count: 14, local_auas: 2.5 });
});

test('GET /api/v1/patient-portal/dashboard runs READ ONLY, reports Vietnam today, UAS7/AAS status, upcoming follow-ups with stop_instructions, and rejects staff-only callers', async (t) => {
  const { createWorkstationNavRouter } = require('../src/modules/clinical/workstation-nav.routes');
  const calls = [];
  let currentAuth = { account_id: '30', person_id: '11', patient_id: '11', permissions: ['manage_medical_records'] };

  const client = {
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql === 'BEGIN TRANSACTION READ ONLY' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FROM public.hosobenhan h') && sql.includes('WHERE h.ma_benh_nhan = $1')) {
        return {
          rows: [
            { ma_ho_so: '21', loai_benh_an: 'MAN', trang_thai: 'in_progress', thoi_diem_tao: '2026-12-01T02:00:00Z' },
          ],
        };
      }
      if (sql.includes('FROM public.hosobenhan') && sql.includes("loai_benh_an = 'MAN'")) {
        return { rows: [{ ma_ho_so: '21' }] };
      }
      if (sql.includes('FROM public.nhatkyuashangngay') && sql.includes('ngay_cham_diem = $2::date')) {
        return {
          rows: [
            { id: '301', diem_san_phu_hss: 2, diem_ngua_iss: 1, diem_uas_ngay: 3, trang_thai_dung_thuoc: 'DUNG_THUOC_DEU', ma_ho_so_man: '21', ma_chu_ky: '44' },
          ],
        };
      }
      if (sql.includes('FROM public.v_chukytheodoiuas7')) {
        return {
          rows: [
            { cycle_id: '44', ngay_bat_dau: '2026-12-15', ngay_ket_thuc: '2026-12-21', trang_thai_chu_ky: 'DANG_THEO_DOI', days_recorded: 4 },
          ],
        };
      }
      if (sql.includes('FROM public.nhatkyuashangngay') && sql.includes('ma_chu_ky = $2')) {
        return {
          rows: [
            { ngay_cham_diem: '2026-12-15', diem_uas_ngay: 4 },
            { ngay_cham_diem: '2026-12-16', diem_uas_ngay: 3 },
            { ngay_cham_diem: '2026-12-17', diem_uas_ngay: 3 },
            { ngay_cham_diem: '2026-12-18', diem_uas_ngay: 3 },
          ],
        };
      }
      if (sql.includes('FROM public.nhatkyaashangngay')) {
        return { rows: [] };
      }
      if (sql.includes('v.ngay_hen_tai_kham >= $2::date')) {
        return {
          rows: [
            { record_id: '21', visit_id: '55', loai_benh_an: 'MAN', ngay_hen_tai_kham: '2026-12-25', doctor_name: 'BS. Lê Văn B' },
          ],
        };
      }
      if (sql.includes('FROM public.chidanngungthuoc')) {
        return {
          rows: [
            { record_id: '21', thuoc_can_ngung: 'Bilastine 20mg', ngung_tu_ngay: '2026-12-20', thoi_gian_ngung_ngay: 5, muc_dich: 'Test huyet thanh tu than' },
          ],
        };
      }
      if (sql.includes('FROM public.thongbao')) {
        return { rows: [{ unread_count: '2' }] };
      }
      return { rows: [] };
    },
    release() {},
  };
  const pool = { async connect() { return client; } };
  const authenticate = (req, _res, next) => { req.auth = currentAuth; next(); };
  const authorize = (action) => (req, _res, next) => {
    if (!isActionAllowed(req.auth?.permissions, DEFAULT_ACTION_PERMISSIONS[action])) {
      return next(Object.assign(new Error('Permission denied'), { status: 403, code: '3101', expose: true }));
    }
    return next();
  };

  const app = express();
  app.use('/api/v1', createWorkstationNavRouter({ pool, authenticate, authorize, actionPermissions: DEFAULT_ACTION_PERMISSIONS }));
  app.use(errorHandler);
  const base = await serve(t, app);

  const res = await fetch(`${base}/api/v1/patient-portal/dashboard`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.code, '1000');
  assert.equal(calls[0].sql, 'BEGIN TRANSACTION READ ONLY');
  assert.equal(calls.at(-1).sql, 'ROLLBACK');
  const recordsSummaryQuery = calls.find((c) => c.sql.includes('FROM public.hosobenhan h'));
  assert.ok(recordsSummaryQuery);
  assert.doesNotMatch(recordsSummaryQuery.sql, /h\.thoi_diem_tao\b/);
  assert.match(recordsSummaryQuery.sql, /h\.thoi_diem_kham_lan_dau\s+AS\s+thoi_diem_tao/);
  assert.match(body.data.today, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(body.data.active_man_record_id, '21');
  assert.equal(body.data.uas_today.scored_today, true);
  assert.equal(body.data.uas_today.active_cycle.days_recorded, 4);
  assert.equal(body.data.aas_today.scored_today, false);
  assert.equal(body.data.upcoming_follow_ups.length, 1);
  assert.equal(body.data.upcoming_follow_ups[0].stop_instructions[0].thuoc_can_ngung, 'Bilastine 20mg');
  assert.equal(body.data.unread_notifications_count, 2);

  // Staff-only caller without patient_id -> 403 (1009)
  currentAuth = { account_id: '20', person_id: '7', staff_id: '7', permissions: ['manage_medical_records'] };
  const denied = await fetch(`${base}/api/v1/patient-portal/dashboard`);
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).code, pc('3101'));
});

test('Bug #4: POST /api/v1/medical-records/:id/attachments/:attachmentId/ai-analyze requires treating doctor with records.write and media.read before DB or storage access', async (t) => {
  const { createMediaRouter } = require('../src/modules/media/media.routes');
  const { createAttachmentAiService } = require('../src/modules/integrations/attachment-ai.service');
  let dbCalls = 0;
  let downloadCalls = 0;

  const pool = {
    async query(sql) {
      dbCalls += 1;
      if (sql.includes('FROM public.tepdinhkem t')) {
        return { rows: [{ locator: 'cloudinary://synthetic/image/authenticated/mayday/sample.png' }] };
      }
      return { rows: [] };
    },
  };
  const mediaStorage = {
    async download() {
      downloadCalls += 1;
      return { buffer: PNG, mime: 'image/png' };
    },
  };
  const aiConfig = {
    predictUrl: 'https://ai.example.test/predict',
    timeoutMs: 2000,
    async fetchImpl() {
      return new Response(JSON.stringify({ wheal_count: 5 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  };

  const profiles = {
    patient: { account_id: '30', person_id: '3', patient_id: '3', staff_id: null, role_name: 'benh_nhan', permissions: ['manage_medical_records'] },
    nurse: { account_id: '40', person_id: '4', staff_id: '4', role_name: 'dieu_duong', permissions: ['manage_medical_records'] },
    admin: { account_id: '10', person_id: '1', staff_id: '1', role_name: 'admin', permissions: ['manage_medical_records', 'manage_users_v2'] },
    docReadOnly: { account_id: '21', person_id: '21', staff_id: '21', role_name: 'bac_si', permissions: ['media_read_only'] },
    doctor: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
  };
  const actionPermissions = {
    ...DEFAULT_ACTION_PERMISSIONS,
    'records.read': ['manage_medical_records', 'media_read_only'],
    'media.read': ['manage_medical_records', 'media_read_only'],
  };
  const authenticate = (req, _res, next) => { req.auth = profiles[req.get('x-who')]; next(); };
  const authorize = (action) => (req, _res, next) => {
    const required = actionPermissions[action] || [];
    const allowed = Array.isArray(req.auth?.permissions) && required.some((perm) => req.auth.permissions.includes(perm));
    if (!allowed) {
      return next(Object.assign(new Error('Permission denied'), { status: 403, code: '3101', expose: true }));
    }
    return next();
  };

  const app = express();
  app.use(express.json());
  app.use('/api/v1/medical-records/:id/attachments', createMediaRouter({ pool, mediaStorage, aiConfig, authenticate, authorize }));
  app.use(errorHandler);
  const base = await serve(t, app);

  for (const [who, expectedCode] of [['patient', '3103'], ['nurse', '3103'], ['admin', '3103'], ['docReadOnly', '3101']]) {
    const res = await fetch(`${base}/api/v1/medical-records/21/attachments/88/ai-analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-who': who },
      body: JSON.stringify({ itch_severity: 1 }),
    });
    const body = await res.json();
    assert.deepEqual([res.status, body.code], [403, pc(expectedCode)], `Caller ${who} must receive 403`);
    assert.equal(dbCalls, 0, `Caller ${who} must not trigger DB lookup`);
    assert.equal(downloadCalls, 0, `Caller ${who} must not trigger storage download`);
  }

  // Direct service-level enforcement before DB/storage access
  const aiService = createAttachmentAiService({ pool, mediaStorage, aiConfig });
  for (const who of ['patient', 'nurse', 'admin']) {
    await assert.rejects(
      () => aiService.analyzeAttachment(profiles[who], '21', '88', { itch_severity: 1 }),
      { status: 403, code: '3103' },
    );
  }
  assert.equal(dbCalls, 0);
  assert.equal(downloadCalls, 0);

  const ok = await fetch(`${base}/api/v1/medical-records/21/attachments/88/ai-analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-who': 'doctor' },
    body: JSON.stringify({ itch_severity: 1 }),
  });
  assert.equal(ok.status, 200);
  assert.equal(dbCalls, 1);
  assert.equal(downloadCalls, 1);
});

test('Bug #27: patient dashboard returns active_man_record_id from dedicated query even when summary LIMIT 20 contains only non-active or CAP records', async () => {
  const { createPatientDashboardService } = require('../src/modules/clinical/patient-dashboard.service');
  const twentySummaryRows = Array.from({ length: 20 }, (_, idx) => ({
    ma_ho_so: String(200 - idx),
    loai_benh_an: idx % 2 === 0 ? 'CAP' : 'MAN',
    trang_thai: idx % 2 === 0 ? 'in_progress' : 'completed',
    thoi_diem_tao: '2026-12-01T02:00:00Z',
  }));
  const seenSql = [];
  const client = {
    async query(sql, values = []) {
      seenSql.push({ sql, values });
      if (sql === 'BEGIN TRANSACTION READ ONLY' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FROM public.hosobenhan h') && sql.includes('LIMIT 20')) {
        return { rows: twentySummaryRows };
      }
      if (sql.includes('FROM public.hosobenhan') && sql.includes("loai_benh_an = 'MAN'")) {
        return { rows: [{ ma_ho_so: '9' }] };
      }
      return { rows: [] };
    },
    release() {},
  };
  const pool = { async connect() { return client; } };
  const svc = createPatientDashboardService({ pool, today: () => '2026-12-25' });
  const dashboard = await svc.readDashboard({ account_id: '30', patient_id: '11' });

  assert.equal(dashboard.records_summary.length, 20);
  assert.equal(dashboard.active_man_record_id, '9');
  assert.ok(
    seenSql.some(
      (q) => q.sql.includes('FROM public.hosobenhan')
        && q.sql.includes("loai_benh_an = 'MAN'")
        && q.sql.includes("trang_thai IN ('draft', 'in_progress')"),
    ),
  );
});
