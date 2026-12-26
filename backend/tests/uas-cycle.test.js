const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createUasCycleService } = require('../src/modules/clinical/uas-cycle.service');
const { createDailyUasService } = require('../src/modules/clinical/uas.service');
const { createClinicalWriteService } = require('../src/modules/clinical/clinical-write.service');
const { createRecordWorkflowService } = require('../src/modules/clinical/record-workflow.service');
const { createClinicalRouter } = require('../src/modules/clinical/clinical.routes');
const { addCalendarDays, calendarDayDiff, cycleDayIndex } = require('../src/modules/clinical/uas-cycle.validation');
const { errorHandler } = require('../src/shared/http');
const { HttpError } = require('../src/shared/errors');

function cycleFixture({
  patientFound = true,
  recordFound = true,
  recordStatus = 'in_progress',
  overlaps = [],
  insertError = null,
} = {}) {
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values, client });
      if (sql.includes('FOR NO KEY UPDATE OF p')) {
        return { rows: patientFound ? [{ patient_id: values[0] }] : [] };
      }
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: recordFound ? [{ status: recordStatus }] : [] };
      }
      if (sql.includes('FROM public.chukytheodoiuas7') && sql.includes('ngay_ket_thuc >= $2::date')) {
        return { rows: overlaps };
      }
      if (sql.startsWith('INSERT INTO public.chukytheodoiuas7')) {
        if (insertError) throw Object.assign(new Error('synthetic db error'), { code: insertError });
        return {
          rows: [{
            cycle_id: '456',
            ngay_bat_dau: values[1],
            ngay_ket_thuc: values[2],
            trang_thai_chu_ky: 'DANG_THEO_DOI',
          }],
        };
      }
      return { rows: [] };
    },
    release() { calls.push({ sql: 'release', client }); },
  };
  const pool = {
    async connect() { return client; },
    query() { assert.fail('Cycle writes must use the acquired transaction client'); },
  };
  return { calls, pool, service: createUasCycleService({ pool, today: () => '2026-11-30' }) };
}

function dailyFixture({
  recordFound = true,
  recordStatus = 'in_progress',
  cycle = { cycle_id: '456', ngay_bat_dau: '2026-11-28', ngay_ket_thuc: '2026-12-04', trang_thai_chu_ky: 'DANG_THEO_DOI' },
  insertError = null,
  today = '2026-11-30',
} = {}) {
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values, client });
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: recordFound ? [{ status: recordStatus }] : [] };
      }
      if (sql.includes('FOR SHARE OF c')) {
        return { rows: cycle ? [cycle] : [] };
      }
      if (sql.startsWith('INSERT INTO public.nhatkyuashangngay')) {
        if (insertError) throw Object.assign(new Error('synthetic db error'), { code: insertError });
        const insertCols = sql.split('RETURNING')[0];
        const hasCycle = insertCols.includes('ma_chu_ky, ngay_thu_may_trong_chu_ky');
        const hasMed = insertCols.includes('trang_thai_dung_thuoc');
        return {
          rows: [{
            id: '789',
            ngay_cham_diem: values[2],
            diem_san_phu_hss: values[3],
            diem_ngua_iss: values[4],
            diem_uas_ngay: values[3] + values[4],
            ma_chu_ky: hasCycle ? values[5] : null,
            ngay_thu_may_trong_chu_ky: hasCycle ? values[6] : null,
            trang_thai_dung_thuoc: hasMed ? values.at(-1) : null,
          }],
        };
      }
      return { rows: [] };
    },
    release() { calls.push({ sql: 'release', client }); },
  };
  const pool = {
    async connect() { return client; },
    query() { assert.fail('Daily writes must use the acquired transaction client'); },
  };
  return { calls, pool, save: createDailyUasService(pool, { today: () => today }) };
}

test('calendar date helpers handle month, year and leap-year boundaries without DST drift', () => {
  assert.equal(addCalendarDays('2026-11-30', 6), '2026-12-06');
  assert.equal(addCalendarDays('2026-12-29', 6), '2027-01-04');
  assert.equal(addCalendarDays('2028-02-26', 6), '2028-03-03');
  assert.equal(calendarDayDiff('2026-11-28', '2026-11-30'), 2);
  assert.equal(cycleDayIndex('2026-11-30', '2026-11-30'), 1);
  assert.equal(cycleDayIndex('2026-11-30', '2026-12-06'), 7);
});

test('createCycle locks benhnhan (FOR NO KEY UPDATE) before hosobenhan (FOR UPDATE) and derives end date +6', async () => {
  const db = cycleFixture();
  const created = await db.service.create({ patient_id: '11', staff_id: '99' }, '21', { ngay_bat_dau: '2026-11-30' });
  assert.deepEqual(created, {
    cycle_id: '456',
    ngay_bat_dau: '2026-11-30',
    ngay_ket_thuc: '2026-12-06',
    trang_thai_chu_ky: 'DANG_THEO_DOI',
  });
  const patientLockIdx = db.calls.findIndex(({ sql }) => sql.includes('FOR NO KEY UPDATE OF p'));
  const recordLockIdx = db.calls.findIndex(({ sql }) => sql.includes('FOR UPDATE OF h'));
  const overlapIdx = db.calls.findIndex(({ sql }) => sql.includes('ngay_ket_thuc >= $2::date'));
  const insertIdx = db.calls.findIndex(({ sql }) => sql.startsWith('INSERT INTO public.chukytheodoiuas7'));
  assert.ok(patientLockIdx > 0 && patientLockIdx < recordLockIdx && recordLockIdx < overlapIdx && overlapIdx < insertIdx);
  assert.equal(db.calls.at(-2).sql, 'COMMIT');
  assert.equal(db.calls.at(-1).sql, 'release');
});

test('createCycle rejects non-patient, invalid/backdated/future dates and mass assignment before SQL', async () => {
  const staffOnly = cycleFixture();
  await assert.rejects(staffOnly.service.create({ staff_id: '7', role_name: 'bac_si' }, '21', { ngay_bat_dau: '2026-11-30' }), (e) => e.status === 403 && e.code === '3101');
  assert.equal(staffOnly.calls.length, 0);

  for (const body of [
    {},
    { ngay_bat_dau: '2026-11-29' },
    { ngay_bat_dau: '2026-12-01' },
    { ngay_bat_dau: '2026-02-30' },
    { ngay_bat_dau: '2026-11-30', ngay_ket_thuc: '2026-12-06' },
    { ngay_bat_dau: '2026-11-30', ma_benh_nhan: '12' },
    { ngay_bat_dau: '2026-11-30', trang_thai_chu_ky: 'HOAN_THANH' },
  ]) {
    const db = cycleFixture();
    await assert.rejects(db.service.create({ patient_id: '11' }, '21', body), (e) => e.status === 400 && e.code === '2003');
    assert.equal(db.calls.length, 0);
  }
});

test('createCycle rejects wrong owner/CAP (404/4001), completed (409/4003), legacy status (409/4009) and overlap (409/2003)', async () => {
  const missing = cycleFixture({ recordFound: false });
  await assert.rejects(missing.service.create({ patient_id: '11' }, '21', { ngay_bat_dau: '2026-11-30' }), (e) => e.status === 404 && e.code === '4001');
  assert.equal(missing.calls.at(-2).sql, 'ROLLBACK');

  const completed = cycleFixture({ recordStatus: 'completed' });
  await assert.rejects(completed.service.create({ patient_id: '11' }, '21', { ngay_bat_dau: '2026-11-30' }), (e) => e.status === 409 && e.code === '4003');

  const cancelled = cycleFixture({ recordStatus: 'cancelled' });
  await assert.rejects(cancelled.service.create({ patient_id: '11' }, '21', { ngay_bat_dau: '2026-11-30' }), (e) => e.status === 409 && e.code === '4009');

  const overlap = cycleFixture({
    overlaps: [{ cycle_id: '100', ngay_bat_dau: '2026-11-26', ngay_ket_thuc: '2026-12-02', trang_thai_chu_ky: 'DANG_THEO_DOI' }],
  });
  await assert.rejects(overlap.service.create({ patient_id: '11' }, '21', { ngay_bat_dau: '2026-11-30' }), (e) => e.status === 409 && e.code === '2003');
  assert.ok(!overlap.calls.some(({ sql }) => sql.startsWith('INSERT')));
  assert.equal(overlap.calls.at(-2).sql, 'ROLLBACK');
});

test('daily UAS links optional ma_chu_ky with server-derived day-index 1..7 and keeps null/omitted path compatible', async () => {
  const linkedDb = dailyFixture({ today: '2026-11-30' });
  const linked = await linkedDb.save({ patient_id: '11' }, {
    ma_ho_so_man: '21',
    ngay_cham_diem: '2026-11-30',
    diem_san_phu_hss: 2,
    diem_ngua_iss: 1,
    ma_chu_ky: '456',
  });
  assert.deepEqual(linked, {
    id: '789',
    ngay_cham_diem: '2026-11-30',
    diem_san_phu_hss: 2,
    diem_ngua_iss: 1,
    diem_uas_ngay: 3,
    ma_chu_ky: '456',
    ngay_thu_may_trong_chu_ky: 3,
    trang_thai_dung_thuoc: null,
  });
  const insert = linkedDb.calls.find(({ sql }) => sql.startsWith('INSERT'));
  assert.deepEqual(insert.values, ['21', '11', '2026-11-30', 2, 1, '456', 3]);

  for (const medStatus of ['KHONG_DUNG_THUOC', 'DUNG_THUOC_DEU', 'DUNG_THUOC_KHONG_DEU']) {
    const medDb = dailyFixture({ today: '2026-11-30' });
    const medRes = await medDb.save({ patient_id: '11' }, {
      ma_ho_so_man: '21',
      ngay_cham_diem: '2026-11-30',
      diem_san_phu_hss: 1,
      diem_ngua_iss: 2,
      ma_chu_ky: '456',
      trang_thai_dung_thuoc: medStatus,
    });
    assert.equal(medRes.trang_thai_dung_thuoc, medStatus);
    assert.deepEqual(medDb.calls.find(({ sql }) => sql.startsWith('INSERT')).values, ['21', '11', '2026-11-30', 1, 2, '456', 3, medStatus]);
  }

  const unlinkedDb = dailyFixture({ today: '2026-11-30' });
  const unlinked = await unlinkedDb.save({ patient_id: '11' }, {
    ma_ho_so_man: '21',
    ngay_cham_diem: '2026-11-30',
    diem_san_phu_hss: 0,
    diem_ngua_iss: 1,
    ma_chu_ky: null,
  });
  assert.equal(unlinked.ma_chu_ky, null);
  assert.equal(unlinked.ngay_thu_may_trong_chu_ky, null);
  assert.ok(!unlinkedDb.calls.some(({ sql }) => sql.includes('FOR SHARE OF c')));
});

test('daily UAS rejects cross-patient cycle (404/4001), out-of-range/inactive cycle (409/2003), injected fields (400) and duplicate day (409/5002)', async () => {
  const crossPatient = dailyFixture({ cycle: null });
  await assert.rejects(crossPatient.save({ patient_id: '11' }, {
    ma_ho_so_man: '21', ngay_cham_diem: '2026-11-30', diem_san_phu_hss: 1, diem_ngua_iss: 1, ma_chu_ky: '999',
  }), (e) => e.status === 404 && e.code === '4001');

  const outOfRange = dailyFixture({
    today: '2026-12-05',
    cycle: { cycle_id: '456', ngay_bat_dau: '2026-11-28', ngay_ket_thuc: '2026-12-04', trang_thai_chu_ky: 'DANG_THEO_DOI' },
  });
  await assert.rejects(outOfRange.save({ patient_id: '11' }, {
    ma_ho_so_man: '21', ngay_cham_diem: '2026-12-05', diem_san_phu_hss: 1, diem_ngua_iss: 1, ma_chu_ky: '456',
  }), (e) => e.status === 409 && e.code === '2003');

  const inactiveCycle = dailyFixture({
    cycle: { cycle_id: '456', ngay_bat_dau: '2026-11-28', ngay_ket_thuc: '2026-12-04', trang_thai_chu_ky: 'DA_DONG' },
  });
  await assert.rejects(inactiveCycle.save({ patient_id: '11' }, {
    ma_ho_so_man: '21', ngay_cham_diem: '2026-11-30', diem_san_phu_hss: 1, diem_ngua_iss: 1, ma_chu_ky: '456',
  }), (e) => e.status === 409 && e.code === '2003');

  const dup = dailyFixture({ insertError: '23505' });
  await assert.rejects(dup.save({ patient_id: '11' }, {
    ma_ho_so_man: '21', ngay_cham_diem: '2026-11-30', diem_san_phu_hss: 1, diem_ngua_iss: 1, ma_chu_ky: '456',
  }), (e) => e.status === 409 && e.code === '5002');

  for (const extra of [
    { ngay_thu_may_trong_chu_ky: 1 },
    { ngay_bat_dau_chu_ky: '2026-11-28' },
    { trang_thai_dung_thuoc: 'INVALID_MED' },
    { trang_thai_dung_thuoc: true },
    { co_dung_thuoc_khang_histamine: true },
    { ngay_ghi_nhan: '2026-11-30' },
  ]) {
    const db = dailyFixture();
    await assert.rejects(db.save({ patient_id: '11' }, {
      ma_ho_so_man: '21', ngay_cham_diem: '2026-11-30', diem_san_phu_hss: 1, diem_ngua_iss: 1, ...extra,
    }), (e) => e.status === 400 && e.code === '2003');
    assert.equal(db.calls.length, 0);
  }
});

test('updatePatient locks benhnhan (FOR NO KEY UPDATE) before hosobenhan (FOR UPDATE) to align with createCycle', async () => {
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('FOR NO KEY UPDATE OF p')) return { rows: [{ ma_benh_nhan: '11' }] };
      if (sql.includes('FOR UPDATE OF h')) return { rows: [{ id: '21' }] };
      return { rows: [{ ma_nguoi: '11', ma_benh_nhan: '11' }] };
    },
    release() { calls.push({ sql: 'release' }); },
  };
  const service = createClinicalWriteService({ async connect() { return client; } });
  const result = await service.updatePatient({ staff_id: '7', role_name: 'bac_si' }, '11', { patient: { ma_his: 'HIS-01' } });
  assert.deepEqual(result, { patient_id: '11' });
  const pIdx = calls.findIndex(({ sql }) => sql.includes('FOR NO KEY UPDATE OF p'));
  const hIdx = calls.findIndex(({ sql }) => sql.includes('FOR UPDATE OF h'));
  const uIdx = calls.findIndex(({ sql }) => sql.startsWith('UPDATE public.benhnhan'));
  assert.ok(pIdx > 0 && pIdx < hIdx && hIdx < uIdx);
});

test('HTTP POST /api/v1/medical-records/:id/uas-cycles enforces auth/capability and returns 201 envelope', async (t) => {
  const db = cycleFixture();
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createClinicalRouter({
    pool: db.pool,
    authenticate(req, _res, next) {
      if (!req.headers.authorization) return next(new HttpError(401, '3003', 'Not authenticated'));
      req.auth = { patient_id: '11' };
      next();
    },
    authorize: (action) => (req, _res, next) => {
      if (action !== 'uas.write' || req.headers.authorization !== 'allowed') {
        return next(new HttpError(403, '3101', 'Permission denied'));
      }
      next();
    },
  }));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const url = `http://127.0.0.1:${server.address().port}/api/v1/medical-records/21/uas-cycles`;
  const send = (authorization, body) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) },
    body: JSON.stringify(body),
  });
  assert.equal((await send(null, { ngay_bat_dau: todayStr })).status, 401);
  assert.equal((await send('denied', { ngay_bat_dau: todayStr })).status, 403);
  const ok = await send('allowed', { ngay_bat_dau: todayStr });
  assert.equal(ok.status, 201);
  const body = await ok.json();
  assert.equal(body.code, '1000');
  assert.equal(body.data.cycle_id, '456');
  assert.equal(body.data.ngay_bat_dau, todayStr);
  assert.equal(body.data.ngay_ket_thuc, addCalendarDays(todayStr, 6));
  assert.equal(body.data.trang_thai_chu_ky, 'DANG_THEO_DOI');
});

test('N01 mock concurrency: cross-record cycle creation for same patient serializes on FOR NO KEY UPDATE OF p and rejects overlap with 409/2003', async () => {
  let patientLockTail = Promise.resolve();
  const committedCycles = [];
  const pool = {
    async connect() {
      let unlockPatient = null;
      let stagedCycle = null;
      const client = {
        async query(sql, values) {
          if (sql.includes('FOR NO KEY UPDATE OF p')) {
            const prev = patientLockTail;
            patientLockTail = new Promise((resolve) => { unlockPatient = resolve; });
            await prev;
            return { rows: [{ patient_id: values[0] }] };
          }
          if (sql.includes('FOR UPDATE OF h')) {
            return { rows: [{ status: 'in_progress' }] };
          }
          if (sql.includes('FROM public.chukytheodoiuas7') && sql.includes('ngay_ket_thuc >= $2::date')) {
            const [pid, start, end] = values;
            const overlaps = committedCycles.filter(
              (c) => c.patient_id === pid && c.ngay_bat_dau <= end && c.ngay_ket_thuc >= start,
            );
            return { rows: overlaps };
          }
          if (sql.startsWith('INSERT INTO public.chukytheodoiuas7')) {
            stagedCycle = {
              cycle_id: String(400 + committedCycles.length + 1),
              patient_id: values[0],
              ngay_bat_dau: values[1],
              ngay_ket_thuc: values[2],
              trang_thai_chu_ky: 'DANG_THEO_DOI',
            };
            return { rows: [stagedCycle] };
          }
          if (sql === 'COMMIT' && stagedCycle) {
            committedCycles.push(stagedCycle);
          }
          if (sql === 'ROLLBACK') {
            stagedCycle = null;
          }
          return { rows: [] };
        },
        release() {
          if (unlockPatient) unlockPatient();
        },
      };
      return client;
    },
  };
  const service = createUasCycleService({ pool, today: () => '2026-11-30' });
  const results = await Promise.allSettled([
    service.create({ patient_id: '11' }, '21', { ngay_bat_dau: '2026-11-30' }),
    service.create({ patient_id: '11' }, '22', { ngay_bat_dau: '2026-11-30' }),
  ]);
  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.status, 409);
  assert.equal(rejected[0].reason.code, '2003');
  assert.equal(committedCycles.length, 1);
});

test('N01 mock concurrency: record completion serializes with createCycle on FOR UPDATE OF h and blocks cycle creation with 409/4003', async () => {
  let recordLockTail = Promise.resolve();
  let currentStatus = 'in_progress';
  const committedCycles = [];
  const pool = {
    async connect() {
      let unlockRecord = null;
      let stagedStatus = null;
      let stagedCycle = null;
      const client = {
        async query(sql, values) {
          if (sql.includes('FOR NO KEY UPDATE OF p')) {
            return { rows: [{ patient_id: values[0] }] };
          }
          if (sql.includes('FOR UPDATE OF h')) {
            const prev = recordLockTail;
            recordLockTail = new Promise((resolve) => { unlockRecord = resolve; });
            await prev;
            return { rows: [{ id: '21', status: currentStatus, loai_benh_an: 'MAN', patient_id: '11' }] };
          }
          if (sql.startsWith('UPDATE public.hosobenhan h SET trang_thai')) {
            stagedStatus = values[3];
            return { rows: [{ id: '21', status: stagedStatus }] };
          }
          if (sql.includes('FROM public.chukytheodoiuas7')) {
            return { rows: [] };
          }
          if (sql.startsWith('INSERT INTO public.chukytheodoiuas7')) {
            stagedCycle = { cycle_id: '456', ngay_bat_dau: values[1], ngay_ket_thuc: values[2], trang_thai_chu_ky: 'DANG_THEO_DOI' };
            return { rows: [stagedCycle] };
          }
          if (sql === 'COMMIT') {
            if (stagedStatus) currentStatus = stagedStatus;
            if (stagedCycle) committedCycles.push(stagedCycle);
          }
          return { rows: [] };
        },
        release() {
          if (unlockRecord) unlockRecord();
        },
      };
      return client;
    },
  };
  const workflow = createRecordWorkflowService(pool);
  const cycleService = createUasCycleService({ pool, today: () => '2026-11-30' });
  const [completeRes, cycleRes] = await Promise.allSettled([
    workflow({ staff_id: '7', role_name: 'bac_si' }, '21', { status: 'completed' }),
    cycleService.create({ patient_id: '11' }, '21', { ngay_bat_dau: '2026-11-30' }),
  ]);
  assert.equal(completeRes.status, 'fulfilled');
  assert.equal(cycleRes.status, 'rejected');
  assert.equal(cycleRes.reason.status, 409);
  assert.equal(cycleRes.reason.code, '4003');
  assert.equal(committedCycles.length, 0);
});

test('Task 2: createCycle maps PostgreSQL 40P01/40001 deadlock/serialization errors to 409/2003', async () => {
  for (const pgCode of ['40P01', '40001']) {
    const pool = {
      async connect() {
        return {
          async query(sql) {
            if (sql.includes('FOR NO KEY UPDATE OF p')) throw Object.assign(new Error('deadlock detected'), { code: pgCode });
            return { rows: [] };
          },
          release() {},
        };
      },
    };
    const svc = createUasCycleService({ pool, today: () => '2026-11-30' });
    await assert.rejects(
      svc.create({ patient_id: '11' }, '21', { ngay_bat_dau: '2026-11-30' }),
      (e) => e.status === 409 && e.code === '2003',
    );
  }
});

test('Bug #19: findOverlappingCycles checks all cycle statuses (HOAN_THANH/DA_DONG/NULL) without DANG_THEO_DOI filter', async () => {
  for (const status of ['HOAN_THANH', 'DA_DONG', null]) {
    const existing = [{
      cycle_id: '200',
      ngay_bat_dau: '2026-11-26',
      ngay_ket_thuc: '2026-12-02',
      trang_thai_chu_ky: status,
    }];
    const calls = [];
    const client = {
      async query(sql, values) {
        calls.push({ sql, values });
        if (sql.includes('FOR NO KEY UPDATE OF p')) return { rows: [{ patient_id: values[0] }] };
        if (sql.includes('FOR UPDATE OF h')) return { rows: [{ status: 'in_progress' }] };
        if (sql.includes('FROM public.chukytheodoiuas7') && sql.includes('ngay_ket_thuc >= $2::date')) {
          const filtered = sql.includes("trang_thai_chu_ky = 'DANG_THEO_DOI'")
            ? existing.filter((c) => c.trang_thai_chu_ky === 'DANG_THEO_DOI')
            : existing;
          return { rows: filtered };
        }
        if (sql.startsWith('INSERT INTO public.chukytheodoiuas7')) {
          return {
            rows: [{
              cycle_id: '456',
              ngay_bat_dau: values[1],
              ngay_ket_thuc: values[2],
              trang_thai_chu_ky: 'DANG_THEO_DOI',
            }],
          };
        }
        return { rows: [] };
      },
      release() {},
    };
    const svc = createUasCycleService({ pool: { async connect() { return client; } }, today: () => '2026-11-30' });
    await assert.rejects(
      svc.create({ patient_id: '11' }, '21', { ngay_bat_dau: '2026-11-30' }),
      (e) => e.status === 409 && e.code === '2003',
    );
    const overlapCall = calls.find(({ sql }) => sql.includes('FROM public.chukytheodoiuas7'));
    assert.ok(overlapCall, 'Expected overlap query');
    assert.doesNotMatch(overlapCall.sql, /trang_thai_chu_ky\s*=\s*'DANG_THEO_DOI'/i);
  }
});

test('Bug #19: findCycleBoundRecord SQL filters ma_ho_so_man IS NOT NULL and orders by ma_nhat_ky_uas ASC', async () => {
  const { findCycleBoundRecord } = require('../src/modules/clinical/uas-cycle.repository');
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      return { rows: [{ record_id: '22' }] };
    },
  };
  const bound = await findCycleBoundRecord(client, '456', '11');
  assert.equal(bound, '22');
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /ma_ho_so_man IS NOT NULL/i);
  assert.match(calls[0].sql, /ORDER BY\s+ma_nhat_ky_uas\s+ASC/i);
});
