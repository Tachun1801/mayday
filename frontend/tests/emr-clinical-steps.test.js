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
  temporary = await mkdtemp(join(tmpdir(), 'mayday-emr-steps-'))
  const modulePath = join(temporary, 'fixture.mjs')
  await writeFile(modulePath, chunk.code)
  ui = await import(pathToFileURL(modulePath).href)
})

after(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
})

function render(component, props, session = {
  token: 'synthetic',
  user: { account_id: '20', staff_id: '7', full_name: 'BS. Minh', allowed_actions: ['records.read', 'records.write', 'labs.read', 'catalogs.read'] },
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

test('EmrManSteps renders exact HSS7 – Sẩn phù & ISS7 – Ngứa labels, skips 2.3 when Chi san phu, shows laryngeal red-flag, 8 wheal SVGs, and ↑ Cao / ↓ Thấp lab flags', async () => {
  assert.equal(typeof ui.EmrManSteps, 'function')
  const { hydrateEmrDraft } = await import('../src/features/emr/emr-state.js')

  const baseSnapshot = {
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
        chi_tiet: { hien_tai_co_san_phu: true, phu_thanh_quan: true },
      },
    ],
    chronic: {
      uas_assessments: [
        {
          ma_phien_kham_man: '55',
          du_du_lieu_7_ngay: true,
          hss7_san_phu_khong_dung_thuoc: 15,
          iss7_ngua_khong_dung_thuoc: 14,
          uas7_tong_khong_dung_thuoc: 29,
        },
      ],
      latest_uas_cycle_summary: {
        cycle_id: '9',
        du_7_ngay_hop_le_trong_ho_so: true,
        theo_nhom_thuoc: {
          DUNG_THUOC_DEU: { tong_hss: 6, tong_iss: 5 },
        },
      },
    },
    labs: [
      {
        ma_ket_qua_can_lam_sang: '701',
        ma_phien_kham: '55',
        wbc: '13.5000',
        chi_tiet: { tsh: '0.1000', anti_tpo: '120.0000' },
      },
    ],
  }
  const draft = hydrateEmrDraft(baseSnapshot, '55')

  // Render all steps open for verification
  const html = render('EmrManSteps', {
    draft,
    snapshot: baseSnapshot,
    canEditRecord: true,
    canEditVisit: true,
    showAllSteps: true,
    onChange() {},
  })

  // Clinical accuracy ruling: HSS7 = Sẩn phù, ISS7 = Ngứa (never reversed!)
  assert.match(html, /class="emr-steps-layout"/)
  assert.match(html, /class="emr-stepper"/)
  assert.match(html, /class="emr-steps-content"/)
  assert.match(html, /HSS7 – Sẩn phù/)
  assert.match(html, /ISS7 – Ngứa/)
  assert.doesNotMatch(html, /ISS7 – Sẩn phù|HSS7 – Ngứa/)
  assert.match(html, /29\s*\/\s*42/)
  assert.match(html, /Nạp từ chu kỳ nhật ký BN \(#9\)/)

  // Step 2.3 marked skipped when bieu_hien_qua_trinh_benh === 'Chi san phu'
  assert.match(html, /emr-step-pill--skipped[^>]*>[\s\S]*?2\.3/)

  // Laryngeal angioedema emergency warning
  assert.match(html, /CẢNH BÁO ĐỎ.*phù thanh quản/i)

  // 8 wheal SVG morphologies + Copy A -> B
  assert.match(html, /Hình vòng/)
  assert.match(html, /Hình bản đồ/)
  assert.match(html, /Hình halo/)
  assert.match(html, /Sao chép A → B/)

  // Lab out-of-range flags
  assert.match(html, /↑ Cao/)
  assert.match(html, /↓ Thấp/)

  // Review Focus #3: read-only visit lock disables visit fieldsets
  const lockedHtml = render('EmrManSteps', {
    draft,
    snapshot: baseSnapshot,
    canEditRecord: true,
    canEditVisit: false,
    showAllSteps: true,
    onChange() {},
  })
  assert.match(lockedHtml, /<fieldset disabled/)
})

test('EmrCapSteps renders anaphylaxis red-flag & read-only NLR/PLR, and EmrCustomSteps applies conditional branching', async () => {
  assert.equal(typeof ui.EmrCapSteps, 'function')
  assert.equal(typeof ui.EmrCustomSteps, 'function')
  const { hydrateEmrDraft } = await import('../src/features/emr/emr-state.js')

  const capSnapshot = {
    record: {
      ma_ho_so: '31',
      ma_benh_nhan: '11',
      loai_benh_an: 'CAP',
      trang_thai: 'in_progress',
      assigned_to_current_doctor: true,
      chi_tiet: { cd_phan_ve: true },
    },
    visits: [
      {
        ma_phien_kham: '61',
        ma_bac_si: '7',
        loai_benh_an: 'CAP',
        lan_kham_thu: 1,
        ngay_kham: '2026-12-18',
        chi_tiet: { trieu_chung_ho_hap: 'Khó thở rít' },
      },
    ],
    labs: [
      {
        ma_ket_qua_can_lam_sang: '705',
        ma_phien_kham: '61',
        wbc: '9.2000',
        chi_tiet: { neu: '6.2000', lym: '2.0000', nlr: '3.100000', plr: '140.500000' },
      },
    ],
  }
  const capDraft = hydrateEmrDraft(capSnapshot, '61')
  const capHtml = render('EmrCapSteps', {
    draft: capDraft,
    canEditRecord: true,
    canEditVisit: true,
    showAllSteps: true,
    onChange() {},
  })
  assert.match(capHtml, /class="emr-steps-layout"/)
  assert.match(capHtml, /class="emr-stepper"/)
  assert.match(capHtml, /class="emr-steps-content"/)
  assert.match(capHtml, /CẢNH BÁO PHẢN VỆ/i)
  assert.match(capHtml, /NLR:\s*3\.1/)
  assert.match(capHtml, /PLR:\s*140\.5/)

  const tplStructure = {
    ma_mau: '10',
    ten_mau: 'Mẫu mày đay chuyên sâu',
    phan: [
      {
        ma_phan: '1',
        tieu_de: 'Phần I: Khai thác triệu chứng',
        cau_hoi: [
          { ma_cau_hoi: '101', ma_code: 'CO_NGUA_DEM', noi_dung: 'Có ngứa về đêm không?', loai: 'CO_KHONG', bat_buoc: true },
          {
            ma_cau_hoi: '102',
            ma_code: 'MUC_DO_MAT_NGU',
            noi_dung: 'Mức độ mất ngủ (0-10)',
            loai: 'SO',
            ma_code_cau_hoi_cha: 'CO_NGUA_DEM',
            dieu_kien_hien_thi: { equals: true },
          },
        ],
      },
    ],
  }
  const customHiddenHtml = render('EmrCustomSteps', {
    templateStructure: tplStructure,
    answers: { CO_NGUA_DEM: false },
    writable: true,
    onChangeAnswer() {},
  })
  assert.match(customHiddenHtml, /Có ngứa về đêm không\?/)
  assert.doesNotMatch(customHiddenHtml, /Mức độ mất ngủ \(0-10\)/)

  const customVisibleHtml = render('EmrCustomSteps', {
    templateStructure: tplStructure,
    answers: { CO_NGUA_DEM: true },
    writable: true,
    onChangeAnswer() {},
  })
  assert.match(customVisibleHtml, /Mức độ mất ngủ \(0-10\)/)
})

test('Task 8: EmrManSteps Step 8 renders required can_nguyen_khac_ten for other provocation cause and EmrCapSteps Step 2 gates ten_yeu_to_nghi_ngo on co_nghi_ngo_dot_nay', async () => {
  const { hydrateEmrDraft } = await import('../src/features/emr/emr-state.js')

  const manSnap = {
    record: { ma_ho_so: '21', ma_benh_nhan: '11', loai_benh_an: 'MAN', trang_thai: 'in_progress', assigned_to_current_doctor: true },
    visits: [{ ma_phien_kham: '55', ma_bac_si: '7', loai_benh_an: 'MAN', lan_kham_thu: 1, ngay_kham: '2026-12-18' }],
    provocation_catalog: [
      { ma_nghiem_phap: '1', ten_nghiem_phap: 'Da vẽ nổi', la_can_nguyen_khac: false },
      { ma_nghiem_phap: '9', ten_nghiem_phap: 'Căn nguyên khác', la_can_nguyen_khac: true },
    ],
  }
  const manDraft = hydrateEmrDraft(manSnap, '55')
  manDraft.provocation.items = [
    { loai_nghiem_phap: '9', ket_qua: 'Duong tinh', nguong_gia_tri_so: '', nguong_gia_tri_chu: '', don_vi_do: '', diem_ngua_nrs: '', diem_bong_rat_nrs: '', diem_dau_nrs: '', can_nguyen_khac_ten: 'Rung động' },
  ]
  const manOtherHtml = render('EmrManSteps', {
    draft: manDraft,
    snapshot: manSnap,
    canEditRecord: true,
    canEditVisit: true,
    activeStep: '8',
    onChange() {},
  })
  assert.match(manOtherHtml, /Tên căn nguyên khác/i)
  assert.match(manOtherHtml, /value="Rung động"/)

  manDraft.provocation.items = [
    { loai_nghiem_phap: '1', ket_qua: 'Duong tinh', nguong_gia_tri_so: '', nguong_gia_tri_chu: '', don_vi_do: '', diem_ngua_nrs: '', diem_bong_rat_nrs: '', diem_dau_nrs: '', can_nguyen_khac_ten: '' },
  ]
  const manStdHtml = render('EmrManSteps', {
    draft: manDraft,
    snapshot: manSnap,
    canEditRecord: true,
    canEditVisit: true,
    activeStep: '8',
    onChange() {},
  })
  assert.doesNotMatch(manStdHtml, /Tên căn nguyên khác/i)

  // CAP Step 2: when co_nghi_ngo_dot_nay !== true, ten_yeu_to_nghi_ngo is hidden/disabled
  const capSnap = {
    record: { ma_ho_so: '31', ma_benh_nhan: '11', loai_benh_an: 'CAP', trang_thai: 'in_progress', assigned_to_current_doctor: true, chi_tiet: { co_nghi_ngo_dot_nay: false } },
    visits: [{ ma_phien_kham: '61', ma_bac_si: '7', loai_benh_an: 'CAP', lan_kham_thu: 1, ngay_kham: '2026-12-18' }],
  }
  const capNoSuspect = hydrateEmrDraft(capSnap, '61')
  const capHtmlOff = render('EmrCapSteps', {
    draft: capNoSuspect,
    canEditRecord: true,
    canEditVisit: true,
    activeStep: '2',
    onChange() {},
  })
  assert.doesNotMatch(capHtmlOff, /Tên dị nguyên \/ thuốc cụ thể/)

  capNoSuspect.record.detail.co_nghi_ngo_dot_nay = true
  const capHtmlOn = render('EmrCapSteps', {
    draft: capNoSuspect,
    canEditRecord: true,
    canEditVisit: true,
    activeStep: '2',
    onChange() {},
  })
  assert.match(capHtmlOn, /Tên dị nguyên \/ thuốc cụ thể/)
})

test('EmrFollowUpTab renders longitudinal visit comparison timeline with UAS7/UCT improvement and worsening delta badges', async () => {
  assert.equal(typeof ui.EmrFollowUpTab, 'function')
  const { hydrateEmrDraft } = await import('../src/features/emr/emr-state.js')
  const snapshot = {
    record: { ma_ho_so: '21', ma_benh_nhan: '11', loai_benh_an: 'MAN', trang_thai: 'in_progress', assigned_to_current_doctor: true },
    visits: [{ ma_phien_kham: '56', ma_bac_si: '7', loai_benh_an: 'MAN', lan_kham_thu: 2, ngay_kham: '2026-12-18' }],
    prescriptions: [],
    timeline: [
      {
        visit_id: '55',
        lan_kham_thu: 1,
        ngay_kham: '2026-11-20',
        uas7_primary: 28,
        uas7_delta: null,
        uct_diem: 6,
        uct_delta: null,
        treatment_summary: 'Bilastine 20mg',
      },
      {
        visit_id: '56',
        lan_kham_thu: 2,
        ngay_kham: '2026-12-18',
        uas7_primary: 12,
        uas7_delta: -16,
        uct_diem: 13,
        uct_delta: 7,
        treatment_summary: 'Bilastine 20mg x2',
      },
    ],
  }
  const draft = hydrateEmrDraft(snapshot, '56')
  const html = render('EmrFollowUpTab', {
    draft,
    snapshot,
    canEditVisit: true,
    onChange() {},
    onReloadWorkspace() {},
  })
  assert.match(html, /28\/42/)
  assert.match(html, /12\/42/)
  assert.match(html, /13\/16/)
  assert.match(html, /Bilastine 20mg x2/)
  assert.match(html, /↓ 16/)
  assert.match(html, /↑ \+7/)
})

test('S2-02: EmrCapSteps renders 3 CAP interval inputs in Step 2 and formatted live NLR/PLR in Step 5 & Banner', async () => {
  const { hydrateEmrDraft } = await import('../src/features/emr/emr-state.js')
  const capSnapshot = {
    patient: { ma_benh_nhan: '11', ho_ten: 'Nguyễn Văn B' },
    record: {
      ma_ho_so: '31',
      ma_benh_nhan: '11',
      loai_benh_an: 'CAP',
      trang_thai: 'in_progress',
      assigned_to_current_doctor: true,
      chi_tiet: {
        co_nghi_ngo_dot_nay: true,
        thoi_gian_tiep_xuc_den_khoi_phat: 'PT2H',
      },
    },
    visits: [{ ma_phien_kham: '55', ma_bac_si: '7', loai_benh_an: 'CAP', lan_kham_thu: 1, ngay_kham: '2026-12-20' }],
    labs: [{
      ma_ket_qua_can_lam_sang: '701',
      ma_phien_kham: '55',
      chi_tiet: { neu: '5.4', lym: '1.8', plt: '250', nlr: null, plr: null },
    }],
  }
  const draft = hydrateEmrDraft(capSnapshot, '55')
  const html = render('EmrCapSteps', {
    draft,
    snapshot: capSnapshot,
    canEditRecord: true,
    canEditVisit: true,
    showAllSteps: true,
    onChange() {},
  })
  assert.match(html, /Thời gian từ tiếp xúc đến khởi phát/)
  assert.match(html, /Thời gian kéo dài trung bình tổn thương/)
  assert.match(html, /Cách đợt gần nhất/)
  assert.match(html, /NLR:\s*3/)
  assert.match(html, /PLR:\s*138\.89/)
  assert.doesNotMatch(html, /3\.000000|Infinity|NaN/)

  const bannerHtml = render('EmrPatientBanner', { draft, snapshot: capSnapshot })
  assert.match(bannerHtml, /NLR:\s*3/)
  assert.doesNotMatch(bannerHtml, /3\.000000/)
})

test('S2-06: EmrManSteps Step 8 renders fallback EAACI timer when DB thoi_gian_chuan is null and warns when H1/Corticoid set with 0 rows', async () => {
  const { hydrateEmrDraft } = await import('../src/features/emr/emr-state.js')
  const snap = {
    record: { ma_ho_so: '21', ma_benh_nhan: '11', loai_benh_an: 'MAN', trang_thai: 'in_progress', assigned_to_current_doctor: true },
    visits: [{ ma_phien_kham: '55', ma_bac_si: '7', loai_benh_an: 'MAN', lan_kham_thu: 1, ngay_kham: '2026-12-20' }],
    provocation_catalog: [
      { ma_nghiem_phap: '1', ten_nghiem_phap: 'Mề đay da vẽ nổi', phuong_phap_thuc_hien: 'FricTest', thoi_gian_chuan: null, la_can_nguyen_khac: false },
    ],
  }
  const draftWithItem = hydrateEmrDraft(snap, '55')
  draftWithItem.provocation = {
    ngung_khang_histamine: true,
    thoi_gian_ngung_histamine: '5',
    ngung_corticoid: null,
    thoi_gian_ngung_corticoid: '',
    items: [{
      loai_nghiem_phap: '1',
      ket_qua: '',
      nguong_gia_tri_so: '2',
      nguong_gia_tri_chu: '',
      don_vi_do: '',
      diem_ngua_nrs: '',
      diem_bong_rat_nrs: '',
      diem_dau_nrs: '',
      can_nguyen_khac_ten: '',
    }],
  }
  const htmlWithItem = render('EmrManSteps', {
    draft: draftWithItem,
    snapshot: snap,
    canEditRecord: true,
    canEditVisit: true,
    activeStep: '8',
    onChange() {},
  })
  assert.match(htmlWithItem, /10 phút/)
  assert.match(htmlWithItem, /tham khảo/)
  assert.match(htmlWithItem, /Bắt đầu bấm giờ/)

  const draftNoItem = hydrateEmrDraft(snap, '55')
  draftNoItem.provocation = {
    ngung_khang_histamine: true,
    thoi_gian_ngung_histamine: '5',
    ngung_corticoid: null,
    thoi_gian_ngung_corticoid: '',
    items: [],
  }
  const htmlNoItem = render('EmrManSteps', {
    draft: draftNoItem,
    snapshot: snap,
    canEditRecord: true,
    canEditVisit: true,
    activeStep: '8',
    onChange() {},
  })
  assert.match(htmlNoItem, /ít nhất 1 dòng nghiệm pháp/i)
})

test('Bug #23: ProvocationTimerButton keeps custom minutes input rendered and disables timer buttons when duration is empty or invalid', async () => {
  const { readFile } = await import('node:fs/promises')
  const source = await readFile(
    new URL('../src/features/emr/ProvocationTimerButton.jsx', import.meta.url),
    'utf8',
  )
  assert.doesNotMatch(source, /if\s*\(\s*initialSeconds\s*<=\s*0\s*\)\s*return\s+null/)
  assert.match(source, /if\s*\(\s*!allowCustom\s*&&\s*initialSeconds\s*<=\s*0\s*\)\s*return\s+null/)

  // When allowCustom is false and standardMinutes is absent/0, component still returns null
  const hiddenHtml = render('ProvocationTimerButton', {
    standardMinutes: null,
    allowCustom: false,
    testName: 'Nghiệm pháp chuẩn',
  })
  assert.equal(hiddenHtml, '')

  // When allowCustom is true and custom minutes input is cleared ('') or '0', input stays mounted and Start button is disabled
  for (const invalidVal of ['', '0', '99']) {
    const html = render('ProvocationTimerButton', {
      standardMinutes: null,
      allowCustom: true,
      initialCustomMinutes: invalidVal,
      testName: 'Căn nguyên khác',
    })
    assert.match(html, /<input[^>]*aria-label="Số phút bấm giờ nghiệm pháp"[^>]*>/, `Input must remain mounted for "${invalidVal}"`)
    assert.match(html, /00:00/)
    assert.match(html, /<button[^>]*disabled=""[^>]*>[\s\S]*?Bắt đầu bấm giờ/)
  }

  // Valid custom duration keeps Start button enabled and displays formatted clock
  const validHtml = render('ProvocationTimerButton', {
    standardMinutes: null,
    allowCustom: true,
    initialCustomMinutes: '10',
    testName: 'Căn nguyên khác',
  })
  assert.match(validHtml, /<input[^>]*aria-label="Số phút bấm giờ nghiệm pháp"[^>]*value="10"/)
  assert.match(validHtml, /10:00/)
  assert.doesNotMatch(validHtml, /<button[^>]*disabled=""[^>]*>[\s\S]*?Bắt đầu bấm giờ/)
})
