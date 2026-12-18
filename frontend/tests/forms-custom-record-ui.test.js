import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import * as formsPayload from '../src/features/forms/forms-payload.js'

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
  temporary = await mkdtemp(join(tmpdir(), 'mayday-forms-custom-'))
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
  session = {
    token: 'synthetic-token',
    user: {
      staff_id: '7',
      account_id: '20',
      allowed_actions: ['catalogs.read', 'catalogs.write', 'records.read', 'records.write', 'patients.read', 'patients.write', 'media.write'],
    },
  },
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

test('forms-payload supports BENH_AN visibility, copy payload, and conditional question branching (dieu_kien_hien_thi)', () => {
  const benhAn = formsPayload.buildTemplatePayload({
    code: 'ba_meday_1',
    name: 'Mẫu bệnh án BS',
    type: 'BENH_AN',
    visibility: 'CONG_KHAI',
  })
  assert.equal(benhAn.visibility, 'CONG_KHAI')

  const copyPayload = formsPayload.buildTemplateCopyPayload({ code: 'ba_copy_v1' })
  assert.deepEqual(copyPayload, { code: 'BA_COPY_V1' })

  const visitAnsPayload = formsPayload.buildAnswersPayload({
    templateId: '12',
    visitId: '91',
    questions: [{ ma_code: 'Q_SCORE', loai: 'SO' }],
    values: { Q_SCORE: '14' },
  })
  assert.deepEqual(visitAnsPayload, { template_id: '12', visit_id: '91', answers: { Q_SCORE: 14 } })

  assert.equal(typeof formsPayload.isQuestionVisible, 'function')
  const childEq = {
    ma_code: 'Q_DETAIL',
    ma_code_cau_hoi_cha: 'Q_HAS_ALLERGY',
    dieu_kien_hien_thi: { equals: 'true' },
  }
  assert.equal(formsPayload.isQuestionVisible(childEq, { Q_HAS_ALLERGY: 'false' }), false)
  assert.equal(formsPayload.isQuestionVisible(childEq, { Q_HAS_ALLERGY: 'true' }), true)

  const childIn = {
    ma_code: 'Q_FOOD_NAME',
    ma_code_cau_hoi_cha: 'Q_TRIGGER',
    dieu_kien_hien_thi: { in: ['HAI_SAN', 'THUC_AN_KHAC'] },
  }
  assert.equal(formsPayload.isQuestionVisible(childIn, { Q_TRIGGER: 'THOI_TIET' }), false)
  assert.equal(formsPayload.isQuestionVisible(childIn, { Q_TRIGGER: 'HAI_SAN' }), true)
})

test('TemplateShareCopyActions and StatusBadge(TUY_CHINH) render sharing badge, visibility toggle, copy form, and custom record badge', () => {
  const badgeHtml = render('RecordTypeBadge', { type: 'TUY_CHINH' })
  assert.match(badgeHtml, /TUY_CHINH · Bệnh án theo mẫu/)

  const shareHtml = render('TemplateShareCopyActions', {
    template: {
      id: '12',
      code: 'BA_MEDAY_BS1',
      name: 'Mẫu mề đay BS1',
      type: 'BENH_AN',
      status: 'DANG_DUNG',
      visibility: 'CONG_KHAI',
      created_by: '7',
    },
    isAuthor: true,
    busy: false,
    onToggleVisibility() {},
    onCopy() {},
  })
  assert.match(shareHtml, /Công khai/)
  assert.match(shareHtml, /Chuyển sang riêng tư/)
  assert.match(shareHtml, /Sao chép mẫu/)
})

test('ClassificationAssistant, CustomRecordCreateForm, UasAssessmentEntryForm, and UploadForm render new clinical capabilities', () => {
  const classifyHtml = render('ClassificationAssistant', {})
  assert.match(classifyHtml, /Gợi ý phân loại bệnh án/)

  const customRecHtml = render('CustomRecordCreateForm', {})
  assert.match(customRecHtml, /Tạo bệnh án theo mẫu tùy chỉnh/)
  assert.match(customRecHtml, /name="patient_id"/)
  assert.match(customRecHtml, /name="template_id"/)
  assert.doesNotMatch(customRecHtml, /name="chief_complaint"/)

  const tuyChinhObs = render('ObservationEntry', {
    path: '/medical-records/55/visits/91',
    recordPath: '/medical-records/55',
    type: 'TUY_CHINH',
    reload() {},
  })
  assert.match(tuyChinhObs, /Thêm lần ghi nhận sinh hiệu/)
  assert.doesNotMatch(tuyChinhObs, /Thêm mô tả tổn thương trong phiên/)

  const uasAssessHtml = render('UasAssessmentEntryForm', {
    path: '/medical-records/21/visits/55',
    recordPath: '/medical-records/21',
    reload() {},
  })
  assert.match(uasAssessHtml, /Đánh giá mức độ hoạt động bệnh UAS7/)
  assert.match(uasAssessHtml, /name="hss7_san_phu_dung_thuoc_deu"/)
  assert.match(uasAssessHtml, /name="iss7_ngua_dung_thuoc_deu"/)
  assert.match(uasAssessHtml, /name="uas7_tong_dung_thuoc_deu"/)

  const uploadHtml = render('UploadForm', {
    path: '/medical-records/21/attachments',
    latch: { locked: false },
    onFinished() {},
  })
  assert.match(uploadHtml, /<select[^>]*name="category"/)
  assert.match(uploadHtml, /name="description"/)
})
