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
  temporary = await mkdtemp(join(tmpdir(), 'mayday-phase2-portal-security-'))
  const modulePath = join(temporary, 'fixture.mjs')
  await writeFile(modulePath, chunk.code)
  ui = await import(pathToFileURL(modulePath).href)
})

after(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
})

function render(component, props, session = null, initialEntries = ['/']) {
  const h = ui.createElement
  const store = ui.createRecoveryStore({ accountId: session?.user?.account_id || 'test-acc' })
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

test('NotificationsPage renders contextual action links by role, prominent stop_instructions box, and collapsible Push Devices panel', () => {
  const sampleItems = [
    {
      id: '501',
      type: 'DON_THUOC',
      title: 'Đơn thuốc mới cho hồ sơ #21',
      content: 'Bác sĩ đã kê đơn điều trị ngoại trú và hướng dẫn ngừng thuốc trước tái khám.',
      is_read: false,
      created_at: '2026-12-18T02:00:00Z',
      data: {
        medical_record_id: '21',
        stop_instructions: [
          {
            thuoc_can_ngung: 'Bilastine 20mg',
            thoi_gian_ngung_ngay: 5,
            ngung_tu_ngay: '2026-12-23',
          },
        ],
      },
    },
    {
      id: '502',
      type: 'NHAC_NHAT_KY',
      title: 'Nhắc ghi điểm UAS hôm nay',
      content: 'Vui lòng hoàn thành nhật ký triệu chứng hằng ngày.',
      is_read: true,
      created_at: '2026-12-18T01:00:00Z',
      data: { medical_record_id: '21' },
    },
  ]

  const patientDefaultHtml = render(
    'NotificationsPage',
    {
      initialData: { items: sampleItems, total: 2, unread_count: 1 },
    },
    {
      id: 'sess-pat',
      token: 'synthetic',
      expiresAt: Date.now() + 900000,
      user: {
        account_id: '8',
        patient_id: '11',
        staff_id: null,
        full_name: 'Nguyễn Thị Hoa',
      },
    },
    ['/portal/notifications'],
  )

  assert.match(patientDefaultHtml, /href="\/portal\/records\/21"/)
  assert.match(patientDefaultHtml, /href="\/portal\/uas\?record=21"/)
  assert.match(patientDefaultHtml, /Bilastine 20mg/)
  assert.match(patientDefaultHtml, /ngừng trước 5 ngày/i)
  assert.doesNotMatch(patientDefaultHtml, /Thiết bị nhận thông báo đẩy/i)

  const patientHtml = render(
    'NotificationsPage',
    {
      initialData: { items: sampleItems, total: 2, unread_count: 1 },
      showPushDevices: true,
      defaultDevicesOpen: true,
      initialDevices: {
        items: [
          {
            device_id: '901',
            app_code: 'DRMAYDAY_WEB',
            provider: 'WEB_PUSH',
            platform: 'WEB',
            token_preview: 'fcm_to...9a8b',
          },
        ],
      },
    },
    {
      id: 'sess-pat',
      token: 'synthetic',
      expiresAt: Date.now() + 900000,
      user: {
        account_id: '8',
        patient_id: '11',
        staff_id: null,
        full_name: 'Nguyễn Thị Hoa',
      },
    },
    ['/portal/notifications'],
  )

  assert.match(patientHtml, /Thiết bị nhận thông báo đẩy/i)
  assert.match(patientHtml, /fcm_to\.\.\.9a8b/)

  const staffHtml = render(
    'NotificationsPage',
    {
      initialData: { items: sampleItems.slice(0, 1), total: 1, unread_count: 1 },
    },
    {
      id: 'sess-staff',
      token: 'synthetic',
      expiresAt: Date.now() + 900000,
      user: {
        account_id: '1',
        staff_id: '7',
        full_name: 'BS. Minh',
        allowed_actions: ['records.read'],
      },
    },
    ['/notifications'],
  )

  assert.match(staffHtml, /href="\/emr\/21"/)
})

test('OwnSessionsCard renders Phiên hiện tại badge, device/IP metadata, and handles synthetic { items: [] } safely; RoleSessionPolicyForm renders TTL inputs with safety guard', () => {
  assert.equal(typeof ui.OwnSessionsCard, 'function')
  assert.equal(typeof ui.RoleSessionPolicyForm, 'function')

  const session = {
    id: 'sess-1',
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: {
      account_id: '1',
      person_id: '7',
      staff_id: '7',
      role_id: '3',
      branch_id: '9',
      full_name: 'BS. Minh',
      allowed_actions: ['permissions.read', 'permissions.write'],
    },
  }

  const sessionsHtml = render(
    'OwnSessionsCard',
    {
      initialSessions: {
        items: [
          {
            session_id: '101',
            platform: 'WEB',
            device_name: 'Chrome on Windows 11',
            last_ip: '203.113.10.22',
            created_at: '2026-12-18T00:00:00Z',
            last_active_at: '2026-12-18T03:15:00Z',
            expires_at: '2026-12-25T00:00:00Z',
            is_current: true,
          },
          {
            session_id: '102',
            platform: 'ANDROID',
            device_name: 'Samsung Galaxy S24',
            last_ip: '113.190.44.10',
            created_at: '2026-12-16T08:00:00Z',
            last_active_at: '2026-12-17T21:00:00Z',
            expires_at: '2026-12-30T08:00:00Z',
            is_current: false,
          },
        ],
      },
    },
    session,
  )

  assert.match(sessionsHtml, /Phiên hiện tại/)
  assert.match(sessionsHtml, /Chrome on Windows 11/)
  assert.match(sessionsHtml, /203\.113\.10\.22/)
  assert.match(sessionsHtml, /Samsung Galaxy S24/)

  // Review Focus #5: empty / synthetic { items: [], total: 0 } fallback renders cleanly
  const emptySessionsHtml = render('OwnSessionsCard', { initialSessions: { items: [], total: 0 } }, session)
  assert.match(emptySessionsHtml, /Thiết bị &amp; Phiên đăng nhập của tôi|Phiên đăng nhập đang hoạt động/i)

  // Editable target role != actor.role_id
  const policyHtml = render(
    'RoleSessionPolicyForm',
    {
      role: {
        ma_vai_tro: '4',
        ten_vai_tro: 'BENH_NHAN',
        ten_hien_thi: 'Bệnh nhân',
        thoi_han_refresh_token: '14 days',
        han_tuyet_doi_phien: '30 days',
        refresh_ttl_seconds: '1209600',
        absolute_ttl_seconds: '2592000',
      },
    },
    session,
  )
  assert.match(policyHtml, /name="refresh_ttl_days"/)
  assert.match(policyHtml, /name="absolute_ttl_days"/)
  assert.match(policyHtml, /value="14"/)
  assert.match(policyHtml, /value="30"/)
  assert.match(policyHtml, /Lưu thời hạn phiên/i)

  // Own role (ma_vai_tro === session.user.role_id) blocks self-modification
  const ownRoleHtml = render(
    'RoleSessionPolicyForm',
    {
      role: {
        ma_vai_tro: '3',
        ten_vai_tro: 'BAC_SI',
        ten_hien_thi: 'Bác sĩ',
      },
    },
    session,
  )
  assert.doesNotMatch(ownRoleHtml, /name="refresh_ttl_days"/)
  assert.match(ownRoleHtml, /vai trò.*đang sử dụng/i)
})

test('PatientCarePrintSheet renders demographics, active prescription items with EAACI step label, follow-up date, and stop-medication schedule for A4 printing', () => {
  assert.equal(typeof ui.PatientCarePrintSheet, 'function')

  const patientSession = {
    id: 'sess-pat',
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: {
      account_id: '8',
      patient_id: '11',
      full_name: 'Nguyễn Thị Hoa',
      phone: '0912345678',
      birth_date: '1992-05-14',
      allowed_actions: ['records.read', 'prescriptions.read', 'labs.read'],
    },
  }

  const sheetHtml = render(
    'PatientCarePrintSheet',
    {
      record: {
        ma_ho_so: '21',
        ma_benh_nhan: '11',
        loai_benh_an: 'MAN',
        trang_thai: 'in_progress',
        ngay_bat_dau_dieu_tri_ngoai_tru: '2026-12-01',
      },
      patientName: 'Nguyễn Thị Hoa',
      patientPhone: '0912345678',
      patientBirthDate: '1992-05-14',
      visits: [
        {
          ma_phien_kham: '55',
          lan_kham_thu: 2,
          ngay_kham: '2026-12-18',
          ngay_hen_tai_kham: '2027-01-15',
          dan_do: 'Uống thuốc đúng giờ, ghi nhật ký UAS7 đủ 7 ngày trước buổi tái khám.',
        },
      ],
      prescriptions: [
        {
          ma_don_thuoc: '77',
          ngay_ke_don: '2026-12-18',
          trang_thai_don: 'MOI_KE',
          items: [
            {
              ma_chi_tiet_don_thuoc: '78',
              ten_thuoc: 'Bilastine 20mg',
              lieu_dung: '2 viên/ngày (tăng liều gấp đôi)',
              thoi_gian_dung: '28 ngày',
              ma_ke_hoach_dieu_tri: 'BUOC_2_SGAH1_TANG_LIEU',
            },
          ],
          stop_instructions: [
            {
              ma_chi_dan_ngung: '91',
              thuoc_can_ngung: 'Bilastine 20mg',
              thoi_gian_ngung_ngay: 5,
              ngung_tu_ngay: '2027-01-10',
              muc_dich: 'Test kich thich',
              muc_dich_khac_ghi_ro: null,
            },
            {
              ma_chi_dan_ngung: '92',
              thuoc_can_ngung: 'Prednisolone 16mg',
              thoi_gian_ngung_ngay: 7,
              ngung_tu_ngay: '2027-01-08',
              muc_dich: 'Khac',
              muc_dich_khac_ghi_ro: 'Chuẩn bị test lẩy da dị nguyên',
            },
          ],
        },
      ],
    },
    patientSession,
  )

  assert.match(sheetHtml, /PHIẾU HƯỚNG DẪN ĐIỀU TRỊ/i)
  assert.match(sheetHtml, /Nguyễn Thị Hoa/)
  assert.match(sheetHtml, /0912345678/)
  assert.match(sheetHtml, /Bilastine 20mg/)
  assert.match(sheetHtml, /Bước 2 · Tăng liều sgAH1/)
  assert.match(sheetHtml, /2027-01-15/)
  assert.match(sheetHtml, /ngừng trước 5 ngày/i)
  assert.match(sheetHtml, /2027-01-10/)
  assert.match(sheetHtml, /Test kích thích \(CIndU\)/)
  assert.match(sheetHtml, /Chuẩn bị test lẩy da dị nguyên/)

  const recordContentHtml = render(
    'PatientRecordContent',
    {
      record: {
        ma_ho_so: '21',
        ma_benh_nhan: '11',
        loai_benh_an: 'MAN',
        trang_thai: 'in_progress',
        has_visit: true,
      },
      recordPath: '/medical-records/21',
    },
    patientSession,
  )
  assert.match(recordContentHtml, /In phiếu hướng dẫn điều trị/i)
})
