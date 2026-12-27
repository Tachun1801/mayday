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
  temporary = await mkdtemp(join(tmpdir(), 'mayday-nav-'))
  const modulePath = join(temporary, 'fixture.mjs')
  await writeFile(modulePath, chunk.code)
  ui = await import(pathToFileURL(modulePath).href)
})

after(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
})

function render(component, props, session) {
  const h = ui.createElement
  const store = ui.createRecoveryStore({ accountId: session?.user?.account_id || 'nav-test' })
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

test('Workspace renders Bàn khám EMR link, Ctrl+K quick search, live counter badges & staff assignment subtitle for authorized clinical staff and hides clinical actions when unauthorized', () => {
  const doctorSession = {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: {
      staff_id: '7',
      role_name: 'bac_si',
      full_name: 'BS. Nguyễn Văn Minh',
      allowed_actions: ['patients.read', 'patients.write', 'records.read', 'records.write'],
    },
  }
  const html = render(
    'Workspace',
    {
      countersOverride: {
        unread_notifications: 4,
        pending_queue_count: 2,
        active_records_count: 5,
        staff_assignment: {
          branch_name: 'Cơ sở Trung tâm',
          department_name: 'Khoa Da liễu - Miễn dịch',
          room_name: 'Phòng khám 102',
        },
      },
    },
    doctorSession,
  )

  assert.match(html, /class="workspace-topbar"/)
  assert.equal((html.match(/href="\/notifications"/g) || []).length, 1)
  assert.match(html, /href="\/emr"/)
  assert.match(html, /Bàn khám EMR/)
  assert.match(html, /class="quick-search-trigger"/)
  assert.match(html, /Khoa Da liễu - Miễn dịch · Phòng khám 102/)
  assert.match(html, /class="nav-count-badge[^"]*">2<\/span>/)
  assert.match(html, /class="nav-count-badge[^"]*">4<\/span>/)

  // Admin-only staff without clinical read permissions must not see /emr or Ctrl+K search
  const adminOnlySession = {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: {
      staff_id: '1',
      full_name: 'Quản trị viên',
      allowed_actions: ['accounts.read', 'permissions.read'],
    },
  }
  const adminHtml = render('Workspace', {}, adminOnlySession)
  assert.doesNotMatch(adminHtml, /href="\/emr"/)
  assert.doesNotMatch(adminHtml, /class="quick-search-trigger"/)
})

test('QuickSearchModal renders accessible dialog, scoped patient/record links and global intake fallback link', () => {
  assert.equal(typeof ui.QuickSearchModal, 'function')
  const doctorSession = {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: {
      staff_id: '7',
      role_name: 'bac_si',
      full_name: 'BS. Minh',
      allowed_actions: ['patients.read', 'patients.write', 'records.read', 'records.write'],
    },
  }
  const html = render(
    'QuickSearchModal',
    {
      open: true,
      onClose() {},
      initialResults: {
        patients: [
          { patient_id: '11', full_name: 'Nguyễn Thị Hoa', phone: '0988800004', ma_his: 'HIS-01' },
        ],
        records: [
          {
            record_id: '21',
            patient_id: '11',
            full_name: 'Nguyễn Thị Hoa',
            loai_benh_an: 'MAN',
            trang_thai: 'in_progress',
            has_visit: true,
            worklist_state: 'in_progress',
          },
          {
            record_id: '25',
            patient_id: '15',
            full_name: 'Lê Văn Bình',
            loai_benh_an: 'CAP',
            trang_thai: 'pending',
            has_visit: false,
            worklist_state: 'pending',
          },
        ],
      },
    },
    doctorSession,
  )

  assert.match(html, /role="dialog"/)
  assert.match(html, /Hồ sơ bệnh án được phân công \(1\)/)
  assert.match(html, /Hồ sơ chờ tiếp nhận \(1\)/)
  assert.match(html, /HIS HIS-01/)
  assert.match(html, /href="\/emr\/21"/)
  assert.doesNotMatch(html, /href="\/medical-records\/21"/)
  assert.doesNotMatch(html, /href="\/emr\/25"/)
  assert.doesNotMatch(html, /href="\/medical-records\/25"/)
  assert.match(html, /href="\/consultations\/queue"/)
  assert.match(html, /href="\/patients\/11"/)
  assert.match(html, /href="\/patients"/)

  const nurseHtml = render(
    'QuickSearchModal',
    {
      open: true,
      onClose() {},
      initialResults: {
        patients: [],
        records: [{ record_id: '21', patient_id: '11', full_name: 'Nguyễn Thị Hoa', loai_benh_an: 'MAN', trang_thai: 'in_progress', has_visit: true }],
      },
    },
    { token: 'synthetic', expiresAt: Date.now() + 900000, user: { staff_id: '8', role_name: 'dieu_duong', full_name: 'ĐD Lan', allowed_actions: ['patients.read', 'records.read'] } },
  )
  assert.match(nurseHtml, /href="\/medical-records\/21"/)
  assert.doesNotMatch(nurseHtml, /href="\/emr\/21"/)

  const visitFormHtml = render('VisitCreateForm', { patientPath: '/patients/11', reload() {} }, doctorSession)
  assert.match(visitFormHtml, /value="TUY_CHINH"/)
})

test('isStaffPathCompatible blocks cross-role redirects across all staff routes and protocol-relative paths', async () => {
  const { isStaffPathCompatible } = await import('../src/features/auth/session.js')
  const doctor = { staff_id: '7', role_name: 'bac_si', allowed_actions: ['patients.read', 'records.read', 'catalogs.read'] }
  const nurse = { staff_id: '8', role_name: 'dieu_duong', allowed_actions: ['patients.read', 'records.read'] }
  const admin = { staff_id: '1', role_name: 'admin', allowed_actions: ['accounts.read', 'facilities.read', 'catalogs.read', 'records.read'] }

  assert.equal(isStaffPathCompatible(nurse, '/emr/216'), false)
  assert.equal(isStaffPathCompatible(nurse, '/facilities'), false)
  assert.equal(isStaffPathCompatible(nurse, '/drugs'), false)
  assert.equal(isStaffPathCompatible(nurse, '/templates'), false)
  assert.equal(isStaffPathCompatible(nurse, '/medical-records/21/visits/55'), false)
  assert.equal(isStaffPathCompatible(nurse, '/medical-records'), true)
  assert.equal(isStaffPathCompatible(nurse, '/patients'), true)

  assert.equal(isStaffPathCompatible(admin, '/patients'), false)
  assert.equal(isStaffPathCompatible(admin, '/medical-records/21/visits/55'), false)
  assert.equal(isStaffPathCompatible(admin, '/facilities'), true)
  assert.equal(isStaffPathCompatible(admin, '/drugs'), true)

  assert.equal(isStaffPathCompatible(doctor, '/emr/216'), true)
  assert.equal(isStaffPathCompatible(doctor, '/medical-records/21/visits/55'), true)
  assert.equal(isStaffPathCompatible(doctor, '//evil.example'), false)
})

test('Task 9: shared RBAC predicates align session.js/App/QuickSearch/VisitPage/AccountEditor and suppress post-logout redirect leakage', async () => {
  const { readFile } = await import('node:fs/promises')
  const { canAccessEmr, canAccessQueue, canAccessAnalytics, canAccessFacilities, isStaffPathCompatible } = await import('../src/features/auth/session.js')
  const adminAccountsOnly = { staff_id: '1', role_name: 'admin', allowed_actions: ['accounts.read'] }
  assert.equal(canAccessFacilities(adminAccountsOnly), true)
  assert.equal(isStaffPathCompatible(adminAccountsOnly, '/facilities'), true)
  assert.equal(canAccessAnalytics(adminAccountsOnly), true)
  assert.equal(isStaffPathCompatible(adminAccountsOnly, '/analytics'), true)
  assert.equal(canAccessQueue(adminAccountsOnly), false)
  assert.equal(canAccessEmr(adminAccountsOnly), false)

  const loginSrc = await readFile(new URL('../src/features/auth/LoginPage.jsx', import.meta.url), 'utf8')
  assert.match(loginSrc, /!logoutNotice/)
  const appSrc = await readFile(new URL('../src/app/App.jsx', import.meta.url), 'utf8')
  assert.match(appSrc, /navigate\('\/login',\s*\{\s*replace:\s*true,\s*state:\s*null\s*\}\)/)
  const portalSrc = await readFile(new URL('../src/features/patient-portal/PatientPortal.jsx', import.meta.url), 'utf8')
  assert.match(portalSrc, /navigate\('\/login',\s*\{\s*replace:\s*true,\s*state:\s*null\s*\}\)/)

  // AccountEditor read-only check when user lacks accounts.write
  const readOnlyAdminSession = {
    id: 's-ro',
    token: 't',
    expiresAt: Date.now() + 60000,
    user: { account_id: '1', staff_id: '1', branch_id: '9', role_name: 'admin', allowed_actions: ['accounts.read'] },
  }
  const editorHtml = render('AccountEditor', {
    account: { account_id: '2', full_name: 'BS Test', branch_id: '9', role_id: '2', is_active: true },
    reload() {},
  }, readOnlyAdminSession)
  assert.doesNotMatch(editorHtml, /<button[^>]*type="submit"/)

  // VisitPage blocks admin and dieu_duong
  const nurseSession = {
    id: 's-n',
    token: 't',
    expiresAt: Date.now() + 60000,
    user: { account_id: '8', staff_id: '8', role_name: 'dieu_duong', allowed_actions: ['records.read', 'records.write'] },
  }
  const visitHtml = render('VisitPage', {}, nurseSession, ['/medical-records/21/visits/55'])
  assert.match(visitHtml, /không có quyền/)

  // QuickSearchModal uses shared canAccessQueue / canAccessEmr predicates (read-only nurse without patients.write gets Chi tiết hồ sơ, not /consultations/queue)
  const nurseModal = render('QuickSearchModal', {
    open: true,
    onClose() {},
    initialResults: {
      patients: [],
      records: [{ record_id: '90', full_name: 'BN Chờ', loai_benh_an: 'CAP', trang_thai: 'draft', has_visit: false }],
    },
  }, nurseSession)
  assert.doesNotMatch(nurseModal, /\/consultations\/queue/)
  assert.match(nurseModal, /\/medical-records\/90/)

  // SessionProvider + LoginPage isolate location.state.from across users after automatic 401/expiry sign-out
  const providerSrc = await readFile(new URL('../src/features/auth/SessionProvider.jsx', import.meta.url), 'utf8')
  assert.match(providerSrc, /setLastSignedOut\(\{/)
  assert.match(providerSrc, /lastSignedOut/)
  assert.match(loginSrc, /lastSignedOut\.userInitiated/)
  assert.match(loginSrc, /lastSignedOut\.accountId/)
})

test('S1-08: AdminPage and FacilitiesPage block bac_si and dieu_duong even if over-granted accounts/facilities permissions', () => {
  const overGrantedDoctor = {
    id: 's-doc-over',
    token: 't',
    expiresAt: Date.now() + 60000,
    user: {
      account_id: '5', staff_id: '5', branch_id: '1', role_name: 'bac_si',
      allowed_actions: ['accounts.read', 'accounts.write', 'permissions.read', 'permissions.write', 'facilities.read', 'facilities.write'],
    },
  }
  const adminHtml = render('AdminPage', {}, overGrantedDoctor)
  assert.match(adminHtml, /role="alert"/)
  assert.doesNotMatch(adminHtml, /Tài khoản nhân viên/)
  assert.doesNotMatch(adminHtml, /Vai trò &amp; Quyền hạn/)

  const facHtml = render('FacilitiesPage', {}, overGrantedDoctor)
  assert.match(facHtml, /Chế độ tra cứu danh bạ/)
  assert.doesNotMatch(facHtml, /Thêm chi nhánh mới|Tạo khoa\/phòng|Tạo phòng khám/)

  const nurseOverGranted = {
    ...overGrantedDoctor,
    user: { ...overGrantedDoctor.user, role_name: 'dieu_duong', allowed_actions: ['accounts.read', 'accounts.write', 'facilities.write'] },
  }
  assert.match(render('FacilitiesPage', {}, nurseOverGranted), /role="alert"/)

  // S3-#22 & S3-#2: accounts.write without accounts.read does NOT grant admin mode on FacilitiesPage, and wrapper uses facilities-page class
  const writeOnlySession = {
    ...overGrantedDoctor,
    user: { account_id: '6', staff_id: '6', branch_id: '1', role_name: 'custom_clerk', allowed_actions: ['accounts.write', 'facilities.read'] },
  }
  const writeOnlyHtml = render('FacilitiesPage', {}, writeOnlySession)
  assert.match(writeOnlyHtml, /class="facilities-page"/)
  assert.doesNotMatch(writeOnlyHtml, /Thêm chi nhánh mới/)
  assert.equal(render('BranchCreateForm', { reload() {} }, overGrantedDoctor), '')

  // S2-01 (Option A): Admin with records.read/patients.read does NOT see clinical Ctrl+K quick-search trigger
  const adminWithClinicalPerms = {
    id: 's-admin-full',
    token: 't',
    expiresAt: Date.now() + 60000,
    user: {
      account_id: '1', staff_id: '1', branch_id: '1', role_name: 'admin',
      allowed_actions: ['accounts.read', 'accounts.write', 'permissions.read', 'patients.read', 'records.read'],
    },
  }
  assert.doesNotMatch(render('Workspace', {}, adminWithClinicalPerms), /quick-search-trigger/)
})

test('S3 runtime SSR: DataTable emptyMessage, UasCycleCreateForm disable, AdminPage sessions.revoke gate, PatientUsersPanel limit selector, and non-nested PasswordInput labels', () => {
  const emptyHtml = render('DataTable', {
    items: [],
    columns: [['id', 'Mã']],
    idField: 'id',
    emptyMessage: 'Chưa có bệnh nhân nào được phân công trực tiếp.',
  })
  assert.match(emptyHtml, /Chưa có bệnh nhân nào được phân công trực tiếp\./)

  const uasCycleHtml = render('UasCycleCreateForm', {
    record: { ma_ho_so: '21' },
    patientId: '11',
    activeDay: '2026-12-27',
    hasEligibleCycle: true,
    onCreated() {},
    reload() {},
  }, { token: 'synthetic', expiresAt: Date.now() + 900000, user: { patient_id: '11', allowed_actions: ['uas.write'] } })
  assert.match(uasCycleHtml, /<button type="submit" disabled=""[^>]*>Đã có chu kỳ phủ ngày hôm nay<\/button>/)

  const adminWithoutSessions = render('AdminPage', {}, {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: { staff_id: '1', role_name: 'admin', allowed_actions: ['accounts.read', 'permissions.read'] },
  })
  assert.doesNotMatch(adminWithoutSessions, /id="adm-sessions"/)
  assert.doesNotMatch(adminWithoutSessions, /Phiên đăng nhập/)

  const adminWithSessions = render('AdminPage', {}, {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: { staff_id: '1', role_name: 'admin', allowed_actions: ['accounts.read', 'permissions.read', 'sessions.revoke'] },
  })
  assert.match(adminWithSessions, /id="adm-sessions"/)
  assert.match(adminWithSessions, /Phiên đăng nhập/)

  const patientUsersHtml = render('PatientUsersPanel', {}, {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: { staff_id: '1', role_name: 'admin', allowed_actions: ['accounts.read'] },
  })
  assert.match(patientUsersHtml, /<option value="10">10 dòng<\/option>/)
  assert.match(patientUsersHtml, /<option value="50">50 dòng<\/option>/)

  const loginHtml = render('LoginPage', {}, null)
  assert.match(loginHtml, /<label for="password">Mật khẩu[^<]*<span[^>]*>\*<\/span><\/label><div class="password-input-wrap">/)
  const signupHtml = render('SignupPage', {}, null)
  assert.match(signupHtml, /<label for="signup-password">[^<]*<span[^>]*>\*<\/span><\/label><div class="password-input-wrap">/)
})

test('Bug #10 & #22: Workspace hides /emr and /analytics for custom staff roles and gates Admin Hủy hồ sơ nhầm link on accounts.write', () => {
  const customRoleSession = {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: {
      staff_id: '42',
      role_name: 'tro_ly_kham',
      full_name: 'Trợ lý Khám',
      allowed_actions: ['patients.read', 'patients.write', 'records.read', 'records.write', 'facilities.read'],
    },
  }
  const customNavHtml = render('Workspace', {}, customRoleSession)
  assert.doesNotMatch(customNavHtml, /href="\/emr"/)
  assert.doesNotMatch(customNavHtml, /href="\/analytics"/)
  assert.match(customNavHtml, /href="\/patients"/)
  assert.match(customNavHtml, /href="\/consultations\/queue"/)

  // Custom role is blocked on treating-doctor pages and analytics
  assert.match(render('EmrWorkstationPage', {}, customRoleSession), /role="alert"/)
  assert.match(render('NewIntakePage', {}, customRoleSession), /role="alert"/)
  assert.match(render('FirstContactPage', {}, customRoleSession), /role="alert"/)
  assert.match(render('AnalyticsPage', {}, customRoleSession), /role="alert"/)

  // Admin with accounts.write (even without records.read) sees "Hủy hồ sơ nhầm" -> /medical-records
  const adminWithCancel = {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: {
      staff_id: '1',
      role_name: 'admin',
      full_name: 'Quản trị viên',
      allowed_actions: ['accounts.read', 'accounts.write'],
    },
  }
  const adminCancelNav = render('Workspace', {}, adminWithCancel)
  assert.match(adminCancelNav, /href="\/medical-records"[^>]*>[\s\S]*?Hủy hồ sơ nhầm/)
  assert.doesNotMatch(adminCancelNav, /href="\/emr"/)

  // Admin with records.read but WITHOUT accounts.write does NOT see /medical-records
  const adminNoCancel = {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: {
      staff_id: '1',
      role_name: 'admin',
      full_name: 'Quản trị viên chỉ đọc',
      allowed_actions: ['accounts.read', 'records.read'],
    },
  }
  assert.doesNotMatch(render('Workspace', {}, adminNoCancel), /href="\/medical-records"/)

  // Admin blocked EMR notice references Hủy hồ sơ nhầm by ID
  const adminEmrHtml = render('EmrWorkstationPage', {}, adminWithCancel)
  assert.match(adminEmrHtml, /hủy hồ sơ tạo nhầm theo mã hồ sơ tại mục Hủy hồ sơ nhầm/)
})

test('Final polish: PatientsPage restricts canEditPatient to doctors and nurses and MediaPanel gates canAnalyzeAi on doctor write rights', async () => {
  const { readFile } = await import('node:fs/promises')
  const patientsSrc = await readFile(new URL('../src/features/patients/PatientsPage.jsx', import.meta.url), 'utf8')
  assert.match(patientsSrc, /const canEditPatient = Boolean\(user\?\.staff_id && \(isDoctorRole\(user\) \|\| isNurseRole\(user\)\) && hasAllowedAction\(user, 'patients\.write'\)\)/)

  const recordsSrc = await readFile(new URL('../src/features/medical-records/RecordsPage.jsx', import.meta.url), 'utf8')
  assert.match(recordsSrc, /<MediaPanel[^>]*canAnalyzeAi=\{canDoctorWrite\}/)

  const emrSrc = await readFile(new URL('../src/features/emr/EmrWorkstationPage.jsx', import.meta.url), 'utf8')
  assert.match(emrSrc, /<MediaPanel[\s\S]*?canAnalyzeAi=\{canRecordsWrite\}/)

  const historySrc = await readFile(new URL('../src/features/medical-records/ClinicalHistory.jsx', import.meta.url), 'utf8')
  assert.match(historySrc, /if \(!canAccessEmr\(session\?\.user\)\)/)
  assert.doesNotMatch(historySrc, /isAdminRole|isNurseRole/)
})
