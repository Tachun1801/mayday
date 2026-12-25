const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('../src/app/app');
const { DEFAULT_ACTION_PERMISSIONS } = require('../src/config/auth');
const { DUMMY_BCRYPT_HASH } = require('../src/shared/password-policy');
const { publicCode: pc } = require('../src/shared/response-codes');
const { withSessions } = require('./session-fake');

const JWT_SECRET = 'phase2-analytics-and-openapi-secret-key-32chars';

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => { server.closeAllConnections?.(); await new Promise((resolve) => server.close(resolve)); });
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

function makeAccountRow({
  accountId = '20',
  personId = '7',
  username = 'bs.bao',
  staffId = '7',
  branchId = '1',
  patientId = null,
  roleName = 'bac_si',
  permissions = ['manage_medical_records', 'manage_clinical', 'manage_users_v2'],
} = {}) {
  return {
    account_id: accountId,
    person_id: personId,
    username,
    password_hash: DUMMY_BCRYPT_HASH,
    is_active: true,
    role_id: '2',
    role_name: roleName,
    full_name: 'BS. Lê Gia Bảo',
    phone: '0901112233',
    birth_date: '1985-05-10',
    gender: 'Nam',
    avatar_path: null,
    staff_id: staffId,
    branch_id: branchId,
    department_id: '10',
    room_id: '101',
    patient_id: patientId,
    permissions,
  };
}

async function loginAndGetToken(base, username) {
  const res = await fetch(`${base}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: 'SyntheticPassword1!' }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  return body.data.token;
}

test('GET /api/v1/analytics/overview runs READ ONLY when DATABASE_WRITE_ENABLED=false, queries all 4 target views, enforces P08 record-scoped UAS7 diary days, and returns zero patient PII', async (t) => {
  const txCalls = [];
  let released = 0;
  const doctorAccount = makeAccountRow();

  const client = {
    async query(sql, values = []) {
      txCalls.push({ sql, values });
      if (sql === 'BEGIN TRANSACTION READ ONLY' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('/* analytics_records_summary */')) {
        return {
          rows: [
            { loai_benh_an: 'MAN', trang_thai: 'in_progress', cnt: 4 },
            { loai_benh_an: 'MAN', trang_thai: 'completed', cnt: 2 },
            { loai_benh_an: 'CAP', trang_thai: 'in_progress', cnt: 3 },
            { loai_benh_an: 'TUY_CHINH', trang_thai: 'draft', cnt: 1 },
          ],
        };
      }
      if (sql.includes('/* analytics_chronic_subtypes */')) {
        return {
          rows: [
            { chan_doan_chinh: 'CSU', phan_nhom_csu: 'CSU Type IIb', cnt: 3 },
            { chan_doan_chinh: 'CSU + CIndU', phan_nhom_csu: 'CSU Type I', cnt: 2 },
            { chan_doan_chinh: 'CIndU', phan_nhom_csu: 'CSU Type I', cnt: 1 },
          ],
        };
      }
      if (sql.includes('/* analytics_uas7_bands */')) {
        return {
          rows: [{
            band_0: 1,
            band_1_6: 1,
            band_7_15: 2,
            band_16_27: 1,
            band_28_42: 1,
          }],
        };
      }
      if (sql.includes('/* analytics_uct_control */')) {
        return {
          rows: [{
            controlled_gte_12: 3,
            uncontrolled_lt_12: 2,
            total_assessed: 5,
          }],
        };
      }
      if (sql.includes('/* analytics_treatment_ladder */')) {
        return {
          rows: [
            { step_code: 'BUOC_1_SGAH1_CHUAN', item_count: 5 },
            { step_code: 'BUOC_2_SGAH1_TANG_LIEU', item_count: 3 },
            { step_code: 'BUOC_3_OMALIZUMAB', item_count: 1 },
          ],
        };
      }
      if (sql.includes('/* analytics_diary_adherence */')) {
        return {
          rows: [{
            total_cycles: 4,
            full_7_day_cycles: 3,
            partial_cycles: 1,
            avg_valid_days: '6.25',
          }],
        };
      }
      if (sql.includes('/* analytics_red_flags */')) {
        return { rows: [{ cnt: 2 }] };
      }
      if (sql.includes('/* analytics_branch_info */')) {
        return { rows: [{ branch_id: '1', branch_name: 'Bệnh viện Da liễu Trung ương - Cơ sở 1' }] };
      }
      if (sql.includes('/* analytics_branch_counts */')) {
        return {
          rows: [{
            total_departments: 4,
            total_rooms: 12,
            active_staff_count: 18,
            active_records_count: 47,
            pending_queue_count: 3,
          }],
        };
      }
      if (sql.includes('/* analytics_departments_workload */')) {
        return {
          rows: [
            {
              department_id: '10',
              department_name: 'Khoa Dị ứng - Miễn dịch lâm sàng',
              department_type: 'LAM_SANG',
              room_count: 4,
              staff_count: 7,
              visit_count: 68,
            },
          ],
        };
      }
      if (sql.includes('/* analytics_lab_turnaround */')) {
        return {
          rows: [{
            waiting_requests: 5,
            partial_requests: 2,
            completed_requests: 19,
            urgent_open_requests: 1,
            avg_turnaround_hours: '3.45',
          }],
        };
      }
      if (sql.includes('/* analytics_classification_concordance */')) {
        return {
          rows: [{
            total_confirmed: 20,
            matched_count: 18,
          }],
        };
      }
      return { rows: [] };
    },
    release() {
      released += 1;
    },
  };

  const rawPool = {
    async query(sql) {
      if (sql.includes('FROM public.taikhoan a')) {
        return { rows: [doctorAccount] };
      }
      assert.fail(`Analytics queries must execute on transaction client, not pool.query: ${sql}`);
    },
    async connect() {
      return client;
    },
  };

  const app = createApp({
    pool: withSessions(rawPool),
    databaseWriteEnabled: false,
    authConfig: {
      jwtSecret: JWT_SECRET,
      actionPermissions: DEFAULT_ACTION_PERMISSIONS,
      passwordVerifier: async () => true,
    },
    logger() {},
  });
  const base = await serve(t, app);
  const token = await loginAndGetToken(base, 'bs.bao');

  const res = await fetch(`${base}/api/v1/analytics/overview`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.code, '1000');

  // Executed inside BEGIN TRANSACTION READ ONLY -> ROLLBACK
  assert.equal(txCalls[0].sql, 'BEGIN TRANSACTION READ ONLY');
  assert.equal(txCalls.at(-1).sql, 'ROLLBACK');
  assert.equal(released, 1);

  // All 4 target views queried
  const joinedSql = txCalls.map((c) => c.sql).join('\n');
  assert.match(joinedSql, /public\.v_hosobenhan_hieu_luc\b/);
  assert.match(joinedSql, /public\.v_chukytheodoiuas7\b/);
  assert.match(joinedSql, /public\.v_chidinhcanlamsang_tong_quan\b/);
  assert.match(joinedSql, /public\.v_doi_chieu_phan_loai\b/);

  // Review Focus #3 (P08): diary_adherence scopes valid days via nhatkyuashangngay.ma_ho_so_man = h.ma_ho_so
  const diaryQuery = txCalls.find((c) => c.sql.includes('/* analytics_diary_adherence */'));
  assert.ok(diaryQuery);
  assert.match(diaryQuery.sql, /n\.ma_ho_so_man\s*=\s*h\.ma_ho_so/);
  assert.doesNotMatch(diaryQuery.sql, /\bc\.so_ngay_hop_le\b/);

  // pending_queue_count queries unassigned draft records (matching consultation.repository.js / workstation-nav.repository.js)
  const branchCountsQuery = txCalls.find((c) => c.sql.includes('/* analytics_branch_counts */'));
  assert.ok(branchCountsQuery);
  assert.match(branchCountsQuery.sql, /h\.trang_thai\s*=\s*'draft'/);
  assert.match(branchCountsQuery.sql, /h\.trang_thai\s+IN\s*\(\s*'draft'\s*,\s*'in_progress'\s*\)/);
  assert.doesNotMatch(branchCountsQuery.sql, /h\.trang_thai\s*=\s*'pending'/);

  const { clinical_cohort: cohort, branch_operations: ops } = body.data;
  assert.equal(cohort.total_assigned_records, 10);
  assert.deepEqual(cohort.records_by_type, { CAP: 3, MAN: 6, TUY_CHINH: 1 });
  assert.deepEqual(cohort.records_by_status, { draft: 1, in_progress: 7, completed: 2 });
  assert.equal(cohort.chronic_subtypes.by_main_diagnosis.CSU, 3);
  assert.equal(cohort.disease_control.uas7_bands.band_7_15, 2);
  assert.equal(cohort.disease_control.uct_control.controlled_gte_12, 3);
  assert.equal(cohort.treatment_ladder.length, 3);
  assert.equal(cohort.diary_adherence.full_7_day_cycles, 3);
  assert.equal(cohort.diary_adherence.avg_valid_days, 6.25);
  assert.equal(cohort.red_flag_alerts_count, 2);

  assert.equal(ops.branch_summary.branch_name, 'Bệnh viện Da liễu Trung ương - Cơ sở 1');
  assert.equal(ops.branch_summary.active_records_count, 47);
  assert.equal(ops.departments_workload[0].visit_count, 68);
  assert.equal(ops.lab_turnaround.urgent_open_requests, 1);
  assert.equal(ops.lab_turnaround.avg_turnaround_hours, 3.45);
  assert.equal(ops.classification_concordance.concordance_rate_pct, 90);

  // Zero patient PII in branch_operations
  const serializedOps = JSON.stringify(ops);
  assert.doesNotMatch(serializedOps, /ho_ten|so_dien_thoai|patient_id|ma_benh_nhan|bhyt/i);
});

test('GET /api/v1/analytics/overview gates sub-keys by uas.read / prescriptions.read and rejects unauthorized staff or patients with 403 (1009)', async (t) => {
  const customActions = {
    ...DEFAULT_ACTION_PERMISSIONS,
    'records.read': ['rec_r'],
    'uas.read': ['uas_r'],
    'prescriptions.read': ['rx_r'],
    'labs.read': ['lab_r'],
    'facilities.read': ['fac_r'],
    'accounts.read': ['acc_r'],
  };
  const accountsByUsername = {
    'bs.limited': makeAccountRow({ accountId: '21', personId: '8', username: 'bs.limited', staffId: '8', permissions: ['rec_r'] }),
    'nv.adminonly': makeAccountRow({ accountId: '23', personId: '10', username: 'nv.adminonly', staffId: '10', permissions: ['fac_r'] }),
    'nv.noperms': makeAccountRow({ accountId: '22', personId: '9', username: 'nv.noperms', staffId: '9', permissions: ['unrelated_perm'] }),
    'bn.hoa': makeAccountRow({ accountId: '30', personId: '11', username: 'bn.hoa', staffId: null, branchId: null, patientId: '11', permissions: ['rec_r'] }),
  };

  const client = {
    async query(sql) {
      if (sql === 'BEGIN TRANSACTION READ ONLY' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('/* analytics_records_summary */')) {
        return { rows: [{ loai_benh_an: 'MAN', trang_thai: 'in_progress', cnt: 1 }] };
      }
      if (sql.includes('/* analytics_uct_control */')) {
        return { rows: [{ controlled_gte_12: 1, uncontrolled_lt_12: 0, total_assessed: 1 }] };
      }
      if (sql.includes('/* analytics_red_flags */')) {
        return { rows: [{ cnt: 0 }] };
      }
      if (sql.includes('/* analytics_branch_info */')) {
        return { rows: [{ branch_id: '1', branch_name: 'Cơ sở 1' }] };
      }
      if (sql.includes('/* analytics_branch_counts */')) {
        return { rows: [{ total_departments: 2, total_rooms: 5, active_staff_count: 8, active_records_count: 12, pending_queue_count: 1 }] };
      }
      if (sql.includes('/* analytics_lab_turnaround */')) {
        assert.fail('readLabTurnaround must not execute when caller lacks labs.read');
      }
      if (sql.includes('/* analytics_classification_concordance */')) {
        return { rows: [{ total_confirmed: 4, matched_count: 4 }] };
      }
      return { rows: [] };
    },
    release() {},
  };

  let lastLoggedIn = 'bs.limited';
  const rawPool = {
    async query(sql, values = []) {
      if (sql.includes('lower(a.ten_dang_nhap) = lower($1)')) {
        lastLoggedIn = values[0];
        return { rows: [accountsByUsername[values[0]]] };
      }
      if (sql.includes('WHERE a.ma_tai_khoan = $1')) {
        const match = Object.values(accountsByUsername).find((a) => a.account_id === String(values[0]));
        return { rows: match ? [match] : [accountsByUsername[lastLoggedIn]] };
      }
      return { rows: [] };
    },
    async connect() {
      return client;
    },
  };

  const app = createApp({
    pool: withSessions(rawPool),
    databaseWriteEnabled: false,
    authConfig: {
      jwtSecret: JWT_SECRET,
      actionPermissions: customActions,
      passwordVerifier: async () => true,
    },
    logger() {},
  });
  const base = await serve(t, app);

  // 1. Limited doctor (has records.read, lacks uas.read, prescriptions.read, facilities.read, accounts.read)
  const limitedToken = await loginAndGetToken(base, 'bs.limited');
  const limitedRes = await fetch(`${base}/api/v1/analytics/overview`, {
    headers: { Authorization: `Bearer ${limitedToken}` },
  });
  assert.equal(limitedRes.status, 200);
  const limitedData = (await limitedRes.json()).data;
  assert.equal(limitedData.branch_operations, null);
  assert.equal(limitedData.clinical_cohort.disease_control.uas7_bands, null);
  assert.equal(limitedData.clinical_cohort.diary_adherence, null);
  assert.equal(limitedData.clinical_cohort.treatment_ladder, null);
  assert.equal(limitedData.clinical_cohort.disease_control.uct_control.controlled_gte_12, 1);

  // 1b. Branch admin with facilities.read but lacking labs.read -> lab_turnaround gated to null
  const adminOnlyToken = await loginAndGetToken(base, 'nv.adminonly');
  const adminOnlyRes = await fetch(`${base}/api/v1/analytics/overview`, {
    headers: { Authorization: `Bearer ${adminOnlyToken}` },
  });
  assert.equal(adminOnlyRes.status, 200);
  const adminOnlyData = (await adminOnlyRes.json()).data;
  assert.equal(adminOnlyData.clinical_cohort, null);
  assert.equal(adminOnlyData.branch_operations.branch_summary.branch_id, '1');
  assert.equal(adminOnlyData.branch_operations.branch_summary.pending_queue_scope, null);
  assert.equal(typeof adminOnlyData.branch_operations.branch_summary.assigned_rooms_count, 'number');
  assert.equal(typeof adminOnlyData.branch_operations.branch_summary.unassigned_rooms_count, 'number');
  assert.equal(adminOnlyData.branch_operations.lab_turnaround, null);

  // 2. Staff without records.read / facilities.read / accounts.read -> 403 (1009)
  const noPermsToken = await loginAndGetToken(base, 'nv.noperms');
  const noPermsRes = await fetch(`${base}/api/v1/analytics/overview`, {
    headers: { Authorization: `Bearer ${noPermsToken}` },
  });
  assert.equal(noPermsRes.status, 403);
  assert.equal((await noPermsRes.json()).code, pc('3101'));

  // 3. Patient principal -> 403 (1009)
  const patientToken = await loginAndGetToken(base, 'bn.hoa');
  const patientRes = await fetch(`${base}/api/v1/analytics/overview`, {
    headers: { Authorization: `Bearer ${patientToken}` },
  });
  assert.equal(patientRes.status, 403);
  assert.equal((await patientRes.json()).code, pc('3101'));

  // S2-23: Nurse (dieu_duong) is blocked from analytics overview (403/3103)
  const { createAnalyticsService } = require('../src/modules/clinical/analytics.service');
  const nurseSvc = createAnalyticsService({ pool: rawPool, actionPermissions: DEFAULT_ACTION_PERMISSIONS });
  await assert.rejects(
    nurseSvc.overview({ staff_id: '9', role_name: 'dieu_duong', permissions: ['manage_medical_records'] }),
    { status: 403, code: '3103' },
  );
});

test('GET /api/v1/openapi.json serves live OpenAPI metadata, tags_summary, and paths for staff and rejects patients or unauthenticated callers', async (t) => {
  const staffAccount = makeAccountRow({ accountId: '20', username: 'bs.bao', staffId: '7' });
  const patientAccount = makeAccountRow({ accountId: '30', personId: '11', username: 'bn.hoa', staffId: null, branchId: null, patientId: '11' });

  const rawPool = {
    async query(sql, values = []) {
      if (sql.includes('lower(a.ten_dang_nhap) = lower($1)')) {
        return { rows: [values[0] === 'bn.hoa' ? patientAccount : staffAccount] };
      }
      if (sql.includes('WHERE a.ma_tai_khoan = $1')) {
        return { rows: [String(values[0]) === '30' ? patientAccount : staffAccount] };
      }
      return { rows: [] };
    },
    async connect() {
      return { async query() { return { rows: [] }; }, release() {} };
    },
  };

  const app = createApp({
    pool: withSessions(rawPool),
    databaseWriteEnabled: false,
    authConfig: {
      jwtSecret: JWT_SECRET,
      actionPermissions: DEFAULT_ACTION_PERMISSIONS,
      passwordVerifier: async () => true,
    },
    logger() {},
  });
  const base = await serve(t, app);

  // Unauthenticated -> 401
  const unauth = await fetch(`${base}/api/v1/openapi.json`);
  assert.equal(unauth.status, 401);

  // Patient -> 403
  const patientToken = await loginAndGetToken(base, 'bn.hoa');
  const patRes = await fetch(`${base}/api/v1/openapi.json`, {
    headers: { Authorization: `Bearer ${patientToken}` },
  });
  assert.equal(patRes.status, 403);
  assert.equal((await patRes.json()).code, pc('3101'));

  // Staff -> 200 with OpenAPI summary & paths
  const staffToken = await loginAndGetToken(base, 'bs.bao');
  const okRes = await fetch(`${base}/api/v1/openapi.json`, {
    headers: { Authorization: `Bearer ${staffToken}` },
  });
  assert.equal(okRes.status, 200);
  const okBody = await okRes.json();
  assert.equal(okBody.code, '1000');
  assert.ok(okBody.data.total_paths >= 150);
  assert.ok(Array.isArray(okBody.data.tags_summary) && okBody.data.tags_summary.length > 0);
  assert.ok(okBody.data.info?.title);
  assert.ok(okBody.data.paths && typeof okBody.data.paths === 'object');
});
