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
  temporary = await mkdtemp(join(tmpdir(), 'mayday-emr-shell-'))
  const modulePath = join(temporary, 'fixture.mjs')
  await writeFile(modulePath, chunk.code)
  ui = await import(pathToFileURL(modulePath).href)
})

after(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
})

function render(component, props, session = {
  token: 'synthetic',
  user: { account_id: '20', staff_id: '7', full_name: 'BS. Minh', allowed_actions: ['records.read', 'records.write', 'patients.write'] },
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

function makeFakeStorage() {
  const map = new Map()
  return {
    get length() { return map.size },
    key(index) { return [...map.keys()][index] ?? null },
    getItem(k) { return map.has(k) ? map.get(k) : null },
    setItem(k, v) { map.set(String(k), String(v)) },
    removeItem(k) { map.delete(String(k)) },
  }
}

const SAMPLE_SNAPSHOT = {
  patient: {
    ma_benh_nhan: '11',
    ho_ten: 'Nguyễn Thị Hoa',
    ngay_sinh: '1994-05-12',
    gioi_tinh: 'Nu',
    so_dien_thoai: '0988800004',
    ma_his: 'HIS-2026-11',
    nghe_nghiep: 'Can bo cong chuc',
    dan_toc: 'Kinh',
    bhyt_so_the: 'DN4010123456789',
    bhyt_gia_tri_den: '2025-01-01',
    dia_chi_tinh_tp: 'Hà Nội',
    dia_chi_xa_phuong: 'Phường Bách Khoa',
    dia_chi_so_nha_thon_pho: 'Số 1 Đại Cồ Việt',
    nguoi_nha_ho_ten_dia_chi: 'Trần Văn Nam',
    nguoi_nha_so_dien_thoai: '0911222333',
  },
  record: {
    ma_ho_so: '21',
    ma_benh_nhan: '11',
    loai_benh_an: 'MAN',
    trang_thai: 'in_progress',
    assigned_to_current_doctor: true,
    thoi_gian_khoi_phat_tuan: '8.00',
    tien_su_gia_dinh: 'Co',
    tien_su_gia_dinh_ghi_ro: 'Mẹ bị mề đay',
    da_dieu_tri_truoc_kham: true,
    chi_tiet: {
      chan_doan_chinh: 'CSU',
      phan_nhom_csu: 'CSU Type IIb',
      bieu_hien_qua_trinh_benh: 'San phu + phu mach',
    },
  },
  visits: [
    {
      ma_phien_kham: '54',
      ma_bac_si: '6',
      loai_benh_an: 'MAN',
      lan_kham_thu: 1,
      ngay_kham: '2026-11-20',
      sot: false,
      sot_nhiet_do_c: null,
      chi_tiet: { hien_tai_co_san_phu: true, phu_thanh_quan: false },
      latest_vitals: { ma_phien_kham: '54', mach: '70', huyet_ap_tam_thu: '110', huyet_ap_tam_truong: '70' },
      vitals_history: [],
      lesion_details: [],
    },
    {
      ma_phien_kham: '55',
      ma_bac_si: '7',
      loai_benh_an: 'MAN',
      lan_kham_thu: 2,
      ngay_kham: '2026-12-18',
      sot: true,
      sot_nhiet_do_c: '38.2',
      ngay_hen_tai_kham: '2027-01-15',
      tom_tat_buoi_kham: 'Mề đay mạn tính tự phát kháng H1 liều chuẩn.',
      dan_do: 'Uống thuốc đúng giờ.',
      chi_tiet: { hien_tai_co_san_phu: true, phu_thanh_quan: false },
      latest_vitals: {
        ma_phien_kham: '55',
        mach: '78',
        huyet_ap_tam_thu: '118',
        huyet_ap_tam_truong: '74',
        bat_thuong_co_quan_khac: true,
        bat_thuong_co_quan_khac_ghi_ro: 'Tuyến giáp hơi to',
      },
      vitals_history: [],
      lesion_details: [
        {
          ma_phien_kham: '55',
          tinh_trang_dung_thuoc: 'KHONG_DUNG_THUOC',
          dang_ton_thuong: 'Hinh ban do',
          kich_thuoc: '20',
          thoi_gian_ton_tai: '6',
          so_luong: 15,
          vi_tri: 'Thân mình',
        },
      ],
    },
  ],
  history: {
    personal_history: {
      tien_su_co_dia: true,
      tien_su_co_dia_ghi_ro: 'Viêm mũi dị ứng',
    },
    previous_episodes: null,
    allergy_context: {
      thuc_an_tung_bi: true,
      thuc_an_tien_su_ghi_ro: 'Hải sản',
    },
    infections: null,
  },
  chronic: {
    uas_assessments: [
      { ma_phien_kham_man: '55', du_du_lieu_7_ngay: true, hss7_san_phu_khong_dung_thuoc: 14, iss7_ngua_khong_dung_thuoc: 13, uas7_tong_khong_dung_thuoc: 27 },
    ],
    proms: [
      { ma_phien_kham_man: '55', uct_diem: 9, dlqi_diem: 12 },
    ],
    provocation_tests: [],
    aas_recent: [],
    lesion_episodes: [],
    latest_uas_cycle_summary: null,
  },
  forms: {
    items: [
      {
        form_id: '88',
        template_id: '10',
        type: 'BENH_AN',
        visit_id: '55',
        status: 'DANG_TRA_LOI',
        answers: { Q1: 'Ban đầu' },
      },
    ],
    classifications: [],
  },
  prescriptions: null,
  labs: [
    {
      ma_ket_qua_can_lam_sang: '701',
      ma_phien_kham: '55',
      wbc: '7.5000',
      chi_tiet: { test_huyet_thanh_tu_than: 'Duong tinh', asst_duong_kinh_mm: '6.5000', anti_tpo: '88.0000' },
    },
  ],
  lab_requests: null,
  attachments: null,
  timeline: [],
}

test('emr-state hydrates snapshot, normalizes paired false flags to null, enforces patients.write, supports provenance revert, and isolates sessionStorage drafts by accountId', async () => {
  const emr = await import('../src/features/emr/emr-state.js')
  // Default visit selection (without requestedVisitId) must choose latest visit ('55', lan_kham_thu=2)
  const draft = emr.hydrateEmrDraft(SAMPLE_SNAPSHOT)
  assert.equal(draft.visitId, '55')
  assert.equal(draft.vitals.mach, '78')
  assert.equal(Boolean(draft.lesionMatrix['KHONG_DUNG_THUOC::Hinh ban do']?.checked), true)
  assert.equal(draft.uasAssessment.hss7_san_phu_khong_dung_thuoc, '14')
  assert.equal(draft.proms.uct_diem, '9')
  assert.equal(draft.formAnswers.form_id, '88')
  assert.equal(draft.formAnswers.answers.Q1, 'Ban đầu')

  // Modify patient, turn parent flags false OR clear chips to null/'' while leaving stale detail strings
  const edited = {
    ...draft,
    patient: {
      ...draft.patient,
      person: { ...draft.patient.person, ho_ten: 'Nguyễn Thị Hoa (Cập nhật)' },
    },
    record: {
      ...draft.record,
      common: { ...draft.record.common, thoi_gian_khoi_phat_tuan: '10.00', tien_su_gia_dinh: '' },
    },
    visit: {
      ...draft.visit,
      common: { ...draft.visit.common, sot: null },
    },
    history: {
      ...draft.history,
      personal_history: { ...draft.history.personal_history, tien_su_co_dia: null },
      allergy_context: { ...draft.history.allergy_context, thuc_an_tung_bi: null },
    },
    vitals: { ...draft.vitals, bat_thuong_co_quan_khac: false },
    labResult: {
      ...draft.labResult,
      detail: { ...draft.labResult.detail, test_huyet_thanh_tu_than: '' },
    },
  }

  // Missing patients.write omits patient branch
  const payloadNoPat = emr.buildWorkspacePatchPayload(edited, draft.baseline, { canPatientsWrite: false })
  assert.equal(payloadNoPat.patient, undefined)

  // With patients.write, includes patient branch AND auto-nulls companion detail columns (even when cleared to null/'')
  const payloadFull = emr.buildWorkspacePatchPayload(edited, draft.baseline, { canPatientsWrite: true })
  assert.equal(payloadFull.patient.person.ho_ten, 'Nguyễn Thị Hoa (Cập nhật)')
  assert.equal(payloadFull.record.record.tien_su_gia_dinh_ghi_ro, null)
  assert.equal(payloadFull.visit.visit.sot_nhiet_do_c, null)
  assert.equal(payloadFull.history.personal_history.tien_su_co_dia_ghi_ro, null)
  assert.equal(payloadFull.history.allergy_context.thuc_an_tien_su_ghi_ro, null)
  assert.equal(payloadFull.vitals.bat_thuong_co_quan_khac_ghi_ro, null)
  assert.equal(payloadFull.lab_result.detail.asst_duong_kinh_mm, null)

  // Provenance diff & 1-click revert
  const prov = emr.computeProvenanceDiff(edited, draft.baseline, true)
  assert.ok(prov.editedFields.includes('record.common.thoi_gian_khoi_phat_tuan'))
  const reverted = emr.revertField(edited, 'record.common.thoi_gian_khoi_phat_tuan')
  assert.equal(reverted.record.common.thoi_gian_khoi_phat_tuan, '8.00')

  // Session draft isolation by accountId + logout cleanup
  const fakeStorage = makeFakeStorage()
  fakeStorage.setItem('unrelated_key', 'keep-me')
  emr.saveSessionDraft('acc1', '21', edited, fakeStorage)
  assert.equal(emr.loadSessionDraft('acc2', '21', fakeStorage), null)
  assert.equal(emr.loadSessionDraft('acc1', '21', fakeStorage).record.common.thoi_gian_khoi_phat_tuan, '10.00')
  emr.clearEmrSessionDrafts(fakeStorage)
  assert.equal(emr.loadSessionDraft('acc1', '21', fakeStorage), null)
  assert.equal(fakeStorage.getItem('unrelated_key'), 'keep-me')

  // Pre-completion validation & clinical summary generator
  const invalidDraft = { ...draft, record: { ...draft.record, detail: { ...draft.record.detail, chan_doan_chinh: '' } } }
  const check = emr.validateBeforeComplete(invalidDraft, 'MAN')
  assert.ok(check.hardErrors.length >= 1)
  const summary = emr.generateClinicalSummary(draft, 'MAN')
  assert.match(summary, /CSU/)
  assert.match(summary, /UAS7/)
})

test('EmrPatientBanner, EmrAdminTab, and EmrPrintSheet render cleanly with expired BHYT warning, HSS7/ISS7/UAS7/UCT/DLQI pills, and null RBAC sub-branches', async () => {
  const emr = await import('../src/features/emr/emr-state.js')
  const draft = emr.hydrateEmrDraft(SAMPLE_SNAPSHOT, '55')

  const bannerHtml = render('EmrPatientBanner', {
    draft,
    snapshot: SAMPLE_SNAPSHOT,
    todayDate: '2026-12-18',
    onPrint() {},
    onToggleFocus() {},
    focusMode: false,
  })
  assert.match(bannerHtml, /Nguyễn Thị Hoa/)
  assert.match(bannerHtml, /BHYT hết hạn/)
  assert.match(bannerHtml, /HSS7/)
  assert.match(bannerHtml, /ISS7/)
  assert.match(bannerHtml, /UAS7.*27\/42/)
  assert.match(bannerHtml, /UCT.*9\/16/)
  assert.match(bannerHtml, /DLQI.*12\/30/)

  const adminHtml = render('EmrAdminTab', {
    draft,
    canEditPatient: true,
    canEditRecord: true,
    onChange() {},
  })
  assert.match(adminHtml, /DN4010123456789/)
  assert.doesNotMatch(adminHtml, /noi_lam_viec/)

  const printHtml = render('EmrPrintSheet', {
    draft,
    snapshot: SAMPLE_SNAPSHOT,
    doctorName: 'BS. Minh',
  })
  assert.match(printHtml, /PHIẾU TÓM TẮT BỆNH ÁN/)
  assert.match(printHtml, /Nguyễn Thị Hoa/)
  assert.match(printHtml, /Mề đay mạn tính tự phát/)
})

test('Task 7: EmrWorkstationPage isolates loadWorkspace from JWT rotation, serializes reloads, and awaits refresh on status transitions', async () => {
  const { readFile } = await import('node:fs/promises')
  const source = await readFile(
    new URL('../src/features/emr/EmrWorkstationPage.jsx', import.meta.url),
    'utf8',
  )
  // 1) loadWorkspace reads token from tokenRef and does not depend on sessionToken
  assert.match(source, /tokenRef\.current/)
  const loadBlock = source.slice(source.indexOf('const loadWorkspace = useCallback('), source.indexOf('useEffect(() => {\n    if (!activeRecordId'))
  assert.doesNotMatch(loadBlock, /\[sessionToken/)
  // 2) Shared abort controller + sequence counter guard stale/cross-record workspace loads
  assert.match(source, /workspaceControllerRef/)
  assert.match(source, /workspaceSeqRef/)
  assert.match(loadBlock, /activeRecordIdRef\.current\s*&&\s*activeRecordIdRef\.current\s*!==\s*targetId/)
  assert.ok(
    loadBlock.indexOf('activeRecordIdRef.current !== targetId') < loadBlock.indexOf('workspaceControllerRef.current?.abort()'),
    'stale targetId must bail before aborting active workspace fetch',
  )
  assert.match(source, /String\(reloadRequest\.recordId\)\s*!==\s*String\(activeRecordId/)
  // 3) handleSaveDraft returns false when already saving and supports reloadAfterSave
  assert.match(source, /reloadAfterSave\s*=\s*true/)
  assert.match(source, /if\s*\(saving\)\s*return\s+false/)
  // 4) handleTransitionStatus guards saving, skips intermediate reload, and awaits final loadWorkspace
  const transBlock = source.slice(source.indexOf('async function handleTransitionStatus'), source.indexOf('async function handleCreateFollowUpVisit'))
  assert.match(transBlock, /if\s*\(!activeRecordId\s*\|\|\s*!recordWritable\s*\|\|\s*saving\)\s*return/)
  assert.match(transBlock, /reloadAfterSave:\s*false/)
  assert.match(transBlock, /await\s+loadWorkspace\(/)
})

test('S2-11/12/13 & S3-#8/9/11: mergeRestoredSessionDraft preserves server status, CAP interval object hydrates, UAS7/PROMs clear emits null, and EmrPrintSheet reads forms.items', async () => {
  const emrState = await import('../src/features/emr/emr-state.js')
  assert.equal(typeof emrState.mergeRestoredSessionDraft, 'function')
  assert.equal(typeof emrState.commitDraftBaseline, 'function')

  // S2-12: CAP interval pg object hydrates to ISO duration instead of ''
  const capSnap = {
    record: {
      ma_ho_so: '31', loai_benh_an: 'CAP', trang_thai: 'in_progress', assigned_to_current_doctor: true,
      chi_tiet: { thoi_gian_tiep_xuc_den_khoi_phat: { hours: 6 } },
    },
    visits: [{ ma_phien_kham: '55', ma_bac_si: '7', lan_kham_thu: 1, ngay_kham: '2026-12-20', detail: {} }],
  }
  const capDraft = emrState.hydrateEmrDraft(capSnap)
  assert.equal(capDraft.record.detail.thoi_gian_tiep_xuc_den_khoi_phat, 'P0Y0M0DT6H0M0S')

  // Review Focus #3 (S3-#8): mergeRestoredSessionDraft preserves server record.status/assigned/visit.doctor_id
  const closedSnap = {
    record: { ma_ho_so: '31', loai_benh_an: 'MAN', trang_thai: 'completed', assigned_to_current_doctor: false, detail: {} },
    visits: [{ ma_phien_kham: '55', ma_bac_si: '9', lan_kham_thu: 1, ngay_kham: '2026-12-20', common: {}, detail: {} }],
    uas_assessments: [{ ma_phien_kham_man: '55', hss7_san_phu_khong_dung_thuoc: 10, iss7_ngua_khong_dung_thuoc: 12 }],
    proms: [{ ma_phien_kham_man: '55', uct_diem: 8 }],
  }
  const freshClosed = emrState.hydrateEmrDraft(closedSnap)
  const staleDraft = {
    ...freshClosed,
    record: { ...freshClosed.record, status: 'in_progress', assigned: true },
    visit: { ...freshClosed.visit, doctor_id: '7', common: { ...freshClosed.visit.common, dan_do: 'Edited locally' } },
  }
  const merged = emrState.mergeRestoredSessionDraft(freshClosed, staleDraft)
  assert.equal(merged.record.status, 'completed')
  assert.equal(merged.record.assigned, false)
  assert.equal(merged.visit.doctor_id, '9')
  assert.equal(merged.visit.common.dan_do, 'Edited locally')

  // S3-#9: clearing previously persisted UAS7/PROMs emits null in PATCH payload
  const openManDraft = emrState.hydrateEmrDraft({
    ...closedSnap,
    record: { ...closedSnap.record, trang_thai: 'in_progress', assigned_to_current_doctor: true },
  })
  openManDraft.uasAssessment = {
    ...openManDraft.uasAssessment,
    hss7_san_phu_khong_dung_thuoc: '',
    iss7_ngua_khong_dung_thuoc: '',
    ghi_chu: '',
  }
  openManDraft.proms = { ...openManDraft.proms, uct_diem: '', aect_diem: '', dlqi_diem: '', cu_q2ol_diem: '' }
  const patch = emrState.buildWorkspacePatchPayload(openManDraft, openManDraft.baseline, { canEditVisit: true })
  assert.equal(patch.uas_assessment, null)
  assert.equal(patch.proms, null)
  assert.equal(emrState.hasEmrUnsavedChanges(openManDraft, { canEditVisit: true }), true)

  // S3-#11: EmrPrintSheet reads snapshot.forms.items
  const printHtml = render('EmrPrintSheet', {
    draft: emrState.hydrateEmrDraft({
      record: { ma_ho_so: '41', loai_benh_an: 'TUY_CHINH', trang_thai: 'in_progress', assigned_to_current_doctor: true },
      visits: [{ ma_phien_kham: '77', ma_bac_si: '7', lan_kham_thu: 1, ngay_kham: '2026-12-20' }],
    }),
    snapshot: {
      forms: {
        items: [{ type: 'BENH_AN', answers: { Q_CUSTOM_1: 'Giá trị từ forms.items' } }],
      },
    },
  })
  assert.match(printHtml, /Giá trị từ forms\.items/)
})
