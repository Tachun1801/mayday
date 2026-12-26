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
  temporary = await mkdtemp(join(tmpdir(), 'mayday-gallery-portal-'))
  const modulePath = join(temporary, 'fixture.mjs')
  await writeFile(modulePath, chunk.code)
  ui = await import(pathToFileURL(modulePath).href)
})

after(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
})

function render(component, props, session = {
  token: 'synthetic',
  user: { account_id: '20', staff_id: '7', patient_id: '11', role_name: 'bac_si', full_name: 'Test User', allowed_actions: ['records.read', 'media.read', 'uas.write'] },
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

test('MediaGalleryView renders category filters, BN tải / BS chụp badges, 2-image comparison tray & AI analysis action, and revokes tracked blob URLs cleanly', async () => {
  assert.equal(typeof ui.MediaGalleryView, 'function')
  const { revokeTrackedObjectUrls } = await import('../src/features/media/media-gallery-urls.js')

  const revoked = []
  const tracked = new Map([
    ['31', 'blob:http://127.0.0.1/uuid-31'],
    ['32', 'blob:http://127.0.0.1/uuid-32'],
  ])
  revokeTrackedObjectUrls(tracked, (url) => revoked.push(url))
  assert.deepEqual(revoked, ['blob:http://127.0.0.1/uuid-31', 'blob:http://127.0.0.1/uuid-32'])
  assert.equal(tracked.size, 0)

  const html = render('MediaGalleryView', {
    attachmentsPath: '/medical-records/21/attachments',
    initialCompareIds: ['31', '32'],
    items: [
      {
        id: '31',
        ten_tep_goc: 'vet-san-ngay-1.png',
        dinh_dang_tep: 'png',
        dung_luong_byte: '204800',
        phan_loai_muc_dich: 'ANH_TON_THUONG',
        mo_ta_tep: 'Cẳng tay ngày 1',
        uploaded_by_role: 'patient',
        thoi_diem_tao: '2026-12-15T08:00:00Z',
      },
      {
        id: '32',
        ten_tep_goc: 'vet-san-tai-kham.png',
        dinh_dang_tep: 'png',
        dung_luong_byte: '184320',
        phan_loai_muc_dich: 'ANH_TON_THUONG',
        mo_ta_tep: 'Cẳng tay tái khám',
        uploaded_by_role: 'staff',
        thoi_diem_tao: '2026-12-18T08:00:00Z',
      },
    ],
  })

  const patientGalleryHtml = render('MediaGalleryView', {
    attachmentsPath: '/medical-records/21/attachments',
    canAnalyzeAi: false,
    showUploaderRoleBadge: false,
    items: [
      {
        id: '32',
        ten_tep_goc: 'vet-san-tai-kham.png',
        dinh_dang_tep: 'png',
        dung_luong_byte: '184320',
        phan_loai_muc_dich: 'ANH_TON_THUONG',
        uploaded_by_role: 'staff',
      },
    ],
  })
  assert.doesNotMatch(patientGalleryHtml, /Phân tích AI/)
  assert.doesNotMatch(patientGalleryHtml, /BS chụp/)
  assert.match(html, /BN tải/)
  assert.match(html, /BS chụp/)
  assert.match(html, /Khay đối chiếu 2 ảnh tiến triển/)
  assert.match(html, /Phân tích AI/)
  assert.match(html, /tham khảo/i)
})

test('PatientTodayDashboard renders UAS7 cycle dots & prominent stop-medication follow-up alert, and DailyUasForm renders visual 0..3 severity cards', () => {
  assert.equal(typeof ui.PatientTodayDashboard, 'function')
  const dashHtml = render('PatientTodayDashboard', {
    dashboard: {
      today: '2026-12-18',
      active_man_record_id: '21',
      records_summary: [{ ma_ho_so: '21', loai_benh_an: 'MAN', trang_thai: 'in_progress' }],
      uas_today: {
        scored_today: false,
        entry: null,
        active_cycle: {
          cycle_id: '44',
          ngay_bat_dau: '2026-12-15',
          ngay_ket_thuc: '2026-12-21',
          trang_thai_chu_ky: 'DANG_THEO_DOI',
          days_recorded: 3,
        },
      },
      aas_today: { scored_today: false, entry: null },
      upcoming_follow_ups: [
        {
          record_id: '21',
          visit_id: '55',
          loai_benh_an: 'MAN',
          ngay_hen_tai_kham: '2026-12-25',
          days_until: 7,
          doctor_name: 'BS. Lê Văn B',
          stop_instructions: [
            { thuoc_can_ngung: 'Bilastine 20mg', thoi_gian_ngung_ngay: 5, muc_dich: 'Test huyet thanh tu than' },
          ],
        },
      ],
      unread_notifications_count: 2,
    },
  })

  assert.match(dashHtml, /2026-12-25/)
  assert.match(dashHtml, /Bilastine 20mg/)
  assert.match(dashHtml, /5 ngày/)
  assert.match(dashHtml, /href="\/portal\/uas\?record=21"/)
  assert.match(dashHtml, /AAS/)
  assert.match(dashHtml, /1 hồ sơ/)

  const errDashHtml = render('PatientTodayDashboard', { dashboard: null, error: 'Không tải được tóm tắt hôm nay.' })
  assert.match(errDashHtml, /role="alert"/)
  assert.match(errDashHtml, /Không tải được tóm tắt hôm nay/)

  const uasHtml = render('DailyUasForm', {
    record: { ma_ho_so: '21' },
    activeDay: '2026-12-18',
    cycles: [],
    onSaved() {},
    reload() {},
    changeRecord() {},
  })
  assert.match(uasHtml, /name="hss"/)
  assert.match(uasHtml, /name="iss"/)
  assert.doesNotMatch(uasHtml, /<select[^>]+name="hss"/)
  assert.doesNotMatch(uasHtml, /<select[^>]+name="iss"/)
  assert.match(uasHtml, /uas-severity-card/)

  const dualWorkspaceHtml = render('PatientWorkspace', {}, {
    id: 'sess-dual',
    token: 'synthetic',
    expiresAt: Date.now() + 60_000,
    user: { account_id: '20', staff_id: '7', patient_id: '11', role_name: 'bac_si', full_name: 'BS Dual', allowed_actions: ['records.read', 'patients.read'] },
  })
  assert.match(dualWorkspaceHtml, /href="\/emr"/)
  assert.doesNotMatch(dualWorkspaceHtml, /href="\/patients"/)
})

test('TemplateLivePreview dynamically hides and reveals conditional child questions based on preview answers', () => {
  assert.equal(typeof ui.TemplateLivePreview, 'function')
  const template = {
    ten_mau: 'Mẫu sàng lọc mề đay',
    phan: [
      {
        ma_phan: '1',
        tieu_de: 'Phần 1',
        cau_hoi: [
          { ma_cau_hoi: '1', ma_code: 'CO_PHU_MACH', noi_dung: 'Bệnh nhân có phù mạch không?', loai: 'CO_KHONG', bat_buoc: true },
          {
            ma_cau_hoi: '2',
            ma_code: 'VI_TRI_PHU_MACH',
            noi_dung: 'Vị trí phù mạch thường gặp',
            loai: 'CHU',
            ma_code_cau_hoi_cha: 'CO_PHU_MACH',
            dieu_kien_hien_thi: { equals: true },
          },
        ],
      },
    ],
  }

  const hiddenHtml = render('TemplateLivePreview', {
    template,
    initialAnswers: { CO_PHU_MACH: false },
  })
  assert.match(hiddenHtml, /Bệnh nhân có phù mạch không\?/)
  assert.doesNotMatch(hiddenHtml, /Vị trí phù mạch thường gặp/)

  const shownHtml = render('TemplateLivePreview', {
    template,
    initialAnswers: { CO_PHU_MACH: true },
  })
  assert.match(shownHtml, /Vị trí phù mạch thường gặp/)
})

test('S2-10: PatientCarePrintSheet supports preview mode class for interactive A4 preview modal', () => {
  const rec = { ma_ho_so: '21', ma_benh_nhan: '11', loai_benh_an: 'MAN' }
  const previewHtml = render('PatientCarePrintSheet', { record: rec, patientName: 'Nguyễn Thị Hoa', preview: true })
  assert.match(previewHtml, /class="emr-print-sheet emr-print-sheet--preview patient-care-print-sheet"/)

  const printOnlyHtml = render('PatientCarePrintSheet', { record: rec, patientName: 'Nguyễn Thị Hoa' })
  assert.match(printOnlyHtml, /class="emr-print-sheet patient-care-print-sheet"/)
  assert.doesNotMatch(printOnlyHtml, /emr-print-sheet--preview/)
})

test('S3-03 & S3-04: formatUploaderRoleBadge maps VN DB roles, UploadForm uses Vietnamese sr-only file picker, formatAttachmentChoiceLabel includes ID/desc, and AI 503 error is Vietnamese', async () => {
  const { formatUploaderRoleBadge, formatAttachmentChoiceLabel } = await import('../src/shared/ui/clinical-labels.js')
  const { analyzeAttachmentAi } = await import('../src/features/media/media-gallery-urls.js')

  assert.deepEqual(formatUploaderRoleBadge('benh_nhan'), { label: 'BN tải', tone: 'patient' })
  assert.deepEqual(formatUploaderRoleBadge('patient'), { label: 'BN tải', tone: 'patient' })
  assert.deepEqual(formatUploaderRoleBadge('bac_si'), { label: 'BS chụp', tone: 'edited' })
  assert.deepEqual(formatUploaderRoleBadge('dieu_duong'), { label: 'BS chụp', tone: 'edited' })
  assert.deepEqual(formatUploaderRoleBadge('staff'), { label: 'BS chụp', tone: 'edited' })
  assert.equal(formatUploaderRoleBadge('unknown'), null)

  assert.equal(
    formatAttachmentChoiceLabel({ id: '211', ten_tep_goc: 'qa_lesion.png', mo_ta_tep: 'Cổ tay trái' }),
    '#211 · qa_lesion.png — Cổ tay trái',
  )
  assert.equal(
    formatAttachmentChoiceLabel({ id: '212', ten_tep_goc: 'qa_lesion.png', mo_ta_tep: '' }),
    '#212 · qa_lesion.png',
  )

  const galleryHtml = render('MediaGalleryView', {
    attachmentsPath: '/medical-records/21/attachments',
    items: [
      { id: '211', ten_tep_goc: 'a.png', dinh_dang_tep: 'png', uploaded_by_role: 'benh_nhan' },
      { id: '212', ten_tep_goc: 'b.png', dinh_dang_tep: 'png', uploaded_by_role: 'bac_si' },
    ],
  })
  assert.match(galleryHtml, /BN tải/)
  assert.match(galleryHtml, /BS chụp/)

  const uploadHtml = render('UploadForm', {
    path: '/medical-records/21/attachments',
    latch: { locked: false },
    onFinished() {},
  })
  assert.match(uploadHtml, /class="sr-only"/)
  assert.match(uploadHtml, /Chọn ảnh từ máy…/)
  assert.match(uploadHtml, /Chưa chọn tệp nào/)
  assert.doesNotMatch(uploadHtml, /\(KHAC\)/)

  await assert.rejects(
    () => analyzeAttachmentAi('/medical-records/21/attachments/211/ai-analyze', {
      token: 'synthetic',
      fetchImpl: async () => ({
        ok: false,
        status: 503,
        headers: new Headers({ 'content-type': 'application/json' }),
        async json() { return { code: '9002', message: 'AI inference service is not configured' } },
      }),
    }),
    (err) => err.status === 503 && /chưa được cấu hình|tạm gián đoạn/.test(err.message) && !/AI inference service/.test(err.message),
  )
})

test('MediaGalleryView Lightbox handles non-previewable formats and thumbErrors with retry button instead of hanging on loading', async () => {
  const { readFile } = await import('node:fs/promises')
  const imgItem = {
    id: '41',
    ten_tep_goc: 'anh-ton-thuong.png',
    dinh_dang_tep: 'png',
    dung_luong_byte: '102400',
    phan_loai_muc_dich: 'ANH_TON_THUONG',
  }
  const pdfItem = {
    id: '42',
    ten_tep_goc: 'ket-qua-xet-nghiem.pdf',
    dinh_dang_tep: 'pdf',
    dung_luong_byte: '204800',
    phan_loai_muc_dich: 'KET_QUA_XET_NGHIEM',
  }

  // Non-previewable format must show unsupported status, not infinite loading
  const pdfLightboxHtml = render('MediaGalleryView', {
    attachmentsPath: '/medical-records/21/attachments',
    items: [imgItem, pdfItem],
    initialLightboxItem: pdfItem,
  })
  assert.match(pdfLightboxHtml, /role="dialog"/)
  assert.match(pdfLightboxHtml, /Định dạng tệp này không hỗ trợ xem phóng to trực tiếp\./)
  assert.doesNotMatch(pdfLightboxHtml, /Đang tải ảnh gốc bảo mật/)

  // Failed image fetch must render error alert + retry button instead of infinite loading
  const errorLightboxHtml = render('MediaGalleryView', {
    attachmentsPath: '/medical-records/21/attachments',
    items: [imgItem, pdfItem],
    initialLightboxItem: imgItem,
    initialThumbErrors: { 41: 'Không tải được ảnh gốc.' },
  })
  assert.match(errorLightboxHtml, /role="alert"[^>]*class="error"|class="error"[^>]*role="alert"/)
  assert.match(errorLightboxHtml, /Không tải được ảnh gốc\./)
  assert.match(errorLightboxHtml, /Thử tải lại/)
  assert.doesNotMatch(errorLightboxHtml, /Đang tải ảnh gốc bảo mật/)

  // Loaded image renders <img>
  const loadedLightboxHtml = render('MediaGalleryView', {
    attachmentsPath: '/medical-records/21/attachments',
    items: [imgItem],
    initialLightboxItem: imgItem,
    initialThumbUrls: { 41: 'blob:http://127.0.0.1/img-41' },
  })
  assert.match(loadedLightboxHtml, /src="blob:http:\/\/127\.0\.0\.1\/img-41"/)
  assert.doesNotMatch(loadedLightboxHtml, /Đang tải ảnh gốc bảo mật/)

  // Previewable image with neither url nor error shows loading status
  const loadingLightboxHtml = render('MediaGalleryView', {
    attachmentsPath: '/medical-records/21/attachments',
    items: [imgItem],
    initialLightboxItem: imgItem,
  })
  assert.match(loadingLightboxHtml, /Đang tải ảnh gốc bảo mật/)

  // Retry button must invoke loadThumb(lightboxItem, { force: true }) and loadThumb must accept { force = false }
  const source = await readFile(new URL('../src/features/media/MediaGalleryView.jsx', import.meta.url), 'utf8')
  assert.match(source, /async function loadThumb\(\s*item\s*,\s*\{\s*force\s*=\s*false\s*\}\s*=\s*\{\}\s*\)/)
  assert.match(source, /loadThumb\(\s*lightboxItem\s*,\s*\{\s*force:\s*true\s*\}\s*\)/)
})
