import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { editorFields } from '../src/features/medical-records/editor-fields.js'

const UNACCENTED_PLACEHOLDER_RE = /^(?:Tien su |Phan nhom |Chung da |May day |Bieu hien |Loai |Trieu chung |So voi |Co san |Co anh |So lan |Hien tai |Uu the |Vi tri |Yeu to |Hoan canh |Trong dot |Thoi gian |Ben phu |Thu tu |Phu |Tung co |Tuoi |So dot |Kieu |Da tung |Dien bien |Thuc an |Thuoc |Con trung |Khac |Ho hap |Tiet nieu |Da mun|Da nhot|Da thoi|Da khoang|Thoi diem$|Tri giac|Bat thuong |Dang ton |Kich thuoc|Tinh trang |So luong|Test huyet |Ige khang |Bat ket |Ana hep2|Sieu am |Nhom yeu |Co nghi |Ten yeu |Dot gan |Da dieu |Benh phu)/

test('every field in editorFields has a properly accented Vietnamese medical label while preserving exact wire option tokens', () => {
  const unaccented = []
  for (const [table, tableFields] of Object.entries(editorFields)) {
    for (const [field, meta] of Object.entries(tableFields)) {
      assert.equal(typeof meta.label, 'string', `${table}.${field} missing label`)
      if (UNACCENTED_PLACEHOLDER_RE.test(meta.label)) {
        unaccented.push(`${table}.${field}: "${meta.label}"`)
      }
    }
  }
  assert.deepEqual(unaccented, [])

  // Wire enum values MUST remain untouched for backend contract compatibility
  assert.deepEqual(editorFields.benhanmaydayman.chan_doan_chinh.options, [
    'CSU',
    'CIndU',
    'CSU + CIndU',
    'Phu mach don thuan',
  ])
  assert.deepEqual(editorFields.ketquacanlamsangman.test_huyet_thanh_tu_than.options, [
    'Duong tinh',
    'Am tinh',
    'Chua lam',
  ])
  assert.deepEqual(editorFields.hosobenhan.ket_qua_dieu_tri_bao_hiem.options, [
    'Khoi benh',
    'Do',
    'Khong do',
    'Nang hon',
    'Chet',
    'Bien chung',
  ])
})

test('clinical-labels exports lab reference flags, clinical scale interpretations, CIndU cross-link mappings, 8 wheal morphologies, and enum/byte formatters', async () => {
  const mod = await import('../src/shared/ui/clinical-labels.js')

  assert.deepEqual(mod.evaluateLabFlag('wbc', '12.4'), {
    flag: 'hi',
    label: '↑ Cao',
    rangeText: '4–10 G/L',
  })
  assert.deepEqual(mod.evaluateLabFlag('tsh', '0.10'), {
    flag: 'lo',
    label: '↓ Thấp',
    rangeText: '0.27–4.2 μU/mL',
  })
  assert.equal(mod.evaluateLabFlag('wbc', '7.2').flag, null)

  // UAS7 (/42)
  assert.deepEqual(mod.interpretUas7(0), { text: 'Không triệu chứng', tone: 'ok' })
  assert.deepEqual(mod.interpretUas7(5), { text: 'Kiểm soát tốt', tone: 'ok' })
  assert.deepEqual(mod.interpretUas7(12), { text: 'Nhẹ', tone: 'warn' })
  assert.deepEqual(mod.interpretUas7(22), { text: 'Trung bình', tone: 'warn' })
  assert.deepEqual(mod.interpretUas7(34), { text: 'Nặng', tone: 'danger' })

  // UCT (/16)
  assert.deepEqual(mod.interpretUct(16), { text: 'Kiểm soát hoàn toàn', tone: 'ok' })
  assert.deepEqual(mod.interpretUct(13), { text: 'Kiểm soát tốt', tone: 'ok' })
  assert.deepEqual(mod.interpretUct(8), { text: 'Chưa kiểm soát', tone: 'danger' })

  // AE-CT (/16)
  assert.deepEqual(mod.interpretAect(10), { text: 'Kiểm soát tốt', tone: 'ok' })
  assert.deepEqual(mod.interpretAect(9), { text: 'Chưa kiểm soát', tone: 'danger' })

  // DLQI (/30)
  assert.deepEqual(mod.interpretDlqi(1), { text: 'Không ảnh hưởng', tone: 'ok' })
  assert.deepEqual(mod.interpretDlqi(4), { text: 'Ảnh hưởng nhẹ', tone: 'ok' })
  assert.deepEqual(mod.interpretDlqi(8), { text: 'Ảnh hưởng trung bình', tone: 'warn' })
  assert.deepEqual(mod.interpretDlqi(15), { text: 'Ảnh hưởng rất lớn', tone: 'danger' })
  assert.deepEqual(mod.interpretDlqi(25), { text: 'Ảnh hưởng cực kỳ lớn', tone: 'danger' })

  // CU-Q2oL
  assert.match(mod.interpretCuQ2ol('24.5').text, /Điểm càng cao, CLCS càng giảm/)

  // CIndU mapping to actual benhanmaydayman columns
  assert.equal(mod.PROVOCATION_TO_CINDU_FIELDS.dermographism.flagField, 'chung_da_ve_noi')
  assert.equal(mod.PROVOCATION_TO_CINDU_FIELDS.heat.flagField, 'may_day_cam_ung_khac')
  assert.match(mod.PROVOCATION_TO_CINDU_FIELDS.heat.detailText, /nóng/i)
  assert.equal(mod.PROVOCATION_TO_CINDU_FIELDS.delayed_pressure.flagField, 'may_day_cam_ung_khac')
  assert.match(mod.PROVOCATION_TO_CINDU_FIELDS.delayed_pressure.detailText, /áp lực chậm/i)

  // 8 canonical wheal morphologies
  assert.equal(mod.WHEAL_MORPHOLOGIES.length, 8)
  assert.deepEqual(
    mod.WHEAL_MORPHOLOGIES.map((m) => m.code),
    ['Hinh vong', 'Hinh dut doan', 'Hinh ban do', 'Hinh tron', 'Dat san', 'Hinh cham', 'Hinh halo', 'Hinh dai'],
  )

  // Friendly Vietnamese enum & byte display
  assert.equal(mod.formatEnumDisplay('test_huyet_thanh_tu_than', 'Duong tinh'), 'Dương tính')
  assert.equal(mod.formatEnumDisplay('chan_doan_chinh', 'Phu mach don thuan'), 'Phù mạch đơn thuần')
  assert.equal(mod.formatEnumDisplay('loai_benh_an', 'MAN'), 'Mề đay mạn tính')
  assert.equal(mod.formatEnumDisplay('loai_benh_an', 'CAP'), 'Mề đay cấp tính')
  assert.equal(mod.formatBytes(1536), '1.5 KB')

  // Urticaria clinical diagnosis helpers & showValue formatting
  const fmtMod = await import('../src/shared/ui/format-value.js')
  assert.equal(fmtMod.showValue('Phu mach don thuan'), 'Phù mạch đơn thuần')
  assert.equal(fmtMod.showValue('Chong lap Type I + Type IIb'), 'Chồng lấp Type I + Type IIb')
  assert.equal(fmtMod.showValue('<script>synthetic</script>'), '<script>synthetic</script>')
  assert.equal(fmtMod.showValue('0.0000'), '0.0000')
  assert.equal(fmtMod.showValue('2026-12-17T21:25:08.914Z'), '18/12/2026 04:25')
  assert.equal(mod.formatEnumDisplay(null, 'bac_si'), 'Bác sĩ')
  assert.equal(mod.formatEnumDisplay(null, 'dieu_duong'), 'Điều dưỡng')
  assert.equal(mod.formatEnumDisplay(null, 'admin'), 'Quản trị viên')
  assert.equal(mod.formatEnumDisplay(null, 'benh_nhan'), 'Bệnh nhân')
  assert.equal(mod.formatEnumDisplay(null, 'HOP_LE'), 'Hợp lệ')
  assert.equal(mod.formatEnumDisplay(null, 'KHONG_HOP_LE'), 'Không hợp lệ')
  assert.equal(mod.formatEnumDisplay(null, 'BENH_AN'), 'Bệnh án chuyên khoa')
  assert.equal(mod.formatEnumDisplay(null, 'DANG_TRA_LOI'), 'Đang trả lời (nháp)')
  assert.equal(mod.formatEnumDisplay('gioi_tinh', 'male'), 'Nam')
  assert.equal(mod.formatEnumDisplay('gioi_tinh', 'female'), 'Nữ')
  assert.equal(mod.formatEnumDisplay('gioi_tinh', 'other'), 'Khác')
  assert.equal(mod.formatEnumDisplay('nhom_dieu_tri', 'Khang histamine H1 TH2'), 'Kháng histamine H1 thế hệ 2')
  assert.equal(mod.formatEnumDisplay('nhom_dieu_tri', 'Sinh hoc/dich'), 'Sinh học / đích')
  assert.equal(mod.formatEnumDisplay('nhom_dieu_tri', 'Uc che mien dich'), 'Ức chế miễn dịch')
  assert.equal(mod.formatEnumDisplay('nhom_dieu_tri', 'Corticosteroid toan than'), 'Corticosteroid toàn thân')

  assert.equal(mod.inferCinduKeyFromProvocationName('Test lạnh (TempTest)'), 'cold')
  assert.equal(mod.inferCinduKeyFromProvocationName('Test da vẽ nổi (FricTest)'), 'dermographism')
  assert.equal(mod.inferCinduKeyFromProvocationName('Test áp lực chậm'), 'delayed_pressure')

  assert.equal(
    mod.suggestCsuEndotypeFromLabs({ asst: 'Duong tinh', bat: 'Duong tinh', totalIge: '18', antiTpo: '120' }).suggestedCode,
    'CSU Type IIb',
  )
  assert.equal(
    mod.suggestCsuEndotypeFromLabs({ asst: 'Am tinh', totalIge: '240' }).suggestedCode,
    'CSU Type I',
  )
  assert.equal(
    mod.suggestCsuEndotypeFromLabs({ asst: 'Duong tinh', totalIge: '260' }).suggestedCode,
    'Chong lap Type I + Type IIb',
  )
})

test('CSS button hover rules prevent primary dark-teal hover background bleed onto light custom buttons and pair explicit text contrast on hover', () => {
  const baseCss = readFileSync(new URL('../src/styles/base.css', import.meta.url), 'utf8')
  const emrCss = readFileSync(new URL('../src/styles/emr.css', import.meta.url), 'utf8')

  // Base button hover MUST use :where(:hover:not(:disabled)) so (0,2,1) button:hover:not(:disabled) never overrides custom .class buttons
  assert.match(baseCss, /button:where\(:hover:not\(:disabled\)\)/)
  assert.doesNotMatch(baseCss, /^button:hover:not\(:disabled\)/m)
  assert.match(baseCss, /a\.button-link:hover\s*\{[\s\S]*?color:\s*var\(--dm-on-primary\)/)
  assert.match(baseCss, /a\.button-link\.secondary:hover\s*\{[\s\S]*?color:\s*var\(--dm-teal-900\)/)

  // Every custom light-surface button in emr.css MUST declare an explicit :hover:not(:disabled) with contrasting text color
  for (const selector of [
    '\\.quick-search-trigger:hover:not\\(:disabled\\)',
    '\\.dm-toast__close:hover:not\\(:disabled\\)',
    '\\.emr-filter-pill:hover:not\\(:disabled\\)',
    '\\.emr-filter-pill--active:hover:not\\(:disabled\\)',
    '\\.emr-tab-btn:hover:not\\(:disabled\\)',
    '\\.emr-tab-btn--active:hover:not\\(:disabled\\)',
    '\\.emr-step-pill:hover:not\\(:disabled\\)',
    '\\.emr-chip:hover:not\\(:disabled\\)',
    '\\.emr-revert-btn:hover:not\\(:disabled\\)',
    '\\.uas-severity-card:hover:not\\(:disabled\\)',
  ]) {
    assert.match(emrCss, new RegExp(`${selector}\\s*\\{[\\s\\S]*?color:`), `Missing explicit hover color on ${selector}`)
  }

  // .uas-severity-card resting state must also declare explicit dark text color rather than inheriting button white color
  assert.match(emrCss, /\.uas-severity-card\s*\{[\s\S]*?color:\s*var\(--dm-text\)/)

  // Topbar 56px shell & EMR vertical stepper layout (no horizontal stepper overflow)
  const layoutCss = readFileSync(new URL('../src/styles/layout.css', import.meta.url), 'utf8')
  assert.match(layoutCss, /\.workspace\s*>\s*aside\.workspace-topbar\s*\{[\s\S]*?height:\s*56px/)
  assert.match(layoutCss, /@media\s*\(max-width:\s*980px\)[\s\S]*?\.sidebar-drawer\.is-open/)
  assert.match(emrCss, /\.emr-steps-layout\s*\{[\s\S]*?grid-template-columns:/)
  assert.match(emrCss, /\.emr-stepper\s*\{[\s\S]*?flex-direction:\s*column/)
  assert.doesNotMatch(emrCss, /\.emr-stepper\s*\{[\s\S]*?overflow-x:\s*auto/)
})

test('Staff and patient workspaces share the Bach Mai palette, type scale and control density', () => {
  const tokensCss = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')
  const baseCss = readFileSync(new URL('../src/styles/base.css', import.meta.url), 'utf8')
  const componentsCss = readFileSync(new URL('../src/styles/components.css', import.meta.url), 'utf8')
  const layoutCss = readFileSync(new URL('../src/styles/layout.css', import.meta.url), 'utf8')
  assert.match(tokensCss, /--dm-brand-green:\s*#008046/i)
  assert.match(tokensCss, /--dm-brand-gold:\s*#ffc52c/i)
  assert.match(tokensCss, /--dm-primary:\s*var\(--dm-brand-green\)/)
  assert.doesNotMatch(layoutCss, /\.patient-workspace\s*\{[^}]*--dm-primary:/)
  assert.match(layoutCss, /\.brand-mark\s*\{[^}]*background-color:\s*var\(--dm-primary\)[^}]*var\(--dm-brand-gold\)/)
  assert.match(tokensCss, /--dm-control-h:\s*2\.375rem/)
  assert.match(baseCss, /html\s*\{[\s\S]*?font-size:\s*14px/)
  assert.match(componentsCss, /section\s*>\s*section\s*\{[\s\S]*?border:\s*0/)
  assert.doesNotMatch(componentsCss, /section\s*>\s*section\s*\{[^}]*box-shadow:\s*var\(--dm-shadow/)
})

test('S3-02, S3-03 & S3-16: auth/rx forms use noValidate + PasswordInput, and clinical components eliminate raw enum tokens', async () => {
  const { medicationColumns } = await import('../src/features/medical-records/clinical-details.js')
  const bannerSrc = readFileSync(new URL('../src/features/emr/EmrPatientBanner.jsx', import.meta.url), 'utf8')
  const labPanelSrc = readFileSync(new URL('../src/features/medical-records/LabRequestsPanel.jsx', import.meta.url), 'utf8')
  const visitEntrySrc = readFileSync(new URL('../src/features/medical-records/VisitEntry.jsx', import.meta.url), 'utf8')
  const lesionActionsSrc = readFileSync(new URL('../src/features/medical-records/LesionActions.jsx', import.meta.url), 'utf8')
  const uasSummarySrc = readFileSync(new URL('../src/features/medical-records/UasSummary.jsx', import.meta.url), 'utf8')
  const loginSrc = readFileSync(new URL('../src/features/auth/LoginPage.jsx', import.meta.url), 'utf8')
  const signupSrc = readFileSync(new URL('../src/features/auth/SignupPage.jsx', import.meta.url), 'utf8')

  assert.match(bannerSrc, /formatEnumDisplay\(null,\s*urgentRedFlag\.ket_qua_dieu_huong\)/)
  assert.doesNotMatch(labPanelSrc, /\{item\.name\}\s*\(\{item\.code\}\)/)
  assert.doesNotMatch(visitEntrySrc, /\(Test huyet thanh tu than\)|\(Test kich thich\)|\(Khac\)/)
  assert.match(visitEntrySrc, /<form[^>]*noValidate/)
  assert.doesNotMatch(lesionActionsSrc, /\(start\)|\(peak\)|\(normal\)/)
  assert.doesNotMatch(uasSummarySrc, /Số ngày HOP_LE/)
  assert.match(loginSrc, /noValidate/)
  assert.match(loginSrc, /PasswordInput/)
  assert.match(signupSrc, /PasswordInput/)

  const stepCol = medicationColumns.find(([k]) => k === 'ma_ke_hoach_dieu_tri')
  assert.ok(stepCol && typeof stepCol[2]?.render === 'function')
  assert.equal(stepCol[2].render('BUOC_1_SGAH1_CHUAN'), 'Bước 1 · sgAH1 liều chuẩn')
  assert.equal(medicationColumns.some(([k]) => k === 'ma_thuoc'), false)
})

test('S3-05, S3-06, S3-07, S3-08 & S3-16: admin UX, wheal geo/color swatch, jump-pill contrast, and portal-today-grid polish', async () => {
  const { matchWhealMorphology, matchWhealColorSwatch } = await import('../src/shared/ui/clinical-labels.js')
  const adminFormsSrc = readFileSync(new URL('../src/features/admin/AdminForms.jsx', import.meta.url), 'utf8')
  const adminPageSrc = readFileSync(new URL('../src/features/admin/AdminPage.jsx', import.meta.url), 'utf8')
  const patientUsersSrc = readFileSync(new URL('../src/features/admin/PatientUsersPanel.jsx', import.meta.url), 'utf8')
  const rolePanelSrc = readFileSync(new URL('../src/features/admin/RoleManagementPanel.jsx', import.meta.url), 'utf8')
  const drugsPageSrc = readFileSync(new URL('../src/features/catalogs/DrugsPage.jsx', import.meta.url), 'utf8')
  const layoutCss = readFileSync(new URL('../src/styles/layout.css', import.meta.url), 'utf8')
  const emrCss = readFileSync(new URL('../src/styles/emr.css', import.meta.url), 'utf8')

  assert.match(adminFormsSrc, /<RolePicker[^>]*staffOnly/)
  assert.match(adminFormsSrc, /Đang tải danh mục quyền hạn/)
  assert.match(adminPageSrc, /adm-sessions/)
  assert.match(patientUsersSrc, /<option value="50">50 dòng<\/option>/)
  assert.match(rolePanelSrc, /\/admin\/roles\/\$\{encodeURIComponent\(roleId\)\}/)
  assert.match(drugsPageSrc, /\/catalogs\/drugs\//)
  assert.match(drugsPageSrc, /\/catalogs\/wheal-characteristics\//)

  assert.equal(matchWhealMorphology('Hình địa lý'), 'ban_do')
  assert.equal(matchWhealColorSwatch('Đỏ tươi')?.hex, '#dc2626')
  assert.equal(matchWhealColorSwatch('Hồng nhạt')?.hex, '#f9a8d4')
  assert.equal(matchWhealColorSwatch('Trắng nhạt màu')?.hex, '#f1f5f9')

  assert.match(layoutCss, /button\.jump-pill:hover:not\(:disabled\)/)
  assert.match(layoutCss, /button\.jump-pill\.jump-pill--active/)
  assert.match(emrCss, /\.portal-today-grid\s*\{[\s\S]*?align-items:\s*stretch/)
  assert.match(emrCss, /\.portal-today-grid\s+\.emr-metric-pill\s*\{[\s\S]*?white-space:\s*nowrap/)
})

test('S3-09..S3-15 & S3-17: search grouping, own-record guard, AAS tone, initials, avatar, follow-up count, OpenAPI details, and DELETE 409 messages', async () => {
  const { isOwnPatientRecord } = await import('../src/features/auth/session.js')
  const { aasSeverityPillTone } = await import('../src/features/patient-portal/portal.js')
  const { getInitials } = await import('../src/shared/ui/format-value.js')
  const { countEmrFollowUpItems } = await import('../src/features/emr/emr-state.js')
  const { ApiError } = await import('../src/shared/api/request.js')

  assert.equal(isOwnPatientRecord({ patient_id: '55' }, { patient_id: '55' }), true)
  assert.equal(isOwnPatientRecord({ ma_benh_nhan: 55 }, { patient_id: '55' }), true)
  assert.equal(isOwnPatientRecord({ patient_id: '56' }, { patient_id: '55' }), false)
  assert.equal(isOwnPatientRecord({ patient_id: '55' }, { staff_id: '10' }), false)

  assert.equal(aasSeverityPillTone(0), 'info')
  assert.equal(aasSeverityPillTone(3), 'warn')
  assert.equal(aasSeverityPillTone(6), 'warn')
  assert.equal(aasSeverityPillTone(7), 'danger')
  assert.equal(aasSeverityPillTone(12), 'danger')

  assert.equal(getInitials('BS. Nguyễn Văn An (Chuyên khoa)', 'DM'), 'BA')
  assert.equal(getInitials('Trần Minh (QA)', 'BN'), 'TM')
  assert.equal(getInitials('  (QA Only)  ', 'BN'), 'BN')

  assert.equal(countEmrFollowUpItems({
    prescriptions: [{ id: 1, trang_thai_don: 'DANG_DIEU_TRI' }, { id: 2, trang_thai_don: 'HUY' }],
    lab_requests: [{ id: 10, status: 'CHO_KET_QUA' }, { id: 11, status: 'HUY' }],
    labs: [{ id: 20 }],
    visits: [{ id: 100 }, { id: 101 }],
  }), 3)
  assert.equal(countEmrFollowUpItems({
    prescriptions: [],
    lab_requests: [{ id: 11, status: 'HUY' }],
    labs: [{ id: 20 }, { id: 21 }],
    visits: [{ id: 100 }],
  }), 2)
  assert.equal(countEmrFollowUpItems({ prescriptions: [], lab_requests: [], labs: [], visits: [{ id: 10 }] }), 0)

  const deptErr = new ApiError(409, { path: '/departments/5', method: 'DELETE' })
  assert.match(deptErr.message, /Không thể xóa khoa/)
  const roleErr = new ApiError(409, { path: '/admin/roles/9', method: 'DELETE' })
  assert.match(roleErr.message, /Không thể xóa vai trò/)
  const drugErr = new ApiError(409, { path: '/catalogs/drugs/THUOC1', method: 'DELETE' })
  assert.match(drugErr.message, /Không thể xóa thuốc/)

  const queueSrc = readFileSync(new URL('../src/features/patients/ConsultationQueuePage.jsx', import.meta.url), 'utf8')
  const pickersSrc = readFileSync(new URL('../src/shared/ui/CatalogPickers.jsx', import.meta.url), 'utf8')
  assert.match(queueSrc, /Tự khai \(chưa có tệp\/phiếu\)/)
  assert.match(queueSrc, /isOwnPatientRecord\(item,\s*user\)/)
  assert.match(pickersSrc, /total > 20 \? `-- Không chọn phòng/)
})
