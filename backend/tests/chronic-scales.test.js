const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createChronicScalesService } = require('../src/modules/clinical/chronic-scales.service');
const { createClinicalRouter } = require('../src/modules/clinical/clinical.routes');
const { errorHandler } = require('../src/shared/http');

function makePool({
  recordType = 'MAN',
  recordStatus = 'in_progress',
  assigned = true,
  ownVisit = true,
  patientRecordFound = true,
  provocationTypes = [
    { id: '1', ten_nghiem_phap: 'Test da vẻ nổi', phuong_phap_thuc_hien: 'FricTest', thoi_gian_chuan: '10.00', la_can_nguyen_khac: false },
    { id: '2', ten_nghiem_phap: 'Căn nguyên khác', phuong_phap_thuc_hien: 'Khac', thoi_gian_chuan: null, la_can_nguyen_khac: true },
  ],
  insertError = null,
  failItemAt = -1,
} = {}) {
  const calls = [];
  let itemIdx = 0;
  const client = {
    async query(sql, values) {
      calls.push({ sql, values, client });
      if (sql.includes('FROM public.hosobenhan h') && sql.includes('FOR UPDATE OF h') && sql.includes('EXISTS')) {
        return { rows: assigned ? [{ id: values[0], status: recordStatus, loai_benh_an: recordType, patient_id: '11' }] : [] };
      }
      if (sql.includes('FROM public.hosobenhan h') && sql.includes('FOR UPDATE OF h') && sql.includes("h.loai_benh_an = 'MAN'")) {
        return { rows: patientRecordFound ? [{ status: recordStatus }] : [] };
      }
      if (sql.includes('FROM public.phienkham v') && sql.includes('FOR UPDATE OF v')) {
        return { rows: ownVisit ? [{ id: values[1], loai_benh_an: recordType, ngay_kham: '2026-11-30' }] : [] };
      }
      if (sql.includes('FROM public.loainghiemphap l') && sql.includes('FOR SHARE OF l')) {
        const wanted = values[0];
        return { rows: provocationTypes.filter((row) => wanted.includes(row.id)) };
      }
      if (sql.startsWith('INSERT INTO public.ketquaproms')) {
        if (insertError) throw Object.assign(new Error('synthetic db error'), { code: insertError });
        return { rows: [{ prom_id: '301', visit_id: values[0] }] };
      }
      if (sql.startsWith('INSERT INTO public.nhatkyaashangngay')) {
        if (insertError) throw Object.assign(new Error('synthetic db error'), { code: insertError });
        const hasSwelling = values[3];
        const score = hasSwelling ? (values[5] + values[6] + values[7] + values[8]) : 0;
        return { rows: [{ id: '401', ngay_theo_doi: values[2], co_dot_sung_phu: hasSwelling, diem_aas_ngay: score }] };
      }
      if (sql.startsWith('INSERT INTO public.phiennghiemphapkichthich')) {
        if (insertError) throw Object.assign(new Error('synthetic db error'), { code: insertError });
        return { rows: [{ provocation_id: '501' }] };
      }
      if (sql.startsWith('INSERT INTO public.chitietketquanghiemphap')) {
        if (failItemAt >= 0 && itemIdx === failItemAt) {
          throw Object.assign(new Error('synthetic item constraint failure'), { code: '23514' });
        }
        itemIdx++;
        return { rows: [{ id: String(600 + itemIdx) }] };
      }
      if (sql.startsWith('INSERT INTO public.sanglocbaodongdo')) {
        if (insertError) throw Object.assign(new Error('synthetic db error'), { code: insertError });
        const danger = values[2] || values[3] || values[4] || values[5];
        return {
          rows: [{
            id: '701',
            ma_phien_ung_dung: values[10] || '11111111-1111-4111-8111-111111111111',
            phien_ban_bo_cau_hoi: values[1],
            co_nguy_co_phan_ve: danger,
            ket_qua_dieu_huong: danger ? 'NGUY_CO_PHAN_VE' : 'CHUYEN_BUOC_1',
            thoi_diem_hoan_tat: '2026-11-30T02:00:00.000Z',
          }],
        };
      }
      return { rows: [] };
    },
    release() { calls.push({ sql: 'release', client }); },
  };
  const pool = {
    async connect() { return client; },
    async query(sql, values) {
      calls.push({ sql, values, pool: true });
      if (sql.includes('count(*)::text AS total FROM public.loainghiemphap')) return { rows: [{ total: String(provocationTypes.length) }] };
      if (sql.includes('FROM public.loainghiemphap l')) {
        return {
          rows: provocationTypes.map((row) => ({
            ma_nghiem_phap: row.id,
            ten_nghiem_phap: row.ten_nghiem_phap,
            phuong_phap_thuc_hien: row.phuong_phap_thuc_hien,
            thoi_gian_chuan: row.thoi_gian_chuan,
            la_can_nguyen_khac: row.la_can_nguyen_khac,
          })),
        };
      }
      if (sql.includes('count(*)::text AS total FROM public.sanglocbaodongdo')) return { rows: [{ total: '1' }] };
      if (sql.includes('FROM public.sanglocbaodongdo s')) {
        return {
          rows: [{
            ma_luot_sang_loc: '701',
            ma_phien_ung_dung: '11111111-1111-4111-8111-111111111111',
            phien_ban_bo_cau_hoi: 'APP_GD1_V1',
            co_kho_tho_kho_khe_nghen_hong: false,
            co_chong_mat_tuc_nguc_sap_ngat: false,
            co_sung_moi_luoi_co_hong: false,
            co_dau_bung_non_lien_tuc: false,
            co_nguy_co_phan_ve: false,
            ket_qua_dieu_huong: 'CHUYEN_BUOC_1',
            xac_nhan_muon_goi_cap_cuu: null,
            da_nhan_nut_goi_cap_cuu: false,
            so_dien_thoai_cap_cuu: null,
            thoi_diem_nhan_nut_goi: null,
            thoi_diem_hoan_tat: '2026-11-30T02:00:00.000Z',
          }],
        };
      }
      return { rows: [] };
    },
  };
  return { calls, pool, service: createChronicScalesService(pool, { today: () => '2026-11-30' }) };
}

test('N03a PROMs validates score bounds, enforces MAN assigned visit and locks record -> visit before INSERT', async () => {
  const db = makePool();
  const created = await db.service.addProms({ staff_id: '7', role_name: 'bac_si' }, '21', '55', {
    uct_diem: 12,
    aect_diem: 0,
    dlqi_diem: 30,
    cu_q2ol_diem: '18.50',
  });
  assert.deepEqual(created, { prom_id: '301', record_id: '21', visit_id: '55' });
  const hIdx = db.calls.findIndex(({ sql }) => sql.includes('FOR UPDATE OF h'));
  const vIdx = db.calls.findIndex(({ sql }) => sql.includes('FOR UPDATE OF v'));
  const iIdx = db.calls.findIndex(({ sql }) => sql.startsWith('INSERT INTO public.ketquaproms'));
  assert.ok(hIdx > 0 && hIdx < vIdx && vIdx < iIdx);

  // Validation rejections before SQL
  for (const bad of [
    {},
    { uct_diem: null, aect_diem: null },
    { uct_diem: 17 },
    { uct_diem: -1 },
    { dlqi_diem: 31 },
    { cu_q2ol_diem: '1000' },
    { cu_q2ol_diem: '-1' },
    { cu_q2ol_diem: '1.234' },
    { cu_q2ol_diem: 18.5 },
    { uct_diem: 10, ma_phien_kham_man: '99' },
  ]) {
    const check = makePool();
    await assert.rejects(check.service.addProms({ staff_id: '7', role_name: 'bac_si' }, '21', '55', bad), (e) => e.status === 400 && e.code === '2003');
    assert.equal(check.calls.length, 0);
  }

  // Scope / type / state checks
  await assert.rejects(makePool().service.addProms({ patient_id: '11' }, '21', '55', { uct_diem: 10 }), (e) => e.status === 403 && e.code === '3101');
  await assert.rejects(makePool({ recordType: 'CAP' }).service.addProms({ staff_id: '7', role_name: 'bac_si' }, '21', '55', { uct_diem: 10 }), (e) => e.status === 400 && e.code === '2003');
  await assert.rejects(makePool({ assigned: false }).service.addProms({ staff_id: '7', role_name: 'bac_si' }, '21', '55', { uct_diem: 10 }), (e) => e.status === 404 && e.code === '4001');
  await assert.rejects(makePool({ ownVisit: false }).service.addProms({ staff_id: '7', role_name: 'bac_si' }, '21', '55', { uct_diem: 10 }), (e) => e.status === 404 && e.code === '4001');
  await assert.rejects(makePool({ recordStatus: 'completed' }).service.addProms({ staff_id: '7', role_name: 'bac_si' }, '21', '55', { uct_diem: 10 }), (e) => e.status === 409 && e.code === '4003');
});

test('N03b daily AAS enforces co_dot_sung_phu invariant, today-only VN, patient ownership and unique 409/2003', async () => {
  const noSwelling = makePool();
  const resNo = await noSwelling.service.recordDailyAas({ patient_id: '11', staff_id: '7' }, {
    ma_ho_so_man: '21',
    ngay_theo_doi: '2026-11-30',
    co_dot_sung_phu: false,
  });
  assert.deepEqual(resNo, { id: '401', ngay_theo_doi: '2026-11-30', co_dot_sung_phu: false, diem_aas_ngay: 0 });

  const withSwelling = makePool();
  const resYes = await withSwelling.service.recordDailyAas({ patient_id: '11' }, {
    ma_ho_so_man: '21',
    ngay_theo_doi: '2026-11-30',
    co_dot_sung_phu: true,
    thoi_diem_xuat_hien: 'Buoi sang',
    muc_kho_chiu: 2,
    han_che_hoat_dong: 1,
    anh_huong_ngoai_hinh: 3,
    do_nang_tong_the: 2,
  });
  assert.equal(resYes.diem_aas_ngay, 8);

  // Constraint / input rejections before SQL
  for (const bad of [
    { ma_ho_so_man: '21', ngay_theo_doi: '2026-11-29', co_dot_sung_phu: false },
    { ma_ho_so_man: '21', ngay_theo_doi: '2026-11-30', co_dot_sung_phu: true, muc_kho_chiu: 1, han_che_hoat_dong: 1, anh_huong_ngoai_hinh: 1 },
    { ma_ho_so_man: '21', ngay_theo_doi: '2026-11-30', co_dot_sung_phu: false, muc_kho_chiu: 0 },
    { ma_ho_so_man: '21', ngay_theo_doi: '2026-11-30', co_dot_sung_phu: true, muc_kho_chiu: 4, han_che_hoat_dong: 1, anh_huong_ngoai_hinh: 1, do_nang_tong_the: 1 },
    { ma_ho_so_man: '21', ngay_theo_doi: '2026-11-30', co_dot_sung_phu: false, diem_aas_ngay: 0 },
  ]) {
    const check = makePool();
    await assert.rejects(check.service.recordDailyAas({ patient_id: '11' }, bad), (e) => e.status === 400 && e.code === '2003');
    assert.equal(check.calls.length, 0);
  }

  await assert.rejects(makePool().service.recordDailyAas({ staff_id: '7', role_name: 'bac_si' }, { ma_ho_so_man: '21', ngay_theo_doi: '2026-11-30', co_dot_sung_phu: false }), (e) => e.status === 403 && e.code === '3101');
  await assert.rejects(makePool({ patientRecordFound: false }).service.recordDailyAas({ patient_id: '11' }, { ma_ho_so_man: '21', ngay_theo_doi: '2026-11-30', co_dot_sung_phu: false }), (e) => e.status === 404 && e.code === '4001');
  await assert.rejects(makePool({ recordStatus: 'completed' }).service.recordDailyAas({ patient_id: '11' }, { ma_ho_so_man: '21', ngay_theo_doi: '2026-11-30', co_dot_sung_phu: false }), (e) => e.status === 409 && e.code === '4003');
  await assert.rejects(makePool({ insertError: '23505' }).service.recordDailyAas({ patient_id: '11' }, { ma_ho_so_man: '21', ngay_theo_doi: '2026-11-30', co_dot_sung_phu: false }), (e) => e.status === 409 && e.code === '2003');
});

test('N03c provocation tests look up la_can_nguyen_khac from DB, validate thresholds/units and roll back atomically', async () => {
  const db = makePool();
  const created = await db.service.addProvocationTest({ staff_id: '7', role_name: 'bac_si' }, '21', '55', {
    ngung_khang_histamine: true,
    thoi_gian_ngung_histamine: '3.00',
    ngung_corticoid: false,
    items: [
      { loai_nghiem_phap: '1', ket_qua: 'Duong tinh', nguong_gia_tri_so: '10.0000', don_vi_do: 'phut', diem_ngua_nrs: 5 },
      { loai_nghiem_phap: '2', ket_qua: 'Am tinh', nguong_gia_tri_chu: 'Am', don_vi_do: 'diem', can_nguyen_khac_ten: 'Lanh' },
    ],
  });
  assert.deepEqual(created, { provocation_id: '501', record_id: '21', visit_id: '55' });
  const itemInserts = db.calls.filter(({ sql }) => sql.startsWith('INSERT INTO public.chitietketquanghiemphap'));
  assert.equal(itemInserts.length, 2);
  assert.equal(itemInserts[0].values[10], false);
  assert.equal(itemInserts[1].values[10], true);
  assert.equal(db.calls.at(-2).sql, 'COMMIT');

  // Cannot spoof or mismatch can_nguyen_khac_ten with DB's la_can_nguyen_khac
  await assert.rejects(makePool().service.addProvocationTest({ staff_id: '7', role_name: 'bac_si' }, '21', '55', {
    items: [{ loai_nghiem_phap: '1', can_nguyen_khac_ten: 'Should be null' }],
  }), (e) => e.status === 400 && e.code === '2003');
  await assert.rejects(makePool().service.addProvocationTest({ staff_id: '7', role_name: 'bac_si' }, '21', '55', {
    items: [{ loai_nghiem_phap: '2' }],
  }), (e) => e.status === 400 && e.code === '2003');

  // Validation constraints: stop days require flag true; numeric & text thresholds mutually exclusive; unit required; unit >= 0
  for (const bad of [
    { ngung_khang_histamine: false, thoi_gian_ngung_histamine: '2', items: [{ loai_nghiem_phap: '1' }] },
    { items: [{ loai_nghiem_phap: '1', nguong_gia_tri_so: '1', nguong_gia_tri_chu: 'Co', don_vi_do: 'diem' }] },
    { items: [{ loai_nghiem_phap: '1', nguong_gia_tri_so: '1' }] },
    { items: [{ loai_nghiem_phap: '1', nguong_gia_tri_so: '-1', don_vi_do: 'phut' }] },
    { items: [{ loai_nghiem_phap: '1', ket_qua: 'Khong ro' }] },
    { items: [] },
  ]) {
    const check = makePool();
    await assert.rejects(check.service.addProvocationTest({ staff_id: '7', role_name: 'bac_si' }, '21', '55', bad), (e) => e.status === 400 && e.code === '2003');
    assert.equal(check.calls.length, 0);
  }

  // Partial failure in child item rolls back header session
  const partialFail = makePool({ failItemAt: 1 });
  await assert.rejects(partialFail.service.addProvocationTest({ staff_id: '7', role_name: 'bac_si' }, '21', '55', {
    items: [
      { loai_nghiem_phap: '1', ket_qua: 'Am tinh' },
      { loai_nghiem_phap: '2', ket_qua: 'Am tinh', can_nguyen_khac_ten: 'Khac' },
    ],
  }), (e) => e.status === 400);
  assert.equal(partialFail.calls.at(-2).sql, 'ROLLBACK');

  // 1:1 unique visit violation maps to 409/2003
  await assert.rejects(makePool({ insertError: '23505' }).service.addProvocationTest({ staff_id: '7', role_name: 'bac_si' }, '21', '55', {
    items: [{ loai_nghiem_phap: '1' }],
  }), (e) => e.status === 409 && e.code === '2003');
});

test('N03d red-flag screening enforces CHECK rules, patient-only scope and rejects staff-only callers', async () => {
  const safeDb = makePool();
  const safeRes = await safeDb.service.createRedFlagScreening({ patient_id: '11', staff_id: '7' }, {
    ma_phien_ung_dung: '11111111-1111-4111-8111-111111111111',
    co_kho_tho_kho_khe_nghen_hong: false,
    co_chong_mat_tuc_nguc_sap_ngat: false,
    co_sung_moi_luoi_co_hong: false,
    co_dau_bung_non_lien_tuc: false,
    xac_nhan_muon_goi_cap_cuu: null,
    da_nhan_nut_goi_cap_cuu: false,
  });
  assert.equal(safeRes.co_nguy_co_phan_ve, false);
  assert.equal(safeRes.ket_qua_dieu_huong, 'CHUYEN_BUOC_1');

  const dangerDb = makePool();
  const dangerRes = await dangerDb.service.createRedFlagScreening({ patient_id: '11' }, {
    co_kho_tho_kho_khe_nghen_hong: true,
    co_chong_mat_tuc_nguc_sap_ngat: false,
    co_sung_moi_luoi_co_hong: false,
    co_dau_bung_non_lien_tuc: false,
    xac_nhan_muon_goi_cap_cuu: true,
    da_nhan_nut_goi_cap_cuu: true,
    so_dien_thoai_cap_cuu: '115',
    thoi_diem_nhan_nut_goi: '2026-11-30T02:00:00Z',
  });
  assert.equal(dangerRes.co_nguy_co_phan_ve, true);
  assert.equal(dangerRes.ket_qua_dieu_huong, 'NGUY_CO_PHAN_VE');

  for (const bad of [
    { co_kho_tho_kho_khe_nghen_hong: true, co_chong_mat_tuc_nguc_sap_ngat: false, co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false, xac_nhan_muon_goi_cap_cuu: null },
    { co_kho_tho_kho_khe_nghen_hong: false, co_chong_mat_tuc_nguc_sap_ngat: false, co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false, xac_nhan_muon_goi_cap_cuu: true },
    { co_kho_tho_kho_khe_nghen_hong: true, co_chong_mat_tuc_nguc_sap_ngat: false, co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false, xac_nhan_muon_goi_cap_cuu: false, da_nhan_nut_goi_cap_cuu: true, so_dien_thoai_cap_cuu: '115', thoi_diem_nhan_nut_goi: '2026-11-30T02:00:00Z' },
    { co_kho_tho_kho_khe_nghen_hong: false, co_chong_mat_tuc_nguc_sap_ngat: false, co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false, ma_benh_nhan: '12' },
    { co_kho_tho_kho_khe_nghen_hong: false, co_chong_mat_tuc_nguc_sap_ngat: false, co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false, ket_qua_dieu_huong: 'CHUYEN_BUOC_1' },
  ]) {
    const check = makePool();
    await assert.rejects(check.service.createRedFlagScreening({ patient_id: '11' }, bad), (e) => e.status === 400 && e.code === '2003');
    assert.equal(check.calls.length, 0);
  }

  await assert.rejects(makePool().service.createRedFlagScreening({ staff_id: '7', role_name: 'bac_si' }, {
    co_kho_tho_kho_khe_nghen_hong: false, co_chong_mat_tuc_nguc_sap_ngat: false, co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false, xac_nhan_muon_goi_cap_cuu: null,
  }), (e) => e.status === 403 && e.code === '3101');
  await assert.rejects(makePool().service.listOwnRedFlagScreenings({ staff_id: '7', role_name: 'bac_si' }, { page: 1, limit: 20, offset: 0 }), (e) => e.status === 403 && e.code === '3101');
  await assert.rejects(makePool({ insertError: '23505' }).service.createRedFlagScreening({ patient_id: '11' }, {
    ma_phien_ung_dung: '11111111-1111-4111-8111-111111111111',
    co_kho_tho_kho_khe_nghen_hong: false, co_chong_mat_tuc_nguc_sap_ngat: false, co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false, xac_nhan_muon_goi_cap_cuu: null,
  }), (e) => e.status === 409 && e.code === '2003');

  const ownList = await makePool().service.listOwnRedFlagScreenings({ patient_id: '11' }, { page: 1, limit: 20, offset: 0 });
  assert.equal(ownList.items.length, 1);
  assert.equal(ownList.items[0].ket_qua_dieu_huong, 'CHUYEN_BUOC_1');
});

test('N03 HTTP routes mount endpoints under expected capability guards and return 200/201 envelopes', async (t) => {
  const db = makePool();
  const seenActions = [];
  let principal = { staff_id: '7', role_name: 'bac_si' };
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createClinicalRouter({
    pool: db.pool,
    authenticate: (req, _res, next) => { req.auth = principal; next(); },
    authorize: (action) => (req, _res, next) => { seenActions.push(action); next(); },
  }));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;

  assert.equal((await fetch(`${base}/catalogs/provocation-types`)).status, 200);
  assert.equal((await fetch(`${base}/medical-records/21/visits/55/proms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uct_diem: 12 }),
  })).status, 201);
  assert.equal((await fetch(`${base}/medical-records/21/visits/55/provocation-tests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ loai_nghiem_phap: '1', ket_qua: 'Am tinh' }] }),
  })).status, 201);

  principal = { patient_id: '11' };
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  assert.equal((await fetch(`${base}/aas/daily`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ma_ho_so_man: '21', ngay_theo_doi: todayStr, co_dot_sung_phu: false }),
  })).status, 201);
  assert.equal((await fetch(`${base}/red-flag-screenings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      co_kho_tho_kho_khe_nghen_hong: false,
      co_chong_mat_tuc_nguc_sap_ngat: false,
      co_sung_moi_luoi_co_hong: false,
      co_dau_bung_non_lien_tuc: false,
      xac_nhan_muon_goi_cap_cuu: null,
    }),
  })).status, 201);
  assert.equal((await fetch(`${base}/red-flag-screenings/me`)).status, 200);

  assert.deepEqual(seenActions, ['catalogs.read', 'records.write', 'records.write', 'uas.write', 'records.write', 'records.read']);
});

test('S3-#16: chronic-scales rejects thoi_diem_xuat_hien when co_dot_sung_phu=false, rejects -0 decimal, enforces UAS7=HSS7+ISS7, and makes screening retry idempotent', async () => {
  const {
    validateDailyAasInput,
    validatePromsInput,
    validateUasAssessmentInput,
  } = require('../src/modules/clinical/chronic-scales.validation');
  assert.throws(
    () => validateDailyAasInput({ ma_ho_so_man: '21', ngay_theo_doi: '2026-12-25', co_dot_sung_phu: false, thoi_diem_xuat_hien: '08:00' }, '2026-12-25'),
    (e) => e.status === 400 && e.code === '2003',
  );
  assert.throws(() => validatePromsInput({ cu_q2ol_diem: '-0.00' }), (e) => e.status === 400 && e.code === '2003');
  assert.throws(
    () => validateUasAssessmentInput({ hss7_san_phu_khong_dung_thuoc: 10, iss7_ngua_khong_dung_thuoc: 5, uas7_tong_khong_dung_thuoc: 20 }),
    (e) => e.status === 400 && e.code === '2003',
  );

  // Idempotent red-flag screening retry on duplicate ma_phien_ung_dung
  const existingRow = {
    id: '99',
    ma_phien_ung_dung: '11111111-1111-4111-8111-111111111111',
    phien_ban_bo_cau_hoi: 'APP_GD1_V1',
    co_nguy_co_phan_ve: false,
    ket_qua_dieu_huong: 'CHUYEN_BUOC_1',
    thoi_diem_hoan_tat: '2026-12-25T00:00:00Z',
  };
  const { createChronicScalesService } = require('../src/modules/clinical/chronic-scales.service');
  const client = {
    async query(sql) {
      if (sql.includes('INSERT INTO public.sanglocbaodongdo')) {
        assert.match(sql, /ON CONFLICT \(ma_phien_ung_dung\) DO NOTHING/i);
        return { rows: [] };
      }
      if (sql.includes('FROM public.sanglocbaodongdo') && sql.includes('ma_phien_ung_dung = $2')) {
        return { rows: [existingRow] };
      }
      return { rows: [] };
    },
    release() {},
  };
  const svc = createChronicScalesService({ async connect() { return client; } });
  const retried = await svc.createRedFlagScreening({ patient_id: '11' }, {
    ma_phien_ung_dung: '11111111-1111-4111-8111-111111111111',
    co_kho_tho_kho_khe_nghen_hong: false,
    co_chong_mat_tuc_nguc_sap_ngat: false,
    co_sung_moi_luoi_co_hong: false,
    co_dau_bung_non_lien_tuc: false,
    xac_nhan_muon_goi_cap_cuu: null,
  });
  assert.equal(retried.id, '99');
});
