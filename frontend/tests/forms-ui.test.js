import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTemplatePayload,
  buildTemplateUpdatePayload,
  buildSectionPayload,
  buildSectionUpdatePayload,
  buildQuestionPayload,
  buildQuestionUpdatePayload,
  buildAnswersPayload,
  isQuestionVisible,
  templateStatusLabel,
  questionTypeLabel,
} from '../src/features/forms/forms-payload.js'

test('buildTemplatePayload and buildSectionPayload validate codes, versions, and orders', () => {
  assert.deepEqual(
    buildTemplatePayload({ code: 'phan_loai_v1', name: 'Bo phan loai', type: 'PHAN_LOAI', version: '1', description: 'Mo ta' }),
    { code_template: 'PHAN_LOAI_V1', name: 'Bo phan loai', type: 'PHAN_LOAI', version: 1, description: 'Mo ta' },
  )
  assert.throws(() => buildTemplatePayload({ code: 'bad code!', name: 'X' }), /Mã mẫu/)
  assert.throws(() => buildSectionPayload({ title: '', order: 1 }), /tiêu đề/)
  assert.deepEqual(buildSectionPayload({ title: 'Phan 1', order: '2', description: '' }), { title: 'Phan 1', order: 2 })
})

test('buildQuestionPayload parses SO bounds and CHON_MOT/CHON_NHIEU options', () => {
  assert.deepEqual(
    buildQuestionPayload({ code: 'thoi_gian', content: 'So tuan?', type: 'SO', required: true, order: '1', unit: 'tuan', minValue: '0', maxValue: '52' }),
    { code: 'THOI_GIAN', content: 'So tuan?', type: 'SO', required: true, order: 1, unit: 'tuan', min_value: 0, max_value: 52 },
  )
  assert.throws(() => buildQuestionPayload({ code: 'Q1', content: 'A?', type: 'SO', order: 1, minValue: '10', maxValue: '2' }), /nhỏ hơn/)
  const choice = buildQuestionPayload({
    code: 'trieu_chung',
    content: 'Chon loai',
    type: 'CHON_MOT',
    order: 2,
    optionsText: 'SAN_PHU|Sẩn phù\nPHU_MACH|Phù mạch',
  })
  assert.deepEqual(choice.options, [
    { code: 'SAN_PHU', content: 'Sẩn phù', order: 1 },
    { code: 'PHU_MACH', content: 'Phù mạch', order: 2 },
  ])
  assert.throws(() => buildQuestionPayload({ code: 'Q2', content: 'Chon?', type: 'CHON_MOT', order: 1, optionsText: '' }), /lựa chọn/)
})

test('buildAnswersPayload coerces typed question values and rejects empty answers', () => {
  const questions = [
    { ma_code: 'Q_NUM', loai: 'SO' },
    { ma_code: 'Q_BOOL', loai: 'CO_KHONG' },
    { ma_code: 'Q_TXT', loai: 'CHU' },
    { ma_code: 'Q_MULTI', loai: 'CHON_NHIEU' },
  ]
  const payload = buildAnswersPayload({
    templateId: '1',
    questions,
    values: { Q_NUM: '8', Q_BOOL: 'true', Q_TXT: 'Ngua nhieu', Q_MULTI: ['A', 'B'] },
  })
  assert.deepEqual(payload, {
    template_id: '1',
    answers: { Q_NUM: 8, Q_BOOL: true, Q_TXT: 'Ngua nhieu', Q_MULTI: ['A', 'B'] },
  })
  assert.throws(() => buildAnswersPayload({ templateId: '1', questions, values: {} }), /ít nhất một/)
  assert.equal(templateStatusLabel('NHAP'), 'Bản nháp (có thể sửa)')
  assert.equal(questionTypeLabel('CHON_MOT'), 'Chọn một')
})

test('draft update payload builders validate template, section and question edits cleanly', () => {
  assert.deepEqual(
    buildTemplateUpdatePayload({ name: '  Mẫu mới  ', description: 'Mô tả mới' }),
    { name: 'Mẫu mới', description: 'Mô tả mới' },
  )
  assert.throws(() => buildTemplateUpdatePayload({ name: '   ' }), /tên biểu mẫu/)
  assert.deepEqual(
    buildSectionUpdatePayload({ title: 'Phần II', order: '3', description: '' }),
    { title: 'Phần II', order: 3, description: '' },
  )
  assert.deepEqual(
    buildQuestionUpdatePayload({ type: 'CHU', content: 'Nội dung mới', required: false, order: '2' }),
    { content: 'Nội dung mới', required: false, order: 2, parent_question_id: null, display_condition: null },
  )
  assert.throws(() => buildQuestionUpdatePayload({ type: 'SO', content: 'Số?', order: 1, minValue: '10', maxValue: '2' }), /nhỏ hơn/)
})

test('Review Focus #5 (S3-#18): isQuestionVisible checks 3-level ancestor visibility recursively and terminates safely on cycles', () => {
  const tree = [
    { ma_code: 'GRAND', loai: 'CO_KHONG', ma_code_cau_hoi_cha: null, dieu_kien_hien_thi: null },
    { ma_code: 'PARENT', loai: 'CO_KHONG', ma_code_cau_hoi_cha: 'GRAND', dieu_kien_hien_thi: { equals: 'true' } },
    { ma_code: 'CHILD', loai: 'CHU', ma_code_cau_hoi_cha: 'PARENT', dieu_kien_hien_thi: { equals: 'true' } },
  ]
  // GRAND is false -> PARENT is hidden -> CHILD MUST be hidden even if stale values.PARENT === 'true'
  assert.equal(isQuestionVisible(tree[2], { GRAND: 'false', PARENT: 'true' }, tree), false)
  assert.equal(isQuestionVisible(tree[2], { GRAND: 'true', PARENT: 'true' }, tree), true)

  // Cycle A <-> B must not stack overflow
  const cyclic = [
    { ma_code: 'A', loai: 'CO_KHONG', ma_code_cau_hoi_cha: 'B', dieu_kien_hien_thi: { equals: 'true' } },
    { ma_code: 'B', loai: 'CO_KHONG', ma_code_cau_hoi_cha: 'A', dieu_kien_hien_thi: { equals: 'true' } },
  ]
  assert.equal(isQuestionVisible(cyclic[0], { A: 'true', B: 'true' }, cyclic), false)
})

test('S2-11: findTemplatesReplacedByPublish detects active PHAN_LOAI and same-code active templates', async () => {
  const { findTemplatesReplacedByPublish } = await import('../src/features/forms/forms-payload.js')
  const list = [
    { id: '23', code: 'SANG_LOC_DEMO', version: 1, type: 'PHAN_LOAI', status: 'DANG_DUNG' },
    { id: '90', code: 'NEW_CLASSIFY', version: 1, type: 'PHAN_LOAI', status: 'NHAP' },
    { id: '30', code: 'BA_BS1', version: 1, type: 'BENH_AN', status: 'DANG_DUNG' },
    { id: '31', code: 'BA_BS1', version: 2, type: 'BENH_AN', status: 'NHAP' },
    { id: '32', code: 'BA_OTHER', version: 1, type: 'BENH_AN', status: 'DANG_DUNG' },
  ]
  assert.deepEqual(findTemplatesReplacedByPublish(list[1], list).map((t) => t.id), ['23'])
  assert.deepEqual(findTemplatesReplacedByPublish(list[3], list).map((t) => t.id), ['30'])
  assert.deepEqual(findTemplatesReplacedByPublish({ id: '33', code: 'BA_BRAND_NEW', type: 'BENH_AN', status: 'NHAP' }, list), [])
})
