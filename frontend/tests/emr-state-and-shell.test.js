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

test('EMR and A4 print use the first visit date without adding a time or an unrecorded visit', async () => {
  const { hydrateEmrDraft } = await import('../src/features/emr/emr-state.js')
  const dateOnly = {
    ...SAMPLE_SNAPSHOT,
    record: { ...SAMPLE_SNAPSHOT.record, thoi_diem_kham_lan_dau: null, ngay_kham_lan_dau: '2026-12-03' },
  }
  const draft = hydrateEmrDraft(dateOnly, '55')
  for (const name of ['EmrPatientBanner', 'EmrPrintSheet']) {
    assert.match(render(name, { draft, snapshot: dateOnly }), /Khám lần đầu: <span>03\/12\/2026<\/span>/)
  }
  const withoutVisit = { ...dateOnly, record: { ...dateOnly.record, ngay_kham_lan_dau: null }, visits: [] }
  const withoutVisitDraft = hydrateEmrDraft(withoutVisit)
  const print = render('EmrPrintSheet', { draft: withoutVisitDraft, snapshot: withoutVisit })
  assert.match(print, /Khám lần đầu: <span><\/span>/)
  assert.doesNotMatch(print, /Ngày khám:|\(Lần 1\)/)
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

test('S2-02: parseIsoInterval/buildIsoInterval round-trip ISO durations without W and computeLiveAcuteRatios trims/computes live ratios safely', async () => {
  const { parseIsoInterval, buildIsoInterval, formatLabRatio } = await import('../src/shared/ui/format-value.js')
  const { computeLiveAcuteRatios } = await import('../src/features/emr/emr-state.js')

  assert.equal(buildIsoInterval('2', 'hours'), 'PT2H')
  assert.equal(buildIsoInterval('30', 'minutes'), 'PT30M')
  assert.equal(buildIsoInterval('2', 'weeks'), 'P14D')
  assert.equal(buildIsoInterval('3', 'months'), 'P3M')
  assert.equal(buildIsoInterval('', 'hours'), '')
  assert.equal(buildIsoInterval('-1', 'hours'), '')
  assert.deepEqual(parseIsoInterval('P0Y0M0DT2H0M0S'), { amount: '2', unit: 'hours', complex: false, raw: 'P0Y0M0DT2H0M0S' })
  assert.deepEqual(parseIsoInterval('P14D'), { amount: '2', unit: 'weeks', complex: false, raw: 'P14D' })
  assert.deepEqual(parseIsoInterval('P7D', 'days'), { amount: '7', unit: 'days', complex: false, raw: 'P7D' })
  assert.deepEqual(parseIsoInterval({ days: 14 }, 'days'), { amount: '14', unit: 'days', complex: false, raw: 'P14D' })
  assert.equal(parseIsoInterval('P1DT2H').complex, true)

  assert.equal(formatLabRatio('3.000000'), '3')
  assert.equal(formatLabRatio('138.888889'), '138.89')
  assert.equal(formatLabRatio(null), null)
  assert.deepEqual(
    computeLiveAcuteRatios({ neu: '5.4', lym: '1.8', plt: '250' }, { nlr: null, plr: null }),
    { nlr: '3', plr: '138.89', isPreview: true },
  )
  assert.deepEqual(
    computeLiveAcuteRatios({ neu: '5.4', lym: '0', plt: '250' }, { nlr: null, plr: null }),
    { nlr: null, plr: null, isPreview: false },
  )
  assert.deepEqual(
    computeLiveAcuteRatios({ neu: '5.4', lym: '1.8', plt: '250' }, { nlr: '3.000000', plr: '138.888889' }),
    { nlr: '3', plr: '138.89', isPreview: false },
  )
})

test('S2-05: buildAcceptQueueVisitPayload sends selected room_id or null and EmrWorklistItem renders full-card trigger for pending queue', async () => {
  const { buildAcceptQueueVisitPayload } = await import('../src/features/emr/emr-state.js')
  assert.deepEqual(
    buildAcceptQueueVisitPayload({ examDate: '2026-12-27', roomId: '12', fallbackDate: '2026-12-26' }),
    { visit: { ngay_kham: '2026-12-27', ma_phong_kham: '12' } },
  )
  assert.deepEqual(
    buildAcceptQueueVisitPayload({ examDate: '', roomId: '', fallbackDate: '2026-12-26' }),
    { visit: { ngay_kham: '2026-12-26', ma_phong_kham: null } },
  )

  const pendingHtml = render('EmrWorklistItem', {
    item: {
      record_id: '99',
      patient_id: '15',
      full_name: 'BN Chờ Khám',
      loai_benh_an: 'MAN',
      status: 'pending',
      is_pending_queue: true,
    },
    isSelected: false,
    canAcceptQueue: true,
    acceptingId: '',
    onOpenAcceptModal() {},
  })
  assert.match(pendingHtml, /<button[^>]*class="[^"]*emr-patient-item__link[^"]*emr-patient-item__trigger[^"]*"/)
  assert.match(pendingHtml, /Nhận ca &amp; Mở Bàn khám/)
  assert.equal((pendingHtml.match(/<button/g) || []).length, 1, 'Pending card should have a single card-covering trigger button (no nested buttons)')
})

test('S2-06: getStandardProvocationMinutes falls back to EAACI reference durations and validateProvocationDraft enforces units, exclusivity, non-negative, and H1/Corticoid items', async () => {
  const { getStandardProvocationMinutes } = await import('../src/shared/ui/clinical-labels.js')
  const { validateProvocationDraft } = await import('../src/features/emr/emr-state.js')

  assert.deepEqual(
    getStandardProvocationMinutes({ ten_nghiem_phap: 'Mề đay da vẽ nổi', thoi_gian_chuan: 12 }),
    { minutes: 12, source: 'db' },
  )
  assert.deepEqual(
    getStandardProvocationMinutes({ ten_nghiem_phap: 'Mề đay da vẽ nổi', phuong_phap_thuc_hien: 'FricTest', thoi_gian_chuan: null }),
    { minutes: 10, source: 'eaaci_reference' },
  )
  assert.deepEqual(
    getStandardProvocationMinutes({ ten_nghiem_phap: 'Mề đay do lạnh', phuong_phap_thuc_hien: 'TempTest / cục đá', thoi_gian_chuan: null }),
    { minutes: 5, source: 'eaaci_reference' },
  )
  assert.deepEqual(
    getStandardProvocationMinutes({ ten_nghiem_phap: 'Mề đay do nước', thoi_gian_chuan: null }),
    { minutes: 20, source: 'eaaci_reference' },
  )

  const catalog = [
    { ma_nghiem_phap: '1', ten_nghiem_phap: 'Da vẽ nổi', la_can_nguyen_khac: false },
    { ma_nghiem_phap: '9', ten_nghiem_phap: 'Căn nguyên khác', la_can_nguyen_khac: true },
  ]
  assert.match(
    validateProvocationDraft({ ngung_khang_histamine: true, thoi_gian_ngung_histamine: '5', ngung_corticoid: null, items: [] }, catalog)[0],
    /ít nhất 1 dòng nghiệm pháp/i,
  )
  assert.match(
    validateProvocationDraft({ items: [{ loai_nghiem_phap: '1', nguong_gia_tri_so: '10', nguong_gia_tri_chu: '', don_vi_do: '' }] }, catalog)[0],
    /đơn vị đo/i,
  )
  assert.match(
    validateProvocationDraft({ items: [{ loai_nghiem_phap: '1', nguong_gia_tri_so: '10', nguong_gia_tri_chu: 'Mức 2', don_vi_do: 'diem' }] }, catalog)[0],
    /một trong hai/i,
  )
  assert.match(
    validateProvocationDraft({ items: [{ loai_nghiem_phap: '1', nguong_gia_tri_so: '-5', nguong_gia_tri_chu: '', don_vi_do: 'phut' }] }, catalog)[0],
    /không âm/i,
  )
  assert.deepEqual(
    validateProvocationDraft({ items: [{ loai_nghiem_phap: '1', nguong_gia_tri_so: '-2', nguong_gia_tri_chu: '', don_vi_do: 'do_c' }] }, catalog),
    [],
  )
  // PostgreSQL numeric(12,4) values returned on reload (e.g. "10.0000", "-2.5000", "0.0025") must pass
  assert.deepEqual(
    validateProvocationDraft({
      items: [
        { loai_nghiem_phap: '1', nguong_gia_tri_so: '10.0000', nguong_gia_tri_chu: '', don_vi_do: 'phut' },
        { loai_nghiem_phap: '1', nguong_gia_tri_so: '-2.5000', nguong_gia_tri_chu: '', don_vi_do: 'do_c' },
        { loai_nghiem_phap: '1', nguong_gia_tri_so: '0.0025', nguong_gia_tri_chu: '', don_vi_do: 'kg' },
      ],
    }, catalog),
    [],
  )
  assert.match(
    validateProvocationDraft({ items: [{ loai_nghiem_phap: '1', nguong_gia_tri_so: '1.12345', nguong_gia_tri_chu: '', don_vi_do: 'phut' }] }, catalog)[0],
    /4 chữ số thập phân/i,
  )
  assert.match(
    validateProvocationDraft({ items: [{ loai_nghiem_phap: '1', nguong_gia_tri_so: '123456789', nguong_gia_tri_chu: '', don_vi_do: 'phut' }] }, catalog)[0],
    /8 chữ số nguyên/i,
  )
  assert.match(
    validateProvocationDraft({
      ngung_khang_histamine: true,
      thoi_gian_ngung_histamine: '-3',
      items: [{ loai_nghiem_phap: '1', ket_qua: 'Am tinh' }],
    }, catalog)[0],
    /thời gian ngừng/i,
  )
})

test('S2-08: EmrAdminTab renders explicit disabled on all 19 controls and read-only A2 subtitle when locked', async () => {
  const { hydrateEmrDraft } = await import('../src/features/emr/emr-state.js')
  const draft = hydrateEmrDraft({
    patient: { ma_benh_nhan: '11', ho_ten: 'Nguyễn Thị Hoa' },
    record: { ma_ho_so: '21', ma_benh_nhan: '11', loai_benh_an: 'MAN', trang_thai: 'completed', assigned_to_current_doctor: true },
    visits: [{ ma_phien_kham: '55', ma_bac_si: '7', lan_kham_thu: 1, ngay_kham: '2026-12-20' }],
  })
  const lockedHtml = render('EmrAdminTab', {
    draft,
    canEditPatient: false,
    canEditRecord: false,
    onChange() {},
  })
  const controls = lockedHtml.match(/<(?:input|select|textarea)\b[^>]*>/g) || []
  assert.equal(controls.length, 19)
  for (const tag of controls) {
    assert.match(tag, /\bdisabled=""/, `Expected disabled attribute on control: ${tag}`)
  }
  assert.match(lockedHtml, /Chế độ chỉ xem thông tin hành chính/)
  assert.match(lockedHtml, /Chế độ chỉ xem đợt điều trị ngoại trú/)

  const editableHtml = render('EmrAdminTab', {
    draft,
    canEditPatient: true,
    canEditRecord: true,
    onChange() {},
  })
  const editableControls = editableHtml.match(/<(?:input|select|textarea)\b[^>]*>/g) || []
  assert.equal(editableControls.length, 19)
  for (const tag of editableControls) {
    assert.doesNotMatch(tag, /\bdisabled=""/, `Expected editable control not to be disabled: ${tag}`)
  }
})

test('Bug #8: clearing uasAssessment or proms alone still attaches visit_id in PATCH payload', async () => {
  const emr = await import('../src/features/emr/emr-state.js')
  const snap = {
    record: { ma_ho_so: '21', ma_benh_nhan: '11', loai_benh_an: 'MAN', trang_thai: 'in_progress', assigned_to_current_doctor: true },
    visits: [{ ma_phien_kham: '55', ma_bac_si: '7', loai_benh_an: 'MAN', lan_kham_thu: 1, ngay_kham: '2026-12-20' }],
    chronic: {
      uas_assessments: [{
        ma_phien_kham_man: '55',
        du_du_lieu_7_ngay: true,
        hss7_san_phu_khong_dung_thuoc: 12,
        iss7_ngua_khong_dung_thuoc: 10,
        ghi_chu: 'Cũ',
      }],
      proms: [{
        ma_phien_kham_man: '55',
        uct_diem: 8,
        aect_diem: 10,
        dlqi_diem: 7,
        cu_q2ol_diem: '22.00',
      }],
    },
  }

  // Clearing UAS7 alone must produce { visit_id: '55', uas_assessment: null }
  const clearUasDraft = emr.hydrateEmrDraft(snap, '55')
  clearUasDraft.uasAssessment = {
    ...clearUasDraft.uasAssessment,
    hss7_san_phu_khong_dung_thuoc: '',
    iss7_ngua_khong_dung_thuoc: '',
    ghi_chu: '',
  }
  const uasOnlyPatch = emr.buildWorkspacePatchPayload(clearUasDraft, clearUasDraft.baseline, { canEditVisit: true })
  assert.deepEqual(uasOnlyPatch, { visit_id: '55', uas_assessment: null })

  // Clearing PROMs alone must produce { visit_id: '55', proms: null }
  const clearPromsDraft = emr.hydrateEmrDraft(snap, '55')
  clearPromsDraft.proms = {
    ...clearPromsDraft.proms,
    uct_diem: '',
    aect_diem: '',
    dlqi_diem: '',
    cu_q2ol_diem: '',
  }
  const promsOnlyPatch = emr.buildWorkspacePatchPayload(clearPromsDraft, clearPromsDraft.baseline, { canEditVisit: true })
  assert.deepEqual(promsOnlyPatch, { visit_id: '55', proms: null })
})

test('Bug #9: hydrateEmrDraft filters TUY_CHINH forms strictly to BENH_AN matching visitId without cross-visit or PHAN_LOAI leakage', async () => {
  const emr = await import('../src/features/emr/emr-state.js')
  const baseCustom = {
    record: {
      ma_ho_so: '60',
      ma_benh_nhan: '11',
      loai_benh_an: 'TUY_CHINH',
      trang_thai: 'in_progress',
      assigned_to_current_doctor: true,
      ma_mau_ban_dau: '10',
    },
    visits: [
      { ma_phien_kham: '501', ma_bac_si: '7', loai_benh_an: 'TUY_CHINH', lan_kham_thu: 1, ngay_kham: '2026-12-10', ma_mau: '10' },
      { ma_phien_kham: '502', ma_bac_si: '7', loai_benh_an: 'TUY_CHINH', lan_kham_thu: 2, ngay_kham: '2026-12-20', ma_mau: '10' },
    ],
    active_template_structure: { ma_mau: '10', ten_mau: 'Mẫu chuyên sâu', phan: [] },
  }

  // Case 1: DA_NOP PHAN_LOAI form (even tied to Visit 2 or null) must NOT lock Visit 2 read-only
  const withPhanLoai = {
    ...baseCustom,
    forms: {
      items: [
        { form_id: '70', template_id: '3', type: 'PHAN_LOAI', visit_id: '502', status: 'DA_NOP', answers: { Q_PL: 'MAN' } },
      ],
    },
  }
  const v2FromPhanLoai = emr.hydrateEmrDraft(withPhanLoai, '502')
  assert.deepEqual(v2FromPhanLoai.formAnswers, {
    form_id: null,
    template_id: '10',
    status: 'DANG_TRA_LOI',
    answers: {},
  })

  // Case 2: Visit 1 has DANG_TRA_LOI BENH_AN form; Visit 2 must NOT inherit Visit 1's form_id or answers
  const withV1Draft = {
    ...baseCustom,
    forms: {
      items: [
        { form_id: '81', template_id: '10', type: 'BENH_AN', visit_id: '501', status: 'DANG_TRA_LOI', answers: { Q1: 'Từ lần 1' } },
      ],
    },
  }
  const v2FromV1Draft = emr.hydrateEmrDraft(withV1Draft, '502')
  assert.deepEqual(v2FromV1Draft.formAnswers, {
    form_id: null,
    template_id: '10',
    status: 'DANG_TRA_LOI',
    answers: {},
  })
  // Visit 1 itself still matches its own BENH_AN form
  const v1Draft = emr.hydrateEmrDraft(withV1Draft, '501')
  assert.equal(v1Draft.formAnswers.form_id, '81')
  assert.deepEqual(v1Draft.formAnswers.answers, { Q1: 'Từ lần 1' })

  // Case 3: Visit 1 has DA_NOP BENH_AN form; Visit 2 must stay writable (DANG_TRA_LOI, form_id: null, answers: {})
  const withV1Submitted = {
    ...baseCustom,
    forms: {
      items: [
        { form_id: '81', template_id: '10', type: 'BENH_AN', visit_id: '501', status: 'DA_NOP', answers: { Q1: 'Đã nộp lần 1' } },
      ],
    },
  }
  const v2FromV1Submitted = emr.hydrateEmrDraft(withV1Submitted, '502')
  assert.deepEqual(v2FromV1Submitted.formAnswers, {
    form_id: null,
    template_id: '10',
    status: 'DANG_TRA_LOI',
    answers: {},
  })

  // Case 4: mergeRestoredSessionDraft does not re-attach a wrong visit's form_id or bleed stale form_id answers
  const staleCachedFromV1Leak = {
    ...v2FromV1Draft,
    visitId: '502',
    formAnswers: { form_id: '81', template_id: '10', status: 'DANG_TRA_LOI', answers: { Q1: 'Rò từ lần 1' } },
  }
  const restored = emr.mergeRestoredSessionDraft(v2FromV1Draft, staleCachedFromV1Leak)
  assert.equal(restored.formAnswers.form_id, null)
  assert.deepEqual(restored.formAnswers.answers, {})
})
