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
  temporary = await mkdtemp(join(tmpdir(), 'mayday-topo-avatar-'))
  const modulePath = join(temporary, 'fixture.mjs')
  await writeFile(modulePath, chunk.code)
  ui = await import(pathToFileURL(modulePath).href)
})

after(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
})

function render(
  component,
  props,
  session = { token: 'synthetic-token', user: { staff_id: '7', account_id: '20', branch_id: '1', allowed_actions: ['accounts.read', 'accounts.write', 'facilities.read', 'facilities.write'] } },
  recoveryStore = ui.createRecoveryStore({ accountId: session?.user?.account_id || 'test' }),
) {
  const h = ui.createElement
  assert.equal(typeof ui[component], 'function', `Expected ${component} to be exported from render-fixture.js`)
  return ui.renderToStaticMarkup(
    h(
      ui.MemoryRouter,
      null,
      h(
        ui.SessionContext.Provider,
        { value: { session, signOut() {}, updateUser() {} } },
        h(ui.RecoveryContext.Provider, { value: recoveryStore }, h(ui[component], props)),
      ),
    ),
  )
}

test('FacilitiesPage and CatalogForm(rooms) expose department linkage and department filters', () => {
  const adminHtml = render('FacilitiesPage', {})
  assert.match(adminHtml, /Khoa trực thuộc/)
  assert.match(adminHtml, /name="department_id"/)

  const staffRoomForm = render('CatalogForm', { kind: 'rooms', reload() {} })
  assert.match(staffRoomForm, /name="ma_khoa_phong"/)
})

test('StaffCreateForm and StaffAssignForm expose department and room assignment controls', () => {
  const createHtml = render('StaffCreateForm', { reload() {} })
  assert.match(createHtml, /name="department_id"/)
  assert.match(createHtml, /name="room_id"/)

  const assignHtml = render('StaffAssignForm', {
    account: {
      account_id: '25',
      branch_id: '1',
      full_name: 'BS. Nguyễn Văn A',
      department_id: '10',
      department_name: 'Khoa Da liễu',
      room_id: '101',
      room_name: 'Phòng khám 101',
    },
    reload() {},
  })
  assert.match(assignHtml, /Phân công công tác/)
  assert.match(assignHtml, /name="department_id"/)
  assert.match(assignHtml, /name="room_id"/)
})

test('ProfileAvatarCard and ProfileSummaryCard render avatar controls and staff/patient clinical info without leaking internal keys', () => {
  const avatarHtml = render('ProfileAvatarCard', {
    fullName: 'BS. Trần Quốc Bảo',
    hasAvatar: true,
    onChanged() {},
  })
  assert.match(avatarHtml, /Ảnh đại diện/)
  assert.match(avatarHtml, /name="avatar"/)
  assert.match(avatarHtml, /Gỡ ảnh đại diện/)
  assert.doesNotMatch(avatarHtml, /cloudinary|mayday\//)

  const noAvatarHtml = render('ProfileAvatarCard', {
    fullName: 'Trần Quốc Bảo (QA)',
    hasAvatar: false,
    onChanged() {},
  })
  assert.doesNotMatch(noAvatarHtml, /Gỡ ảnh đại diện/)
  assert.match(noAvatarHtml, />TB<\/span>/)
  assert.doesNotMatch(noAvatarHtml, /<img\b/)

  const staffSummary = render('ProfileSummaryCard', {
    profile: {
      user_type: 'staff',
      role_name: 'Bác sĩ',
      staff_info: {
        branch_name: 'Cơ sở Bạch Mai',
        department_name: 'Khoa Da liễu - Dị ứng',
        room_name: 'Phòng khám Mề đay 201',
        specialty: 'Da liễu - Miễn dịch dị ứng',
      },
    },
  })
  assert.match(staffSummary, /Cơ sở Bạch Mai/)
  assert.match(staffSummary, /Khoa Da liễu - Dị ứng/)
  assert.match(staffSummary, /Phòng khám Mề đay 201/)

  const patientSummary = render('ProfileSummaryCard', {
    profile: {
      user_type: 'patient',
      patient_info: {
        year_of_birth: '1992',
        career: 'Can bo cong chuc',
        health_insurance_number: 'DN4010123456789',
        health_insurance_validate: '2027-12-31',
        first_visit: '2026-12-01',
        outpatient_start_date: '2026-12-01',
        outpatient_end_date: '2026-12-30',
      },
    },
  })
  assert.doesNotMatch(patientSummary, /Chưa có hồ sơ đang mở/)
  assert.match(patientSummary, /2026-12-01/)
  assert.match(patientSummary, /2026-12-30/)
})
