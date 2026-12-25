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

function makeWorkspaceHarness({ principal, actionPermissions = DEFAULT_ACTION_PERMISSIONS, clientQuery }) {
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
      assert.fail('Workspace operations must run on the single transaction client');
    },
  };
  const authenticate = (req, _res, next) => { req.auth = principal; next(); };
  const authorize = (action) => (req, _res, next) => {
    if (!isActionAllowed(req.auth?.permissions, actionPermissions[action])) {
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

test('GET /api/v1/medical-records/:id/workspace enriches cancellation_info, red_flag_screenings, provocation_catalog, RBAC-gated lab_catalog, pending_classifications, diem_do_mo, and timeline treatment_steps', async (t) => {
  const { app, calls, getReleased } = makeWorkspaceHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql, values) => {
      if (sql === 'BEGIN TRANSACTION READ ONLY' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FROM public.hosobenhan h WHERE h.ma_ho_so = $1')) {
        return {
          rows: [{
            ma_ho_so: '21',
            ma_benh_nhan: '11',
            loai_benh_an: 'MAN',
            trang_thai: 'cancelled',
            thoi_diem_huy: '2026-12-18T01:30:00Z',
            ma_nguoi_huy: '9',
            ly_do_huy: 'Tạo nhầm loại bệnh án',
            has_visit: true,
            assigned_to_current_doctor: true,
          }],
        };
      }
      if (sql.includes('FROM public.nguoi') && values[0] === '9') {
        return { rows: [{ ho_ten: 'BS. Nguyễn Minh Hải' }] };
      }
      if (sql.includes('FROM public.benhanmaydayman detail')) {
        return { rows: [{ ma_ho_so: '21', chan_doan_chinh: 'CSU + CIndU' }] };
      }
      if (sql.includes('FROM public.benhnhan p JOIN public.nguoi n')) {
        return { rows: [{ ma_benh_nhan: '11', ho_ten: 'Nguyễn Thị Hoa' }] };
      }
      if (sql.includes('FROM public.sanglocbaodongdo')) {
        return {
          rows: [{
            ma_luot_sang_loc: '401',
            co_kho_tho_kho_khe_nghen_hong: true,
            co_chong_mat_tuc_nguc_sap_ngat: false,
            co_sung_moi_luoi_co_hong: true,
            co_dau_bung_non_lien_tuc: false,
            co_nguy_co_phan_ve: true,
            ket_qua_dieu_huong: 'CAP_CUU_NGAY',
            da_nhan_nut_goi_cap_cuu: true,
            thoi_diem_nhan_nut_goi: '2026-12-17T22:10:00Z',
            thoi_diem_hoan_tat: '2026-12-17T22:09:45Z',
          }],
        };
      }
      if (sql.includes('FROM public.loainghiemphap') && !sql.includes('JOIN public.loainghiemphap')) {
        return {
          rows: [{
            ma_nghiem_phap: '2',
            ten_nghiem_phap: 'Nghiệm pháp áp đá (Ice cube test)',
            phuong_phap_thuc_hien: 'Đặt viên đá bọc túi nilon lên mặt trước cẳng tay 5 phút, đọc sau 10 phút.',
            thoi_gian_chuan: '5.00',
            la_can_nguyen_khac: false,
          }],
        };
      }
      if (sql.includes('FROM public.danhmuccanlamsang')) {
        return {
          rows: [{
            code: 'ASST',
            name: 'Test huyết thanh tự thân',
            group: 'Miễn dịch',
            scope: 'MAN',
            result_columns: ['ketquacanlamsangman.test_huyet_thanh_tu_than', 'ketquacanlamsangman.asst_duong_kinh_mm'],
            description: null,
          }],
        };
      }
      if (sql.includes('/* snapshot_visits */')) {
        return {
          rows: [
            { ma_phien_kham: '54', ma_ho_so: '21', ma_bac_si: '7', lan_kham_thu: 1, ngay_kham: '2026-11-01', loai_benh_an: 'MAN' },
            { ma_phien_kham: '55', ma_ho_so: '21', ma_bac_si: '7', lan_kham_thu: 2, ngay_kham: '2026-12-18', loai_benh_an: 'MAN' },
          ],
        };
      }
      if (sql.includes('FROM public.donthuoc d')) {
        return {
          rows: [
            { ma_don_thuoc: '71', ma_phien_kham: '54', ngay_ke_don: '2026-11-01', trang_thai_don: 'HOAN_THANH' },
            { ma_don_thuoc: '72', ma_phien_kham: '55', ngay_ke_don: '2026-12-18', trang_thai_don: 'DANG_DIEU_TRI' },
          ],
        };
      }
      if (sql.includes('FROM public.chitietdonthuoc item')) {
        return {
          rows: [
            { ma_chi_tiet_don_thuoc: '81', ma_don_thuoc: '71', ten_thuoc: 'Bilastine 20mg', ma_ke_hoach_dieu_tri: 'BUOC_1_SGAH1_CHUAN' },
            { ma_chi_tiet_don_thuoc: '82', ma_don_thuoc: '72', ten_thuoc: 'Bilastine 20mg', ma_ke_hoach_dieu_tri: 'BUOC_2_SGAH1_TANG_LIEU' },
            { ma_chi_tiet_don_thuoc: '83', ma_don_thuoc: '72', ten_thuoc: 'Omalizumab 300mg', ma_ke_hoach_dieu_tri: 'BUOC_3_OMALIZUMAB' },
          ],
        };
      }
      if (sql.includes('FROM public.v_chidinhcanlamsang_tong_quan v')) {
        return {
          rows: [{
            id: '12',
            visit_id: '55',
            record_id: '21',
            doctor_id: '7',
            priority: 'KHAN',
            status: 'HUY',
            ordered_at: '2026-12-18T00:00:00Z',
            item_count: 1,
            completed_count: 0,
            pending_codes: [],
            reason: 'Nghi tự miễn',
            note: null,
            cancelled_at: '2026-12-18T01:00:00Z',
            cancelled_by_name: 'BS. Bảo',
            cancel_reason: 'Bệnh nhân chưa ngừng kháng histamin',
          }],
        };
      }
      if (sql.includes('FROM public.phieuphanloai k') && sql.includes('ma_nguoi_xac_nhan IS NULL')) {
        return {
          rows: [{
            form_id: '601',
            record_id: null,
            template_code: 'PL_MEDAY_V1',
            rule_version: 'v1.2',
            suggested_type: 'MAN',
            created_at: '2026-12-17T20:00:00Z',
          }],
        };
      }
      if (sql.includes('/* snapshot_attachments */')) {
        return {
          rows: [{
            id: '901',
            ten_tep_goc: 'wheal.jpg',
            dinh_dang_tep: 'jpg',
            loai_phuong_tien: 'image',
            dung_luong_byte: '102400',
            phan_loai_muc_dich: 'TON_THUONG',
            mo_ta_tep: 'Cẳng tay',
            diem_do_mo: '38.40',
            uploader_person_id: '11',
            is_uploader_staff: false,
            thoi_diem_tao: '2026-12-17T00:00:00Z',
          }],
        };
      }
      return { rows: [] };
    },
  });

  const base = await serve(t, app);
  const res = await fetch(`${base}/api/v1/medical-records/21/workspace`);
  assert.equal(res.status, 200);
  const { data } = await res.json();

  assert.equal(calls[0].sql, 'BEGIN TRANSACTION READ ONLY');
  assert.equal(calls.at(-1).sql, 'ROLLBACK');
  assert.equal(getReleased(), 1);

  assert.deepEqual(data.cancellation_info, {
    cancelled_at: '2026-12-18T01:30:00Z',
    cancelled_by_id: '9',
    cancelled_by_name: 'BS. Nguyễn Minh Hải',
    cancel_reason: 'Tạo nhầm loại bệnh án',
  });
  assert.equal(data.red_flag_screenings.length, 1);
  assert.equal(data.red_flag_screenings[0].co_nguy_co_phan_ve, true);
  assert.equal(data.provocation_catalog.length, 1);
  assert.equal(data.provocation_catalog[0].thoi_gian_chuan, '5.00');
  assert.equal(data.lab_catalog.length, 1);
  assert.equal(data.lab_catalog[0].code, 'ASST');
  assert.equal(data.forms.pending_classifications.length, 1);
  assert.equal(data.forms.pending_classifications[0].suggested_type, 'MAN');
  assert.equal(data.attachments[0].diem_do_mo, '38.40');
  assert.deepEqual(data.timeline[0].treatment_steps, ['BUOC_1_SGAH1_CHUAN']);
  assert.deepEqual(data.timeline[1].treatment_steps, ['BUOC_2_SGAH1_TANG_LIEU', 'BUOC_3_OMALIZUMAB']);
  assert.equal(data.lab_requests[0].cancelled_by_name, 'BS. Bảo');
  assert.equal(data.lab_requests[0].cancel_reason, 'Bệnh nhân chưa ngừng kháng histamin');

  // Gate lab_catalog to null when caller lacks labs.read, and return [] provocation_catalog on CAP
  const customActions = {
    ...DEFAULT_ACTION_PERMISSIONS,
    'records.read': ['rec_only'],
    'labs.read': ['labs_only'],
  };
  const hRestricted = makeWorkspaceHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', permissions: ['rec_only'] },
    actionPermissions: customActions,
    clientQuery: async (sql) => {
      if (sql.includes('FROM public.hosobenhan h WHERE h.ma_ho_so = $1')) {
        return {
          rows: [{
            ma_ho_so: '22',
            ma_benh_nhan: '11',
            loai_benh_an: 'CAP',
            trang_thai: 'in_progress',
            has_visit: true,
            assigned_to_current_doctor: true,
          }],
        };
      }
      if (sql.includes('FROM public.benhnhan p JOIN public.nguoi n')) {
        return { rows: [{ ma_benh_nhan: '11', ho_ten: 'Nguyễn Thị Hoa' }] };
      }
      return { rows: [] };
    },
  });
  const baseRestricted = await serve(t, hRestricted.app);
  const resRestricted = await fetch(`${baseRestricted}/api/v1/medical-records/22/workspace`);
  assert.equal(resRestricted.status, 200);
  const restrictedBody = await resRestricted.json();
  assert.equal(restrictedBody.data.cancellation_info, null);
  assert.equal(restrictedBody.data.lab_catalog, null);
  assert.deepEqual(restrictedBody.data.provocation_catalog, []);
});

test('PATCH /api/v1/medical-records/:id/workspace auto_fulfill_orders links satisfied cot_ket_qua codes (including negative ASST), refuses Chua lam / partial multi-column, and notifies on in-place fulfillment', async (t) => {
  const linkedCalls = [];
  const notifications = [];
  let actorGucValue = null;
  let persistedLabRow = {
    ma_ket_qua_can_lam_sang: '701',
    wbc: '8.4000',
    crp: null,
    test_huyet_thanh_tu_than: 'Am tinh',
    asst_duong_kinh_mm: null,
    bat_ket_qua: 'Chua lam',
    tsh: '2.1500',
    ft4: null,
  };

  const { app } = makeWorkspaceHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si', permissions: ['manage_medical_records'] },
    clientQuery: async (sql, values) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        if (sql === 'BEGIN') actorGucValue = null;
        return { rows: [] };
      }
      if (sql.includes("set_config('mayday.ma_nguoi'")) {
        actorGucValue = values[0];
        return { rows: [{ set_config: values[0] }] };
      }
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11' }] };
      }
      if (sql.includes('FOR UPDATE OF v')) {
        return { rows: [{ id: '55', loai_benh_an: 'MAN', ngay_kham: '2026-12-18' }] };
      }
      if (sql.includes('FROM public.ketquacanlamsang') && sql.includes('FOR UPDATE')) {
        // Simulate in-place update on an existing lab result row
        return { rows: [{ id: '701' }] };
      }
      if (sql.startsWith('UPDATE public.ketquacanlamsang ')) {
        return { rows: [{ ma_ket_qua_can_lam_sang: '701' }] };
      }
      if (sql.startsWith('UPDATE public.ketquacanlamsangman ')) {
        return { rows: [{ ma_ket_qua_can_lam_sang: '701' }] };
      }
      if (sql.includes('LEFT JOIN public.ketquacanlamsangman') && sql.includes('WHERE k.ma_ket_qua_can_lam_sang = $1')) {
        return { rows: [persistedLabRow] };
      }
      if (sql.includes('FROM public.chidinhcanlamsang c') && sql.includes("i.trang_thai = 'CHO_KET_QUA'")) {
        return {
          rows: [
            { lab_request_id: '12', code: 'WBC', result_columns: ['ketquacanlamsang.wbc'] },
            { lab_request_id: '12', code: 'ASST', result_columns: ['ketquacanlamsangman.test_huyet_thanh_tu_than', 'ketquacanlamsangman.asst_duong_kinh_mm'] },
            { lab_request_id: '12', code: 'BAT', result_columns: ['ketquacanlamsangman.bat_ket_qua'] },
            { lab_request_id: '15', code: 'THYROID', result_columns: ['tsh', 'ft4'] },
          ],
        };
      }
      if (sql.includes('fn_ghi_ket_qua_chi_dinh')) {
        linkedCalls.push({ labRequestId: values[0], resultId: values[1], codes: values[2], actorGucAtCall: actorGucValue });
        return { rows: [{ linked: values[2].length }] };
      }
      if (sql.includes('FROM public.taikhoan') && sql.includes('ma_nguoi = $1')) {
        return { rows: [{ id: '30' }] };
      }
      if (sql.includes('INSERT INTO public.thongbao')) {
        notifications.push({ sql, values });
        return { rows: [{ id: String(900 + notifications.length) }] };
      }
      return { rows: [] };
    },
  });

  const base = await serve(t, app);

  // 1. Default auto_fulfill_orders (omitted -> false): zero fn_ghi_ket_qua_chi_dinh calls & zero notifications on in-place update
  const rDefault = await fetch(`${base}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visit_id: '55',
      lab_result: {
        result: { wbc: '8.4000' },
        detail: { test_huyet_thanh_tu_than: 'Am tinh', bat_ket_qua: 'Chua lam' },
      },
    }),
  });
  assert.equal(rDefault.status, 200);
  const bDefault = await rDefault.json();
  assert.equal(bDefault.data.fulfilled_lab_items, 0);
  assert.equal(linkedCalls.length, 0);
  assert.equal(notifications.length, 0);

  // 2. auto_fulfill_orders: true -> fulfills WBC & negative ASST, refuses BAT ('Chua lam') and THYROID (ft4 is null), emits KET_QUA_CAN_LAM_SANG
  const rFulfill = await fetch(`${base}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visit_id: '55',
      lab_result: {
        auto_fulfill_orders: true,
        result: { wbc: '8.4000' },
        detail: { test_huyet_thanh_tu_than: 'Am tinh', bat_ket_qua: 'Chua lam', tsh: '2.1500' },
      },
    }),
  });
  assert.equal(rFulfill.status, 200);
  const bFulfill = await rFulfill.json();
  assert.equal(bFulfill.data.fulfilled_lab_items, 2);
  assert.deepEqual(linkedCalls, [
    { labRequestId: '12', resultId: '701', codes: ['WBC', 'ASST'], actorGucAtCall: '7' },
  ]);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].values[1], 'KET_QUA_CAN_LAM_SANG');

  // 3. Positive ASST WITHOUT diameter must NOT auto-fulfill ASST
  linkedCalls.length = 0;
  persistedLabRow = {
    ...persistedLabRow,
    wbc: null,
    test_huyet_thanh_tu_than: 'Duong tinh',
    asst_duong_kinh_mm: null,
  };
  const rIncompleteAsst = await fetch(`${base}/api/v1/medical-records/21/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visit_id: '55',
      lab_result: {
        auto_fulfill_orders: true,
        detail: { test_huyet_thanh_tu_than: 'Duong tinh' },
      },
    }),
  });
  assert.equal(rIncompleteAsst.status, 200);
  assert.equal((await rIncompleteAsst.json()).data.fulfilled_lab_items, 0);
  assert.equal(linkedCalls.length, 0);
});

test('POST /api/v1/medical-records/:id/visits/:visitId/prescriptions persists EAACI ma_ke_hoach_dieu_tri, syncs donthuoc stop flags, and rejects blank step code', async (t) => {
  const { createClinicalRouter } = require('../src/modules/clinical/clinical.routes');
  const calls = [];
  const client = {
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql.includes('FOR UPDATE OF h')) {
        return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11' }] };
      }
      if (sql.includes('FOR UPDATE OF v')) {
        return { rows: [{ id: '55', loai_benh_an: 'MAN', ngay_kham: '2026-12-18' }] };
      }
      if (sql.startsWith('INSERT INTO public.donthuoc')) {
        return { rows: [{ id: '90' }] };
      }
      return { rows: [{ id: '1' }] };
    },
    release() {},
  };
  const pool = {
    async connect() { return client; },
    async query() { return { rows: [] }; },
  };
  const app = express();
  app.use(express.json());
  app.use(
    '/api/v1',
    createClinicalRouter({
      pool,
      authenticate: (req, _res, next) => { req.auth = { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si' }; next(); },
      authorize: () => (_req, _res, next) => next(),
    }),
  );
  app.use(errorHandler);
  const base = await serve(t, app);

  // 1. Blank ma_ke_hoach_dieu_tri rejected with 400
  const badStep = await fetch(`${base}/api/v1/medical-records/21/visits/55/prescriptions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ngay_ke_don: '2026-12-18',
      items: [{ ma_thuoc: 'BILASTINE20', lieu_dung: '2 viên/ngày', thoi_gian_dung: '28 ngày', ma_ke_hoach_dieu_tri: '   ' }],
    }),
  });
  assert.equal(badStep.status, 400);

  // 2. Valid EAACI step + stop_instructions syncs donthuoc.ngung_thuoc_lan_sau & thuoc_can_ngung_truoc_tai_kham
  calls.length = 0;
  const ok = await fetch(`${base}/api/v1/medical-records/21/visits/55/prescriptions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ngay_ke_don: '2026-12-18',
      ghi_chu_dieu_tri: 'Tăng liều gấp 4 theo EAACI',
      items: [
        { ma_thuoc: 'BILASTINE20', lieu_dung: '4 viên/ngày', thoi_gian_dung: '28 ngày', ma_ke_hoach_dieu_tri: 'BUOC_2_SGAH1_TANG_LIEU' },
      ],
      stop_instructions: [
        { thuoc_can_ngung: 'Bilastine 20mg', thoi_gian_ngung_ngay: 5, muc_dich: 'Test huyet thanh tu than' },
      ],
    }),
  });
  assert.equal(ok.status, 201);
  const headerInsert = calls.find((c) => c.sql.startsWith('INSERT INTO public.donthuoc'));
  assert.ok(headerInsert.sql.includes('ngung_thuoc_lan_sau'));
  assert.deepEqual(headerInsert.values, [
    '21',
    '55',
    '2026-12-18',
    'Tăng liều gấp 4 theo EAACI',
    true,
    'Bilastine 20mg',
  ]);
  const itemInsert = calls.find((c) => c.sql.includes('INSERT INTO public.chitietdonthuoc'));
  assert.ok(itemInsert.sql.includes('ma_ke_hoach_dieu_tri'));
  assert.equal(itemInsert.values[5], 'BUOC_2_SGAH1_TANG_LIEU');
});

test('POST & GET /api/v1/medical-records/:id/attachments persist valid X-File-Blur-Score to diem_do_mo and reject invalid blur scores with 400', async (t) => {
  const { createMediaRouter } = require('../src/modules/media/media.routes');
  const calls = [];
  const storage = {
    newId: () => 'mayday/blur-test-id',
    async upload() {
      return { locator: 'cloudinary://synthetic/image/authenticated/mayday/blur-test-id.png', format: 'png', bytes: PNG.length };
    },
    async destroy() {},
  };
  const runQuery = async (sql, values = []) => {
    calls.push({ sql, values });
    if (sql.includes('FROM public.hosobenhan h')) {
      return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '11' }] };
    }
    if (sql.startsWith('INSERT INTO public.tepdinhkem')) {
      return { rows: [{ id: '501' }] };
    }
    if (sql.startsWith('SELECT count')) {
      return { rows: [{ total: '1' }] };
    }
    if (sql.startsWith('SELECT t.ma_tep_dinh_kem')) {
      return {
        rows: [{
          id: '501',
          ten_tep_goc: 'lesion.png',
          dinh_dang_tep: 'png',
          loai_phuong_tien: 'image',
          dung_luong_byte: String(PNG.length),
          phan_loai_muc_dich: 'TON_THUONG',
          mo_ta_tep: null,
          diem_do_mo: '42.35',
          thoi_diem_tao: '2026-12-18T00:00:00Z',
        }],
      };
    }
    return { rows: [] };
  };
  const client = { query: runQuery, release() {} };
  const pool = { query: runQuery, async connect() { return client; } };
  const app = express();
  app.use(
    '/api/v1/medical-records/:id/attachments',
    createMediaRouter({
      pool,
      mediaStorage: storage,
      authenticate: (req, _res, next) => { req.auth = { account_id: '20', person_id: '7', staff_id: '7', role_name: 'bac_si' }; next(); },
      authorize: () => (_req, _res, next) => next(),
    }),
  );
  app.use(errorHandler);
  const base = await serve(t, app);

  // Invalid blur scores -> 400 (2003) before storage upload
  for (const badScore of ['-5', 'abc', '10000']) {
    const badRes = await fetch(`${base}/api/v1/medical-records/21/attachments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'image/png',
        'X-File-Blur-Score': badScore,
      },
      body: PNG,
    });
    assert.equal(badRes.status, 400);
    assert.equal((await badRes.json()).code, pc('2003'));
  }

  // Valid X-File-Blur-Score -> persisted to diem_do_mo
  calls.length = 0;
  const okRes = await fetch(`${base}/api/v1/medical-records/21/attachments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'image/png',
      'X-File-Category': 'TON_THUONG',
      'X-File-Blur-Score': '42.35',
    },
    body: PNG,
  });
  assert.equal(okRes.status, 201);
  const okBody = await okRes.json();
  assert.equal(okBody.data.blur_score, '42.35');
  const insertCall = calls.find((c) => c.sql.startsWith('INSERT INTO public.tepdinhkem'));
  assert.ok(insertCall.sql.includes('diem_do_mo'));
  assert.ok(insertCall.values.includes('42.35'));

  const listRes = await fetch(`${base}/api/v1/medical-records/21/attachments`);
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.ok(calls.some((c) => c.sql.startsWith('SELECT t.ma_tep_dinh_kem') && c.sql.includes('t.diem_do_mo')));
  assert.equal(listJson.data.items[0].diem_do_mo, '42.35');
});
