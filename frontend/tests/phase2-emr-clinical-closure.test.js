import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

let ui
let temporary

before(async () => {
  const result = await build({
    configFile: false,
    plugins: [react()],
    logLevel: 'silent',
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/') },
    ssr: { noExternal: true },
    build: {
      ssr: fileURLToPath(new URL('./render-fixture.js', import.meta.url)),
      write: false,
      rollupOptions: { output: { codeSplitting: false } },
    },
  })
  const chunk = result.output.find((item) => item.type === 'chunk' && item.isEntry)
  temporary = await mkdtemp(join(tmpdir(), 'mayday-phase2-emr1-'))
  const modulePath = join(temporary, 'fixture.mjs')
  await writeFile(modulePath, chunk.code)
  ui = await import(pathToFileURL(modulePath).href)
})

after(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
})

function render(component, props, session = {
  token: 'synthetic',
  user: {
    account_id: '20',
    staff_id: '7',
    full_name: 'BS. Minh',
    allowed_actions: ['records.read', 'records.write', 'labs.read', 'catalogs.read'],
  },
}) {
  const h = ui.createElement
  const store = ui.createRecoveryStore({ accountId: '20' })
  return ui.renderToStaticMarkup(
    h(
      ui.MemoryRouter,
      null,
      h(
        ui.SessionContext.Provider,
        { value: { session, signOut() {} } },
        h(ui.RecoveryContext.Provider, { value: store }, h(ui[component], props)),
      ),
    ),
  )
}

test('EmrPatientBanner renders anaphylaxis red-flag screening warning and Cancellation Audit Banner when record is cancelled', async () => {
  const { hydrateEmrDraft } = await import('../src/features/emr/emr-state.js')
  const snapshot = {
    patient: { ma_benh_nhan: '11', ho_ten: 'Nguyễn Thị Hoa', ngay_sinh: '1993-04-12', gioi_tinh: 'Nu' },
    record: {
      ma_ho_so: '21',
      ma_benh_nhan: '11',
      loai_benh_an: 'MAN',
      trang_thai: 'cancelled',
      assigned_to_current_doctor: true,
      chi_tiet: { chan_doan_chinh: 'CSU' },
    },
    cancellation_info: {
      cancelled_at: '2026-12-18T01:30:00Z',
      cancelled_by_id: '9',
      cancelled_by_name: 'BS. Nguyễn Minh Hải',
      cancel_reason: 'Tạo nhầm hồ sơ bệnh nhân trùng',
    },
    red_flag_screenings: [
      {
        ma_luot_sang_loc: '401',
        co_kho_tho_kho_khe_nghen_hong: true,
        co_chong_mat_tuc_nguc_sap_ngat: false,
        co_sung_moi_luoi_co_hong: true,
        co_dau_bung_non_lien_tuc: false,
        co_nguy_co_phan_ve: true,
        ket_qua_dieu_huong: 'CAP_CUU_NGAY',
        da_nhan_nut_goi_cap_cuu: true,
        thoi_diem_hoan_tat: '2026-12-17T22:09:45Z',
      },
    ],
    visits: [],
  }
  const draft = hydrateEmrDraft(snapshot)
  const html = render('EmrPatientBanner', { draft, snapshot, todayDate: '2026-12-18' })

  assert.match(html, /CẢNH BÁO CỜ ĐỎ PHẢN VỆ/i)
  assert.match(html, /Khó thở \/ khò khè \/ nghẹn họng/)
  assert.match(html, /Sưng môi \/ lưỡi \/ cổ họng/)
  assert.match(html, /Đã nhấn nút gọi cấp cứu/)
  assert.match(html, /BS\. Nguyễn Minh Hải/)
  assert.match(html, /Tạo nhầm hồ sơ bệnh nhân trùng/)
})

test('EmrManSteps Step 2.3 renders read-only AAS daily diary & persisted diem_aas7 without editable diem_aas7 input, and Step 8 renders CIndU protocol + ProvocationTimerButton', async () => {
  assert.equal(typeof ui.ProvocationTimerButton, 'function')
  const { editorFields } = await import('../src/features/medical-records/editor-fields.js')
  assert.equal(Object.hasOwn(editorFields.phienkhamman, 'diem_aas7'), false)

  const { hydrateEmrDraft } = await import('../src/features/emr/emr-state.js')
  const snapshot = {
    record: {
      ma_ho_so: '21',
      ma_benh_nhan: '11',
      loai_benh_an: 'MAN',
      trang_thai: 'in_progress',
      assigned_to_current_doctor: true,
      chi_tiet: { bieu_hien_qua_trinh_benh: 'San phu + phu mach', chan_doan_chinh: 'CSU + CIndU' },
    },
    provocation_catalog: [
      {
        ma_nghiem_phap: '2',
        ten_nghiem_phap: 'Nghiệm pháp áp đá (Ice cube test)',
        phuong_phap_thuc_hien: 'Đặt viên đá bọc nilon lên mặt trước cẳng tay 5 phút, đọc kết quả sau 10 phút.',
        thoi_gian_chuan: '5.00',
        la_can_nguyen_khac: false,
      },
    ],
    visits: [
      {
        ma_phien_kham: '55',
        ma_bac_si: '7',
        loai_benh_an: 'MAN',
        lan_kham_thu: 1,
        ngay_kham: '2026-12-18',
        chi_tiet: { phu_moi: true, diem_aas7: 18 },
      },
    ],
    chronic: {
      aas_recent: [
        {
          ma_nhat_ky_aas: '1',
          ngay_theo_doi: '2026-12-17',
          co_dot_sung_phu: true,
          thoi_diem_xuat_hien: 'Buổi sáng',
          diem_aas_ngay: 9,
        },
        {
          ma_nhat_ky_aas: '2',
          ngay_theo_doi: '2026-12-16',
          co_dot_sung_phu: false,
          thoi_diem_xuat_hien: null,
          diem_aas_ngay: 0,
        },
      ],
      provocation_tests: [
        {
          ma_phien_nghiem_phap: '301',
          ma_phien_kham: '55',
          ngung_khang_histamine: true,
          thoi_gian_ngung_histamine: '5',
          ngung_corticoid: false,
          items: [
            { loai_nghiem_phap: '2', ket_qua: 'Duong tinh', nguong_gia_tri_so: '4', don_vi_do: 'phut' },
          ],
        },
      ],
    },
  }
  const draft = hydrateEmrDraft(snapshot)
  const html = render('EmrManSteps', {
    draft,
    snapshot,
    canEditRecord: true,
    canEditVisit: true,
    showAllSteps: true,
    onChange() {},
  })

  // Step 2.3: Read-only AAS daily rows + stored diem_aas7, zero editable diem_aas7 inputs
  assert.match(html, /2026-12-17/)
  assert.match(html, /9\s*\/\s*12/)
  assert.match(html, /18\s*\/\s*105/)
  assert.doesNotMatch(html, /name="diem_aas7"/)

  // Step 8: Protocol guidance + ProvocationTimerButton (05:00)
  assert.match(html, /Đặt viên đá bọc nilon lên mặt trước cẳng tay 5 phút/)
  assert.match(html, /05:00/)
  assert.match(html, /Bắt đầu bấm giờ/)
})

test('EmrManSteps Step 7 & EmrCapSteps Step 5 render cot_ket_qua pending/urgent lab order badges and buildWorkspacePatchPayload gates auto_fulfill_orders cleanly', async () => {
  const { hydrateEmrDraft, buildWorkspacePatchPayload } = await import('../src/features/emr/emr-state.js')

  const manSnapshot = {
    record: {
      ma_ho_so: '21',
      ma_benh_nhan: '11',
      loai_benh_an: 'MAN',
      trang_thai: 'in_progress',
      assigned_to_current_doctor: true,
      chi_tiet: { chan_doan_chinh: 'CSU' },
    },
    visits: [{ ma_phien_kham: '55', ma_bac_si: '7', loai_benh_an: 'MAN', lan_kham_thu: 1, ngay_kham: '2026-12-18' }],
    lab_catalog: [
      { code: 'ASST', name: 'ASST', result_columns: ['ketquacanlamsangman.test_huyet_thanh_tu_than', 'ketquacanlamsangman.asst_duong_kinh_mm'] },
      { code: 'CRP', name: 'CRP', result_columns: ['ketquacanlamsang.crp'] },
    ],
    lab_requests: [
      {
        lab_request_id: '12',
        status: 'CHO_KET_QUA',
        priority: 'KHAN',
        items: [{ id: '1', code: 'ASST', status: 'CHO_KET_QUA' }],
      },
      {
        lab_request_id: '13',
        status: 'MOT_PHAN',
        priority: 'THUONG',
        items: [{ id: '2', code: 'CRP', status: 'CHO_KET_QUA' }],
      },
    ],
  }

  const manDraft = hydrateEmrDraft(manSnapshot)
  assert.equal(manDraft.labResult.autoFulfillOrders, true)

  const manHtml = render('EmrManSteps', {
    draft: manDraft,
    snapshot: manSnapshot,
    canEditRecord: true,
    canEditVisit: true,
    showAllSteps: true,
    onChange() {},
  })
  assert.match(manHtml, /🚨 Chỉ định KHẨN/)
  assert.match(manHtml, /⏳ Đã chỉ định/)
  assert.match(manHtml, /Tự động hoàn tất các mục chỉ định CLS/)

  // buildWorkspacePatchPayload includes auto_fulfill_orders: true ONLY when autoFulfillOrders === true
  const editedAutoOn = {
    ...manDraft,
    labResult: {
      ...manDraft.labResult,
      autoFulfillOrders: true,
      result: { ...manDraft.labResult.result, crp: '3.2000' },
    },
  }
  const patchOn = buildWorkspacePatchPayload(editedAutoOn, manDraft.baseline, { canEditVisit: true })
  assert.equal(patchOn.lab_result.auto_fulfill_orders, true)

  const editedAutoOff = {
    ...editedAutoOn,
    labResult: { ...editedAutoOn.labResult, autoFulfillOrders: false },
  }
  const patchOff = buildWorkspacePatchPayload(editedAutoOff, manDraft.baseline, { canEditVisit: true })
  assert.equal(Object.hasOwn(patchOff.lab_result, 'auto_fulfill_orders'), false)

  // EmrCapSteps Step 5 also renders pending order badge
  const capSnapshot = {
    record: {
      ma_ho_so: '22',
      ma_benh_nhan: '11',
      loai_benh_an: 'CAP',
      trang_thai: 'in_progress',
      assigned_to_current_doctor: true,
      chi_tiet: { cd_may_day_cap_thong_thuong: true },
    },
    visits: [{ ma_phien_kham: '56', ma_bac_si: '7', loai_benh_an: 'CAP', lan_kham_thu: 1, ngay_kham: '2026-12-18' }],
    lab_catalog: [{ code: 'WBC', name: 'WBC', result_columns: ['ketquacanlamsang.wbc'] }],
    lab_requests: [
      {
        lab_request_id: '19',
        status: 'CHO_KET_QUA',
        priority: 'KHAN',
        items: [{ id: '9', code: 'WBC', status: 'CHO_KET_QUA' }],
      },
    ],
  }
  const capDraft = hydrateEmrDraft(capSnapshot)
  const capHtml = render('EmrCapSteps', {
    draft: capDraft,
    snapshot: capSnapshot,
    canEditRecord: true,
    canEditVisit: true,
    showAllSteps: true,
    onChange() {},
  })
  assert.match(capHtml, /🚨 Chỉ định KHẨN/)
})

test('EmrClassificationCard renders confirmed v_doi_chieu_phan_loai concordance (Khớp / Lệch) and confirm action button for pending_classifications', async () => {
  assert.equal(typeof ui.EmrClassificationCard, 'function')
  const html = render('EmrClassificationCard', {
    recordId: '21',
    recordType: 'MAN',
    writable: true,
    classifications: [
      {
        ma_phieu: '501',
        ma_code_mau: 'PL_MEDAY_V1',
        phien_ban_quy_tac: 'v1.0',
        ket_qua_goi_y: 'MAN',
        ket_qua_bac_si_chot: 'MAN',
        khop: true,
      },
      {
        ma_phieu: '502',
        ma_code_mau: 'PL_MEDAY_V1',
        phien_ban_quy_tac: 'v1.0',
        ket_qua_goi_y: 'CAP',
        ket_qua_bac_si_chot: 'MAN',
        khop: false,
      },
    ],
    pendingClassifications: [
      {
        form_id: '601',
        template_code: 'PL_MEDAY_V2',
        rule_version: 'v2.0',
        suggested_type: 'MAN',
      },
    ],
  })
  assert.match(html, /Khớp gợi ý/)
  assert.match(html, /Lệch gợi ý/)
  assert.match(html, /Chốt phân loại chính thức/)
})

test('EmrPrintSheet renders ALL active prescriptions and TUY_CHINH custom answers', async () => {
  const { hydrateEmrDraft } = await import('../src/features/emr/emr-state.js')
  const customSnapshot = {
    patient: { ma_benh_nhan: '11', ho_ten: 'Lê Văn C' },
    record: {
      ma_ho_so: '25',
      ma_benh_nhan: '11',
      loai_benh_an: 'TUY_CHINH',
      trang_thai: 'in_progress',
      assigned_to_current_doctor: true,
    },
    visits: [{ ma_phien_kham: '58', ma_bac_si: '7', loai_benh_an: 'TUY_CHINH', lan_kham_thu: 1, ngay_kham: '2026-12-18' }],
    prescriptions: [
      { ma_don_thuoc: '901', ngay_ke_don: '2026-12-18', trang_thai_don: 'DANG_DIEU_TRI', items: [{ ten_thuoc: 'Bilastine', lieu_dung: '20mg/ngày', thoi_gian_dung: '14 ngày' }] },
      { ma_don_thuoc: '902', ngay_ke_don: '2026-12-18', trang_thai_don: 'DANG_DIEU_TRI', items: [{ ten_thuoc: 'Cetirizine', lieu_dung: '10mg tối', thoi_gian_dung: '7 ngày' }] },
    ],
    forms: {
      initial_template: {
        ten_mau: 'Mẫu chuyên khoa',
        phan: [{ ma_phan: '1', tieu_de: 'Khám da', cau_hoi: [{ ma_code: 'TRIEU_CHUNG', noi_dung: 'Triệu chứng chính' }] }],
      },
      answers: [
        { type: 'BENH_AN', answers: { TRIEU_CHUNG: 'Sẩn phù tái diễn ban đêm' } },
      ],
    },
  }
  const customDraft = hydrateEmrDraft(customSnapshot)
  const html = render('EmrPrintSheet', { draft: customDraft, snapshot: customSnapshot, doctorName: 'BS. Minh' })
  assert.match(html, /#901/)
  assert.match(html, /Bilastine/)
  assert.match(html, /#902/)
  assert.match(html, /Cetirizine/)
  assert.match(html, /Sẩn phù tái diễn ban đêm/)
})

test('hydrateEmrDraft preserves assigned flag & visit room ID and EmrWorkstationPage enables doctor cancel panel', async () => {
  const { hydrateEmrDraft } = await import('../src/features/emr/emr-state.js')
  const { canCancelRecord } = await import('../src/features/medical-records/record-workflow.js')
  const { readFile } = await import('node:fs/promises')

  const draft = hydrateEmrDraft({
    record: { ma_ho_so: '25', loai_benh_an: 'CAP', trang_thai: 'in_progress', assigned_to_current_doctor: true },
    visits: [{ ma_phien_kham: '58', ma_bac_si: '7', ma_phong_kham: '12', loai_benh_an: 'CAP', lan_kham_thu: 1 }],
  })
  assert.equal(draft.record.assigned, true)
  assert.equal(draft.visit.ma_phong_kham, '12')
  assert.equal(canCancelRecord(
    { staff_id: '7', allowed_actions: ['records.write'] },
    { ma_ho_so: draft.record.id, trang_thai: draft.record.status, assigned_to_current_doctor: Boolean(draft.record.assigned) },
  ), true)

  const emrSource = await readFile(new URL('../src/features/emr/EmrWorkstationPage.jsx', import.meta.url), 'utf8')
  assert.match(emrSource, /assigned_to_current_doctor:\s*Boolean\(activeDraft\.record\.assigned\)/)
  assert.doesNotMatch(emrSource, /assigned_to_current_doctor:\s*activeDraft\.record\.assigned_to_current_doctor/)
})

test('S2-09: EmrPrintSheet renders AECT, CU-Q2oL, CLS labs, CIndU provocation table, chan_doan_chinh fallback, and EmrWorkstationPage uses dm-modal-card', async () => {
  const { hydrateEmrDraft } = await import('../src/features/emr/emr-state.js')
  const { readFile } = await import('node:fs/promises')
  const snap = {
    patient: { ma_benh_nhan: '11', ho_ten: 'Nguyễn Thị Hoa' },
    record: {
      ma_ho_so: '21',
      ma_benh_nhan: '11',
      loai_benh_an: 'MAN',
      trang_thai: 'in_progress',
      assigned_to_current_doctor: true,
      chan_doan_ban_dau_phong_kham: 'Theo dõi mày đay mạn',
      chi_tiet: { chan_doan_chinh: null },
    },
    visits: [{ ma_phien_kham: '55', ma_bac_si: '7', loai_benh_an: 'MAN', lan_kham_thu: 1, ngay_kham: '2026-12-20' }],
    provocation_catalog: [
      { ma_nghiem_phap: '1', ten_nghiem_phap: 'Da vẽ nổi' },
      { ma_nghiem_phap: '2', ten_nghiem_phap: 'Mày đay do lạnh' },
    ],
    chronic: {
      proms: [{ ma_phien_kham_man: '55', uct_diem: 12, aect_diem: 10, dlqi_diem: 6, cu_q2ol_diem: '25.50' }],
      provocation_tests: [{
        ma_phien_kham: '55',
        ngung_khang_histamine: true,
        thoi_gian_ngung_histamine: '5',
        items: [
          { loai_nghiem_phap: '1', ket_qua: 'Duong tinh', nguong_gia_tri_so: '10', don_vi_do: 'phut' },
          { loai_nghiem_phap: '2', ket_qua: 'Duong tinh', nguong_gia_tri_so: '-2', don_vi_do: 'do_c' },
        ],
      }],
    },
    labs: [{
      ma_ket_qua_can_lam_sang: '701',
      ma_phien_kham: '55',
      wbc: '7.5',
      ige_toan_phan: '180',
      chi_tiet: { test_huyet_thanh_tu_than: 'Duong tinh', asst_duong_kinh_mm: '4.5' },
    }],
  }
  const draft = hydrateEmrDraft(snap, '55')
  const html = render('EmrPrintSheet', { draft, snapshot: snap, doctorName: 'BS. Minh', preview: true })
  assert.match(html, /Theo dõi mày đay mạn/)
  assert.match(html, /AECT 10\/16/)
  assert.match(html, /CU-Q2oL 25\.50/)
  assert.match(html, /WBC:\s*7\.5/)
  assert.match(html, /IgE toàn phần:\s*180/)
  assert.match(html, /ASST:\s*Dương tính/)
  assert.match(html, /Da vẽ nổi/)
  assert.match(html, /10 phút/)
  assert.match(html, /-2 °C/)
  assert.doesNotMatch(html, /10 phut|-2 do_c/)

  const emrSource = await readFile(new URL('../src/features/emr/EmrWorkstationPage.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(emrSource, /className="dm-modal"/)
  assert.doesNotMatch(emrSource, /className="dm-modal__head"/)
})
