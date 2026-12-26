import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { nextRecordAction, validateStatusResponse } from '../src/features/medical-records/record-workflow.js'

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
  temporary = await mkdtemp(join(tmpdir(), 'mayday-record-wf-'))
  const modulePath = join(temporary, 'fixture.mjs')
  await writeFile(modulePath, chunk.code)
  ui = await import(pathToFileURL(modulePath).href)
})

after(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
})

function render(component, props, session, initialEntries = ['/medical-records']) {
  const h = ui.createElement
  const store = ui.createRecoveryStore({ accountId: session?.user?.account_id || 'wf-test' })
  return ui.renderToStaticMarkup(
    h(
      ui.MemoryRouter,
      { initialEntries },
      h(
        ui.SessionContext.Provider,
        { value: { session, signOut() {} } },
        h(ui.RecoveryContext.Provider, { value: store }, h(ui[component], props)),
      ),
    ),
  )
}

test('Web exposes only owner-approved forward transitions', () => {
  assert.deepEqual(nextRecordAction('draft'), { status: 'in_progress', label: 'Bắt đầu khám' })
  assert.deepEqual(nextRecordAction('in_progress'), { status: 'completed', label: 'Hoàn tất hồ sơ' })
  for (const status of ['completed', 'pending', 'cancelled', null, undefined, 'unknown']) {
    assert.equal(nextRecordAction(status), null)
  }
})

test('status response must match both the exact bigint ID and requested state', () => {
  const id = '9007199254740993'
  assert.deepEqual(validateStatusResponse({ id, status: 'completed' }, id, 'completed'), { id, status: 'completed' })
  for (const data of [null, {}, { id: '9007199254740992', status: 'completed' }, { id, status: 'in_progress' }, { id: 1, status: 'completed' }]) {
    assert.throws(() => validateStatusResponse(data, id, 'completed'), /tải lại hồ sơ/)
  }
})


test('dual-role user can cancel own unassigned draft medical record', async () => {
  const { canCancelRecord } = await import('../src/features/medical-records/record-workflow.js')
  assert.equal(canCancelRecord(
    { staff_id: '7', patient_id: '11', allowed_actions: ['records.write'] },
    { ma_ho_so: '21', ma_benh_nhan: '11', trang_thai: 'draft', has_visit: false, assigned_to_current_doctor: false },
  ), true)
  assert.equal(canCancelRecord(
    { staff_id: '7', patient_id: '11', allowed_actions: ['records.write'] },
    { ma_ho_so: '21', ma_benh_nhan: '12', trang_thai: 'draft', has_visit: false, assigned_to_current_doctor: false },
  ), false)
})

test('Bug #10 (Policy A2): Admin RecordsPage and RecordPage render AdminRecordCancelByIdForm without clinical list/detail reads', () => {
  assert.equal(typeof ui.AdminRecordCancelByIdForm, 'function')

  const adminSession = {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: {
      account_id: '1',
      staff_id: '1',
      role_name: 'admin',
      full_name: 'Quản trị viên',
      allowed_actions: ['accounts.read', 'accounts.write', 'records.read'],
    },
  }

  const recordsHtml = render('RecordsPage', {}, adminSession)
  assert.match(recordsHtml, /<h1>Hủy hồ sơ nhầm<\/h1>/)
  assert.match(recordsHtml, /name="medical_record_id"/)
  assert.match(recordsHtml, /pattern="\[1-9\]\[0-9\]\*"/)
  assert.match(recordsHtml, /name="reason"/)
  assert.match(recordsHtml, /maxLength="1000"|maxlength="1000"/)
  assert.doesNotMatch(recordsHtml, /Lọc hồ sơ/)
  assert.doesNotMatch(recordsHtml, /Đang tải dữ liệu/)
  assert.doesNotMatch(recordsHtml, /<table/)

  const cancelFormHtml = render('AdminRecordCancelByIdForm', { initialRecordId: '42' }, adminSession)
  assert.match(cancelFormHtml, /name="medical_record_id"/)
  assert.match(cancelFormHtml, /value="42"/)
  assert.match(cancelFormHtml, /name="reason"/)

  const adminNoWriteSession = {
    ...adminSession,
    user: { ...adminSession.user, allowed_actions: ['accounts.read', 'records.read'] },
  }
  assert.equal(render('AdminRecordCancelByIdForm', {}, adminNoWriteSession), '')
  const adminNoWritePage = render('RecordsPage', {}, adminNoWriteSession)
  assert.match(adminNoWritePage, /<h1>Hủy hồ sơ nhầm<\/h1>/)
  assert.match(adminNoWritePage, /role="alert"/)
  assert.doesNotMatch(adminNoWritePage, /name="medical_record_id"/)
  assert.doesNotMatch(adminNoWritePage, /Đang tải dữ liệu/)

  const adminDetailHtml = render('RecordPage', {}, adminSession, ['/medical-records/42'])
  assert.match(adminDetailHtml, /<h1>Hủy hồ sơ nhầm<\/h1>/)
  assert.match(adminDetailHtml, /name="medical_record_id"/)
  assert.doesNotMatch(adminDetailHtml, /Thông tin hành chính hồ sơ/)
  assert.doesNotMatch(adminDetailHtml, /Đang tải dữ liệu/)
})
