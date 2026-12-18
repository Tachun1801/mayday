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
  temporary = await mkdtemp(join(tmpdir(), 'mayday-phase2-emr2-'))
  const modulePath = join(temporary, 'fixture.mjs')
  await writeFile(modulePath, chunk.code)
  ui = await import(pathToFileURL(modulePath).href)
})

after(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
})

function render(component, props, session = {
  token: 'synthetic',
  user: {
    account_id: '20',
    staff_id: '7',
    full_name: 'BS. Minh',
    allowed_actions: ['records.read', 'records.write', 'labs.read', 'prescriptions.read', 'media.read', 'lesions.write'],
  },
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

test('PrescriptionEntry renders optional EAACI 4-step treatment ladder selector, and EmrFollowUpTab renders EmrLongitudinalChart SVG polylines + formatted EAACI step pills', async () => {
  assert.equal(typeof ui.EmrLongitudinalChart, 'function')

  const rxEntryHtml = render('PrescriptionEntry', {
    path: '/medical-records/21/visits/55',
    reload() {},
  })
  assert.match(rxEntryHtml, /Bậc phác đồ EAACI/)
  assert.match(rxEntryHtml, /BUOC_1_SGAH1_CHUAN/)
  assert.match(rxEntryHtml, /BUOC_2_SGAH1_TANG_LIEU/)
  assert.match(rxEntryHtml, /BUOC_3_OMALIZUMAB/)
  assert.match(rxEntryHtml, /BUOC_4_CYCLOSPORINE/)
  // Preserve existing form input names required by browser-workflow.js
  assert.match(rxEntryHtml, /name="dose-0"/)
  assert.match(rxEntryHtml, /name="duration-0"/)

  const followUpHtml = render('EmrFollowUpTab', {
    draft: { record: { id: '21', type: 'MAN' }, visitId: '55' },
    canEditVisit: false,
    snapshot: {
      prescriptions: null,
      labs: null,
      timeline: [
        {
          visit_id: '54',
          lan_kham_thu: 1,
          ngay_kham: '2026-11-15',
          uas7_primary: 28,
          uas7_delta: null,
          uct_diem: 6,
          uct_delta: null,
          treatment_summary: 'Bilastine 20mg',
          treatment_steps: ['BUOC_1_SGAH1_CHUAN'],
        },
        {
          visit_id: '55',
          lan_kham_thu: 2,
          ngay_kham: '2026-12-18',
          uas7_primary: 10,
          uas7_delta: -18,
          uct_diem: 14,
          uct_delta: 8,
          treatment_summary: 'Bilastine 20mg + Omalizumab 300mg',
          treatment_steps: ['BUOC_2_SGAH1_TANG_LIEU', 'BUOC_3_OMALIZUMAB'],
        },
      ],
    },
  })
  assert.match(followUpHtml, /<svg[^>]*aria-label="Biểu đồ diễn tiến UAS7 và UCT qua các lần khám"/)
  assert.match(followUpHtml, /<polyline/)
  assert.match(followUpHtml, /Bước 1 · sgAH1 liều chuẩn/)
  assert.match(followUpHtml, /Bước 3 · Phối hợp Omalizumab/)
})

test('EmrLesionProgressionPanel renders Slide 9 3-milestone board (start -> peak -> normal) with NRS scores, wheal count, and chi_so_auas_cuc_bo badges', async () => {
  assert.equal(typeof ui.EmrLesionProgressionPanel, 'function')

  const html = render('EmrLesionProgressionPanel', {
    recordId: '21',
    writable: true,
    episodes: [
      {
        ma_dot_ton_thuong_da: '101',
        ten_dot_ton_thuong_da: 'Đợt bùng phát sau lạnh tháng 12',
        thoi_diem_xuat_hien: '2026-12-15T08:00:00Z',
        locations: [
          { ma_vi_tri_ton_thuong: '201', vi_tri_co_the: 'Mặt trước cẳng tay trái' },
        ],
        photos: [
          {
            ma_anh: '301',
            ma_tep_dinh_kem: '901',
            ma_vi_tri_ton_thuong: '201',
            moc_tien_trien: 'start',
            thoi_diem_chup: '2026-12-15T08:30:00Z',
            diem_ngua_nrs: 5,
            diem_dau_nrs: 1,
            diem_bong_rat_nrs: 2,
            so_luong_not_san: 12,
            chi_so_auas_cuc_bo: 1.5,
          },
          {
            ma_anh: '302',
            ma_tep_dinh_kem: '902',
            ma_vi_tri_ton_thuong: '201',
            moc_tien_trien: 'peak',
            thoi_diem_chup: '2026-12-15T12:30:00Z',
            diem_ngua_nrs: 9,
            diem_dau_nrs: 3,
            diem_bong_rat_nrs: 6,
            so_luong_not_san: 42,
            chi_so_auas_cuc_bo: 3.0,
          },
          {
            ma_anh: '303',
            ma_tep_dinh_kem: '903',
            ma_vi_tri_ton_thuong: '201',
            moc_tien_trien: 'normal',
            thoi_diem_chup: '2026-12-16T08:30:00Z',
            diem_ngua_nrs: 0,
            diem_dau_nrs: 0,
            diem_bong_rat_nrs: 0,
            so_luong_not_san: 0,
            chi_so_auas_cuc_bo: 0,
          },
        ],
      },
    ],
  })

  assert.match(html, /Đợt bùng phát sau lạnh tháng 12/)
  assert.match(html, /1\.\s*Khởi phát/i)
  assert.match(html, /2\.\s*Đỉnh điểm/i)
  assert.match(html, /3\.\s*Hồi phục/i)
  assert.match(html, /Mặt trước cẳng tay trái/)
  assert.match(html, /Ngứa NRS:\s*9\/10/)
  assert.match(html, /Số nốt sẩn:\s*42/)
  assert.match(html, /AUAS cục bộ:\s*3/)
})

test('image-quality scores sharp checkerboard >= 25 vs flat buffer 0, media client sends X-File-Blur-Score only when finite, and MediaGalleryView renders blur vs sharp badges', async () => {
  const { computeGrayscaleSharpnessScore } = await import('../src/features/media/image-quality.js')
  const { createMediaClient } = await import('../src/shared/api/media-request.js')

  const width = 16
  const height = 16
  const flatPixels = new Uint8ClampedArray(width * height * 4).fill(128)
  assert.equal(computeGrayscaleSharpnessScore(flatPixels, width, height), 0)

  const sharpPixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const v = (x + y) % 2 === 0 ? 255 : 0
      const i = (y * width + x) * 4
      sharpPixels[i] = v
      sharpPixels[i + 1] = v
      sharpPixels[i + 2] = v
      sharpPixels[i + 3] = 255
    }
  }
  assert.ok(computeGrayscaleSharpnessScore(sharpPixels, width, height) >= 25)

  // Media client attaches X-File-Blur-Score ONLY when blurScore is a finite number
  let capturedHeaders = null
  const client = createMediaClient({
    async request(opts) {
      capturedHeaders = opts.headers
      return { data: { code: '1000', data: { id: '91' } } }
    },
  })
  const sampleFile = new File(['pngbytes'], 'wheal.png', { type: 'image/png' })
  await client.uploadImage('/medical-records/21/attachments', sampleFile, { token: 'tok' })
  assert.equal(Object.hasOwn(capturedHeaders, 'X-File-Blur-Score'), false)

  await client.uploadImage('/medical-records/21/attachments', sampleFile, { token: 'tok', blurScore: 42.356 })
  assert.equal(capturedHeaders['X-File-Blur-Score'], '42.36')

  // MediaGalleryView renders blur warning badge (< 18), sharp badge (>= 18), and inline delete when writable
  const galleryHtml = render('MediaGalleryView', {
    attachmentsPath: '/medical-records/21/attachments',
    writable: true,
    items: [
      { id: '1', ten_tep_goc: 'blurry.jpg', dinh_dang_tep: 'jpg', dung_luong_byte: '51200', diem_do_mo: '9.40' },
      { id: '2', ten_tep_goc: 'sharp.png', dinh_dang_tep: 'png', dung_luong_byte: '81920', diem_do_mo: '54.20' },
    ],
  })
  assert.match(galleryHtml, /Ảnh mờ \(9\.4\)/)
  assert.match(galleryHtml, /Rõ nét \(54\.2\)/)
  assert.match(galleryHtml, /Xóa ảnh đính kèm/)
})
