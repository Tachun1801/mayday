const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createWritePolicy } = require('../src/app/write-policy');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');
const { DEFAULT_ACTION_PERMISSIONS, isActionAllowed } = require('../src/config/auth');

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => { server.closeAllConnections?.(); await new Promise((resolve) => server.close(resolve)); });
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

function makeHarness({ principal, actionPermissions = DEFAULT_ACTION_PERMISSIONS, databaseWriteEnabled = true, query }) {
  const { createWorkstationNavRouter } = require('../src/modules/clinical/workstation-nav.routes');
  const pool = { query };
  const authenticate = (req, _res, next) => { req.auth = principal; next(); };
  const authorize = (action) => (req, _res, next) => {
    const mapping = actionPermissions[action];
    if (!isActionAllowed(req.auth?.permissions, mapping)) {
      const err = Object.assign(new Error('Permission denied'), { status: 403, code: '3101', expose: true });
      return next(err);
    }
    return next();
  };
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createWritePolicy({ enabled: databaseWriteEnabled }));
  app.use('/api/v1', createWorkstationNavRouter({ pool, authenticate, authorize, actionPermissions }));
  app.use(errorHandler);
  return app;
}

test('GET /api/v1/doctor/worklist combines minimal pending queue rows with rich assigned records for authorized clinician', async (t) => {
  const calls = [];
  const app = makeHarness({
    principal: {
      account_id: '20',
      person_id: '7',
      staff_id: '7',
      role_name: 'bac_si',
      branch_id: '1',
      permissions: ['manage_medical_records'],
    },
    query: async (sql, values) => {
      calls.push({ sql, values });
      if (sql.includes('/* worklist_counts */')) {
        return {
          rows: [{
            pending: '2',
            draft: '1',
            in_progress: '3',
            completed: '4',
          }],
        };
      }
      if (sql.includes('/* worklist_items */')) {
        return {
          rows: [
            {
              record_id: '101',
              patient_id: '11',
              full_name: 'Nguyễn Thị Hoa',
              phone: '0912345678',
              gender: 'Nu',
              birth_date: '1992-03-18',
              ma_his: 'BN26-004812',
              loai_benh_an: 'MAN',
              trang_thai: 'draft',
              has_visit: false,
              visit_count: 0,
              latest_visit_id: null,
              latest_visit_number: null,
              latest_visit_date: null,
              next_follow_up_date: null,
              main_diagnosis: 'CSU_LEAK_MUST_BE_STRIPPED',
              patient_attachment_count: 2,
              total_count: '2',
            },
            {
              record_id: '102',
              patient_id: '12',
              full_name: 'Trần Văn Minh',
              phone: '0903222418',
              gender: 'Nam',
              birth_date: '1974-11-02',
              ma_his: 'BN26-004830',
              loai_benh_an: 'MAN',
              trang_thai: 'in_progress',
              has_visit: true,
              visit_count: 2,
              latest_visit_id: '55',
              latest_visit_number: 2,
              latest_visit_date: '2026-12-17',
              next_follow_up_date: '2027-01-14',
              main_diagnosis: 'CIndU',
              patient_attachment_count: 1,
              total_count: '2',
            },
          ],
        };
      }
      return { rows: [] };
    },
  });

  const base = await serve(t, app);
  const res = await fetch(`${base}/api/v1/doctor/worklist?status=all&keyword=Hoa`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.code, '1000');
  assert.deepEqual(body.data.counts, { pending: 2, draft: 1, in_progress: 3, completed: 4 });
  assert.equal(body.data.items.length, 2);

  // Pending unassigned row MUST NOT leak phone, ma_his, birth_date, or clinical main_diagnosis
  const pendingRow = body.data.items[0];
  assert.equal(pendingRow.worklist_state, 'pending');
  assert.equal(pendingRow.has_visit, false);
  assert.equal(pendingRow.phone, null);
  assert.equal(pendingRow.ma_his, null);
  assert.equal(pendingRow.main_diagnosis, null);

  // Assigned row preserves full clinical summary
  const assignedRow = body.data.items[1];
  assert.equal(assignedRow.worklist_state, 'in_progress');
  assert.equal(assignedRow.phone, '0903222418');
  assert.equal(assignedRow.ma_his, 'BN26-004830');
  assert.equal(assignedRow.main_diagnosis, 'CIndU');
  assert.equal(assignedRow.latest_visit_id, '55');
});

test('GET /api/v1/doctor/worklist hides pending queue when clinician lacks queue capabilities and rejects patient-only principal', async (t) => {
  const customActions = {
    ...DEFAULT_ACTION_PERMISSIONS,
    'records.read': ['read_only_records'],
    'patients.write': ['manage_medical_records'],
    'records.write': ['manage_medical_records'],
  };
  let sawIncludePendingFlag = null;
  const staffApp = makeHarness({
    principal: { account_id: '21', person_id: '8', staff_id: '8', role_name: 'bac_si', permissions: ['read_only_records'] },
    actionPermissions: customActions,
    query: async (sql, values) => {
      if (sql.includes('/* worklist_counts */')) {
        sawIncludePendingFlag = values[1];
        return { rows: [{ pending: '0', draft: '0', in_progress: '1', completed: '0' }] };
      }
      return { rows: [] };
    },
  });
  const base1 = await serve(t, staffApp);
  const r1 = await fetch(`${base1}/api/v1/doctor/worklist`);
  assert.equal(r1.status, 200);
  const b1 = await r1.json();
  assert.equal(sawIncludePendingFlag, false);
  assert.equal(b1.data.counts.pending, 0);

  const patientApp = makeHarness({
    principal: { account_id: '30', person_id: '11', patient_id: '11', permissions: ['manage_medical_records'] },
    query: async () => ({ rows: [] }),
  });
  const base2 = await serve(t, patientApp);
  const r2 = await fetch(`${base2}/api/v1/doctor/worklist`);
  assert.equal(r2.status, 403);
  assert.equal((await r2.json()).code, pc('3101'));
});

test('GET /api/v1/workspace/counters works in read-only mode for both staff and patient principals', async (t) => {
  const staffApp = makeHarness({
    databaseWriteEnabled: false,
    principal: { account_id: '20', person_id: '7', staff_id: '7', permissions: ['manage_medical_records'] },
    query: async (sql) => {
      if (sql.includes('FROM public.thongbao')) return { rows: [{ cnt: '3' }] };
      if (sql.includes('/* pending_queue_count */')) return { rows: [{ cnt: '5' }] };
      if (sql.includes('/* staff_active_records */')) return { rows: [{ cnt: '4' }] };
      if (sql.includes('/* staff_assignment */')) {
        return {
          rows: [{
            branch_id: '1',
            branch_name: 'Cơ sở chính',
            department_id: '18',
            department_name: 'Khoa Da liễu - Mề đay',
            room_id: '55',
            room_name: 'P.105',
          }],
        };
      }
      return { rows: [] };
    },
  });
  const base1 = await serve(t, staffApp);
  const r1 = await fetch(`${base1}/api/v1/workspace/counters`);
  assert.equal(r1.status, 200);
  const b1 = await r1.json();
  assert.deepEqual(b1.data, {
    unread_notifications: 3,
    pending_queue_count: 5,
    active_records_count: 4,
    staff_assignment: {
      branch_id: '1',
      branch_name: 'Cơ sở chính',
      department_id: '18',
      department_name: 'Khoa Da liễu - Mề đay',
      room_id: '55',
      room_name: 'P.105',
    },
  });

  const patientApp = makeHarness({
    databaseWriteEnabled: false,
    principal: { account_id: '30', person_id: '11', patient_id: '11', permissions: ['manage_medical_records'] },
    query: async (sql) => {
      if (sql.includes('FROM public.thongbao')) return { rows: [{ cnt: '1' }] };
      if (sql.includes('/* patient_active_records */')) return { rows: [{ cnt: '2' }] };
      return { rows: [] };
    },
  });
  const base2 = await serve(t, patientApp);
  const r2 = await fetch(`${base2}/api/v1/workspace/counters`);
  assert.equal(r2.status, 200);
  const b2 = await r2.json();
  assert.deepEqual(b2.data, {
    unread_notifications: 1,
    pending_queue_count: null,
    active_records_count: 2,
    staff_assignment: null,
  });
});

test('GET /api/v1/workspace/search scopes patients strictly to assigned doctor and validates query length', async (t) => {
  const executedSql = [];
  const app = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', permissions: ['manage_medical_records'] },
    query: async (sql, values) => {
      executedSql.push({ sql, values });
      if (sql.includes('/* search_patients */')) {
        return { rows: [{ patient_id: '11', full_name: 'Nguyễn Thị Hoa', phone: '0912345678', ma_his: 'BN26-004812', gender: 'Nu', birth_date: '1992-03-18' }] };
      }
      if (sql.includes('/* search_records */')) {
        return { rows: [{ record_id: '102', patient_id: '11', full_name: 'Nguyễn Thị Hoa', loai_benh_an: 'MAN', trang_thai: 'in_progress', has_visit: true }] };
      }
      return { rows: [] };
    },
  });

  const base = await serve(t, app);
  const badEmpty = await fetch(`${base}/api/v1/workspace/search?q=%20%20`);
  assert.equal(badEmpty.status, 400);
  assert.equal((await badEmpty.json()).code, pc('2003'));

  const badOneChar = await fetch(`${base}/api/v1/workspace/search?q=a`);
  assert.equal(badOneChar.status, 400);
  assert.equal((await badOneChar.json()).code, pc('2003'));

  const badLong = await fetch(`${base}/api/v1/workspace/search?q=${'a'.repeat(81)}`);
  assert.equal(badLong.status, 400);

  const ok = await fetch(`${base}/api/v1/workspace/search?q=Hoa`);
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.data.patients.length, 1);
  assert.equal(body.data.records.length, 1);
  const patientSql = executedSql.find((c) => c.sql.includes('/* search_patients */'));
  assert.ok(patientSql);
  assert.match(patientSql.sql, /phienkham[\s\S]*ma_bac_si/);

  // Review Focus #1 + #id search: "#173" strips "#" for numeric ID matching and BHYT/HIS/phone matching stays gated behind ma_bac_si assignment.
  executedSql.length = 0;
  const hashRes = await fetch(`${base}/api/v1/workspace/search?q=%23173`);
  assert.equal(hashRes.status, 200);
  const hashPatientSql = executedSql.find((c) => c.sql.includes('/* search_patients */'));
  const hashRecordSql = executedSql.find((c) => c.sql.includes('/* search_records */'));
  assert.equal(hashPatientSql.values[2], '173');
  assert.equal(hashRecordSql.values[2], '173');
  assert.match(hashRecordSql.sql, /JOIN public\.benhnhan b ON b\.ma_benh_nhan = h\.ma_benh_nhan/);
  assert.match(hashRecordSql.sql, /EXISTS \(SELECT 1 FROM public\.phienkham av WHERE av\.ma_ho_so = h\.ma_ho_so AND av\.ma_bac_si = \$1::bigint\)\s+AND \([\s\S]*bhyt_so_the/);

  // S2-23: Nurse (dieu_duong) is blocked from doctor worklist (403/3103)
  const { createWorkstationNavService } = require('../src/modules/clinical/workstation-nav.service');
  const navSvc = createWorkstationNavService({ pool: { async query() { return { rows: [] }; } }, actionPermissions: DEFAULT_ACTION_PERMISSIONS });
  await assert.rejects(
    navSvc.worklist({ staff_id: '9', role_name: 'dieu_duong', permissions: ['manage_medical_records'] }, {}),
    { status: 403, code: '3103' },
  );
});

test('S2-26: dual-identity counters include patient_active_records_count without altering single-role shapes', async () => {
  const { createWorkstationNavService } = require('../src/modules/clinical/workstation-nav.service');
  const pool = {
    async query(sql) {
      if (sql.includes('FROM public.thongbao')) return { rows: [{ cnt: '2' }] };
      if (sql.includes('/* staff_active_records */')) return { rows: [{ cnt: '3' }] };
      if (sql.includes('/* patient_active_records */')) return { rows: [{ cnt: '1' }] };
      return { rows: [] };
    },
  };
  const svc = createWorkstationNavService({ pool, actionPermissions: DEFAULT_ACTION_PERMISSIONS });
  const dual = await svc.counters({ account_id: '20', staff_id: '7', patient_id: '7', permissions: ['manage_medical_records'] });
  assert.equal(dual.patient_active_records_count, 1);
  assert.equal(dual.active_records_count, 3);
});

test('S2-25: patient-dashboard filters past follow-up dates and requires AND on active UAS cycle', async () => {
  const { createPatientDashboardService } = require('../src/modules/clinical/patient-dashboard.service');
  const seenSql = [];
  const client = {
    async query(sql, values = []) {
      seenSql.push({ sql, values });
      return { rows: [] };
    },
    release() {},
  };
  const pool = { async connect() { return client; } };
  const svc = createPatientDashboardService({ pool, today: () => '2026-12-25' });
  await svc.readDashboard({ account_id: '30', patient_id: '11' });
  const recordsSql = seenSql.find((q) => q.sql.includes('FROM public.hosobenhan'));
  assert.match(recordsSql.sql, /ngay_hen_tai_kham >= \$2::date/);
  assert.deepEqual(recordsSql.values, ['11', '2026-12-25']);
  const cycleSql = seenSql.find((q) => q.sql.includes('FROM public.v_chukytheodoiuas7'));
  assert.match(cycleSql.sql, /trang_thai_chu_ky = 'DANG_THEO_DOI'\s+AND\s+\(\$2::date BETWEEN/i);
});
