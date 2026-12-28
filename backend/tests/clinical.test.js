const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { HttpError } = require('../src/shared/errors');
const { errorHandler } = require('../src/shared/http');
const { createClinicalRepository } = require('../src/modules/clinical/clinical.repository');
const { createClinicalService, serialize } = require('../src/modules/clinical/clinical.service');
const { createClinicalRouter } = require('../src/modules/clinical/clinical.routes');
const { identifier, pagination, keyword } = require('../src/modules/clinical/clinical.validation');

test('clinical input accepts precise bigint strings and bounds list requests', () => {
  assert.equal(identifier('9223372036854775807'), '9223372036854775807');
  for (const value of ['0', '-1', '9223372036854775808', '1 OR TRUE', ['1']]) {
    assert.throws(() => identifier(value), (error) => error.status === 400);
  }
  for (const query of [{ page: '0' }, { page: '1e5' }, { page: '1000001' }, { limit: '101' }, { limit: ['2'] }]) {
    assert.throws(() => pagination(query), (error) => error.status === 400);
  }
  assert.deepEqual(pagination({ page: '2', limit: '10' }), { page: 2, limit: 10, offset: 10 });
  assert.throws(() => keyword('x'.repeat(101)), (error) => error.status === 400);
  assert.deepEqual(serialize({ ma_ho_so: 100n, nested: { ma_nguoi: 200n } }), { ma_ho_so: '100', nested: { ma_nguoi: '200' } });
  const parseInterval = require('pg').types.getTypeParser(1186);
  assert.deepEqual(JSON.parse(JSON.stringify(serialize({ duration: parseInterval('00:00:00') }))), { duration: {} });
  assert.deepEqual(JSON.parse(JSON.stringify(serialize({ duration: parseInterval('2 days 03:00:00') }))), { duration: { days: 2, hours: 3 } });
});

test('patient search is parameterized and scoped; wildcard characters are literal', async () => {
  const calls = [];
  const pool = { async query(text, values) {
    calls.push({ text, values });
    return text.includes('count(*)') ? { rows: [{ total: '1' }] } : { rows: [{ ma_benh_nhan: '9223372036854775807' }] };
  } };
  const repository = createClinicalRepository(pool);
  const result = await repository.patients({ patient_id: '123' }, pagination({}), "%' OR TRUE --");
  assert.equal(result.total, 1);
  assert.equal(result.items[0].ma_benh_nhan, '9223372036854775807');
  for (const call of calls) {
    assert.match(call.text, /p\.ma_benh_nhan = \$1::bigint/);
    assert.match(call.text, /scope_v\.ma_bac_si = \$2::bigint/);
    assert.doesNotMatch(call.text, /OR TRUE --/);
    assert.equal(call.values[0], '123');
    assert.equal(call.values[1], null);
    // Each word of the keyword is its own escaped pattern; the whole keyword is kept for the phone match.
    assert.deepEqual(call.values.slice(2, 6), ["%\\%'%", '%OR%', '%TRUE%', '%--%']);
    assert.equal(call.values[6], "%\\%' OR TRUE --%");
  }
});

test('patient search matches name words in any order and keeps the phone match on the whole keyword', async () => {
  const calls = [];
  const repository = createClinicalRepository({ async query(text, values) { calls.push({ text, values }); return text.includes('count(*)') ? { rows: [{ total: '0' }] } : { rows: [] }; } });
  await repository.patients({ staff_id: '5' }, pagination({}), '  Nam   Tran ');
  const sql = calls[0].text;
  assert.match(sql, /\(n\.ho_ten ILIKE \$3 ESCAPE '\\' AND n\.ho_ten ILIKE \$4 ESCAPE '\\'\) OR n\.so_dien_thoai ILIKE \$5/);
  assert.deepEqual(calls[0].values.slice(2), ['%Nam%', '%Tran%', '%Nam   Tran%']);
  const blank = createClinicalRepository({ async query(text, values) { calls.push({ text, values }); return text.includes('count(*)') ? { rows: [{ total: '0' }] } : { rows: [] }; } });
  calls.length = 0;
  await blank.patients({ staff_id: '5' }, pagination({}), '   ');
  assert.doesNotMatch(calls[0].text, /ho_ten ILIKE/);
  assert.equal(calls[0].values.length, 2);
});

test('record scope targets exact assigned record, not any record of same patient', async () => {
  let call;
  const repository = createClinicalRepository({ async query(text, values) { call = { text, values }; return { rows: [] }; } });
  const result = await repository.record({ staff_id: '77' }, '456');
  assert.equal(result, null);
  assert.match(call.text, /scope_v\.ma_ho_so = h\.ma_ho_so/);
  assert.match(call.text, /scope_v\.ma_bac_si = \$3::bigint/);
  assert.deepEqual(call.values, ['456', null, '77']);
  assert.doesNotMatch(call.text, /role|admin/i);
});

test('facilities forbid patient principals and derive staff branch from database', async () => {
  const calls = [];
  const repository = createClinicalRepository({ async query(text, values) {
    calls.push({ text, values }); return text.includes('count(*)') ? { rows: [{ total: '0' }] } : { rows: [] };
  } });
  await assert.rejects(repository.facilities({ patient_id: '1' }, 'rooms', pagination({})), (error) => error.status === 403);
  assert.equal(calls.length, 0);
  await repository.facilities({ staff_id: '9', branch_id: 'untrusted-test-value' }, 'rooms', pagination({}));
  for (const call of calls) {
    assert.match(call.text, /FROM public\.nhanvien nv WHERE nv\.ma_nhan_vien = \$1/);
    assert.equal(call.values[0], '9');
    assert.match(call.text, /LEFT JOIN public\.khoaphong kp ON kp\.ma_khoa_phong = f\.ma_khoa_phong/);
  }
});

test('UAS history scopes staff to the exact linked record and preserves owner legacy history', async () => {
  for (const principal of [{ staff_id: '7' }, { patient_id: '11' }]) {
    const calls = [];
    const repository = createClinicalRepository({ async query(text, values) {
      calls.push({ text, values }); return text.includes('count(*)') ? { rows: [{ total: '0' }] } : { rows: [] };
    } });
    await repository.uas(principal, '11', pagination({}));
    for (const call of calls) {
      assert.match(call.text, /LEFT JOIN public\.hosobenhan h ON h\.ma_ho_so = u\.ma_ho_so_man AND h\.ma_benh_nhan = u\.ma_benh_nhan/);
      assert.match(call.text, /u\.ma_benh_nhan = \$1 AND \(u\.ma_benh_nhan = \$2::bigint OR/);
      assert.match(call.text, /scope_v\.ma_ho_so = h\.ma_ho_so/);
      assert.deepEqual(call.values.slice(0, 3), ['11', principal.patient_id || null, principal.staff_id || null]);
      assert.doesNotMatch(call.text, /scope_h\.ma_benh_nhan/);
    }
  }
});

test('ID substitution blocks child reads and never runs child query', async () => {
  const calls = [];
  const service = createClinicalService({ async query(text, values) { calls.push({ text, values }); return { rows: [] }; } });
  for (const method of ['visits', 'prescriptions', 'labs']) {
    await assert.rejects(service[method]({ patient_id: '1' }, '2', pagination({})), (error) => error.status === 404 && error.code === '4001');
  }
  assert.equal(calls.length, 3);
  assert.ok(calls.every((call) => call.text.includes('FROM public.hosobenhan h')));
  await assert.rejects(service.uas({ patient_id: '1' }, '2', pagination({})), (error) => error.status === 404 && error.code === '4001');
  assert.ok(calls.every((call) => !call.text.includes('FROM public.nhatkyuashangngay')));
});

test('nested prescription items retain record scope and bigint identity', async () => {
  const calls = [];
  const repository = createClinicalRepository({ async query(text, values) {
    calls.push({ text, values });
    if (text.includes('count(*)')) return { rows: [{ total: '1' }] };
    if (text.startsWith('SELECT item.*')) {
      assert.match(text, /LEFT JOIN public\.thuoc drug ON drug\.ma_thuoc = item\.ma_thuoc/);
      assert.match(text, /COALESCE\(drug\.ten_thuoc, item\.ten_thuoc_bo_sung\) AS ten_thuoc/);
      return { rows: [{ ma_chi_tiet_don_thuoc: '9007199254740993', ma_don_thuoc: '9', ma_thuoc: 'SYNTHETIC', ten_thuoc: 'Synthetic catalog medicine' }] };
    }
    return { rows: [{ ma_don_thuoc: '9', ma_ho_so: '2' }] };
  } });
  const result = await repository.prescriptions({ staff_id: '3' }, '2', pagination({}));
  assert.match(calls[1].text, /v\.ma_bac_si::text AS ma_bac_si/);
  assert.equal(result.items[0].items[0].ma_chi_tiet_don_thuoc, '9007199254740993');
  assert.equal(result.items[0].items[0].ten_thuoc, 'Synthetic catalog medicine');
  const child = calls.at(-1);
  assert.match(child.text, /scope_v\.ma_ho_so = h\.ma_ho_so/);
  assert.match(child.text, /ANY\(\$4::bigint\[\]\)/);
  assert.deepEqual(child.values, ['2', null, '3', ['9']]);
});

test('patientRedFlagScreenings enforces patient/assigned-doctor scope on sanglocbaodongdo', async () => {
  const calls = [];
  const repository = createClinicalRepository({ async query(text, values) {
    calls.push({ text, values });
    return text.includes('count(*)') ? { rows: [{ total: '1' }] } : { rows: [{ ma_luot_sang_loc: '7', co_nguy_co_phan_ve: true }] };
  } });
  const result = await repository.patientRedFlagScreenings({ staff_id: '3' }, '11', pagination({}));
  assert.equal(result.items[0].co_nguy_co_phan_ve, true);
  assert.match(calls[1].text, /FROM public\.sanglocbaodongdo s/);
  assert.match(calls[1].text, /scope_v\.ma_bac_si = \$3::bigint/);
  assert.deepEqual(calls[1].values, ['11', null, '3', 20, 0]);
});

test('clinical HTTP rejects missing auth/permissions and validates inputs before DB', async (t) => {
  let queries = 0;
  const app = express();
  const pool = { async query(text) { queries++; return text.includes('count(*)') ? { rows: [{ total: '0' }] } : { rows: [] }; } };
  const authenticate = (req, _res, next) => {
    if (!req.headers.authorization) return next(new HttpError(401, '3003', 'User not authenticated'));
    req.auth = { patient_id: '1' };
    next();
  };
  const authorize = () => (req, _res, next) => {
    if (req.headers.authorization === 'denied') return next(new HttpError(403, '3101', 'Permission denied'));
    next();
  };
  app.use('/api/v1', createClinicalRouter({ pool, authenticate, authorize }));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  assert.equal((await fetch(`${base}/patients`)).status, 401);
  assert.equal((await fetch(`${base}/patients`, { headers: { Authorization: 'denied' } })).status, 403);
  assert.equal((await fetch(`${base}/patients?limit=101`, { headers: { Authorization: 'allowed' } })).status, 400);
  assert.equal(queries, 0);
  const response = await fetch(`${base}/patients`, { headers: { Authorization: 'allowed' } });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { code: '1000', message: 'OK', data: { items: [], total: 0, page: 1, limit: 20 } });
  const forbidden = await fetch(`${base}/facilities/branches`, { headers: { Authorization: 'allowed' } });
  assert.equal(forbidden.status, 403);
});

test('UAS cycles and weekly assessment reads scope staff to assigned records without cross-record leaks', async () => {
  for (const principal of [{ staff_id: '7' }, { patient_id: '11' }, { staff_id: '7', patient_id: '11' }]) {
    const calls = [];
    const repository = createClinicalRepository({ async query(text, values) {
      calls.push({ text, values });
      return text.includes('count(*)::text AS total') ? { rows: [{ total: '0' }] } : { rows: [] };
    } });
    await repository.uasCycles(principal, '99', pagination({}));
    assert.equal(calls.length, 2);
    for (const call of calls) {
      assert.match(call.text, /FROM public\.v_chukytheodoiuas7 c/);
      assert.match(call.text, /c\.ma_benh_nhan = \$1 AND \(c\.ma_benh_nhan = \$2::bigint OR EXISTS/);
      assert.match(call.text, /scope_v\.ma_ho_so = h\.ma_ho_so/);
      assert.match(call.text, /scope_v\.ma_bac_si = \$3::bigint/);
      assert.doesNotMatch(call.text, /scope_h\.ma_benh_nhan/);
      assert.deepEqual(call.values.slice(0, 3), ['99', principal.patient_id || null, principal.staff_id || null]);
    }
    const selectCall = calls[1];
    assert.match(selectCall.text, /CASE WHEN c\.ma_benh_nhan = \$2::bigint THEN c\.so_ngay_hop_le ELSE/);
    assert.match(selectCall.text, /sc_n\.trang_thai_ngay = 'HOP_LE'[\s\S]*EXISTS\s*\([\s\S]*scope_v\.ma_bac_si = \$3::bigint/);
    assert.doesNotMatch(selectCall.text, /JOIN\s+public\.phienkham/i);
    assert.doesNotMatch(calls[0].text, /JOIN\s+public\.phienkham/i);
  }

  const recordCalls = [];
  const repository = createClinicalRepository({ async query(text, values) {
    recordCalls.push({ text, values });
    return text.includes('count(*)::text AS total') ? { rows: [{ total: '1' }] } : { rows: [{ ma_chu_ky: '501', so_ngay_hop_le: 2 }] };
  } });
  const recCycles = await repository.recordUasCycles({ staff_id: '7' }, '22', pagination({}));
  assert.equal(recCycles.items[0].ma_chu_ky, '501');
  assert.match(recordCalls[1].text, /h\.ma_ho_so = \$1 AND h\.loai_benh_an = 'MAN'/);
  assert.match(recordCalls[1].text, /scope_v\.ma_bac_si = \$3::bigint/);
  assert.doesNotMatch(recordCalls[1].text, /JOIN\s+public\.phienkham/i);

  const assessmentCalls = [];
  const assessRepo = createClinicalRepository({ async query(text, values) {
    assessmentCalls.push({ text, values });
    return text.includes('count(*)::text AS total') ? { rows: [{ total: '1' }] } : { rows: [{ ma_danh_gia_hoat_dong: '701', ma_phien_kham_man: '66', uas7_tong_khong_dung_thuoc: 14 }] };
  } });
  const assessments = await assessRepo.uasAssessments({ staff_id: '7' }, '22', pagination({}));
  assert.equal(assessments.items[0].ma_danh_gia_hoat_dong, '701');
  assert.match(assessmentCalls[1].text, /FROM public\.danhgiamucdohoatdongbenh d JOIN public\.phienkham v/);
  assert.match(assessmentCalls[1].text, /h\.ma_ho_so = \$1 AND h\.loai_benh_an = 'MAN'/);
  assert.match(assessmentCalls[1].text, /scope_v\.ma_bac_si = \$3::bigint/);
});

test('UAS cycle and assessment service guards block out-of-scope IDs before running child queries', async (t) => {
  const calls = [];
  const pool = { async query(text, values) { calls.push({ text, values }); return { rows: [] }; } };
  const service = createClinicalService(pool);
  await assert.rejects(service.uasCycles({ staff_id: '7' }, '99', pagination({})), (error) => error.status === 404);
  await assert.rejects(service.recordUasCycles({ staff_id: '7' }, '999', pagination({})), (error) => error.status === 404 && error.code === '4001');
  await assert.rejects(service.uasAssessments({ staff_id: '7' }, '999', pagination({})), (error) => error.status === 404 && error.code === '4001');
  assert.ok(calls.every((call) => !call.text.includes('v_chukytheodoiuas7') && !call.text.includes('danhgiamucdohoatdongbenh')));

  const authActions = [];
  const app = express();
  app.use('/api/v1', createClinicalRouter({
    pool: { async query(text) { return text.includes('count(*)') ? { rows: [{ total: '0' }] } : { rows: [{ ma_ho_so: '22', ma_benh_nhan: '11', loai_benh_an: 'MAN' }] }; } },
    authenticate: (req, _res, next) => { req.auth = { staff_id: '7' }; next(); },
    authorize: (action) => (req, _res, next) => { authActions.push(action); next(); },
  }));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  for (const path of ['/patients/11/uas-cycles', '/medical-records/22/uas-cycles', '/medical-records/22/uas-assessments']) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 200);
  }
  assert.deepEqual(authActions, ['uas.read', 'uas.read', 'uas.read']);
});

test('N02 & N03: recordUasCycleSummary, proms, aas and provocationTests enforce MAN recordScope without visit row multiplication', async () => {
  const summaryCalls = [];
  const entries = [
    { ma_nhat_ky_uas: '1', ma_chu_ky: '456', ma_ho_so_man: '22', ma_benh_nhan: '11', ngay_cham_diem: '2026-11-28', ngay_thu_may_trong_chu_ky: 1, diem_san_phu_hss: 1, diem_ngua_iss: 2, diem_uas_ngay: 3, trang_thai_ngay: 'HOP_LE', trang_thai_dung_thuoc: null },
    { ma_nhat_ky_uas: '2', ma_chu_ky: '456', ma_ho_so_man: '22', ma_benh_nhan: '11', ngay_cham_diem: '2026-11-29', ngay_thu_may_trong_chu_ky: 2, diem_san_phu_hss: 0, diem_ngua_iss: 1, diem_uas_ngay: 1, trang_thai_ngay: 'HOP_LE', trang_thai_dung_thuoc: null },
    { ma_nhat_ky_uas: '3', ma_chu_ky: '456', ma_ho_so_man: '22', ma_benh_nhan: '11', ngay_cham_diem: '2026-11-30', ngay_thu_may_trong_chu_ky: 3, diem_san_phu_hss: 2, diem_ngua_iss: 2, diem_uas_ngay: 4, trang_thai_ngay: 'KHONG_HOP_LE', trang_thai_dung_thuoc: null },
  ];
  const summaryRepo = createClinicalRepository({
    async query(text, values) {
      summaryCalls.push({ text, values });
      if (text.includes('FROM public.chukytheodoiuas7 c')) {
        const [recordId, cycleId] = values;
        const inRecord = entries.filter((e) => e.ma_chu_ky === cycleId && e.ma_ho_so_man === recordId);
        const outside = entries.filter((e) => e.ma_chu_ky === cycleId && e.ma_ho_so_man !== recordId);
        const row = {
          cycle_id: cycleId,
          record_id: recordId,
          ngay_bat_dau: '2026-11-28',
          ngay_ket_thuc: '2026-12-04',
          trang_thai_chu_ky: 'DANG_THEO_DOI',
          so_ngay_ghi_nhan_trong_ho_so: inRecord.length,
          so_ngay_hop_le_trong_ho_so: inRecord.filter((e) => e.trang_thai_ngay === 'HOP_LE').length,
          so_ngay_khong_hop_le_trong_ho_so: inRecord.filter((e) => e.trang_thai_ngay === 'KHONG_HOP_LE').length,
        };
        if (text.includes('co_nhat_ky_ngoai_ho_so')) {
          row.co_nhat_ky_ngoai_ho_so = outside.length > 0;
        }
        return { rows: [row] };
      }
      const [recordId, cycleId] = values;
      return {
        rows: entries
          .filter((e) => e.ma_chu_ky === cycleId && e.ma_ho_so_man === recordId)
          .map(({ ma_nhat_ky_uas, ngay_cham_diem, ngay_thu_may_trong_chu_ky, diem_san_phu_hss, diem_ngua_iss, diem_uas_ngay, trang_thai_ngay, trang_thai_dung_thuoc }) => ({
            ma_nhat_ky_uas, ngay_cham_diem, ngay_thu_may_trong_chu_ky, diem_san_phu_hss, diem_ngua_iss, diem_uas_ngay, trang_thai_ngay, trang_thai_dung_thuoc,
          })),
      };
    },
  });

  const before = await summaryRepo.recordUasCycleSummary({ staff_id: '7' }, '22', '456');
  assert.equal(before.cycle_id, '456');
  assert.equal(before.so_ngay_hop_le_trong_ho_so, 2);
  assert.equal(before.so_ngay_khong_hop_le_trong_ho_so, 1);
  assert.equal(before.so_ngay_thieu_trong_ho_so, 5);
  assert.equal(before.du_7_ngay_hop_le_trong_ho_so, false);
  assert.equal(before.tong_hss_hop_le, 1);
  assert.equal(before.tong_iss_hop_le, 3);
  assert.equal(before.tong_uas_hop_le, 4);
  assert.equal(before.uas7_chinh_thuc_trong_ho_so, null);
  assert.deepEqual(before.theo_nhom_thuoc, {
    KHONG_DUNG_THUOC: { so_ngay_hop_le: 0, tong_hss: null, tong_iss: null, tong_uas: null },
    DUNG_THUOC_DEU: { so_ngay_hop_le: 0, tong_hss: null, tong_iss: null, tong_uas: null },
    DUNG_THUOC_KHONG_DEU: { so_ngay_hop_le: 0, tong_hss: null, tong_iss: null, tong_uas: null },
    chua_ghi_nhan_thuoc: { so_ngay_hop_le: 2, tong_hss: 1, tong_iss: 3, tong_uas: 4 },
  });
  assert.equal('co_nhat_ky_ngoai_ho_so' in before, false);
  assert.equal(before.days.length, 3);
  assert.equal(before.days[0].trang_thai_dung_thuoc, null);
  assert.doesNotMatch(summaryCalls[0].text, /JOIN\s+public\.phienkham/i);
  assert.doesNotMatch(summaryCalls[0].text, /co_nhat_ky_ngoai_ho_so|ma_ho_so_man\s*<>\s*h\.ma_ho_so|ma_ho_so_man\s+IS\s+NULL/i);
  assert.match(summaryCalls[0].text, /scope_v\.ma_bac_si = \$4::bigint/);

  // Non-interference: mutating entries outside R1 (R2 and unlinked null record) must not alter doctor D1's response for R1
  entries.push(
    { ma_nhat_ky_uas: '4', ma_chu_ky: '456', ma_ho_so_man: '99', ma_benh_nhan: '11', ngay_cham_diem: '2026-12-01', ngay_thu_may_trong_chu_ky: 4, diem_san_phu_hss: 3, diem_ngua_iss: 3, diem_uas_ngay: 6, trang_thai_ngay: 'HOP_LE', trang_thai_dung_thuoc: 'DUNG_THUOC_DEU' },
    { ma_nhat_ky_uas: '5', ma_chu_ky: '456', ma_ho_so_man: null, ma_benh_nhan: '11', ngay_cham_diem: '2026-12-02', ngay_thu_may_trong_chu_ky: 5, diem_san_phu_hss: 1, diem_ngua_iss: 1, diem_uas_ngay: 2, trang_thai_ngay: 'HOP_LE', trang_thai_dung_thuoc: 'KHONG_DUNG_THUOC' },
  );
  const after = await summaryRepo.recordUasCycleSummary({ staff_id: '7' }, '22', '456');
  assert.deepEqual(after, before);

  // Full 7/7 HOP_LE cycle across medication groups computes uas7_chinh_thuc_trong_ho_so and buckets
  const fullEntries = [
    { ma_nhat_ky_uas: '11', ngay_cham_diem: '2026-11-28', ngay_thu_may_trong_chu_ky: 1, diem_san_phu_hss: 1, diem_ngua_iss: 1, diem_uas_ngay: 2, trang_thai_ngay: 'HOP_LE', trang_thai_dung_thuoc: 'KHONG_DUNG_THUOC' },
    { ma_nhat_ky_uas: '12', ngay_cham_diem: '2026-11-29', ngay_thu_may_trong_chu_ky: 2, diem_san_phu_hss: 2, diem_ngua_iss: 1, diem_uas_ngay: 3, trang_thai_ngay: 'HOP_LE', trang_thai_dung_thuoc: 'KHONG_DUNG_THUOC' },
    { ma_nhat_ky_uas: '13', ngay_cham_diem: '2026-11-30', ngay_thu_may_trong_chu_ky: 3, diem_san_phu_hss: 3, diem_ngua_iss: 2, diem_uas_ngay: 5, trang_thai_ngay: 'HOP_LE', trang_thai_dung_thuoc: 'DUNG_THUOC_DEU' },
    { ma_nhat_ky_uas: '14', ngay_cham_diem: '2026-12-01', ngay_thu_may_trong_chu_ky: 4, diem_san_phu_hss: 1, diem_ngua_iss: 2, diem_uas_ngay: 3, trang_thai_ngay: 'HOP_LE', trang_thai_dung_thuoc: 'DUNG_THUOC_DEU' },
    { ma_nhat_ky_uas: '15', ngay_cham_diem: '2026-12-02', ngay_thu_may_trong_chu_ky: 5, diem_san_phu_hss: 0, diem_ngua_iss: 1, diem_uas_ngay: 1, trang_thai_ngay: 'HOP_LE', trang_thai_dung_thuoc: 'DUNG_THUOC_KHONG_DEU' },
    { ma_nhat_ky_uas: '16', ngay_cham_diem: '2026-12-03', ngay_thu_may_trong_chu_ky: 6, diem_san_phu_hss: 2, diem_ngua_iss: 0, diem_uas_ngay: 2, trang_thai_ngay: 'HOP_LE', trang_thai_dung_thuoc: null },
    { ma_nhat_ky_uas: '17', ngay_cham_diem: '2026-12-04', ngay_thu_may_trong_chu_ky: 7, diem_san_phu_hss: 1, diem_ngua_iss: 1, diem_uas_ngay: 2, trang_thai_ngay: 'HOP_LE', trang_thai_dung_thuoc: 'LEGACY_UNKNOWN' },
  ];
  const fullRepo = createClinicalRepository({
    async query(text) {
      if (text.includes('FROM public.chukytheodoiuas7 c')) {
        return { rows: [{ cycle_id: '700', record_id: '22', ngay_bat_dau: '2026-11-28', ngay_ket_thuc: '2026-12-04', trang_thai_chu_ky: 'DANG_THEO_DOI', so_ngay_ghi_nhan_trong_ho_so: 7, so_ngay_hop_le_trong_ho_so: 7, so_ngay_khong_hop_le_trong_ho_so: 0 }] };
      }
      return { rows: fullEntries };
    },
  });
  const fullSummary = await fullRepo.recordUasCycleSummary({ patient_id: '11' }, '22', '700');
  assert.equal(fullSummary.du_7_ngay_hop_le_trong_ho_so, true);
  assert.equal(fullSummary.tong_hss_hop_le, 10);
  assert.equal(fullSummary.tong_iss_hop_le, 8);
  assert.equal(fullSummary.tong_uas_hop_le, 18);
  assert.equal(fullSummary.uas7_chinh_thuc_trong_ho_so, 18);
  assert.deepEqual(fullSummary.theo_nhom_thuoc, {
    KHONG_DUNG_THUOC: { so_ngay_hop_le: 2, tong_hss: 3, tong_iss: 2, tong_uas: 5 },
    DUNG_THUOC_DEU: { so_ngay_hop_le: 2, tong_hss: 4, tong_iss: 4, tong_uas: 8 },
    DUNG_THUOC_KHONG_DEU: { so_ngay_hop_le: 1, tong_hss: 0, tong_iss: 1, tong_uas: 1 },
    chua_ghi_nhan_thuoc: { so_ngay_hop_le: 2, tong_hss: 3, tong_iss: 1, tong_uas: 4 },
  });

  const n03Calls = [];
  const n03Repo = createClinicalRepository({
    async query(text, values) {
      n03Calls.push({ text, values });
      if (text.includes('count(*)::text AS total')) return { rows: [{ total: '1' }] };
      if (text.includes('FROM public.ketquaproms')) return { rows: [{ ma_ket_qua_proms: '10', ma_phien_kham_man: '55', uct_diem: 12, cu_q2ol_diem: '14.50' }] };
      if (text.includes('FROM public.nhatkyaashangngay')) return { rows: [{ ma_nhat_ky_aas: '20', ma_ho_so_man: '22', ngay_theo_doi: '2026-11-30', co_dot_sung_phu: false, diem_aas_ngay: 0 }] };
      if (text.includes('FROM public.phiennghiemphapkichthich')) return { rows: [{ ma_phien_nghiem_phap: '30', ma_phien_kham: '55', ngung_khang_histamine: true, thoi_gian_ngung_histamine: '3.00' }] };
      if (text.includes('FROM public.chitietketquanghiemphap')) return { rows: [{ ma_chi_tiet_ket_qua_nghiem_phap: '31', ma_phien_nghiem_phap: '30', ten_nghiem_phap: 'Test da vẻ nổi', ket_qua: 'Duong tinh' }] };
      return { rows: [] };
    },
  });
  const promsRes = await n03Repo.proms({ staff_id: '7' }, '22', pagination({}));
  assert.equal(promsRes.items[0].cu_q2ol_diem, '14.50');
  const aasRes = await n03Repo.aas({ staff_id: '7' }, '22', pagination({}));
  assert.equal(aasRes.items[0].diem_aas_ngay, 0);
  const provRes = await n03Repo.provocationTests({ staff_id: '7' }, '22', pagination({}));
  assert.equal(provRes.items[0].items[0].ten_nghiem_phap, 'Test da vẻ nổi');
  for (const call of n03Calls) {
    assert.match(call.text, /h\.loai_benh_an = 'MAN'/);
    assert.match(call.text, /scope_v\.ma_bac_si = \$3::bigint/);
  }
});
