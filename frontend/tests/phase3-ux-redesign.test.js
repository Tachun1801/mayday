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
  temporary = await mkdtemp(join(tmpdir(), 'mayday-phase3-ux-'))
  const modulePath = join(temporary, 'fixture.mjs')
  await writeFile(modulePath, chunk.code)
  ui = await import(pathToFileURL(modulePath).href)
})

after(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
})

function render(component, props, session = {
  token: 'synthetic',
  user: { account_id: '20', staff_id: '7', role_name: 'bac_si', full_name: 'BS. Minh', allowed_actions: ['records.read', 'records.write', 'patients.write', 'labs.read', 'catalogs.read'] },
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

const SAMPLE_MAN_SNAPSHOT = {
  patient: {
    ma_benh_nhan: '11',
    ho_ten: 'Nguyễn Thị Hoa',
    ngay_sinh: '1994-05-12',
    gioi_tinh: 'Nu',
    so_dien_thoai: '0988800004',
  },
  record: {
    ma_ho_so: '21',
    ma_benh_nhan: '11',
    loai_benh_an: 'MAN',
    trang_thai: 'in_progress',
    assigned_to_current_doctor: true,
    thoi_gian_khoi_phat_tuan: '12.00',
    chi_tiet: {
      bieu_hien_qua_trinh_benh: 'Chi san phu',
      chan_doan_chinh: 'CSU',
    },
  },
  visits: [
    {
      ma_phien_kham: '55',
      ma_bac_si: '7',
      loai_benh_an: 'MAN',
      lan_kham_thu: 1,
      ngay_kham: '2026-12-18',
      chi_tiet: { hien_tai_co_san_phu: true },
    },
  ],
  history: {},
  chronic: {},
  forms: { items: [], classifications: [] },
  labs: [],
}

test('Task 3: emr-state exports hasEmrUnsavedChanges, computeEmrProgress, and getAdjacentEmrStep handling skipped branches & empty TUY_CHINH', async () => {
  const stateMod = await import('../src/features/emr/emr-state.js')
  assert.equal(typeof stateMod.hasEmrUnsavedChanges, 'function')
  assert.equal(typeof stateMod.computeEmrProgress, 'function')
  assert.equal(typeof stateMod.getAdjacentEmrStep, 'function')

  const draft = stateMod.hydrateEmrDraft(SAMPLE_MAN_SNAPSHOT, '55')
  assert.equal(stateMod.hasEmrUnsavedChanges(draft, { canPatientsWrite: true, canEditVisit: true }), false)

  const edited = {
    ...draft,
    record: {
      ...draft.record,
      detail: { ...draft.record.detail, chan_doan_chinh: 'CIndU' },
    },
  }
  assert.equal(stateMod.hasEmrUnsavedChanges(edited, { canPatientsWrite: true, canEditVisit: true }), true)

  const reverted = stateMod.revertField(edited, 'record.detail.chan_doan_chinh')
  assert.equal(stateMod.hasEmrUnsavedChanges(reverted, { canPatientsWrite: true, canEditVisit: true }), false)

  // Skips 2.3 when 'Chi san phu' and excludes skipped step from clinical.total
  const progSanPhu = stateMod.computeEmrProgress(draft)
  assert.equal(progSanPhu.clinical.steps['2.3']?.skipped, true)
  assert.equal(progSanPhu.clinical.steps['2.2']?.skipped, false)
  assert.ok(progSanPhu.admin.total > 0)
  assert.ok(progSanPhu.clinical.total > 0)
  assert.equal(Number.isNaN(progSanPhu.clinical.percent), false)

  // Skips 2.2 when 'Chi phu mach'
  const phuMachDraft = {
    ...draft,
    record: {
      ...draft.record,
      detail: { ...draft.record.detail, bieu_hien_qua_trinh_benh: 'Chi phu mach' },
    },
  }
  const progPhuMach = stateMod.computeEmrProgress(phuMachDraft)
  assert.equal(progPhuMach.clinical.steps['2.2']?.skipped, true)
  assert.equal(progPhuMach.clinical.steps['2.3']?.skipped, false)

  // Empty TUY_CHINH must return percent: 0 without NaN
  const customDraft = stateMod.hydrateEmrDraft({
    ...SAMPLE_MAN_SNAPSHOT,
    record: { ma_ho_so: '99', ma_benh_nhan: '11', loai_benh_an: 'TUY_CHINH', trang_thai: 'in_progress' },
  }, '55')
  const progCustom = stateMod.computeEmrProgress(customDraft, null)
  assert.deepEqual(progCustom.clinical, { filled: 0, total: 0, percent: 0, steps: {} })

  // Adjacent step jumps over skipped 2.3
  const adj22 = stateMod.getAdjacentEmrStep('MAN', '2.2', draft)
  assert.equal(adj22.prev?.key, '2.1')
  assert.equal(adj22.next?.key, '2.4')
  assert.equal(stateMod.getAdjacentEmrStep('MAN', '1', draft).prev, null)
  assert.equal(stateMod.getAdjacentEmrStep('MAN', '9', draft).next, null)
  assert.equal(stateMod.getAdjacentEmrStep('CAP', '1', customDraft).next?.key, '2')
  assert.equal(stateMod.getAdjacentEmrStep('CAP', '6', customDraft).next, null)
})

test('Task 3: EmrCard & VisualRadioCards render collapsible numbered card and visual SVG selection cards', () => {
  assert.equal(typeof ui.EmrCard, 'function')
  assert.equal(typeof ui.VisualRadioCards, 'function')

  const cardHtml = render('EmrCard', {
    number: '2.1',
    title: 'Diễn biến bệnh',
    filledCount: 1,
    totalCount: 2,
    children: ui.createElement('p', null, 'Nội dung test'),
  })
  assert.match(cardHtml, /class="emr-card/)
  assert.match(cardHtml, /class="emr-card__no"[^>]*>2\.1</)
  assert.match(cardHtml, /aria-expanded="true"/)
  assert.match(cardHtml, /1\/2/)
  assert.match(cardHtml, /class="emr-card__body"/)

  const rcardsHtml = render('VisualRadioCards', {
    value: 'phai',
    ariaLabel: 'Chọn kiểu biểu hiện',
    options: [
      { value: 'trai', label: 'Chỉ sẩn phù', hint: 'Nổi mảng đỏ', svg: ui.createElement('svg', { viewBox: '0 0 10 10' }) },
      { value: 'phai', label: 'Sẩn phù + phù mạch', hint: 'Kèm sưng sâu', svg: ui.createElement('svg', { viewBox: '0 0 10 10' }) },
    ],
    onChange() {},
  })
  assert.match(rcardsHtml, /class="emr-rcards/)
  assert.match(rcardsHtml, /emr-rcard--active/)
  assert.match(rcardsHtml, /aria-pressed="true"/)
  assert.match(rcardsHtml, /Sẩn phù \+ phù mạch/)
})

test('Task 4: EmrPatientBanner (.emr-phead) preserves standalone mode without activeTab and renders .emr-tabs + compact EmrClassificationCard when integrated', async () => {
  const stateMod = await import('../src/features/emr/emr-state.js')
  const snapshotWithCls = {
    ...SAMPLE_MAN_SNAPSHOT,
    forms: {
      items: [],
      classifications: [
        {
          ma_phieu_phan_loai: '90',
          ket_qua_phan_loai: 'CSU',
          da_xac_nhan_bac_si: false,
          goi_y_he_thong: 'CSU',
        },
      ],
    },
  }
  const draft = stateMod.hydrateEmrDraft(snapshotWithCls, '55')

  // Standalone banner without activeTab must NOT render .emr-tabs (backward compat)
  const standaloneHtml = render('EmrPatientBanner', {
    draft,
    snapshot: snapshotWithCls,
    todayDate: '2026-12-18',
    onPrint() {},
    onToggleFocus() {},
    focusMode: false,
  })
  assert.doesNotMatch(standaloneHtml, /class="emr-tabs/)

  // Integrated banner with activeTab renders .emr-phead + .emr-tabs + visit switcher
  const integratedHtml = render('EmrPatientBanner', {
    draft,
    snapshot: snapshotWithCls,
    todayDate: '2026-12-18',
    focusMode: false,
    onToggleFocus() {},
    onPrint() {},
    activeTab: 'B',
    onSelectTab() {},
    tabsMeta: [
      { key: 'A', label: 'Hành chính', badge: '6/8' },
      { key: 'B', label: 'Bệnh án & Khám', badge: '35%' },
      { key: 'C', label: 'Đơn thuốc & CLS', badge: '0' },
      { key: 'D', label: 'Ảnh & Biểu mẫu', badge: '0' },
    ],
    visitsList: snapshotWithCls.visits,
    selectedVisitId: '55',
    onSelectVisit() {},
  })
  assert.match(integratedHtml, /class="emr-phead/)
  assert.match(integratedHtml, /class="emr-tabs/)
  assert.match(integratedHtml, /35%/)

  // Compact EmrClassificationCard renders .emr-cls-strip for pending + confirmed classifications
  const clsHtml = render('EmrClassificationCard', {
    recordId: '21',
    classifications: [{ ma_phieu: '89', ma_code_mau: 'CS_01', phien_ban_quy_tac: '1', ket_qua_goi_y: 'CSU', ket_qua_bac_si_chot: 'CSU', khop: true }],
    pendingClassifications: [{ form_id: '90', suggested_type: 'CSU' }],
    writable: true,
    compact: true,
    onConfirmed() {},
  })
  assert.match(clsHtml, /class="emr-cls-strip/)
  assert.match(clsHtml, /Chốt phân loại/)

  // Review Focus #3: read-only EMR Tab B actionbar keeps step prev/next + Chế độ chỉ đọc and hides write buttons
  const roActionHtml = render('EmrActionBar', {
    recordWritable: false,
    recordStatus: 'completed',
    activeTab: 'B',
    stepShowAll: false,
    recordType: 'MAN',
    activeStep: '2.2',
    draft,
    hasUnsavedChanges: false,
    saving: false,
    isDoctor: true,
    onStepChange() {},
    onSaveDraft() {},
    onStartExam() {},
    onOpenComplete() {},
  })
  assert.match(roActionHtml, /class="emr-actionbar/)
  assert.match(roActionHtml, /Chế độ chỉ đọc/)
  assert.match(roActionHtml, /Bước trước/)
  assert.match(roActionHtml, /Tiếp:/)
  assert.doesNotMatch(roActionHtml, /Lưu nháp/)
  assert.doesNotMatch(roActionHtml, /Hoàn tất bệnh án/)
})

test('Task 5: EmrManSteps & EmrCapSteps render .emr-stepbar, .emr-step-dot, VisualRadioCards (2.1), .emr-trow--off (2.2), and respect hideInlineStepNav', async () => {
  const stateMod = await import('../src/features/emr/emr-state.js')
  const snapshotWithWheal = {
    ...SAMPLE_MAN_SNAPSHOT,
    visits: [
      {
        ...SAMPLE_MAN_SNAPSHOT.visits[0],
        lesion_details: [
          {
            ma_phien_kham: '55',
            tinh_trang_dung_thuoc: 'KHONG_DUNG_THUOC',
            dang_ton_thuong: 'Hinh vong',
            kich_thuoc: '12',
            thoi_gian_ton_tai: '4',
            so_luong: 5,
            vi_tri: 'Tay',
          },
        ],
      },
    ],
  }
  const draft = stateMod.hydrateEmrDraft(snapshotWithWheal, '55')

  // Full MAN steps with inline step nav suppressed (as in EmrWorkstationPage)
  const manHiddenNavHtml = render('EmrManSteps', {
    draft,
    snapshot: snapshotWithWheal,
    canEditRecord: true,
    canEditVisit: true,
    activeStep: '2.2',
    showAllSteps: true,
    hideInlineStepNav: true,
    onChange() {},
  })
  assert.match(manHiddenNavHtml, /class="emr-stepbar/)
  assert.match(manHiddenNavHtml, /Đã nhập/)
  assert.match(manHiddenNavHtml, /emr-step-dot/)
  assert.match(manHiddenNavHtml, /class="emr-rcards/)
  assert.match(manHiddenNavHtml, /class="emr-trow--off"/)

  const manSingleHiddenNav = render('EmrManSteps', {
    draft,
    snapshot: snapshotWithWheal,
    canEditRecord: true,
    canEditVisit: true,
    activeStep: '2.2',
    showAllSteps: false,
    hideInlineStepNav: true,
    onChange() {},
  })
  assert.doesNotMatch(manSingleHiddenNav, /Bước trước/)
  assert.doesNotMatch(manSingleHiddenNav, /Bước tiếp/)

  // Standalone MAN keeps inline prev/next buttons
  const manStandaloneHtml = render('EmrManSteps', {
    draft,
    snapshot: snapshotWithWheal,
    canEditRecord: true,
    canEditVisit: true,
    onChange() {},
  })
  assert.match(manStandaloneHtml, /Bước trước/)

  // CAP checks
  const capDraft = stateMod.hydrateEmrDraft({
    patient: SAMPLE_MAN_SNAPSHOT.patient,
    record: { ma_ho_so: '31', ma_benh_nhan: '11', loai_benh_an: 'CAP', trang_thai: 'in_progress' },
    visits: [{ ma_phien_kham: '61', ma_bac_si: '7', loai_benh_an: 'CAP', lan_kham_thu: 1, ngay_kham: '2026-12-18' }],
  }, '61')
  const capHiddenNavHtml = render('EmrCapSteps', {
    draft: capDraft,
    canEditRecord: true,
    canEditVisit: true,
    activeStep: '1',
    showAllSteps: false,
    hideInlineStepNav: true,
    onChange() {},
  })
  assert.match(capHiddenNavHtml, /class="emr-stepbar/)
  assert.doesNotMatch(capHiddenNavHtml, /Bước trước/)
})

test('Task 6: SectionJumpBar tabbed mode falls back when default tab missing (Review Focus #4), DrugsPage keeps #cat-drugs open & #cat-wheal in DOM, and TemplatesPage collapses creation form', () => {
  // Tabbed SectionJumpBar renders Xem tất cả + active marker
  const barHtml = render('SectionJumpBar', {
    tabbed: true,
    defaultSectionId: 'adm-accounts',
    sections: [
      { id: 'adm-accounts', label: 'Tài khoản' },
      { id: 'adm-rbac', label: 'Phân quyền' },
    ],
  })
  assert.match(barHtml, /Xem tất cả/)
  assert.match(barHtml, /jump-pill--active[^>]*href="#adm-accounts"|href="#adm-accounts"[^>]*jump-pill--active/)

  // Review Focus #4: Admin missing accounts.read falls back to validSections[0] ('adm-rbac')
  const fallbackBarHtml = render('SectionJumpBar', {
    tabbed: true,
    defaultSectionId: 'adm-accounts',
    sections: [{ id: 'adm-rbac', label: 'Phân quyền' }],
  })
  assert.match(fallbackBarHtml, /jump-pill--active/)
  assert.match(fallbackBarHtml, /href="#adm-rbac"/)

  // Review Focus #5: DrugsPage shows #cat-drugs by default and keeps #cat-wheal in DOM
  const drugsHtml = render('DrugsPage', {}, {
    token: 'synthetic',
    user: { account_id: '1', staff_id: '1', full_name: 'Admin', allowed_actions: ['catalogs.read', 'catalogs.write'] },
  })
  assert.match(drugsHtml, /id="cat-drugs"(?![^>]*hidden)/)
  assert.match(drugsHtml, /id="cat-wheal"/)
  assert.match(drugsHtml, /Xem tất cả/)

  // Review Focus #5: TemplatesPage wraps create form in <details class="create-disclosure"> with legend inside
  const tplHtml = render('TemplatesPage', {}, {
    token: 'synthetic',
    user: { account_id: '1', staff_id: '1', full_name: 'BS', allowed_actions: ['catalogs.read', 'catalogs.write'] },
  })
  assert.match(tplHtml, /class="create-disclosure"/)
  assert.match(tplHtml, /<legend>Tạo biểu mẫu nháp mới<\/legend>/)
})

test('Code Review fixes: active EMR tab key contrast, <=980px drawer hover contrast, read-only hint, and ADMIN_PROGRESS_PATHS accuracy', async () => {
  const { readFileSync } = await import('node:fs')
  const emrCss = readFileSync(new URL('../src/styles/emr.css', import.meta.url), 'utf8')
  const layoutCss = readFileSync(new URL('../src/styles/layout.css', import.meta.url), 'utf8')

  // Important #1: no leftover white-on-white rgba(255, 255, 255, 0.24) override on .emr-tab-btn--active .emr-tab-key
  assert.doesNotMatch(emrCss, /\.emr-tab-btn--active(?::hover:not\(:disabled\))?\s+\.emr-tab-key\s*\{[^}]*rgba\(255,\s*255,\s*255/)

  // Important #2: mobile/tablet drawer <= 980px defines explicit dark-text hover overrides for quick-search-trigger and workspace-switch-link
  const mobileBlock = layoutCss.split('@media (max-width: 980px)')[1] || ''
  assert.match(mobileBlock, /\.workspace-topbar\s+\.quick-search-trigger:hover/)
  assert.match(mobileBlock, /\.workspace-topbar\s+\.workspace-switch-link:hover/)

  // Minor #3: read-only actionbar omits Ctrl+S lưu hint
  const stateMod = await import('../src/features/emr/emr-state.js')
  const draft = stateMod.hydrateEmrDraft(SAMPLE_MAN_SNAPSHOT, '55')
  const roHtml = render('EmrActionBar', {
    recordWritable: false,
    recordStatus: 'completed',
    activeTab: 'B',
    stepShowAll: false,
    recordType: 'MAN',
    activeStep: '1',
    draft,
    hasUnsavedChanges: false,
    saving: false,
  })
  assert.doesNotMatch(roHtml, /Ctrl\+S lưu/)
})

test('Urticaria diagnosis integrity: companion clearing, validation gates, clinical summary, EMR/Patient print sheets, and provocation/lab Step 9 links', async () => {
  const stateMod = await import('../src/features/emr/emr-state.js')

  // 1. Switching chan_doan_chinh to CIndU clears stale phan_nhom_csu; switching to CSU clears stale CIndU flags
  const csuDraft = stateMod.hydrateEmrDraft({
    ...SAMPLE_MAN_SNAPSHOT,
    record: {
      ...SAMPLE_MAN_SNAPSHOT.record,
      chi_tiet: {
        chan_doan_chinh: 'CSU',
        phan_nhom_csu: 'CSU Type IIb',
        bieu_hien_qua_trinh_benh: 'San phu + phu mach',
      },
    },
  }, '55')
  const switchedToCindu = {
    ...csuDraft,
    record: {
      ...csuDraft.record,
      detail: { ...csuDraft.record.detail, chan_doan_chinh: 'CIndU', chung_da_ve_noi: true },
    },
  }
  const cinduPatch = stateMod.buildWorkspacePatchPayload(switchedToCindu, csuDraft.baseline)
  assert.equal(cinduPatch.record.detail.phan_nhom_csu, null)

  const cinduWithFlagBaseline = stateMod.hydrateEmrDraft({
    ...SAMPLE_MAN_SNAPSHOT,
    record: {
      ...SAMPLE_MAN_SNAPSHOT.record,
      chi_tiet: {
        chan_doan_chinh: 'CIndU',
        chung_da_ve_noi: true,
        may_day_cam_ung_khac: true,
        may_day_cam_ung_khac_ghi_ro: 'Mày đay do nóng',
        bieu_hien_qua_trinh_benh: 'Chi san phu',
      },
    },
  }, '55')
  const switchedToCsu = {
    ...cinduWithFlagBaseline,
    record: {
      ...cinduWithFlagBaseline.record,
      detail: { ...cinduWithFlagBaseline.record.detail, chan_doan_chinh: 'CSU' },
    },
  }
  const csuPatch = stateMod.buildWorkspacePatchPayload(switchedToCsu, cinduWithFlagBaseline.baseline)
  assert.equal(csuPatch.record.detail.chung_da_ve_noi, null)
  assert.equal(csuPatch.record.detail.may_day_cam_ung_khac, null)
  assert.equal(csuPatch.record.detail.may_day_cam_ung_khac_ghi_ro, null)

  // 2. validateBeforeComplete catches CIndU without subtypes, Phu mach don thuan + Chi san phu contradiction, and simultaneous acute flags
  const missingCinduFlag = stateMod.validateBeforeComplete({
    ...csuDraft,
    record: {
      ...csuDraft.record,
      detail: { ...csuDraft.record.detail, chan_doan_chinh: 'CIndU', phan_nhom_csu: '' },
    },
  }, 'MAN')
  assert.ok(missingCinduFlag.hardErrors.some((msg) => /CIndU.*chưa chọn phân nhóm/i.test(msg)))

  const contradictionCheck = stateMod.validateBeforeComplete({
    ...csuDraft,
    record: {
      ...csuDraft.record,
      detail: { ...csuDraft.record.detail, chan_doan_chinh: 'Phu mach don thuan', bieu_hien_qua_trinh_benh: 'Chi san phu' },
    },
  }, 'MAN')
  assert.ok(contradictionCheck.hardErrors.some((msg) => /Mâu thuẫn chẩn đoán/i.test(msg)))

  const acuteDraft = stateMod.hydrateEmrDraft({
    patient: SAMPLE_MAN_SNAPSHOT.patient,
    record: {
      ma_ho_so: '31',
      ma_benh_nhan: '11',
      loai_benh_an: 'CAP',
      trang_thai: 'in_progress',
      chi_tiet: { cd_soc_phan_ve: true, cd_may_day_cap_thong_thuong: true, benh_phu: 'Viêm họng cấp' },
    },
    visits: [{ ma_phien_kham: '61', ma_bac_si: '7', loai_benh_an: 'CAP', lan_kham_thu: 1, ngay_kham: '2026-12-18', chi_tiet: {} }],
  }, '61')
  const acuteConflictCheck = stateMod.validateBeforeComplete(acuteDraft, 'CAP')
  assert.ok(acuteConflictCheck.hardErrors.some((msg) => /Chỉ chọn 1 mức độ chẩn đoán/i.test(msg)))

  // 3. generateClinicalSummary and EmrPrintSheet include CIndU subtypes, chan_doan_tai_kham, and benh_phu while omitting CSU subgroup for pure CIndU
  const cinduReady = {
    ...switchedToCindu,
    visit: {
      ...switchedToCindu.visit,
      detail: { ...switchedToCindu.visit.detail, chan_doan_tai_kham: 'CIndU da vẽ nổi đáp ứng tốt' },
    },
  }
  const cinduSummary = stateMod.generateClinicalSummary(cinduReady, 'MAN')
  assert.match(cinduSummary, /CIndU: Chứng da vẽ nổi có triệu chứng/)
  assert.match(cinduSummary, /CIndU da vẽ nổi đáp ứng tốt/)
  assert.doesNotMatch(cinduSummary, /Type IIb/)

  const cinduPrintHtml = render('EmrPrintSheet', { draft: cinduReady, snapshot: SAMPLE_MAN_SNAPSHOT, doctorName: 'BS. Minh' })
  assert.match(cinduPrintHtml, /Phân nhóm CIndU:.*Chứng da vẽ nổi có triệu chứng/)
  assert.match(cinduPrintHtml, /Chẩn đoán phiên khám \/ tái khám:.*CIndU da vẽ nổi đáp ứng tốt/)
  assert.doesNotMatch(cinduPrintHtml, /Phân nhóm cơ chế CSU/)

  const capPrintHtml = render('EmrPrintSheet', { draft: acuteDraft, snapshot: {}, doctorName: 'BS. Minh' })
  assert.match(capPrintHtml, /Bệnh kèm theo:.*Viêm họng cấp/)

  // 4. EmrManSteps Step 9 shows positive provocation banner + chan_doan_tai_kham input, and Step 6 CAP shows benh_phu
  const manWithProv = {
    ...csuDraft,
    provocation: {
      ...csuDraft.provocation,
      items: [{ loai_nghiem_phap: '2', ket_qua: 'Duong tinh', nguong_gia_tri_so: '3', don_vi_do: 'diem' }],
    },
  }
  const manStep9Html = render('EmrManSteps', {
    draft: manWithProv,
    snapshot: { ...SAMPLE_MAN_SNAPSHOT, provocation_catalog: [{ ma_nghiem_phap: '2', ten_nghiem_phap: 'Test da vẽ nổi (FricTest)' }] },
    canEditRecord: true,
    canEditVisit: true,
    activeStep: '9',
    onChange() {},
  })
  assert.match(manStep9Html, /Nghiệm pháp kích thích dương tính/)
  assert.match(manStep9Html, /Áp dụng vào phân nhóm CIndU/)
  assert.match(manStep9Html, /Chẩn đoán lâm sàng phiên khám này/)

  const capStep6Html = render('EmrCapSteps', {
    draft: acuteDraft,
    canEditRecord: true,
    canEditVisit: true,
    activeStep: '6',
    onChange() {},
  })
  assert.match(capStep6Html, /Bệnh kèm theo \(bệnh phụ\)/)

  // 5. PatientCarePrintSheet displays accented Vietnamese record type and recorded diagnosis
  const careSheetHtml = render('PatientCarePrintSheet', {
    record: {
      ma_ho_so: '21',
      ma_benh_nhan: '11',
      loai_benh_an: 'MAN',
      chi_tiet: { chan_doan_chinh: 'CIndU', may_day_do_lanh: true },
    },
    patientName: 'Nguyễn Thị Hoa',
  })
  assert.match(careSheetHtml, /Phân loại:.*Mề đay mạn tính/)
  assert.match(careSheetHtml, /Chẩn đoán ghi nhận:.*Mày đay mạn tính cảm ứng \(CIndU\).*Mày đay do lạnh/)
})

test('Step 2.2 toggleable quick trigger chips & multi-column form grid CSS alignment', async () => {
  const { readFileSync } = await import('node:fs')
  const labelsMod = await import('../src/shared/ui/clinical-labels.js')
  const stateMod = await import('../src/features/emr/emr-state.js')

  // 1. Comma-token helpers add, detect case-insensitively, and remove without trailing commas
  assert.equal(labelsMod.hasCommaToken('Gãi / chà xát, Lạnh,', 'gãi / chà xát'), true)
  assert.equal(labelsMod.hasCommaToken('Gãi / chà xát, NSAIDs', 'Nóng'), false)
  assert.equal(labelsMod.toggleCommaToken('NSAIDs', 'Lạnh'), 'NSAIDs, Lạnh')
  assert.equal(labelsMod.toggleCommaToken('Gãi / chà xát, NSAIDs, Lạnh', 'Lạnh'), 'Gãi / chà xát, NSAIDs')
  assert.equal(labelsMod.toggleCommaToken('Lạnh,', 'Lạnh'), '')

  // 2. Step 2.2 highlights active trigger chips with emr-chip--selected and aria-pressed="true"
  const draftWithTriggers = stateMod.hydrateEmrDraft({
    ...SAMPLE_MAN_SNAPSHOT,
    visits: [
      {
        ...SAMPLE_MAN_SNAPSHOT.visits[0],
        chi_tiet: {
          ...SAMPLE_MAN_SNAPSHOT.visits[0].chi_tiet,
          yeu_to_lam_nang_sa_phu: 'Gãi / chà xát, Áp lực / tỳ đè,',
        },
      },
    ],
  }, '55')
  const step22Html = render('EmrManSteps', {
    draft: draftWithTriggers,
    snapshot: SAMPLE_MAN_SNAPSHOT,
    canEditRecord: true,
    canEditVisit: true,
    activeStep: '2.2',
    onChange() {},
  })
  assert.match(step22Html, /aria-pressed="true"[^>]*class="emr-chip emr-chip--check emr-chip--selected"[^>]*>[\s\S]*?Gãi \/ chà xát →/)
  assert.match(step22Html, /aria-pressed="true"[^>]*class="emr-chip emr-chip--check emr-chip--selected"[^>]*>[\s\S]*?Áp lực \/ tỳ đè →/)
  assert.match(step22Html, /aria-pressed="false"[^>]*class="emr-chip emr-chip--check "[^>]*>[\s\S]*?Lạnh →/)

  // 3. CSS guards horizontal grid baseline alignment
  const baseCss = readFileSync(new URL('../src/styles/base.css', import.meta.url), 'utf8')
  const emrCss = readFileSync(new URL('../src/styles/emr.css', import.meta.url), 'utf8')
  assert.match(baseCss, /div:not\(\.emr-grid-2\):not\(\.emr-grid-3\):not\(\.emr-grid-4\)[^>]*>\s*label\s*\+\s*label/)
  assert.match(emrCss, /\.emr-card__body\s*>\s*fieldset[\s\S]*?display:\s*block/)
  assert.match(emrCss, /label\.emr-field\s*>\s*input[\s\S]*?margin-top:\s*0/)
  assert.match(emrCss, /\.emr-chip\s*\{[\s\S]*?min-height:\s*var\(--dm-control-h\)/)
})

test('CSS WCAG AA contrast, overlap guards, scoped selectors, dead/missing cleanup & print reset', async () => {
  const { readFileSync } = await import('node:fs')
  const readCss = (name) => readFileSync(new URL(`../src/styles/${name}`, import.meta.url), 'utf8')
  const tokensCss = readCss('tokens.css')
  const baseCss = readCss('base.css')
  const layoutCss = readCss('layout.css')
  const componentsCss = readCss('components.css')
  const emrCss = readCss('emr.css')
  const printCss = readCss('print.css')

  // Overlap & specificity fixes
  assert.match(emrCss, /\.emr-stepper\s*\{[\s\S]*?top:\s*calc\(56px\s*\+/)
  assert.match(layoutCss, /aside\.workspace-topbar nav \.nav-group-title\s*\{[\s\S]*?display:\s*none/)
  assert.doesNotMatch(layoutCss, /^\.nav-group-title\s*\{[^}]*display:\s*none/m)
  assert.match(layoutCss, /\.workspace-topbar \.mobile-menu-toggle\s*\{/)
  assert.match(layoutCss, /\.workspace-topbar a:focus-visible/)
  assert.match(layoutCss, /\.jump-section\s*\{[\s\S]*?scroll-margin-top:\s*11\.5rem/)

  // WCAG AA contrast fixes
  assert.match(componentsCss, /td a:hover,\s*td a:visited:hover,\s*td a:focus-visible\s*\{[\s\S]*?color:\s*#ffffff\s*!important/)
  assert.doesNotMatch(emrCss, /\.nav-count-badge--amber\s*\{[^}]*#d97706/i)
  assert.match(tokensCss, /--dm-placeholder:\s*#737373/i)
  assert.match(tokensCss, /--dm-ok-fg:\s*#08703c/i)

  // Missing & dead CSS classes cleanup
  assert.match(baseCss, /\.field-hint\s*\{/)
  assert.match(baseCss, /\.emr-fieldset-plain\s*\{/)
  assert.match(emrCss, /\.emr-actionbar__step-btn\s*\{/)
  for (const dead of ['dm-kbd', 'emr-step-pill--done', 'quick-action-title', 'status-banner', '\\.subh\\b']) {
    assert.doesNotMatch(componentsCss + emrCss, new RegExp(dead), `Dead selector ${dead} should be removed`)
  }
  for (const deadPrint of ['app-sidebar', 'mobile-topbar', 'sidebar-backdrop', 'app-shell', 'app-main']) {
    assert.doesNotMatch(printCss, new RegExp(deadPrint), `Dead print selector ${deadPrint} should be removed`)
  }

  // Every var(--name) used across stylesheets is defined
  const allCss = `${tokensCss}\n${baseCss}\n${layoutCss}\n${componentsCss}\n${emrCss}\n${printCss}`
  const defined = new Set([...allCss.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]))
  const used = [...allCss.matchAll(/var\((--[a-z0-9-]+)/gi)].map((m) => m[1])
  for (const token of used) {
    assert.equal(defined.has(token), true, `Undefined CSS variable ${token}`)
  }
})

test('S2-03 & S2-04: Toast sits top-right, stepper accounts for actionbar height, 1280px layout compacts columns & wraps tabs, and EmrActionBar is sibling of emr-stage__body', async () => {
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const emrCss = readFileSync(fileURLToPath(new URL('../src/styles/emr.css', import.meta.url)), 'utf8')
  const workstationSrc = readFileSync(fileURLToPath(new URL('../src/features/emr/EmrWorkstationPage.jsx', import.meta.url)), 'utf8')

  assert.match(emrCss, /\.dm-toast-viewport\s*\{[^}]*top:\s*4\.25rem[^}]*bottom:\s*auto/s)
  assert.doesNotMatch(emrCss, /\.dm-toast-viewport\s*\{[^}]*bottom:\s*4\.5rem/s)
  assert.match(emrCss, /\.emr-stepper\s*\{[^}]*max-height:\s*calc\(100vh\s*-\s*56px\s*-\s*5\.75rem\)/s)
  assert.match(emrCss, /\.emr-tabs\s*\{[^}]*flex-wrap:\s*wrap/s)
  assert.match(emrCss, /@media\s*\(max-width:\s*1360px\)\s*\{[\s\S]*?\.emr-shell\s*\{[^}]*240px[\s\S]*?\.emr-steps-layout\s*\{[^}]*192px/s)

  const bodyStart = workstationSrc.indexOf('<div className="emr-stage__body">')
  const actionBarIdx = workstationSrc.indexOf('<EmrActionBar', bodyStart)
  const betweenTabsAndActionBar = workstationSrc.slice(workstationSrc.indexOf("activeTab === 'D'"), actionBarIdx)
  const closingDivCount = (betweenTabsAndActionBar.match(/<\/div>/g) || []).length
  assert.ok(closingDivCount >= 3, 'Expected .emr-stage__body to close before <EmrActionBar />')
})






