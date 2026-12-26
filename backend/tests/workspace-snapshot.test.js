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
  const txLog = [];
  let released = 0;
  const client = {
    async query(sql, values = []) {
      txLog.push({ sql, values });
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
      assert.fail('Workspace snapshot must run all queries on the single READ ONLY transaction client');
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
  return { app, txLog, getReleased: () => released };
}

test('GET /api/v1/medical-records/:id/workspace returns full READ ONLY snapshot with uploader roles, zero storage locators, and longitudinal deltas', async (t) => {
  const { app, txLog, getReleased } = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', permissions: ['manage_medical_records'] },
    clientQuery: async (sql) => {
      if (sql === 'BEGIN TRANSACTION READ ONLY' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('FROM public.hosobenhan h WHERE h.ma_ho_so = $1')) {
        return {
          rows: [{
            ma_ho_so: '21',
            ma_benh_nhan: '11',
            loai_benh_an: 'MAN',
            trang_thai: 'in_progress',
            has_visit: true,
            assigned_to_current_doctor: true,
            thoi_gian_khoi_phat_tuan: '14.00',
            chan_doan_ban_dau_phong_kham: 'Mề đay mạn',
          }],
        };
      }
      if (sql.includes('FROM public.benhanmaydayman detail')) {
        return { rows: [{ ma_ho_so: '21', chan_doan_chinh: 'CSU', phan_nhom_csu: 'CSU Type IIb', bieu_hien_qua_trinh_benh: 'San phu + phu mach' }] };
      }
      if (sql.includes('FROM public.benhnhan p JOIN public.nguoi n')) {
        return {
          rows: [{
            ma_benh_nhan: '11',
            ho_ten: 'Nguyễn Thị Hoa',
            so_dien_thoai: '0912345678',
            ngay_sinh: '1992-03-18',
            gioi_tinh: 'Nu',
            ma_his: 'BN26-004812',
            bhyt_so_the: 'DN4010123456789',
            bhyt_gia_tri_den: '2027-12-31',
            nghe_nghiep: 'Can bo cong chuc',
            dan_toc: 'Kinh',
            nguoi_nha_ho_ten_dia_chi: 'Trần Văn Nam',
            nguoi_nha_so_dien_thoai: '0987654321',
          }],
        };
      }
      if (sql.includes('/* snapshot_visits */')) {
        return {
          rows: [
            { ma_phien_kham: '54', ma_ho_so: '21', ma_bac_si: '7', lan_kham_thu: 1, ngay_kham: '2026-11-01', loai_benh_an: 'MAN', doctor_name: 'BS. Bảo', room_name: 'P.105' },
            { ma_phien_kham: '55', ma_ho_so: '21', ma_bac_si: '7', lan_kham_thu: 2, ngay_kham: '2026-12-17', loai_benh_an: 'MAN', doctor_name: 'BS. Bảo', room_name: 'P.105' },
          ],
        };
      }
      if (sql.includes('FROM public.phienkhamman')) {
        return { rows: [{ ma_phien_kham: '55', hien_tai_co_san_phu: true, phu_thanh_quan: false }] };
      }
      if (sql.includes('FROM public.dauhieusinhton')) {
        return { rows: [{ ma_dau_hieu_sinh_ton: '91', ma_phien_kham: '55', mach: '82', huyet_ap_tam_thu: '118', huyet_ap_tam_truong: '74' }] };
      }
      if (sql.includes('FROM public.chitiettonthuongsanphu')) {
        return { rows: [{ ma_chi_tiet_ton_thuong: '301', ma_phien_kham: '55', dang_ton_thuong: 'Hinh ban do', tinh_trang_dung_thuoc: 'KHONG_DUNG_THUOC', kich_thuoc: '20', so_luong: 25 }] };
      }
      if (sql.includes('FROM public.danhgiamucdohoatdongbenh')) {
        return {
          rows: [
            { ma_danh_gia_hoat_dong: '1', ma_phien_kham_man: '54', uas7_tong_khong_dung_thuoc: 24, lan_kham_thu: 1, ngay_kham: '2026-11-01' },
            { ma_danh_gia_hoat_dong: '2', ma_phien_kham_man: '55', uas7_tong_khong_dung_thuoc: 14, lan_kham_thu: 2, ngay_kham: '2026-12-17' },
          ],
        };
      }
      if (sql.includes('FROM public.ketquaproms')) {
        return {
          rows: [
            { ma_ket_qua_proms: '1', ma_phien_kham_man: '54', uct_diem: 6, dlqi_diem: 15, lan_kham_thu: 1, ngay_kham: '2026-11-01' },
            { ma_ket_qua_proms: '2', ma_phien_kham_man: '55', uct_diem: 13, dlqi_diem: 4, lan_kham_thu: 2, ngay_kham: '2026-12-17' },
          ],
        };
      }
      if (sql.includes('FROM public.donthuoc d')) {
        return { rows: [{ ma_don_thuoc: '71', ma_phien_kham: '54', ngay_ke_don: '2026-11-01', trang_thai_don: 'DANG_DIEU_TRI' }] };
      }
      if (sql.includes('FROM public.chitietdonthuoc item')) {
        return { rows: [{ ma_chi_tiet_don_thuoc: '81', ma_don_thuoc: '71', ten_thuoc: 'Bilastine 20mg', lieu_dung: '2 viên/ngày', thoi_gian_dung: '4 tuần' }] };
      }
      if (sql.includes('/* snapshot_attachments */')) {
        return {
          rows: [
            { id: '901', ten_tep_goc: 'wheal.jpg', dinh_dang_tep: 'jpg', loai_phuong_tien: 'image', dung_luong_byte: '102400', phan_loai_muc_dich: 'TON_THUONG', mo_ta_tep: 'Cẳng tay', uploader_person_id: '11', is_uploader_staff: false, thoi_diem_tao: '2026-12-16T00:00:00Z' },
            { id: '902', ten_tep_goc: 'clinic.png', dinh_dang_tep: 'png', loai_phuong_tien: 'image', dung_luong_byte: '204800', phan_loai_muc_dich: 'TON_THUONG', mo_ta_tep: null, uploader_person_id: '7', is_uploader_staff: true, thoi_diem_tao: '2026-12-17T00:00:00Z' },
          ],
        };
      }
      return { rows: [] };
    },
  });

  const base = await serve(t, app);
  const res = await fetch(`${base}/api/v1/medical-records/21/workspace`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.code, '1000');

  assert.equal(txLog[0].sql, 'BEGIN TRANSACTION READ ONLY');
  assert.equal(txLog.at(-1).sql, 'ROLLBACK');
  assert.equal(getReleased(), 1);

  assert.equal(body.data.patient.bhyt_so_the, 'DN4010123456789');
  assert.equal(body.data.attachments[0].uploaded_by_role, 'patient');
  assert.equal(body.data.attachments[1].uploaded_by_role, 'staff');
  assert.equal(Object.hasOwn(body.data.attachments[0], 'duong_dan_luu_tru'), false);
  assert.equal(Object.hasOwn(body.data.attachments[0], 'locator'), false);

  assert.equal(body.data.timeline.length, 2);
  assert.equal(body.data.timeline[0].uas7_delta, null);
  assert.equal(body.data.timeline[1].uas7_delta, -10);
  assert.equal(body.data.timeline[1].uct_delta, 7);
});

test('GET /api/v1/medical-records/:id/workspace enforces sub-resource RBAC and embeds bound TUY_CHINH template structure even when NGUNG_DUNG', async (t) => {
  const customActions = {
    ...DEFAULT_ACTION_PERMISSIONS,
    'records.read': ['only_records'],
    'prescriptions.read': ['rx_perm'],
    'labs.read': ['lab_perm'],
    'uas.read': ['uas_perm'],
    'media.read': ['media_perm'],
    'catalogs.read': ['cat_perm'],
  };
  const { app } = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', permissions: ['only_records'] },
    actionPermissions: customActions,
    clientQuery: async (sql) => {
      if (sql.includes('FROM public.hosobenhan h WHERE h.ma_ho_so = $1')) {
        return {
          rows: [{
            ma_ho_so: '33',
            ma_benh_nhan: '11',
            loai_benh_an: 'TUY_CHINH',
            ma_mau_ban_dau: '501',
            trang_thai: 'in_progress',
            has_visit: true,
            assigned_to_current_doctor: true,
          }],
        };
      }
      if (sql.includes('FROM public.benhnhan p JOIN public.nguoi n')) {
        return { rows: [{ ma_benh_nhan: '11', ho_ten: 'Lê Quang Huy' }] };
      }
      if (sql.includes('FROM public.maubieu m WHERE m.ma_mau = $1')) {
        return {
          rows: [{
            ma_mau: '501',
            ma_code: 'BA_TUY_CHINH_V1',
            ten_mau: 'Mẫu bệnh án chuyên sâu',
            loai_mau: 'BENH_AN',
            phien_ban: 1,
            trang_thai: 'NGUNG_DUNG',
          }],
        };
      }
      if (sql.includes('FROM public.phanmau p WHERE p.ma_mau = $1')) {
        return { rows: [{ ma_phan: '601', tieu_de: 'Phần 1: Triệu chứng', mo_ta: null, thu_tu: 1 }] };
      }
      if (sql.includes('FROM public.cauhoi q WHERE q.ma_mau = $1')) {
        return { rows: [{ ma_cau_hoi: '701', ma_phan: '601', ma_code: 'Q_NGUA', noi_dung: 'Mức độ ngứa?', loai_cau_hoi: 'DON_CHON', bat_buoc: true, thu_tu: 1, don_vi: null, gia_tri_nho_nhat: null, gia_tri_lon_nhat: null, ma_cau_hoi_cha: null, dieu_kien_hien_thi: null }] };
      }
      if (sql.includes('FROM public.luachon o')) {
        return { rows: [{ ma_lua_chon: '801', ma_cau_hoi: '701', ma_code: 'NHE', noi_dung: 'Nhẹ', thu_tu: 1 }] };
      }
      return { rows: [] };
    },
  });

  const base = await serve(t, app);
  const res = await fetch(`${base}/api/v1/medical-records/33/workspace`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.prescriptions, null);
  assert.equal(body.data.labs, null);
  assert.equal(body.data.lab_requests, null);
  assert.equal(body.data.attachments, null);
  assert.ok(body.data.active_template_structure);
  assert.equal(body.data.active_template_structure.ma_mau, '501');
  assert.equal(body.data.active_template_structure.phan.length, 1);
  assert.equal(body.data.active_template_structure.phan[0].cau_hoi[0].lua_chon[0].ma_code, 'NHE');
});

test('GET /api/v1/medical-records/:id/workspace returns 404 when record is outside caller scope', async (t) => {
  const { app } = makeHarness({
    principal: { account_id: '20', person_id: '7', staff_id: '7', permissions: ['manage_medical_records'] },
    clientQuery: async () => ({ rows: [] }),
  });
  const base = await serve(t, app);
  const res = await fetch(`${base}/api/v1/medical-records/999/workspace`);
  assert.equal(res.status, 404);
  assert.equal((await res.json()).code, pc('4001'));
});

test('Bug #26: buildLongitudinalTimeline includes uas7_tong_dung_thuoc_khong_deu in uas7_primary and computes uas7_delta', () => {
  const { buildLongitudinalTimeline } = require('../src/modules/clinical/workspace-snapshot.service');
  const timeline = buildLongitudinalTimeline({
    visits: [
      { ma_phien_kham: '54', lan_kham_thu: 1, ngay_kham: '2026-11-01', ma_bac_si: '7' },
      { ma_phien_kham: '55', lan_kham_thu: 2, ngay_kham: '2026-12-01', ma_bac_si: '7' },
    ],
    uasAssessments: [
      {
        ma_phien_kham_man: '54',
        uas7_tong_khong_dung_thuoc: null,
        uas7_tong_dung_thuoc_deu: null,
        uas7_tong_dung_thuoc_khong_deu: 18,
      },
      {
        ma_phien_kham_man: '55',
        uas7_tong_khong_dung_thuoc: null,
        uas7_tong_dung_thuoc_deu: 12,
        uas7_tong_dung_thuoc_khong_deu: null,
      },
    ],
  });

  assert.equal(timeline.length, 2);
  assert.equal(timeline[0].uas7_primary, 18);
  assert.equal(timeline[0].uas7_dung_thuoc_khong_deu, 18);
  assert.equal(timeline[0].uas7_delta, null);
  assert.equal(timeline[1].uas7_primary, 12);
  assert.equal(timeline[1].uas7_dung_thuoc_khong_deu, null);
  assert.equal(timeline[1].uas7_delta, -6);
});
