import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

let ui
let temporary
before(async () => {
  // Use the installed Vite/React toolchain to render actual JSX under Node.
  // No browser, keyring, HTTP server, new test framework or remote API.
  const result = await build({ configFile: false, plugins: [react()], logLevel: 'silent',
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/') },
    ssr: { noExternal: true },
    build: { ssr: fileURLToPath(new URL('./render-fixture.js', import.meta.url)), write: false,
      rollupOptions: { output: { codeSplitting: false } } },
  })
  const chunk = result.output.find((item) => item.type === 'chunk' && item.isEntry)
  temporary = await mkdtemp(join(tmpdir(), 'mayday-render-'))
  const modulePath = join(temporary, 'fixture.mjs')
  await writeFile(modulePath, chunk.code)
  ui = await import(pathToFileURL(modulePath).href)
})
after(async () => { if (temporary) await rm(temporary, { recursive: true, force: true }) })

function render(component, props, session = { token: 'synthetic-token', user: { staff_id: '7', role_name: 'bac_si', allowed_actions: ['records.write'] } }, recoveryStore = ui.createRecoveryStore({ accountId: session?.user?.account_id || 'test' })) {
  const h = ui.createElement
  return ui.renderToStaticMarkup(h(ui.MemoryRouter, null,
    h(ui.SessionContext.Provider, { value: { session, signOut() {} } },
      h(ui.RecoveryContext.Provider, { value: recoveryStore }, h(ui[component], props)))))
}

test('screening starts with four required unanswered selections and the approved symptom wording', () => {
  const html = render('PatientScreeningPage', {}, { token: 'synthetic', user: { patient_id: '11' } })
  assert.equal((html.match(/<select[^>]*name="co_[^"]+"[^>]*required/g) || []).length, 4)
  assert.match(html, /Sưng nề nhanh ở môi, lưỡi hoặc cổ họng/)
  assert.match(html, /Đau bụng quặn hoặc nôn mửa liên tục/)
})

test('read-only clinician cannot start or complete a record', () => {
  for (const trang_thai of ['draft', 'in_progress']) {
    const html = render('RecordWorkflow', { record: { ma_ho_so: '21', trang_thai, assigned_to_current_doctor: true } },
      { token: 'synthetic', user: { staff_id: '7', role_name: 'bac_si', allowed_actions: ['records.read'] } })
    assert.doesNotMatch(html, /Bắt đầu khám|Hoàn tất hồ sơ|<form/)
  }
})

test('one-entry forms lock writes until existing server data has been checked', () => {
  const aas = render('DailyAasForm', { record: { ma_ho_so: '21' } })
  const provocation = render('ProvocationTestEntryForm', { path: '/medical-records/21/visits/55' })
  for (const html of [aas, provocation]) {
    assert.match(html, /<fieldset disabled/)
    assert.match(html, /Đang kiểm tra bản ghi đã lưu/)
  }
})

test('UAS page tells a read-only patient that diary mutations are unavailable', () => {
  const html = render('PatientUasPage', {}, { token: 'synthetic', user: { patient_id: '11', allowed_actions: ['uas.read', 'records.read'] } })
  assert.match(html, /Tài khoản chỉ được xem nhật ký/)
})

test('PROMs uncertain write cannot be confirmed from an unrelated historical list', () => {
  const store = ui.createRecoveryStore({ accountId: 'test' })
  const token = store.reserveWrite('/medical-records/21/visits/55/proms', 'POST:create', { uct_diem: 12 })
  store.finishUncertain('/medical-records/21/visits/55/proms', 'POST:create', token)
  const html = render('PromsEntryForm', { path: '/medical-records/21/visits/55', recordPath: '/medical-records/21' }, undefined, store)
  assert.match(html, /chưa xác định|chưa thể xác nhận/)
  assert.match(html, /PROMs.*không.*mã thao tác/)
})

test('allowlisted fields preserve false, zero, precision, intervals including empty pg zero object and escape text', () => {
  const html = render('FieldDetails', { record: { zero: 0, flag: false, nested: { value: '0.0000' }, duration: { days: 2, hours: 3 }, zeroDuration: {}, emptyNonInterval: {}, unknownObj: { secret: 'MUST_NOT_RENDER' }, text: '<script>synthetic</script>', private_field: 'MUST_NOT_RENDER' },
    fields: [['zero', 'Số'], ['flag', 'Cờ'], ['nested.value', 'Độ chính xác'], ['duration', 'Thời lượng', { type: 'interval' }], ['zeroDuration', 'Thời lượng không', { type: 'interval' }], ['emptyNonInterval', 'Đối tượng rỗng thường'], ['unknownObj', 'Đối tượng lạ'], ['text', 'Văn bản'], ['missing', 'Thiếu']] })
  assert.match(html, /<dd>0<\/dd>/)
  assert.match(html, /Không/)
  assert.match(html, /0\.0000/)
  assert.match(html, /2 ngày 3 giờ/)
  assert.match(html, /<dt>Thời lượng không<\/dt><dd>0 giây<\/dd>/)
  assert.match(html, /<dt>Đối tượng rỗng thường<\/dt><dd>—<\/dd>/)
  assert.match(html, /&lt;script&gt;/)
  assert.doesNotMatch(html, /MUST_NOT_RENDER|<script>/)
})

test('prescription detail renders medication rows and explicit missing/empty states', () => {
  const html = render('PrescriptionDetails', { item: { ma_don_thuoc: '9007199254740993', ngung_thuoc_lan_sau: false,
    items: [{ ma_chi_tiet_don_thuoc: '42', ma_thuoc: 'SYNTHETIC', lieu_dung: 'Liều tổng hợp', thoi_gian_dung: 'Thời gian tổng hợp' }] } })
  assert.match(html, /9007199254740993/)
  assert.match(html, /Liều tổng hợp/)
  assert.match(html, /Thời gian tổng hợp/)
  assert.match(html, /Không/)
  assert.match(html, /<th[^>]*scope="col"/)
  assert.match(render('PrescriptionDetails', { item: { items: [] } }), /Đơn chưa có chi tiết thuốc/)
  assert.match(render('PrescriptionDetails', { item: {} }), /role="alert"/)
})

test('lab details use exact subtype fields and stored units without recomputing scores', () => {
  const acute = render('LabDetails', { item: { loai_ket_qua_can_lam_sang: 'CAP', wbc: '0.0000', chi_tiet: { nlr: '1.234567', anti_tpo: 'MUST_NOT_RENDER' } } })
  assert.match(acute, /WBC \(G\/L\)/)
  assert.match(acute, /0\.0000/)
  assert.match(acute, /1\.234567/)
  assert.doesNotMatch(acute, /Anti-TPO|MUST_NOT_RENDER/)
  const chronic = render('LabDetails', { item: { loai_ket_qua_can_lam_sang: 'MAN', chi_tiet: { ige_khang_tpo_ket_qua: 'Am tinh', anti_tpo: '1.2345', ft4: '2.5000' } } })
  assert.match(chronic, /IgE kháng TPO \(định tính\)/)
  assert.match(chronic, /Anti-TPO \(IU\/mL, định lượng\)/)
  assert.match(chronic, /FT4 \(pmol\/L\)/)
  assert.match(chronic, /2\.5000/)
  assert.doesNotMatch(chronic, /LYM/)
  assert.match(render('LabDetails', { item: { loai_ket_qua_can_lam_sang: 'MAN' } }), /Chưa có chi tiết kết quả mạn/)
  assert.match(render('LabDetails', { item: { loai_ket_qua_can_lam_sang: 'UNKNOWN' } }), /Loại kết quả chưa được hỗ trợ/)
})

test('expanded rows use native keyboard-accessible deferred details, do not mount collapsed children initially and format interval columns', () => {
  let detailCalls = 0
  const html = render('DataTable', { items: [{ id: '1', label: 'Tổng hợp', duration: { days: 1, minutes: 30 } }], idField: 'id',
    columns: [['label', 'Nhãn'], ['duration', 'Thời lượng', { type: 'interval' }]],
    renderDetails: () => { detailCalls++; return ui.createElement('p', null, 'Nội dung chi tiết') } })
  assert.match(html, /<details><summary>/)
  assert.match(html, /1 ngày 30 phút/)
  assert.equal(detailCalls, 0)
  assert.doesNotMatch(html, /Nội dung chi tiết/)
  const opened = render('DeferredDetails', { summary: 'Mở sẵn', defaultOpen: true, children: ui.createElement('p', null, 'Nội dung chi tiết') })
  assert.match(opened, /Nội dung chi tiết/)
  const collapsedHistory = render('ClinicalHistory', { recordPath: '/medical-records/1', type: 'MAN', writable: true })
  assert.match(collapsedHistory, /<details><summary>Tiền sử bản thân<\/summary><\/details>/)
  assert.doesNotMatch(collapsedHistory, /Đang tải dữ liệu/)
  assert.match(render('DataTable', { items: [], columns: [] }), /Chưa có dữ liệu phù hợp/)
  assert.match(render('DataTable', { items: null, columns: [] }), /role="alert"/)
})

test('empty later pages retain an enabled previous button', () => {
  const html = render('Pagination', { page: 2, total: 0, onChange() {} })
  assert.match(html, /<button type="button">Trước<\/button>/)
  assert.match(html, /<button type="button" disabled="">Sau<\/button>/)
  assert.match(html, /aria-label="Phân trang danh sách"/)
  assert.match(render('Pagination', { page: 1, total: undefined, onChange() {} }), /<button type="button" disabled="">Sau<\/button>/)
})

test('loading and controlled errors have accessible status/alert markup', () => {
  assert.match(render('ResourceState', { loading: true }), /role="status"/)
  assert.match(render('ResourceState', { error: 'Không có quyền', retry() {} }), /role="alert"/)
  assert.match(render('RemoteTable', { path: '/synthetic', columns: [], idField: 'id' }), /Đang tải dữ liệu/)
})

test('workflow renders only forward actions for staff and a terminal completed state', () => {
  assert.match(render('RecordWorkflow', { record: { ma_ho_so: '1', trang_thai: 'draft' } }), /Bắt đầu khám/)
  assert.match(render('RecordWorkflow', { record: { ma_ho_so: '1', trang_thai: 'in_progress' } }), /Hoàn tất hồ sơ/)
  const completed = render('RecordWorkflow', { record: { ma_ho_so: '1', trang_thai: 'completed' } })
  assert.match(completed, /Hồ sơ đã hoàn tất/)
  assert.doesNotMatch(completed, /<button/)
  const cancelled = render('RecordWorkflow', { record: { ma_ho_so: '1', trang_thai: 'cancelled' } })
  assert.match(cancelled, /Hồ sơ đã hủy/)
  assert.doesNotMatch(cancelled, /<button/)
  for (const status of ['pending', 'unknown']) {
    assert.equal(render('RecordWorkflow', { record: { trang_thai: status } }), '')
  }
  assert.equal(render('RecordWorkflow', { record: { trang_thai: 'draft' } }, { user: { patient_id: '1' } }), '')
})

test('visit detail shows actual subtype notes, false/zero and omits other subtype or private fields', () => {
  const acute = render('VisitDetails', { visit: { loai_benh_an: 'CAP', dan_do: 'Synthetic advice', chi_tiet: { so_lan_non: 0, co_san_phu: false, chan_doan_tai_kham: 'MUST_NOT_RENDER' } } })
  assert.match(acute, /Synthetic advice/); assert.match(acute, /<dd>0<\/dd>/); assert.match(acute, /Không/); assert.doesNotMatch(acute, /MUST_NOT_RENDER/)
  const chronic = render('VisitDetails', { visit: { loai_benh_an: 'MAN', chi_tiet: { chan_doan_tai_kham: 'Synthetic chronic note' } } })
  assert.match(chronic, /Synthetic chronic note/); assert.doesNotMatch(chronic, /Số lần nôn/)
})
test('fixed forms label inputs, retain server precision and omit generated or assignment fields', () => {
  const html = render('FixedFields', { table: 'ketquacanlamsangcap', initial: { lym: '1.2345', nlr: 'MUST_NOT_RENDER' } })
  assert.match(html, /1\.2345/); assert.match(html, /<label[^>]+for=/); assert.doesNotMatch(html, /MUST_NOT_RENDER|name="nlr"|name="ma_bac_si"/)
  const editor = render('ContentEditor', { title: 'Synthetic editor', path: '/synthetic', groups: [{ key: 'visit', table: 'phienkham', label: 'Phiên khám', initial: {} }], reload() {} })
  assert.match(editor, /<details><summary>/); assert.match(editor, /<fieldset/); assert.match(editor, /name="visit.dan_do"/)
})
test('prescription/lab entry screens contain explicit required medication fields and read-only calculated output', () => {
  const prescription = render('PrescriptionEntry', { path: '/synthetic', reload() {} })
  assert.match(prescription, /<input(?=[^>]*name="dose-0")(?=[^>]*required)[^>]*>/); assert.match(prescription, /<input(?=[^>]*name="duration-0")(?=[^>]*required)[^>]*>/); assert.match(prescription, /Thêm chỉ dẫn ngừng thuốc/)
  const lab = render('LabEntry', { path: '/synthetic', type: 'CAP', reload() {} })
  assert.match(lab, /name="detail.lym"/); assert.doesNotMatch(lab, /name="detail.nlr"|name="detail.anti_tpo"/)
})
test('admin forms keep self-lockout and branch boundaries visible and password input private', () => {
  const session = {
    token: 'synthetic-token',
    user: { staff_id: '2', account_id: '1', branch_id: '9', allowed_actions: ['accounts.write'] },
  }
  const self = render('AccountEditor', { account: { account_id: '1', branch_id: '9', full_name: 'Synthetic' }, reload() {} }, session)
  assert.match(self, /Không được tự đổi vai trò/); assert.doesNotMatch(self, /name="role_id"|name="active"/)
  const other = render('AccountEditor', { account: { account_id: '4', branch_id: '10' }, reload() {} }, session)
  assert.match(other, /Chỉ được cập nhật nhân viên cùng chi nhánh/); assert.doesNotMatch(other, /<form/)
  assert.match(render('StaffCreateForm', { reload() {} }, session), /type="password"[^>]*.*name=|name="password"[^>]*type="password"/)
})

test('private image is fetched only by explicit action and never renders an external URL initially', () => {
  const html = render('PrivateImage', { path: '/medical-records/21/attachments/31/content' })
  assert.match(html, /Xem ảnh được cấp quyền/); assert.doesNotMatch(html, /<img|cloudinary|signature|api_key/)
  assert.match(render('MediaPanel', { recordPath: '/synthetic', writable: true }), /Đang tải dữ liệu/)
})
test('lesion forms use paginated same-record attachment/location selectors, NRS bounds and no raw ID or AI/URL input', () => {
  const html = render('LesionPhotoForm', { path: '/synthetic/photos', recordPath: '/synthetic', locationPath: '/synthetic/locations', reload() {} })
  assert.match(html, /select[^>]*name="attachment"/)
  assert.match(html, /select[^>]*name="location"/)
  assert.doesNotMatch(html, /input[^>]*name="attachment"|input[^>]*name="location"/)
  assert.match(html, /name="stage"/); assert.match(html, /value="start"/); assert.match(html, /max="10"/)
  assert.doesNotMatch(html, /name="url_anh"|name="local_auas"|name="ma_benh_nhan"/)
  const failClosed = render('LesionPhotoForm', { path: '/synthetic/photos', reload() {} })
  assert.match(failClosed, /select[^>]*name="attachment"[^>]*disabled/)
  assert.doesNotMatch(failClosed, /input[^>]*name="attachment"/)
})

test('workspace navigation and catalog pickers follow allowed_actions overrides and fail closed on legacy/missing fields', () => {
  const navOf = (html) => html.match(/<nav[^>]*>[\s\S]*?<\/nav>/)?.[0] || ''
  const legacyStaff = { token: 'synthetic', expiresAt: Date.now() + 900000, user: { staff_id: '7', full_name: 'Legacy staff', permissions: ['manage_medical_records', 'manage_clinical', 'manage_users_v2'] } }
  const legacyNav = navOf(render('Workspace', {}, legacyStaff))
  assert.doesNotMatch(legacyNav, /href="\/patients"|href="\/consultations\/queue"|href="\/medical-records"|href="\/facilities"|href="\/drugs"|href="\/admin"/)
  assert.match(legacyNav, /href="\/profile"/); assert.doesNotMatch(legacyNav, /href="\/system"/)
  assert.doesNotMatch(render('DrugPicker', { name: 'drug' }, legacyStaff), /Tìm trong danh mục thuốc/)
  assert.match(render('RoomPicker', {}, legacyStaff), /không có quyền xem danh mục phòng khám/)

  const partialOverride = { token: 'synthetic', expiresAt: Date.now() + 900000, user: { staff_id: '7', patient_id: '11', full_name: 'Dual override', permissions: ['manage_clinical'], allowed_actions: ['records.read', 'catalogs.read', 'records.write'] } }
  const overrideHtml = render('Workspace', {}, partialOverride)
  const overrideNav = navOf(overrideHtml)
  assert.match(overrideNav, /href="\/medical-records"/); assert.match(overrideNav, /href="\/drugs"/); assert.match(overrideHtml, /href="\/portal"/)
  assert.doesNotMatch(overrideNav, /href="\/patients"|href="\/consultations\/queue"|href="\/facilities"|href="\/admin"/)
  assert.match(render('DrugPicker', { name: 'drug' }, partialOverride), /Tìm trong danh mục thuốc/)
  assert.match(render('RoomPicker', {}, partialOverride), /không có quyền xem danh mục phòng khám/)
})

test('patient workspace offers only patient navigation and public signup has no role/owner fields', () => {
  const patient = { token: 'synthetic', expiresAt: Date.now() + 900000, user: { patient_id: '11', full_name: 'Synthetic patient' } }
  const html = render('PatientWorkspace', {}, patient)
  assert.match(html, /Điều hướng bệnh nhân|Hồ sơ của tôi|Nhật ký UAS/)
  assert.doesNotMatch(html, /href="\/admin|href="\/patients\/new|href="\/facilities/)
  const signup = render('SignupPage', {}, null)
  assert.match(signup, /name="confirm"/); assert.match(signup, /type="password"/)
  assert.doesNotMatch(signup, /name="role_id"|name="patient_id"|name="is_active"/)
  const dual = render('PatientWorkspace', {}, { ...patient, user: { ...patient.user, staff_id: '7' } })
  assert.match(dual, /Chuyển sang khu vực nhân viên/)
})

test('patient daily form has explicit unselected component scores, optional cycle selector and no date/owner/generated/unapproved medication input', () => {
  const cycles = [
    { ma_chu_ky: '456', ngay_bat_dau: '2026-11-28', ngay_ket_thuc: '2026-12-04', trang_thai_chu_ky: 'DANG_THEO_DOI' },
    { ma_chu_ky: '457', ngay_bat_dau: '2026-11-10', ngay_ket_thuc: '2026-11-16', trang_thai_chu_ky: 'DANG_THEO_DOI' },
  ]
  const html = render('DailyUasForm', { record: { ma_ho_so: '21' }, activeDay: '2026-11-30', cycles, defaultCycleId: '456', onSaved() {}, reload() {}, changeRecord() {} }, { token: 'synthetic', user: { patient_id: '11' } })
  assert.match(html, /name="hss"/); assert.match(html, /name="iss"/); assert.match(html, /uas-severity-cards/)
  assert.match(html, /name="medication_status"/); assert.match(html, /KHONG_DUNG_THUOC/); assert.match(html, /DUNG_THUOC_DEU/); assert.match(html, /DUNG_THUOC_KHONG_DEU/)
  assert.match(html, /name="cycle_id"/); assert.match(html, /Chu kỳ #456/)
  assert.doesNotMatch(html, /Chu kỳ #457/)
  assert.doesNotMatch(html, /name="patient_id"|name="diem_uas_ngay"|type="date"|name="doctor"|name="trang_thai_dung_thuoc"|co_dung_thuoc/)

  const cycleForm = render('UasCycleCreateForm', { record: { ma_ho_so: '21' }, activeDay: '2026-11-30', onCreated() {}, reload() {} }, { token: 'synthetic', user: { patient_id: '11' } })
  assert.match(cycleForm, /Bắt đầu chu kỳ 7 ngày từ hôm nay/)
  assert.doesNotMatch(cycleForm, /type="date"|name="ngay_ket_thuc"|name="ma_benh_nhan"/)

  const loadingHtml = render('DailyUasForm', {
    record: { ma_ho_so: '21' },
    activeDay: '2026-11-30',
    cyclesState: { loading: true, error: '', data: null },
    onSaved() {},
    reload() {},
    changeRecord() {},
  }, { token: 'synthetic', user: { patient_id: '11' } })
  assert.match(loadingHtml, /Đang tải danh sách chu kỳ UAS7/)

  const errorHtml = render('DailyUasForm', {
    record: { ma_ho_so: '21' },
    activeDay: '2026-11-30',
    cyclesState: { loading: false, error: 'Tài khoản không có quyền thực hiện thao tác này.', data: null, refetch() {} },
    onSaved() {},
    reload() {},
    changeRecord() {},
  }, { token: 'synthetic', user: { patient_id: '11' } })
  assert.match(errorHtml, /Không tải được danh sách chu kỳ UAS7/)
  assert.match(errorHtml, /Thử lại tải chu kỳ/)
  assert.match(errorHtml, /name="confirm_unlinked_on_error"/)

  const pagedHtml = render('DailyUasForm', {
    record: { ma_ho_so: '21' },
    activeDay: '2026-11-30',
    cyclesState: { loading: false, error: '', data: { items: cycles, total: 25 } },
    cyclePage: 2,
    onCyclePageChange() {},
    onSaved() {},
    reload() {},
    changeRecord() {},
  }, { token: 'synthetic', user: { patient_id: '11' } })
  assert.match(pagedHtml, /Trang chu kỳ trước/)
  assert.match(pagedHtml, /Trang chu kỳ 2 · 25 chu kỳ/)
  assert.match(pagedHtml, /Trang chu kỳ sau/)
})

test('patient completed record excludes clinical editors and all lesion/media writes', () => {
  const html = render('PatientRecordContent', { record: { ma_ho_so: '21', ma_benh_nhan: '11', loai_benh_an: 'MAN', trang_thai: 'completed' }, recordPath: '/medical-records/21' }, { token: 'synthetic', user: { patient_id: '11' } })
  assert.match(html, /Hồ sơ chỉ được xem/)
  assert.doesNotMatch(html, /name="images"|Ghi nhận đợt tổn thương mới|Bắt đầu khám|Hoàn tất hồ sơ|Kê đơn cho phiên khám/)
  const photo = render('PatientPhotoForm', { path: '/synthetic/photos', recordPath: '/synthetic', locationPath: '/synthetic/locations', reload() {} }, { token: 'synthetic', user: { patient_id: '11' } })
  assert.match(photo, /select[^>]*name="attachment"/); assert.match(photo, /select[^>]*name="location"/)
  assert.doesNotMatch(photo, /input[^>]*name="attachment"|input[^>]*name="location"|name="url_anh"|name="ma_benh_nhan"/)
})

test('consultation queue renders page-level unresolved accept recovery independently of current queue rows', () => {
  const store = ui.createRecoveryStore({ accountId: '1', sessionNonce: 's-queue' })
  const token = store.reserveWrite('consultation-queue', 'accept:302', {
    record_id: '302',
    patient_id: '11',
    full_name: 'Synthetic browser patient',
    loai_benh_an: 'CAP',
    ngay_kham: '2026-11-28',
  })
  assert.ok(token)
  assert.equal(store.finishUncertain('consultation-queue', 'accept:302', token), true)
  const html = render('ConsultationQueuePage', {}, { token: 'synthetic', user: { staff_id: '7' } }, store)
  assert.match(html, /Phục hồi nhận ca cho hồ sơ #302/)
  assert.match(html, /Synthetic browser patient/)
  assert.match(html, /Đọc lại dữ liệu/)
  assert.match(html, /Chỉ xác nhận được khi đọc đúng hồ sơ #302/)
})

test('T09-1, N02, N03 & N04: UAS7 cycle summary, chronic scales and prescription cancel render deferred/scoped UI without auto-calculation', () => {
  const collapsed = render('UasRecordSummary', { recordPath: '/medical-records/21' })
  assert.match(collapsed, /<details><summary>Theo dõi UAS7 đã lưu \(chỉ đọc\)<\/summary><\/details>/)
  assert.doesNotMatch(collapsed, /Đang tải dữ liệu|<button[^>]*type="submit"/)
  const cycles = render('UasCyclesTable', { path: '/patients/11/uas-cycles' })
  assert.match(cycles, /Chu kỳ theo dõi UAS7 đã lưu/)
  assert.match(cycles, /Đang tải dữ liệu/)

  const previewLoading = render('UasCycleRecordPreview', { recordPath: '/medical-records/21', cycleId: '456' })
  assert.match(previewLoading, /Đang tải dữ liệu/)
  assert.doesNotMatch(previewLoading, /<button[^>]*type="submit"/)

  const scalesCollapsed = render('ChronicScalesSummary', { recordPath: '/medical-records/21' })
  assert.match(scalesCollapsed, /<details><summary>PROMs, nhật ký AAS và nghiệm pháp kích thích đã lưu \(chỉ đọc\)<\/summary><\/details>/)
  assert.doesNotMatch(scalesCollapsed, /Đang tải dữ liệu/)

  const activeRx = render('PrescriptionDetails', {
    recordPath: '/medical-records/21',
    canCancel: true,
    item: { ma_don_thuoc: '77', ma_phien_kham: '55', trang_thai_don: 'DANG_DIEU_TRI', items: [], stop_instructions: [] },
  }, { token: 'synthetic', user: { staff_id: '7' } })
  assert.match(activeRx, /Hủy đơn thuốc #77/)

  const cancelledRx = render('PrescriptionDetails', {
    recordPath: '/medical-records/21',
    canCancel: true,
    item: { ma_don_thuoc: '77', ma_phien_kham: '55', trang_thai_don: 'HUY', items: [], stop_instructions: [] },
  }, { token: 'synthetic', user: { staff_id: '7' } })
  assert.doesNotMatch(cancelledRx, /Hủy đơn thuốc #77/)

  const promsForm = render('PromsEntryForm', { path: '/medical-records/21/visits/55', recordPath: '/medical-records/21', reload() {} }, { token: 'synthetic', user: { staff_id: '7' } })
  assert.match(promsForm, /Nhập thang điểm PROMs \(mạn\)/); assert.match(promsForm, /name="uct_diem"/); assert.match(promsForm, /name="cu_q2ol_diem"/)

  const provForm = render('ProvocationTestEntryForm', { path: '/medical-records/21/visits/55', recordPath: '/medical-records/21', reload() {} }, { token: 'synthetic', user: { staff_id: '7' } })
  assert.match(provForm, /Nhập phiên nghiệm pháp kích thích \(mạn\)/); assert.match(provForm, /name="ngung_khang_histamine"/); assert.match(provForm, /Thêm dòng nghiệm pháp/)

  const aasForm = render('DailyAasForm', { record: { ma_ho_so: '21' }, activeDay: '2026-11-30', reload() {} }, { token: 'synthetic', user: { patient_id: '11' } })
  assert.match(aasForm, /Nhật ký phù mạch AAS ngày 2026-11-30/); assert.match(aasForm, /name="co_dot_sung_phu"/); assert.doesNotMatch(aasForm, /diem_aas7/)

  const screeningPage = render('PatientScreeningPage', {}, { token: 'synthetic', user: { patient_id: '11' } })
  assert.match(screeningPage, /Sàng lọc báo động đỏ/); assert.match(screeningPage, /name="co_kho_tho_kho_khe_nghen_hong"/); assert.doesNotMatch(screeningPage, /115/)

  const staffExt = render('ExtendedProfileForm', {
    profile: { hamlet_address: '12 Pho Hue', commune_address: null, city_address: 'Ha Noi' },
    isPatient: false,
    onSaved() {},
  }, { token: 'synthetic', user: { staff_id: '7' } })
  assert.match(staffExt, /name="hamlet_address"/)
  assert.doesNotMatch(staffExt, /name="career"|name="health_insurance_number"|name="next_of_kin_phone"|name="work_place"|name="year_of_birth"/)

  const patientExt = render('ExtendedProfileForm', {
    profile: { hamlet_address: '12 Pho Hue', career: 'Khac', first_visit: '2026-12-01T08:00:00Z' },
    isPatient: true,
    onSaved() {},
  }, { token: 'synthetic', user: { patient_id: '11' } })
  assert.match(patientExt, /name="career"/)
  assert.match(patientExt, /Hoc sinh - Sinh vien/)
  assert.match(patientExt, /name="health_insurance_number"/)
  assert.match(patientExt, /name="next_of_kin_phone"/)
  const patientSummary = render('ProfileSummaryCard', {
    profile: { patient_info: { first_visit: '2026-12-01T08:00:00Z' } },
  }, { token: 'synthetic', user: { patient_id: '11' } })
  assert.match(patientSummary, /Khám lần đầu/)
  assert.match(patientSummary, /01\/12\/2026 15:00/)
  const dayOnlySummary = render('ProfileSummaryCard', {
    profile: { patient_info: { first_visit: null, first_visit_date: '2026-12-01' } },
  }, { token: 'synthetic', user: { patient_id: '11' } })
  assert.match(dayOnlySummary, /Khám lần đầu<\/dt><dd>01\/12\/2026<\/dd>/)
  const missingSummary = render('ProfileSummaryCard', {
    profile: { patient_info: { first_visit: null, first_visit_date: null } },
  }, { token: 'synthetic', user: { patient_id: '11' } })
  assert.match(missingSummary, /Khám lần đầu<\/dt><dd><\/dd>/)
  assert.doesNotMatch(patientExt, /name="work_place"|name="year_of_birth"/)

  const deniedUasWeek = render('UasWeeklySeverityCard', { patientId: '11' }, { token: 'synthetic', user: { staff_id: '7', allowed_actions: [] } })
  assert.equal(deniedUasWeek, '')
  const allowedUasWeek = render('UasWeeklySeverityCard', { patientId: '11' }, { token: 'synthetic', user: { patient_id: '11', allowed_actions: ['uas.read'] } })
  assert.match(allowedUasWeek, /Tổng hợp mức độ UAS7 7 ngày/)
  assert.match(allowedUasWeek, /name="uas_week_start_date"/)

  assert.equal(render('AccountSessionsPanel', { accountId: '2' }, { token: 't', user: { staff_id: '7', allowed_actions: ['accounts.read'] } }), '')
  const sessionsAllowed = render('AccountSessionsPanel', { accountId: '2' }, { token: 't', user: { staff_id: '7', allowed_actions: ['accounts.read', 'sessions.revoke'] } })
  assert.match(sessionsAllowed, /Phiên đăng nhập đang hoạt động/)
  assert.match(sessionsAllowed, /Đang tải dữ liệu/)

  assert.equal(render('PermissionCreateForm', { reload() {} }, { token: 't', user: { staff_id: '7', allowed_actions: ['permissions.read'] } }), '')
  const permCreate = render('PermissionCreateForm', { reload() {} }, { token: 't', user: { staff_id: '7', allowed_actions: ['permissions.write'] } })
  assert.match(permCreate, /Tạo quyền mới/)
  assert.match(permCreate, /name="name"/)
  const permEditor = render('PermissionEditor', { permission: { ma_quyen_han: '9', ten_quyen_han: 'custom_perm' }, reload() {} }, { token: 't', user: { staff_id: '7', allowed_actions: ['permissions.write'] } })
  assert.match(permEditor, /Lưu thay đổi quyền/)
  assert.match(permEditor, /Xóa quyền/)

  assert.equal(render('BranchCreateForm', { reload() {} }, { token: 't', user: { staff_id: '7', allowed_actions: ['facilities.read'] } }), '')
  const branchCreate = render('BranchCreateForm', { reload() {} }, { token: 't', user: { staff_id: '7', allowed_actions: ['accounts.write'] } })
  assert.match(branchCreate, /Thêm chi nhánh mới/)
  assert.match(branchCreate, /name="name"/); assert.match(branchCreate, /name="address"/); assert.match(branchCreate, /name="phone"/)

  assert.equal(render('AttachmentDeleteAction', { attachmentId: '31', writable: false, onDeleted() {} }), '')
  assert.match(render('AttachmentDeleteAction', { attachmentId: '31', writable: true, onDeleted() {} }), /Xóa ảnh đính kèm/)

  const episode = { ma_dot_ton_thuong_da: '41', ten_dot_ton_thuong_da: 'Đợt 1', chi_tiet_dot_ton_thuong: 'Ghi chú' }
  const location = { ma_vi_tri_ton_thuong: '51', vi_tri_co_the: 'Tay trái' }
  assert.equal(render('LesionEpisodeEditDelete', { episode, writable: false, onChanged() {} }), '')
  assert.equal(render('LesionLocationEditDelete', { location, writable: false, onChanged() {} }), '')
  assert.equal(render('LesionPhotoDeleteAction', { photoId: '61', writable: false, onDeleted() {} }), '')
  const epWrite = render('LesionEpisodeEditDelete', { episode, writable: true, onChanged() {} })
  assert.match(epWrite, /name="name"/); assert.match(epWrite, /Xóa đợt/)
  const locWrite = render('LesionLocationEditDelete', { location, writable: true, onChanged() {} })
  assert.match(locWrite, /name="body_part"/); assert.match(locWrite, /Xóa vị trí/)
  assert.match(render('LesionPhotoDeleteAction', { photoId: '61', writable: true, onDeleted() {} }), /Xóa ảnh tiến triển/)

  const emptyChart = render('ScoreSvgChart', { title: 'Biểu đồ UAS', dates: [], series: [], maxY: 6 })
  assert.match(emptyChart, /Chưa có dữ liệu điểm hợp lệ/)
  const zeroMaxChart = render('ScoreSvgChart', { title: 'Biểu đồ UAS', dates: ['2026-12-14'], series: [{ key: 'uas', label: 'UAS', color: '#0969da', values: [3] }], maxY: 0 })
  assert.match(zeroMaxChart, /Chưa có dữ liệu điểm hợp lệ/)
  const svgChart = render('ScoreSvgChart', {
    title: 'Biểu đồ UAS',
    dates: ['2026-12-14'],
    maxY: 6,
    series: [{ key: 'uas', label: 'UAS ngày', color: '#0969da', values: [3] }],
  })
  assert.match(svgChart, /<svg[^>]*role="img"/)
  assert.match(svgChart, /background-color:#0969da/)
  assert.doesNotMatch(svgChart, /NaN/)

  assert.equal(render('DoctorPatientSearchPanel', {}, { token: 't', user: { patient_id: '11', allowed_actions: ['patients.read'] } }), '')
  const docSearch = render('DoctorPatientSearchPanel', {}, { token: 't', user: { staff_id: '7', allowed_actions: ['patients.read'] } })
  assert.match(docSearch, /name="min_year"/); assert.match(docSearch, /name="max_year"/); assert.match(docSearch, /name="gender"/)
  assert.equal(render('DoctorCreatePatientForm', {}, { token: 't', user: { staff_id: '7', allowed_actions: ['patients.read', 'patients.write'] } }), '')
  assert.match(render('DoctorCreatePatientForm', {}, { token: 't', user: { staff_id: '7', role_name: 'bac_si', allowed_actions: ['patients.write'] } }), /Tạo tài khoản bệnh nhân tại quầy/)
  assert.match(render('DoctorCreatePatientForm', {}, { token: 't', user: { staff_id: '8', role_name: 'dieu_duong', allowed_actions: ['patients.write'] } }), /Tạo tài khoản bệnh nhân tại quầy/)
  assert.equal(render('DoctorCreatePatientForm', {}, { token: 't', user: { staff_id: '8', role_name: 'dieu_duong', allowed_actions: ['patients.read', 'accounts.write'] } }), '')
  const docCreate = render('DoctorCreatePatientForm', {}, { token: 't', user: { staff_id: '7', allowed_actions: ['accounts.write'] } })
  assert.match(docCreate, /Tạo tài khoản bệnh nhân/)
  assert.doesNotMatch(docCreate, /name="work_place"|name="year_of_birth"/)

  assert.match(render('RecordCancelAction', { record: { ma_ho_so: '21', ma_benh_nhan: '11', trang_thai: 'in_progress', assigned_to_current_doctor: true } }, { token: 't', user: { staff_id: '7', allowed_actions: ['records.write'] } }), /Hủy hồ sơ/)
  assert.match(render('RecordCancelAction', { record: { ma_ho_so: '21', ma_benh_nhan: '11', trang_thai: 'draft', has_visit: false } }, { token: 't', user: { patient_id: '11', allowed_actions: ['records.write'] } }), /Hủy hồ sơ/)
  assert.equal(render('RecordCancelAction', { record: { ma_ho_so: '21', ma_benh_nhan: '11', trang_thai: 'draft', has_visit: true } }, { token: 't', user: { patient_id: '11', allowed_actions: ['records.write'] } }), '')
  assert.equal(render('RecordCancelAction', { record: { ma_ho_so: '21', ma_benh_nhan: '11', trang_thai: 'completed', assigned_to_current_doctor: true } }, { token: 't', user: { staff_id: '7', allowed_actions: ['records.write'] } }), '')
  assert.equal(render('RecordCancelAction', { record: { ma_ho_so: '21', ma_benh_nhan: '11', trang_thai: 'completed' }, adminMode: true }, { token: 't', user: { staff_id: '1', role_name: 'admin', allowed_actions: ['accounts.write'] } }), '')
  assert.equal(render('RecordCancelAction', { record: { ma_ho_so: '21', trang_thai: 'cancelled', assigned_to_current_doctor: true } }, { token: 't', user: { staff_id: '7', allowed_actions: ['records.write'] } }), '')

  const mediaWritable = render('UploadForm', { path: '/medical-records/21/attachments', latch: { locked: false }, onFinished() {} })
  assert.match(mediaWritable, /name="batch_upload"/)

  const otherAccount = { account_id: '2', username: 'staff2', full_name: 'Staff 2', role_id: '2', is_active: true, branch_id: '9' }
  assert.match(render('AccountEditor', { account: otherAccount, reload() {} }, { token: 't', user: { account_id: '1', staff_id: '7', branch_id: '9', allowed_actions: ['accounts.write'] } }), /Xóa tài khoản/)
  assert.doesNotMatch(render('AccountEditor', { account: { ...otherAccount, account_id: '1' }, reload() {} }, { token: 't', user: { account_id: '1', staff_id: '7', branch_id: '9', allowed_actions: ['accounts.write'] } }), /Xóa tài khoản/)
  assert.equal(render('FacilityDeleteAction', { kind: 'rooms', id: '101', label: 'Phòng 1', onDeleted() {} }, { token: 't', user: { staff_id: '7', allowed_actions: ['facilities.write'] } }), '')
  assert.match(render('FacilityDeleteAction', { kind: 'rooms', id: '101', label: 'Phòng 1', onDeleted() {} }, { token: 't', user: { staff_id: '7', allowed_actions: ['accounts.write'] } }), /Xóa/)
  assert.match(render('RolePermissionEditor', { roleId: '2' }, { token: 't', user: { staff_id: '7', role_id: '1', allowed_actions: ['permissions.read', 'permissions.write'] } }), /Đang tải dữ liệu/)
  const adminAccountsOnly = render('AdminPage', {}, { token: 't', user: { staff_id: '7', allowed_actions: ['accounts.read'] } })
  assert.match(adminAccountsOnly, /Tài khoản bệnh nhân/)
  assert.doesNotMatch(adminAccountsOnly, /Vai trò/)
  const adminPermsOnly = render('AdminPage', {}, { token: 't', user: { staff_id: '7', allowed_actions: ['permissions.read'] } })
  assert.doesNotMatch(adminPermsOnly, /Tài khoản bệnh nhân/)
  const adminFac = render('FacilitiesPage', {}, { token: 't', user: { staff_id: '7', allowed_actions: ['accounts.read', 'accounts.write'] } })
  assert.match(adminFac, /Chi nhánh toàn hệ thống/)
  assert.match(adminFac, /Khoa chuyên môn toàn hệ thống/)
  assert.match(adminFac, /Phòng khám toàn hệ thống/)
  assert.doesNotMatch(render('FacilitiesPage', {}, { token: 't', user: { staff_id: '7', allowed_actions: ['facilities.read'] } }), /Chi nhánh toàn hệ thống/)
})

test('DB-62 auth UI: LoginPage links to /forgot-password and ForgotPasswordPage renders OTP request form', () => {
  const loginHtml = render('LoginPage', {}, null)
  assert.match(loginHtml, /href="\/forgot-password"/)
  const forgotHtml = render('ForgotPasswordPage', {}, null)
  assert.match(forgotHtml, /Quên mật khẩu/)
  assert.match(forgotHtml, /name="login"/)
  assert.match(forgotHtml, /Gửi mã OTP/)
  assert.doesNotMatch(forgotHtml, /qua SMS/)
})

test('DB-62 notifications UI: inbox renders filters and workspaces include Thông báo links', () => {
  const inbox = render('NotificationsPage', {}, { token: 't', user: { account_id: '20', patient_id: '11' } })
  assert.match(inbox, /Hộp thông báo/)
  assert.match(inbox, /name="unread_only"/)
  assert.match(inbox, /Đánh dấu đọc tất cả/)
  const staffNav = render('Workspace', {}, { token: 't', expiresAt: Date.now() + 60000, user: { staff_id: '7', full_name: 'Dr', allowed_actions: ['records.read'] } })
  assert.match(staffNav, /href="\/notifications"/)
  const patientNav = render('PatientWorkspace', {}, { token: 't', expiresAt: Date.now() + 60000, user: { patient_id: '11', full_name: 'BN' } })
  assert.match(patientNav, /href="\/portal\/notifications"/)
})

test('DB-62 medrec14 UI: RecordCancelAction supports admin soft-cancel mode and hides for cancelled records', () => {
  const adminCancel = render('RecordCancelAction', {
    record: { ma_ho_so: '21', trang_thai: 'in_progress' },
    adminMode: true,
  }, { token: 't', user: { staff_id: '7', allowed_actions: ['accounts.write'] } })
  assert.match(adminCancel, /Hủy hồ sơ \(Quản trị\)/)
  assert.doesNotMatch(adminCancel, /xóa vĩnh viễn/i)
  const adminCancelled = render('RecordCancelAction', {
    record: { ma_ho_so: '21', trang_thai: 'cancelled' },
    adminMode: true,
  }, { token: 't', user: { staff_id: '7', allowed_actions: ['accounts.write'] } })
  assert.equal(adminCancelled, '')
})

test('DB-62 lab requests UI: writable staff sees order form while read-only/patient view hides write form and gates on labs.read', () => {
  const staffHtml = render('LabRequestsPanel', { recordId: '21', recordType: 'MAN', writable: true }, { token: 't', user: { staff_id: '7', allowed_actions: ['labs.read', 'records.write'] } })
  assert.match(staffHtml, /Tạo phiếu chỉ định mới/)
  assert.match(staffHtml, /name="priority"/)
  const noLabPerm = render('LabRequestsPanel', { recordId: '21', recordType: 'MAN', writable: false }, { token: 't', user: { staff_id: '7', allowed_actions: ['records.read'] } })
  assert.equal(noLabPerm, '')
  const readOnlyHtml = render('LabRequestsPanel', { recordId: '21', recordType: 'MAN', writable: false }, { token: 't', user: { patient_id: '11', allowed_actions: ['labs.read'] } })
  assert.match(readOnlyHtml, /Phiếu chỉ định cận lâm sàng/)
  assert.doesNotMatch(readOnlyHtml, /Tạo phiếu chỉ định mới/)
})

test('DB-62 forms UI: TemplatesPage gates writes on catalogs.write and RecordAnswersPanel respects writable flag', () => {
  const readOnlyTpl = render('TemplatesPage', {}, { token: 't', user: { staff_id: '7', allowed_actions: ['catalogs.read'] } })
  assert.match(readOnlyTpl, /Biểu mẫu khám động/)
  assert.doesNotMatch(readOnlyTpl, /maubieu|phanmau/)
  assert.doesNotMatch(readOnlyTpl, /Tạo biểu mẫu nháp mới/)
  const writableTpl = render('TemplatesPage', {}, { token: 't', user: { staff_id: '7', allowed_actions: ['catalogs.read', 'catalogs.write'] } })
  assert.match(writableTpl, /Tạo biểu mẫu nháp mới/)
  const staffNav = render('Workspace', {}, { token: 't', expiresAt: Date.now() + 60000, user: { staff_id: '7', full_name: 'Dr', allowed_actions: ['catalogs.read'] } })
  assert.match(staffNav, /href="\/templates"/)
  const ansReadOnly = render('RecordAnswersPanel', { recordId: '21', writable: false }, { token: 't', user: { patient_id: '11' } })
  assert.match(ansReadOnly, /Câu trả lời biểu mẫu động/)
})

test('Clinical Precision UI: decorative SVG icons keep textContent clean, SectionJumpBar/StatusBadge render accessible navigation, [hidden] CSS guard is enforced and technical jargon is omitted', async () => {
  const baseCss = await readFile(new URL('../src/styles/base.css', import.meta.url), 'utf8')
  assert.match(baseCss, /\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/)

  const iconHtml = render('AppIcon', { name: 'records' })
  assert.match(iconHtml, /<svg[^>]*aria-hidden="true"/)
  assert.doesNotMatch(iconHtml, /<title|<text/)

  const jumpHtml = render('SectionJumpBar', {
    badges: ui.createElement(ui.RecordTypeBadge, { type: 'MAN' }),
    sections: [{ id: 'sec-a', label: 'Tóm tắt' }, null, { id: 'sec-b', label: 'Đơn thuốc' }],
  })
  assert.match(jumpHtml, /Mề đay mạn/)
  assert.match(jumpHtml, /href="#sec-a"/)
  assert.match(jumpHtml, /href="#sec-b"/)
  assert.match(jumpHtml, /Mở rộng các mục/)
  const readOnlyJumpHtml = render('SectionJumpBar', {
    allowToggleAll: false,
    sections: [{ id: 'sec-a', label: 'Tóm tắt' }],
  })
  assert.doesNotMatch(readOnlyJumpHtml, /Mở rộng các mục/)
  assert.match(render('RecordStatusBadge', { status: 'in_progress' }), /Đang khám/)

  const loginHtml = render('LoginPage', {}, null)
  const staffHtml = render('Workspace', {}, { token: 't', expiresAt: Date.now() + 60000, user: { staff_id: '7', full_name: 'Dr', allowed_actions: ['patients.read', 'records.read', 'records.write'] } })
  const portalHtml = render('PatientWorkspace', {}, { token: 't', expiresAt: Date.now() + 60000, user: { patient_id: '11', full_name: 'BN' } })
  const recordsListHtml = render('RecordsPage', {}, { token: 't', user: { staff_id: '7', role_name: 'bac_si', allowed_actions: ['records.read'] } })
  const wfCompleteHtml = render('RecordWorkflow', { record: { ma_ho_so: '21', trang_thai: 'in_progress', assigned_to_current_doctor: true } }, { token: 't', user: { staff_id: '7', role_name: 'bac_si', allowed_actions: ['records.write'] } })
  const uasWeekHtml = render('UasWeeklySeverityCard', { patientId: '11' }, { token: 't', user: { patient_id: '11', allowed_actions: ['uas.read'] } })
  const rxCancelHtml = render('PrescriptionCancelAction', { recordPath: '/medical-records/21', item: { ma_don_thuoc: '77', ma_phien_kham: '55', trang_thai_don: 'DANG_DIEU_TRI' } }, { token: 't', user: { staff_id: '7' } })
  const docCreateHtml = render('DoctorCreatePatientForm', {}, { token: 't', user: { staff_id: '7', allowed_actions: ['accounts.write'] } })
  const patientUsersHtml = render('PatientUsersPanel', {}, { token: 't', user: { staff_id: '7', allowed_actions: ['accounts.read'] } })

  assert.match(staffHtml, /aria-controls="staff-sidebar-drawer"/)
  assert.match(portalHtml, /aria-controls="patient-sidebar-drawer"/)

  for (const html of [loginHtml, staffHtml, portalHtml, recordsListHtml, wfCompleteHtml, uasWeekHtml, rxCancelHtml, docCreateHtml, patientUsersHtml]) {
    assert.doesNotMatch(html, /xóa token trong bộ nhớ|medrec04|uas701|PUT \/medical_records|Google Sheet|Slide 3|PUT \/admin\/users|lưu rỗng theo DB|trang_thai_don = HUY|6–72 byte/)
  }
})

test('4-role separation: Admin, Doctor, Nurse and Patient see only their authorized screens and actions', () => {
  const navOf = (html) => html.match(/<nav[^>]*>[\s\S]*?<\/nav>/)?.[0] || ''

  const doctorSession = {
    token: 't',
    expiresAt: Date.now() + 60000,
    user: {
      staff_id: '583',
      role_id: '2',
      role_name: 'bac_si',
      role_display_name: 'Bác sĩ',
      full_name: 'Trần Thị Mai',
      allowed_actions: [
        'catalogs.read', 'catalogs.write', 'facilities.read', 'labs.read',
        'lesions.write', 'media.read', 'media.write', 'patients.read',
        'patients.write', 'prescriptions.read', 'records.read', 'records.write',
        'uas.read', 'uas.write',
      ],
    },
  }
  const doctorWorkspace = render('Workspace', {}, doctorSession)
  assert.match(doctorWorkspace, /Bác sĩ/)
  const doctorNav = navOf(doctorWorkspace)
  assert.match(doctorNav, /href="\/emr"/)
  assert.match(doctorNav, /href="\/patients"/)
  assert.match(doctorNav, /href="\/templates"/)
  assert.match(doctorNav, /href="\/analytics"/)
  assert.match(doctorNav, /href="\/notifications"/)
  assert.match(doctorNav, /href="\/profile"/)
  assert.doesNotMatch(doctorNav, /href="\/admin"|href="\/system"|href="\/consultations\/queue"|href="\/medical-records"|href="\/facilities"|href="\/drugs"/)
  const doctorPatientsPage = render('PatientsPage', {}, doctorSession)
  assert.doesNotMatch(doctorPatientsPage, /Tạo tài khoản bệnh nhân tại quầy|href="\/consultations\/queue"/)
  assert.match(doctorPatientsPage, /Tiếp nhận bệnh nhân mới/)
  assert.match(render('AdminPage', {}, doctorSession), /chỉ dành cho Quản trị viên/)
  const doctorFacilities = render('FacilitiesPage', {}, doctorSession)
  assert.match(doctorFacilities, /Chế độ tra cứu danh bạ/)
  assert.doesNotMatch(doctorFacilities, /Thêm chi nhánh mới|Tạo khoa\/phòng|Tạo phòng khám/)

  const adminSession = {
    token: 't',
    expiresAt: Date.now() + 60000,
    user: {
      staff_id: '582',
      role_id: '1',
      role_name: 'admin',
      role_display_name: 'Quản trị viên',
      full_name: 'Lê Minh Quân',
      allowed_actions: [
        'accounts.read', 'accounts.write', 'catalogs.read', 'catalogs.write',
        'facilities.read', 'facilities.write', 'labs.read', 'patients.read',
        'patients.write', 'permissions.read', 'permissions.write',
        'prescriptions.read', 'records.read', 'records.write', 'sessions.revoke',
      ],
    },
  }
  const adminWorkspace = render('Workspace', {}, adminSession)
  assert.match(adminWorkspace, /Quản trị viên/)
  assert.match(navOf(adminWorkspace), /href="\/admin"/)
  assert.match(navOf(adminWorkspace), /href="\/medical-records"/)
  assert.doesNotMatch(navOf(adminWorkspace), /href="\/emr"|href="\/consultations\/queue"|href="\/patients"|href="\/system"/)
  const adminPageHtml = render('AdminPage', {}, adminSession)
  assert.match(adminPageHtml, /Tạo tài khoản nhân viên/)
  assert.match(adminPageHtml, /Tạo tài khoản bệnh nhân tại quầy/)
  assert.match(render('EmrWorkstationPage', {}, adminSession), /chỉ dành cho Bác sĩ điều trị/)
  assert.match(render('NewIntakePage', {}, adminSession), /chỉ dành cho vai trò Bác sĩ/)
  const adminRecordPageHtml = render('RecordPage', {}, adminSession)
  assert.match(adminRecordPageHtml, /Hủy hồ sơ nhầm/)
  assert.match(adminRecordPageHtml, /name="medical_record_id"/)
  assert.doesNotMatch(adminRecordPageHtml, /Thông tin hành chính hồ sơ|Đang tải dữ liệu/)

  const nurseSession = {
    token: 't',
    expiresAt: Date.now() + 60000,
    user: {
      staff_id: '584',
      role_id: '3',
      role_name: 'dieu_duong',
      role_display_name: 'Điều dưỡng',
      full_name: 'Phạm Thu Hà',
      allowed_actions: [
        'labs.read', 'lesions.write', 'media.read', 'media.write',
        'patients.read', 'patients.write', 'prescriptions.read',
        'records.read', 'records.write', 'uas.read', 'uas.write',
      ],
    },
  }
  const nurseWorkspace = render('Workspace', {}, nurseSession)
  assert.match(nurseWorkspace, /Điều dưỡng/)
  assert.match(navOf(nurseWorkspace), /Hàng đợi chờ khám/)
  assert.match(navOf(nurseWorkspace), /href="\/medical-records"/)
  assert.doesNotMatch(navOf(nurseWorkspace), /href="\/admin"|href="\/emr"|href="\/facilities"|href="\/drugs"|href="\/templates"|href="\/analytics"|href="\/system"/)
  assert.match(render('EmrWorkstationPage', {}, nurseSession), /dành cho Bác sĩ điều trị/)
  assert.match(render('FirstContactPage', {}, nurseSession), /chỉ dành cho vai trò Bác sĩ/)
  const nurseAnalyticsHtml = render('AnalyticsPage', {}, nurseSession)
  assert.match(nurseAnalyticsHtml, /role="alert"/)
  assert.doesNotMatch(nurseAnalyticsHtml, /Đang tải/)
  const readOnlyDrugs = render('DrugsPage', {}, { token: 't', user: { staff_id: '7', allowed_actions: ['catalogs.read'] } })
  assert.doesNotMatch(readOnlyDrugs, /intake-form|name="ten_thuoc"|name="ten_dac_diem"/)
  const defaultNotifications = render('NotificationsPage', { initialData: { items: [], total: 0, unread_count: 0 } }, doctorSession)
  assert.doesNotMatch(defaultNotifications, /Thiết bị nhận thông báo đẩy/)

  const zeroPermNurseSession = {
    token: 't',
    expiresAt: Date.now() + 60000,
    user: { staff_id: '585', role_id: '3', role_name: 'dieu_duong', full_name: 'ĐD Chưa cấp quyền', allowed_actions: [] },
  }
  for (const comp of ['PatientPage', 'RecordsPage', 'RecordPage', 'VisitPage', 'AnalyticsPage']) {
    const blockedHtml = render(comp, {}, zeroPermNurseSession)
    assert.match(blockedHtml, /role="alert"/, `${comp} should show upfront permission error`)
    assert.doesNotMatch(blockedHtml, /Đang tải dữ liệu|Đang tải phân tích/, `${comp} should not start remote fetch when unauthorized`)
  }
})

test('resolvePickerSelection preserves out-of-page defaultValue and DrugPicker keeps defaultValue when fallback input renders', async () => {
  const { resolvePickerSelection } = await import('../src/shared/ui/picker-selection.js')
  const roomSel = resolvePickerSelection(
    [{ ma_phong_kham: '1', ten_phong_kham: 'Phòng 1' }],
    'ma_phong_kham',
    '99',
    '',
    '#',
  )
  assert.deepEqual(roomSel, {
    selectValue: '99',
    fallbackOption: { value: '99', label: '#99 (đã chọn)' },
  })

  const drugSel = resolvePickerSelection(
    [{ ma_thuoc: 'CETIRIZINE_10MG', ten_thuoc: 'Cetirizine 10mg' }],
    'ma_thuoc',
    'DESLORATADINE_5MG',
    'DESLORATADINE_5MG · Desloratadine 5mg',
    '',
  )
  assert.deepEqual(drugSel, {
    selectValue: 'DESLORATADINE_5MG',
    fallbackOption: { value: 'DESLORATADINE_5MG', label: 'DESLORATADINE_5MG · Desloratadine 5mg' },
  })

  assert.equal(resolvePickerSelection([{ ma_phong_kham: '99' }], 'ma_phong_kham', '99').fallbackOption, null)
  assert.match(render('RoomPicker', { defaultValue: '99' }), /value="99"/)
  assert.match(render('DrugPicker', { name: 'drug', defaultValue: 'DESLORATADINE_5MG' }), /value="DESLORATADINE_5MG"/)
})
