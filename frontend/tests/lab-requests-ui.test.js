import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildLabRequestPayload, labStatusLabel, labPriorityLabel } from '../src/features/medical-records/lab-requests.js'

test('buildLabRequestPayload validates selected lab codes and normalizes payload', () => {
  assert.throws(() => buildLabRequestPayload({ recordId: '5', codes: [] }), /chọn ít nhất một/)
  assert.deepEqual(
    buildLabRequestPayload({ recordId: '5', codes: ['CRP', 'CRP', 'IGE_TOAN_PHAN'], priority: 'KHAN', reason: ' Theo doi ', note: '' }),
    { medical_record_id: '5', items: ['CRP', 'IGE_TOAN_PHAN'], priority: 'KHAN', reason: 'Theo doi' },
  )
})

test('labStatusLabel and labPriorityLabel map known enum values cleanly', () => {
  assert.equal(labStatusLabel('CHO_KET_QUA'), 'Chờ kết quả')
  assert.equal(labStatusLabel('CO_KET_QUA'), 'Đã có kết quả')
  assert.equal(labStatusLabel('HOAN_THANH'), 'Hoàn thành')
  assert.equal(labStatusLabel('HUY'), 'Đã hủy')
  assert.equal(labPriorityLabel('KHAN'), 'Khẩn')
  assert.equal(labPriorityLabel('THUONG'), 'Thường')
})

test('S2-01: buildLabRequestPayload includes visit_id when provided and omits it when null/empty', () => {
  assert.deepEqual(
    buildLabRequestPayload({ recordId: '5', visitId: '340', codes: ['CONG_THUC_MAU'] }),
    { medical_record_id: '5', visit_id: '340', items: ['CONG_THUC_MAU'], priority: 'THUONG' },
  )
  assert.equal(
    'visit_id' in buildLabRequestPayload({ recordId: '5', visitId: null, codes: ['CRP'] }),
    false,
  )
})
