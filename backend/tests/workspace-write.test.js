const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');
const { DEFAULT_ACTION_PERMISSIONS, isActionAllowed } = require('../src/config/auth');

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => { server.closeAllConnections?.(); await new Promise((resolve) => server.close(resolve)); });
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

function makeHarness({ principal, actionPermissions = DEFAULT_ACTION_PERMISSIONS, clientQuery }) {
  const { createWorkstationNavRouter } = require('../src/modules/clinical/workstation-nav.routes');
  const calls = [];
  let released = 0;
  const client = {
    async query(sql, values = []) {
      calls.push({ sql, values });
      return clientQuery(sql, values);
    },
    release() {
      released += 1;
    },
  };
  const pool = {
    async connect() {
      return client;
    },
    async query() {
      assert.fail('All workspace writes must run on the single transaction client');
    },
  };
  const authenticate = (req, _res, next) => { req.auth = principal; next(); };
  const authorize = (action) => (req, _res, next) => {
    const mapping = actionPermissions[action];
    if (!isActionAllowed(req.auth?.permissions, mapping)) {
      return next(Object.assign(new Error('Permission denied'), { status: 403, code: '3101', expose: true }));
    }
    return next();
  };
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createWorkstationNavRouter({ pool, authenticate, authorize, actionPermissions }));
  app.use(errorHandler);
  return { app, calls, getReleased: () => released };
}

test('PATCH /api/v1/medical-records/:id/workspace saves multi-section EMR draft atomically, normalizes paired false flags to null, and enriches NHAC_TAI_KHAM with stop_instructions', async (t) => {
  const notifications = [];
  const { app, calls } = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql, values) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('SELECT ma_benh_nhan::text AS patient_id FROM public.hosobenhan')) {
        return { rows: [{ patient_id: '11' }] };
      }
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11', initial_template_id: null }] };
      }
      if (sql.includes('FOR NO KEY UPDATE OF p')) return { rows: [{ ma_benh_nhan: '11' }] };
      if (sql.includes('FOR UPDATE OF v')) return { rows: [{ id: '55', loai_benh_an: 'MAN', ngay_kham: '2026-12-17' }] };
      if (sql.includes('FROM public.tiensubanthan WHERE ma_ho_so = $1 FOR UPDATE')) return { rows: [{ id: '401' }] };
      if (sql.includes('FROM public.dauhieusinhton') && sql.includes('FOR UPDATE')) return { rows: [{ id: '501' }] };
      if (sql.includes('FROM public.danhgiamucdohoatdongbenh') && sql.includes('FOR UPDATE')) return { rows: [] };
      if (sql.includes('FROM public.ketquaproms') && sql.includes('FOR UPDATE')) return { rows: [] };
      if (sql.includes('FROM public.loainghiemphap')) return { rows: [{ id: '2', la_can_nguyen_khac: false }] };
      if (sql.includes('FROM public.phiennghiemphapkichthich') && sql.includes('FOR UPDATE')) return { rows: [{ id: '601' }] };
      if (sql.includes('FROM public.ketquacanlamsang') && sql.includes('FOR UPDATE')) return { rows: [] };
      if (sql.startsWith('INSERT INTO public.ketquacanlamsang (')) return { rows: [{ ma_ket_qua_can_lam_sang: '701' }] };
      if (sql.startsWith('UPDATE ') || sql.startsWith('INSERT ') || sql.startsWith('DELETE ')) {
        if (sql.includes('INSERT INTO public.thongbao')) {
          notifications.push({ sql, values });
          return { rows: [{ id: String(800 + notifications.length) }] };
        }
        return { rows: [{ id: '1', ma_nguoi: '11', ma_benh_nhan: '11', ma_ho_so: '21', ma_phien_kham: '55', ma_ket_qua_can_lam_sang: '701', ma_tien_su_ban_than: '401', ma_dau_hieu_sinh_ton: '501', ma_phien_nghiem_phap: '601' }] };
      }
      if (sql.includes('FROM public.chidanngungthuoc')) {
        return {
          rows: [
            { thuoc_can_ngung: 'Bilastine 20mg', thoi_gian_ngung_ngay: 5, muc_dich: 'Test huyet thanh tu than' },
          ],
        };
      }
      if (sql.includes('FROM public.taikhoan') && sql.includes('ma_nguoi = $1')) {
        return { rows: [{ id: '30' }] };
      }
      return { rows: [] };
    },
  });

  const base = await serve(t, app);
  const res = await fetch(`${base}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visit_id: '55',
      patient: {
        person: { ho_ten: 'Nguyễn Thị Hoa' },
        patient: { bhyt_so_the: 'DN4010123456789' },
      },
      record: {
        record: { tien_su_gia_dinh: 'Khong', tien_su_gia_dinh_ghi_ro: 'STALE_MUST_BECOME_NULL' },
        detail: { chan_doan_chinh: 'CSU', phan_nhom_csu: 'CSU Type IIb' },
      },
      visit: {
        visit: { sot: false, sot_nhiet_do_c: '38.5', ngay_hen_tai_kham: '2027-01-14', tom_tat_buoi_kham: 'Tóm tắt mẫu' },
        detail: { hien_tai_co_san_phu: true, phu_thanh_quan: false },
      },
      history: {
        personal_history: { tien_su_co_dia: false, tien_su_co_dia_ghi_ro: 'STALE_CO_DIA' },
      },
      vitals: { mach: '80', huyet_ap_tam_thu: '120', huyet_ap_tam_truong: '75', bat_thuong_co_quan_khac: false, bat_thuong_co_quan_khac_ghi_ro: 'STALE_ORGAN' },
      lesion_details: {
        chronic: [
          { tinh_trang_dung_thuoc: 'KHONG_DUNG_THUOC', dang_ton_thuong: 'Hinh ban do', kich_thuoc: '25', thoi_gian_ton_tai: '6', so_luong: 30, vi_tri: 'Bất kỳ' },
        ],
      },
      uas_assessment: {
        du_du_lieu_7_ngay: true,
        hss7_san_phu_khong_dung_thuoc: 14,
        iss7_ngua_khong_dung_thuoc: 12,
        uas7_tong_khong_dung_thuoc: 26,
      },
      proms: { uct_diem: 8, dlqi_diem: 11 },
      provocation_test: {
        ngung_khang_histamine: false,
        thoi_gian_ngung_histamine: '5',
        ngung_corticoid: false,
        items: [{ loai_nghiem_phap: '2', ket_qua: 'Duong tinh', nguong_gia_tri_so: '3', don_vi_do: 'diem', diem_ngua_nrs: 6 }],
      },
      lab_result: {
        result: { wbc: '7.8000', crp: '2.1000' },
        detail: { test_huyet_thanh_tu_than: 'Am tinh', asst_duong_kinh_mm: '6.0000', anti_tpo: '96.0000' },
      },
    }),
  });

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.code, '1000');
  assert.equal(calls[0].sql, 'BEGIN');
  assert.equal(calls.at(-1).sql, 'COMMIT');

  // Review Focus #1: paired false/negative flags automatically null out companion detail values
  const serializedValues = JSON.stringify(calls.map((c) => c.values));
  assert.doesNotMatch(serializedValues, /STALE_MUST_BECOME_NULL|STALE_CO_DIA|STALE_ORGAN|"38\.5"|"6\.0000"/);
  const labSubtypeInsert = calls.find((c) => c.sql.includes('INSERT INTO public.ketquacanlamsangman'));
  assert.deepEqual(labSubtypeInsert.values, ['701', 'Am tinh', null, '96.0000']);

  // Follow-up notification enriched with chidanngungthuoc stop instructions
  const followUpNotif = notifications.find((n) => n.values[1] === 'NHAC_TAI_KHAM');
  assert.ok(followUpNotif);
  assert.match(followUpNotif.values[4], /Bilastine 20mg/);
  assert.match(followUpNotif.values[4], /5 ngày/);
  const followUpData = JSON.parse(followUpNotif.values[5]);
  assert.equal(followUpData.stop_instructions[0].thuoc_can_ngung, 'Bilastine 20mg');
});

test('PATCH /api/v1/medical-records/:id/workspace rolls back entire transaction on mid-flight DB error', async (t) => {
  const { app, calls, getReleased } = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11' }] };
      }
      if (sql.includes('FOR UPDATE OF v')) {
        return { rows: [{ id: '55', loai_benh_an: 'MAN', ngay_kham: '2026-12-17' }] };
      }
      if (sql.startsWith('UPDATE public.hosobenhan')) {
        return { rows: [{ ma_ho_so: '21' }] };
      }
      if (sql.includes('FROM public.ketquaproms')) {
        throw Object.assign(new Error('synthetic check violation'), { code: '23514' });
      }
      return { rows: [] };
    },
  });
  const base = await serve(t, app);
  const res = await fetch(`${base}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visit_id: '55',
      record: { record: { chan_doan_tuyen_truoc: 'Tuyến trước' } },
      proms: { uct_diem: 10 },
    }),
  });
  assert.equal(res.status, 400);
  assert.equal(calls[0].sql, 'BEGIN');
  assert.equal(calls.at(-1).sql, 'ROLLBACK');
  assert.equal(getReleased(), 1);
});

test('PATCH /api/v1/medical-records/:id/workspace updates existing lab_result in-place without duplicate notification and enforces patients.write & visit doctor ownership', async (t) => {
  // 1. In-place lab update (Review Focus #2)
  const notifications = [];
  const executed = [];
  const h1 = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql, values) => {
      executed.push({ sql, values });
      if (sql.includes('FOR UPDATE OF h')) return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11' }] };
      if (sql.includes('FOR UPDATE OF v')) return { rows: [{ id: '55', loai_benh_an: 'MAN', ngay_kham: '2026-12-17' }] };
      if (sql.includes('FROM public.ketquacanlamsang') && sql.includes('FOR UPDATE')) {
        return { rows: [{ id: '701' }] };
      }
      if (sql.includes('INSERT INTO public.thongbao')) {
        notifications.push({ sql, values });
        return { rows: [{ id: '900' }] };
      }
      return { rows: [{ ma_ket_qua_can_lam_sang: '701' }] };
    },
  });
  const base1 = await serve(t, h1.app);
  const r1 = await fetch(`${base1}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visit_id: '55',
      lab_result: { result: { wbc: '8.2000' }, detail: { anti_tpo: '110.0000' } },
    }),
  });
  assert.equal(r1.status, 200);
  assert.ok(executed.some((c) => c.sql.startsWith('UPDATE public.ketquacanlamsang ')));
  assert.ok(executed.some((c) => c.sql.startsWith('UPDATE public.ketquacanlamsangman ')));
  assert.equal(executed.some((c) => c.sql.startsWith('DELETE FROM public.ketquacanlamsang')), false);
  assert.equal(notifications.length, 0);

  // 2. Missing patients.write rejects patient branch with 403
  const customActions = {
    ...DEFAULT_ACTION_PERMISSIONS,
    'records.write': ['rec_w'],
    'patients.write': ['pat_w'],
  };
  const h2 = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['rec_w'] },
    actionPermissions: customActions,
    clientQuery: async () => ({ rows: [] }),
  });
  const base2 = await serve(t, h2.app);
  const r2 = await fetch(`${base2}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ patient: { person: { ho_ten: 'Denied' } } }),
  });
  assert.equal(r2.status, 403);
  assert.equal((await r2.json()).code, pc('3101'));

  // 3. Review Focus #3: Doctor B targeting Visit #1 owned by Doctor A -> 404
  const h3 = makeHarness({
    principal: { account_id: '22', person_id: '9', staff_id: '9', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql) => {
      if (sql.includes('FOR UPDATE OF h')) return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11' }] };
      if (sql.includes('FOR UPDATE OF v')) return { rows: [] };
      return { rows: [] };
    },
  });
  const base3 = await serve(t, h3.app);
  const r3 = await fetch(`${base3}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visit_id: '54', visit: { visit: { dan_do: 'Hijack attempt' } } }),
  });
  assert.equal(r3.status, 404);
  assert.equal((await r3.json()).code, pc('4001'));
});

test('POST /api/v1/medical-records/:id/remind-diary emits NHAC_NHAT_KY, prevents same-day spam, and rejects walk-in without active taikhoan', async (t) => {
  let alreadySentToday = false;
  let hasPatientAccount = true;
  const { app } = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql) => {
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11' }] };
      }
      if (sql.includes('/* check_diary_reminder_today */')) {
        return { rows: alreadySentToday ? [{ id: '888' }] : [] };
      }
      if (sql.includes('FROM public.taikhoan') && sql.includes('ma_nguoi = $1')) {
        return { rows: hasPatientAccount ? [{ id: '30' }] : [] };
      }
      if (sql.includes('INSERT INTO public.thongbao')) {
        return { rows: [{ id: '889' }] };
      }
      return { rows: [] };
    },
  });

  const base = await serve(t, app);
  const ok = await fetch(`${base}/api/v1/medical-records/21/remind-diary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'UAS7', note: 'Nhớ ghi điểm trước tái khám nhé' }),
  });
  assert.equal(ok.status, 201);
  const okBody = await ok.json();
  assert.equal(okBody.data.notification_id, '889');

  alreadySentToday = true;
  const dup = await fetch(`${base}/api/v1/medical-records/21/remind-diary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'UAS7' }),
  });
  assert.equal(dup.status, 409);
  assert.equal((await dup.json()).code, pc('4005'));

  alreadySentToday = false;
  hasPatientAccount = false;
  const walkIn = await fetch(`${base}/api/v1/medical-records/21/remind-diary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'UAS7' }),
  });
  assert.equal(walkIn.status, 409);
  assert.equal((await walkIn.json()).code, pc('4009'));
});

test('PATCH /api/v1/medical-records/:id/workspace enforces lockVisit on visit-bound form_answers and normalizes null/cleared flags & allergy/acute pairs', async (t) => {
  // 1. Doctor B cannot overwrite Doctor A's visit-bound form_answers via form_id or visit_id
  const hHijack = makeHarness({
    principal: { account_id: '22', person_id: '9', staff_id: '9', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql, values) => {
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'TUY_CHINH', patient_id: '11' }] };
      }
      if (sql.includes('FROM public.phieutraloi') && sql.includes('ma_phieu = $1')) {
        return {
          rows: [{
            id: '88',
            template_id: '10',
            type: 'BENH_AN',
            visit_id: '54',
            status: 'DANG_TRA_LOI',
          }],
        };
      }
      if (sql.includes('FOR UPDATE OF v')) {
        // Only visit 55 belongs to staff 9; visit 54 belongs to staff 7
        return values[1] === '55' && values[2] === '9'
          ? { rows: [{ id: '55', loai_benh_an: 'TUY_CHINH', ngay_kham: '2026-12-18' }] }
          : { rows: [] };
      }
      return { rows: [] };
    },
  });
  const baseHijack = await serve(t, hHijack.app);
  const resHijackForm = await fetch(`${baseHijack}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      form_answers: { form_id: '88', answers: { Q1: 'Hijack' } },
    }),
  });
  assert.equal(resHijackForm.status, 404);
  assert.equal((await resHijackForm.json()).code, pc('4001'));

  // 2. Clearing flags to null + allergy_context + CAP acute lesion dang_ton_thuong != 'Khac' normalizes companions to null
  const executed = [];
  const hNorm = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql, values) => {
      executed.push({ sql, values });
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [{ id: '31', status: 'in_progress', loai_benh_an: 'CAP', patient_id: '11' }] };
      }
      if (sql.includes('FOR UPDATE OF v')) {
        return { rows: [{ id: '65', loai_benh_an: 'CAP', ngay_kham: '2026-12-18' }] };
      }
      if (sql.includes('FROM public.tiensubanthan')) return { rows: [{ id: '101' }] };
      if (sql.includes('FROM public.hoancanhkhoiphatdiung')) return { rows: [{ id: '201' }] };
      if (sql.includes('FROM public.dauhieusinhton')) return { rows: [{ id: '301' }] };
      return { rows: [{ id: '1' }] };
    },
  });
  const baseNorm = await serve(t, hNorm.app);
  const resNorm = await fetch(`${baseNorm}/api/v1/medical-records/31/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visit_id: '65',
      record: {
        record: { tien_su_gia_dinh: null, tien_su_gia_dinh_ghi_ro: 'Stale family detail' },
      },
      history: {
        personal_history: { tien_su_co_dia: null, tien_su_co_dia_ghi_ro: 'Stale personal detail' },
        allergy_context: {
          thuc_an_tung_bi: false,
          thuc_an_tien_su_ghi_ro: 'Tôm cua',
          thuoc_tung_bi: null,
          thuoc_tien_su_ghi_ro: 'NSAID',
        },
      },
      vitals: { mach: '82' },
      lesion_details: {
        acute: {
          dang_ton_thuong: 'San phu',
          dang_ton_thuong_khac: 'Stale other morphology',
        },
      },
    }),
  });
  assert.equal(resNorm.status, 200);
  const serialized = JSON.stringify(executed);
  assert.equal(serialized.includes('Stale family detail'), false);
  assert.equal(serialized.includes('Stale personal detail'), false);
  assert.equal(serialized.includes('Tôm cua'), false);
  assert.equal(serialized.includes('NSAID'), false);
  assert.equal(serialized.includes('Stale other morphology'), false);
  const vitalsLookup = executed.find((c) => c.sql.includes('FROM public.dauhieusinhton'));
  assert.ok(vitalsLookup.sql.includes('ma_bac_si = $2'));
});

test('role boundaries block admin and dieu_duong from physician-only clinical writes (3103) while allowing nurse vitals/admin support', async (t) => {
  const adminHarness = makeHarness({
    principal: {
      account_id: '1',
      person_id: '1',
      staff_id: '1',
      role_name: 'admin',
      permissions: ['manage_users_v2', 'manage_clinical', 'manage_medical_records'],
    },
    clientQuery: async () => ({ rows: [] }),
  });
  const adminBase = await serve(t, adminHarness.app);
  const adminPatch = await fetch(`${adminBase}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visit_id: '55', visit: { visit: { dan_do: 'Admin should not examine' } } }),
  });
  assert.equal(adminPatch.status, 403);
  assert.equal((await adminPatch.json()).code, pc('3103'));

  const nurseHarness = makeHarness({
    principal: {
      account_id: '559',
      person_id: '584',
      staff_id: '584',
      role_name: 'dieu_duong',
      permissions: ['manage_medical_records'],
    },
    clientQuery: async (sql) => {
      if (sql.includes('FOR UPDATE OF h')) return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'CAP', patient_id: '11' }] };
      if (sql.includes('FOR UPDATE OF v')) return { rows: [{ id: '55' }] };
      if (sql.includes('FROM public.dauhieusinhton')) return { rows: [] };
      return { rows: [{ id: '1' }] };
    },
  });
  const nurseBase = await serve(t, nurseHarness.app);
  const nurseDiagnosisAttempt = await fetch(`${nurseBase}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visit_id: '55', visit: { visit: { dan_do: 'Nurse cannot prescribe or conclude' } } }),
  });
  assert.equal(nurseDiagnosisAttempt.status, 403);
  assert.equal((await nurseDiagnosisAttempt.json()).code, pc('3103'));

  const nurseRemindAttempt = await fetch(`${nurseBase}/api/v1/medical-records/21/remind-diary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'UAS7' }),
  });
  assert.equal(nurseRemindAttempt.status, 403);
  assert.equal((await nurseRemindAttempt.json()).code, pc('3103'));

  const nurseVitalsAttempt = await fetch(`${nurseBase}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visit_id: '55', vitals: { mach: '78', nhiet_do: '36.8' } }),
  });
  assert.equal(nurseVitalsAttempt.status, 403);
  assert.equal((await nurseVitalsAttempt.json()).code, pc('3103'));

  // S2-22: custom/unknown role_name is rejected by strict bac_si allowlist
  const customRoleHarness = makeHarness({
    principal: { account_id: '25', person_id: '15', staff_id: '15', role_name: 'research_assistant', permissions: ['manage_medical_records'] },
  });
  const baseCustom = await serve(t, customRoleHarness.app);
  const customAttempt = await fetch(`${baseCustom}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visit_id: '55', vitals: { mach: '78' } }),
  });
  assert.equal(customAttempt.status, 403);
  assert.equal((await customAttempt.json()).code, pc('3103'));

  // Review Focus #1 (S3-#5): unassigned doctor NEVER acquires FOR NO KEY UPDATE OF p on benhnhan
  const unassignedLocks = [];
  const hUnassigned = makeHarness({
    principal: { account_id: '22', person_id: '8', staff_id: '8', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql) => {
      if (sql.includes('SELECT ma_benh_nhan::text AS patient_id FROM public.hosobenhan')) {
        assert.match(sql, /EXISTS\s*\(\s*SELECT 1 FROM public\.phienkham/i);
        return { rows: [] };
      }
      if (sql.includes('FOR NO KEY UPDATE OF p')) {
        unassignedLocks.push('benhnhan');
        return { rows: [{ ma_benh_nhan: '11' }] };
      }
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [] };
      }
      return { rows: [] };
    },
  });
  const baseUnassigned = await serve(t, hUnassigned.app);
  const unassignedRes = await fetch(`${baseUnassigned}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ patient: { person: { ho_ten: 'Should Not Lock' } } }),
  });
  assert.equal(unassignedRes.status, 404);
  assert.deepEqual(unassignedLocks, []);
});

test('Task 2: saveWorkspace locks benhnhan before hosobenhan when patient branch is present and maps P0001 errors', async (t) => {
  const lockOrder = [];
  const hLock = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql) => {
      if (sql.includes('SELECT ma_benh_nhan::text AS patient_id FROM public.hosobenhan')) {
        return { rows: [{ patient_id: '11' }] };
      }
      if (sql.includes('FOR NO KEY UPDATE OF p')) {
        lockOrder.push('benhnhan');
        return { rows: [{ ma_benh_nhan: '11' }] };
      }
      if (sql.includes('FOR UPDATE OF h')) {
        lockOrder.push('hosobenhan');
        return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11' }] };
      }
      return { rows: [{ id: '11' }] };
    },
  });
  const baseLock = await serve(t, hLock.app);
  const resLock = await fetch(`${baseLock}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ patient: { person: { ho_ten: 'Nguyen Van A' } } }),
  });
  assert.equal(resLock.status, 200);
  assert.deepEqual(lockOrder, ['benhnhan', 'hosobenhan']);

  // P0001 mapping inside saveWorkspace
  const hP0001 = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql) => {
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'TUY_CHINH', patient_id: '11' }] };
      }
      if (sql.includes('FROM public.phieutraloi')) {
        return { rows: [{ id: '88', template_id: '10', type: 'BENH_AN', visit_id: null, status: 'DANG_TRA_LOI' }] };
      }
      if (sql.includes('fn_luu_cau_tra_loi')) {
        throw Object.assign(new Error('Phiếu 88 đã nộp, không sửa câu trả lời được'), { code: 'P0001' });
      }
      return { rows: [] };
    },
  });
  const baseP0001 = await serve(t, hP0001.app);
  const resP0001 = await fetch(`${baseP0001}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ form_answers: { form_id: '88', answers: { Q1: 'val' } } }),
  });
  assert.equal(resP0001.status, 409);
  assert.equal((await resP0001.json()).code, pc('4009'));
});

test('PATCH /api/v1/medical-records/:id/workspace enforces urticaria diagnosis consistency (clears stale CSU/CIndU companions and rejects conflicting CAP severities)', async (t) => {
  const executed = [];
  const manHarness = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql, values = []) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11', initial_template_id: null }] };
      }
      if (sql.startsWith('UPDATE public.benhanmaydayman')) {
        executed.push({ sql, values });
        return { rows: [{ ma_ho_so: '21' }] };
      }
      return { rows: [{ ma_ho_so: '21' }] };
    },
  });
  const manBase = await serve(t, manHarness.app);

  // Switching MAN diagnosis to CIndU clears stale phan_nhom_csu to null
  const cinduRes = await fetch(`${manBase}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      record: {
        detail: { chan_doan_chinh: 'CIndU', phan_nhom_csu: 'CSU Type IIb', may_day_do_lanh: true },
      },
    }),
  });
  assert.equal(cinduRes.status, 200);
  const cinduUpdate = executed.at(-1);
  assert.match(cinduUpdate.sql, /phan_nhom_csu = \$/);
  assert.ok(cinduUpdate.values.includes(null));

  // Switching MAN diagnosis to CSU clears all CIndU boolean flags + detail text to null
  const csuRes = await fetch(`${manBase}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      record: {
        detail: {
          chan_doan_chinh: 'CSU',
          phan_nhom_csu: 'CSU Type I',
          chung_da_ve_noi: true,
          may_day_cam_ung_khac: true,
          may_day_cam_ung_khac_ghi_ro: 'Mày đay do nóng',
        },
      },
    }),
  });
  assert.equal(csuRes.status, 200);
  const csuUpdate = executed.at(-1);
  assert.match(csuUpdate.sql, /chung_da_ve_noi = \$/);
  assert.match(csuUpdate.sql, /may_day_cam_ung_khac_ghi_ro = \$/);
  assert.ok(!csuUpdate.values.includes(true));
  assert.ok(!csuUpdate.values.includes('Mày đay do nóng'));

  // CAP diagnosis: simultaneous true severity flags rejected (400), single true clears siblings to false
  const capExecuted = [];
  const capHarness = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql, values = []) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [{ id: '31', status: 'in_progress', loai_benh_an: 'CAP', patient_id: '11', initial_template_id: null }] };
      }
      if (sql.startsWith('UPDATE public.benhanmaydaycap')) {
        capExecuted.push({ sql, values });
        return { rows: [{ ma_ho_so: '31' }] };
      }
      return { rows: [{ ma_ho_so: '31' }] };
    },
  });
  const capBase = await serve(t, capHarness.app);

  const conflictCapRes = await fetch(`${capBase}/api/v1/medical-records/31/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      record: { detail: { cd_soc_phan_ve: true, cd_may_day_cap_thong_thuong: true } },
    }),
  });
  assert.equal(conflictCapRes.status, 400);

  const singleCapRes = await fetch(`${capBase}/api/v1/medical-records/31/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      record: { detail: { cd_phan_ve: true } },
    }),
  });
  assert.equal(singleCapRes.status, 200);
  const capUpdate = capExecuted.at(-1);
  assert.match(capUpdate.sql, /cd_soc_phan_ve = \$/);
  assert.match(capUpdate.sql, /cd_may_day_cap_thong_thuong = \$/);
  assert.equal(capUpdate.values.filter((v) => v === true).length, 1);
  assert.equal(capUpdate.values.filter((v) => v === false).length, 3);
});

test('S2-15: fulfillPendingLabOrders scopes auto-fulfillment strictly to current visit_id and staff_id', async () => {
  const { fulfillPendingLabOrders } = require('../src/modules/clinical/workspace-write.repository');
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('FROM public.ketquacanlamsang k')) return { rows: [{ ma_ket_qua_can_lam_sang: '99', crp_mg_l: '1.2' }] };
      return { rows: [] };
    },
  };
  await fulfillPendingLabOrders(client, { recordId: '21', visitId: '55', staffId: '7', resultId: '99', subtypeTable: 'ketquacanlamsangman' });
  const pendingQuery = calls.find((c) => c.sql.includes('FROM public.chidinhcanlamsang c'));
  assert.match(pendingQuery.sql, /c\.ma_phien_kham\s*=\s*\$2/);
  assert.match(pendingQuery.sql, /c\.ma_bac_si\s*=\s*\$3/);
  assert.deepEqual(pendingQuery.values, ['21', '55', '7']);
});

test('S2-13 & S3-#9: PATCH /workspace deletes UAS7/PROMs on null clear and skips duplicate NHAC_TAI_KHAM when follow-up date is unchanged', async (t) => {
  const executed = [];
  const h = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql, values) => {
      executed.push({ sql, values });
      if (sql.includes('FOR UPDATE OF h')) return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11' }] };
      if (sql.includes('FOR UPDATE OF v')) {
        return { rows: [{ id: '55', loai_benh_an: 'MAN', ngay_kham: '2026-12-20', ngay_hen_tai_kham: '2027-01-10' }] };
      }
      if (sql.includes('FROM public.taikhoan')) return { rows: [{ ma_tai_khoan: '30' }] };
      return { rows: [{ id: '55' }], rowCount: 1 };
    },
  });
  const base = await serve(t, h.app);
  const res = await fetch(`${base}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visit_id: '55',
      visit: { visit: { ngay_hen_tai_kham: '2027-01-10' }, detail: {} },
      uas_assessment: null,
      proms: null,
    }),
  });
  assert.equal(res.status, 200);
  assert.ok(executed.some((c) => c.sql.includes('DELETE FROM public.danhgiamucdohoatdongbenh')));
  assert.ok(executed.some((c) => c.sql.includes('DELETE FROM public.ketquaproms')));
  assert.equal(executed.some((c) => c.sql.includes('INSERT INTO public.thongbao')), false);
});

test('S2-01: isLabCatalogItemSatisfied filters multi-subtype cot_ket_qua columns by subtypeTable and rejects incomplete matching-subtype columns', () => {
  const { isLabCatalogItemSatisfied } = require('../src/modules/clinical/workspace-write.repository');
  const cbcColumns = [
    'ketquacanlamsang.wbc',
    'ketquacanlamsangcap.neu',
    'ketquacanlamsangcap.lym',
    'ketquacanlamsangcap.plt',
    'ketquacanlamsangman.eo',
    'ketquacanlamsangman.ba_bach_cau',
  ];

  assert.equal(
    isLabCatalogItemSatisfied(cbcColumns, { wbc: '7.2', eo: '0.3', ba_bach_cau: '0.05' }, 'ketquacanlamsangman'),
    true,
  );
  assert.equal(
    isLabCatalogItemSatisfied(cbcColumns, { wbc: '7.2', eo: null, ba_bach_cau: '0.05' }, 'ketquacanlamsangman'),
    false,
  );
  assert.equal(
    isLabCatalogItemSatisfied(cbcColumns, { wbc: '8.1', neu: '5.4', lym: '1.8', plt: '250' }, 'ketquacanlamsangcap'),
    true,
  );
  assert.equal(
    isLabCatalogItemSatisfied(['ketquacanlamsangcap.crp'], { wbc: '7.2' }, 'ketquacanlamsangman'),
    false,
  );
  assert.equal(
    isLabCatalogItemSatisfied(
      ['ketquacanlamsangman.test_huyet_thanh_tu_than', 'ketquacanlamsangman.asst_duong_kinh_mm'],
      { test_huyet_thanh_tu_than: 'Am tinh', asst_duong_kinh_mm: null },
      'ketquacanlamsangman',
    ),
    true,
  );
});

test('S2-01: PATCH /api/v1/medical-records/:id/workspace auto-fulfills CONG_THUC_MAU on MAN visit despite CAP columns in cot_ket_qua', async (t) => {
  const h = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FOR UPDATE OF h')) return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11' }] };
      if (sql.includes('FOR UPDATE OF v')) return { rows: [{ id: '55', loai_benh_an: 'MAN', ngay_kham: '2026-12-20' }] };
      if (sql.includes('FROM public.ketquacanlamsang') && sql.includes('FOR UPDATE')) return { rows: [] };
      if (sql.startsWith('INSERT INTO public.ketquacanlamsang (')) return { rows: [{ ma_ket_qua_can_lam_sang: '701' }] };
      if (sql.includes('FROM public.ketquacanlamsang k')) {
        return { rows: [{ ma_ket_qua_can_lam_sang: '701', wbc: '7.2', eo: '0.3', ba_bach_cau: '0.05' }] };
      }
      if (sql.includes('FROM public.chidinhcanlamsang c')) {
        return {
          rows: [{
            lab_request_id: '60',
            code: 'CONG_THUC_MAU',
            result_columns: [
              'ketquacanlamsang.wbc',
              'ketquacanlamsangcap.neu',
              'ketquacanlamsangcap.lym',
              'ketquacanlamsangcap.plt',
              'ketquacanlamsangman.eo',
              'ketquacanlamsangman.ba_bach_cau',
            ],
          }],
        };
      }
      if (sql.includes('UPDATE public.chitietchidinhcanlamsang')) return { rows: [{ ma_chi_tiet: '1' }], rowCount: 1 };
      if (sql.includes('fn_ghi_ket_qua_chi_dinh')) return { rows: [{ linked: 1 }] };
      return { rows: [{ id: '1' }], rowCount: 1 };
    },
  });
  const base = await serve(t, h.app);
  const res = await fetch(`${base}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visit_id: '55',
      lab_result: {
        result: { wbc: '7.2' },
        detail: { eo: '0.3', ba_bach_cau: '0.05' },
        auto_fulfill_orders: true,
      },
    }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.fulfilled_lab_items, 1);
});

test('Bug #6: concurrent assignment race rejects with 409/2003 without calling lockPatientForWorkspace after lockAssignedRecord', async (t) => {
  const lockCalls = [];
  const h = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql, values) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('SELECT ma_benh_nhan::text AS patient_id FROM public.hosobenhan')) {
        lockCalls.push('findRecordPatientId');
        return { rows: [] };
      }
      if (sql.includes('FOR NO KEY UPDATE OF p')) {
        lockCalls.push({ lock: 'benhnhan', values });
        return { rows: [{ ma_benh_nhan: '11' }] };
      }
      if (sql.includes('FOR UPDATE OF h')) {
        lockCalls.push('hosobenhan');
        return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11' }] };
      }
      return { rows: [{ id: '11' }] };
    },
  });
  const base = await serve(t, h.app);
  const res = await fetch(`${base}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      patient: { person: { ho_ten: 'Race Patient' } },
    }),
  });
  assert.equal(res.status, 409);
  assert.equal((await res.json()).code, pc('2003'));
  assert.deepEqual(lockCalls, ['findRecordPatientId', 'hosobenhan']);
});

test('Bug #7: saveWorkspace reuses NULL-visit non-BENH_AN draft instead of duplicating, rejects PHAN_LOAI (400/2003), and blocks private BENH_AN templates (403/3103)', async (t) => {
  // 1. Non-BENH_AN template with top-level visit_id queries ma_phien_kham IS NULL and reuses existing draft without INSERT
  const queries = [];
  const hReuse = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql, values) => {
      queries.push({ sql, values });
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11' }] };
      }
      if (sql.includes('FOR UPDATE OF v')) {
        return { rows: [{ id: '55', loai_benh_an: 'MAN', ngay_kham: '2026-12-20' }] };
      }
      if (sql.includes('FROM public.maubieu WHERE ma_mau = $1')) {
        return {
          rows: [{
            id: '30',
            code: 'KS_01',
            version: 1,
            type: 'KHAO_SAT',
            status: 'DANG_DUNG',
            visibility: 'CONG_KHAI',
            created_by: '99',
          }],
        };
      }
      if (sql.includes('FROM public.phieutraloi') && sql.includes("trang_thai = 'DANG_TRA_LOI'")) {
        // Simulate real PostgreSQL behavior: stored row has ma_phien_kham = NULL
        if (sql.includes('ma_phien_kham IS NULL')) {
          return { rows: [{ id: '501', template_id: '30', type: 'KHAO_SAT', visit_id: null, status: 'DANG_TRA_LOI' }] };
        }
        // Old buggy query with $3 = '55' (non-null) would NOT match ma_phien_kham IS NULL
        if (values[2] != null) return { rows: [] };
        return { rows: [{ id: '501', template_id: '30', type: 'KHAO_SAT', visit_id: null, status: 'DANG_TRA_LOI' }] };
      }
      if (sql.includes('FROM public.cauhoi')) {
        return { rows: [{ id: '1001', code: 'Q1', type: 'VAN_BAN' }] };
      }
      if (sql.includes('INSERT INTO public.phieutraloi')) {
        return { rows: [{ id: '502', template_id: '30', type: 'KHAO_SAT', visit_id: null, status: 'DANG_TRA_LOI' }] };
      }
      return { rows: [{ id: '1' }] };
    },
  });
  const baseReuse = await serve(t, hReuse.app);
  const resReuse = await fetch(`${baseReuse}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visit_id: '55',
      form_answers: { template_id: '30', answers: { Q1: 'Lần lưu thứ 2' } },
    }),
  });
  assert.equal(resReuse.status, 200);
  const draftLookup = queries.find(
    (q) => q.sql.includes('FROM public.phieutraloi') && q.sql.includes("trang_thai = 'DANG_TRA_LOI'"),
  );
  assert.ok(draftLookup);
  assert.match(draftLookup.sql, /ma_phien_kham IS NULL/);
  assert.deepEqual(draftLookup.values, ['21', '30']);
  assert.equal(queries.some((q) => q.sql.includes('INSERT INTO public.phieutraloi')), false);

  // 2. PHAN_LOAI rejected via template_id, form_id, and single-draft fallback (400/2003)
  const hPhanLoai = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11' }] };
      }
      if (sql.includes('FROM public.maubieu WHERE ma_mau = $1')) {
        return {
          rows: [{ id: '40', code: 'PL_01', version: 1, type: 'PHAN_LOAI', status: 'DANG_DUNG', visibility: 'CONG_KHAI', created_by: '7' }],
        };
      }
      if (sql.includes('FROM public.phieutraloi') && sql.includes('ma_phieu = $1')) {
        return { rows: [{ id: '601', template_id: '40', type: 'PHAN_LOAI', visit_id: null, status: 'DANG_TRA_LOI' }] };
      }
      if (sql.includes('FROM public.phieutraloi') && sql.includes('LIMIT 2 FOR UPDATE')) {
        return { rows: [{ id: '601', template_id: '40', type: 'PHAN_LOAI', visit_id: null, status: 'DANG_TRA_LOI' }] };
      }
      return { rows: [] };
    },
  });
  const basePL = await serve(t, hPhanLoai.app);
  for (const payload of [
    { form_answers: { template_id: '40', answers: { Q1: 'x' } } },
    { form_answers: { form_id: '601', answers: { Q1: 'x' } } },
    { form_answers: { answers: { Q1: 'x' } } },
  ]) {
    const resPL = await fetch(`${basePL}/api/v1/medical-records/21/workspace`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(resPL.status, 400);
    assert.equal((await resPL.json()).code, pc('2003'));
  }

  // 3. Another doctor's private BENH_AN template rejected with 403/3103
  const hPriv = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'TUY_CHINH', patient_id: '11' }] };
      }
      if (sql.includes('FOR UPDATE OF v')) {
        return { rows: [{ id: '55', loai_benh_an: 'TUY_CHINH', ngay_kham: '2026-12-20' }] };
      }
      if (sql.includes('FROM public.maubieu WHERE ma_mau = $1')) {
        return {
          rows: [{ id: '50', code: 'BA_PRIV', version: 1, type: 'BENH_AN', status: 'DANG_DUNG', visibility: 'RIENG_TU', created_by: '99' }],
        };
      }
      if (sql.includes('FROM public.phieutraloi')) return { rows: [] };
      return { rows: [] };
    },
  });
  const basePriv = await serve(t, hPriv.app);
  const resPriv = await fetch(`${basePriv}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visit_id: '55',
      form_answers: { template_id: '50', answers: { Q1: 'secret' } },
    }),
  });
  assert.equal(resPriv.status, 403);
  assert.equal((await resPriv.json()).code, pc('3103'));
});
