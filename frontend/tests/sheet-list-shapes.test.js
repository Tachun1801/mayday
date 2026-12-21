import test from 'node:test'
import assert from 'node:assert/strict'
import { performRequest } from '../src/shared/api/request.js'
import { classifyTemplateFromApi } from '../src/features/forms/classify-template.js'
import { isNotificationRead, normalizeInbox } from '../src/features/notifications/notifications.js'

const client = (body) => ({ request: async () => ({ status: 200, data: body }) })

test('performRequest keeps `meta` reachable on array data without changing the array', async () => {
  const data = await performRequest(client({ code: '1000', data: [{ id: '1' }], meta: { total: 7, unread_count: 2 } }), '/notifications')
  assert.deepEqual([...data], [{ id: '1' }])
  assert.equal(data.meta.total, 7)
  assert.equal(JSON.stringify(data), '[{"id":"1"}]')
})

test('normalizeInbox reads array + meta and still accepts the {items,total,unread_count} object', async () => {
  const data = await performRequest(client({ code: '1000', data: [{ id: '1', is_read: '0' }], meta: { total: 7, unread_count: 2 } }), '/notifications')
  assert.deepEqual(normalizeInbox(data), { items: [{ id: '1', is_read: '0' }], total: 7, unread_count: 2 })
  assert.deepEqual(normalizeInbox({ items: [], total: 0, unread_count: 0 }), { items: [], total: 0, unread_count: 0 })
  assert.equal(isNotificationRead({ is_read: '1' }), true)
  assert.equal(isNotificationRead({ is_read: '0' }), false)
  assert.equal(isNotificationRead({ is_read: true }), true)
})

test('classifyTemplateFromApi rebuilds {ma_mau, phan[]} from the Sheet question array', async () => {
  const questions = [
    { question_id: 'A', ma_code: 'A', noi_dung: 'Q1', ma_phan: 22, tieu_de_phan: 'P1' },
    { question_id: 'B', ma_code: 'B', noi_dung: 'Q2', ma_phan: 22, tieu_de_phan: 'P1' },
    { question_id: 'C', ma_code: 'C', noi_dung: 'Q3', ma_phan: 23, tieu_de_phan: 'P2' },
  ]
  const data = await performRequest(client({ code: '1000', data: questions, meta: { template_id: '23', template_name: 'Sang loc', template_type: 'PHAN_LOAI' } }), '/medical_records/classify-questions')
  const template = classifyTemplateFromApi(data)
  assert.deepEqual([template.ma_mau, template.ten_mau, template.loai_mau, template.phan.length], ['23', 'Sang loc', 'PHAN_LOAI', 2])
  assert.deepEqual(template.phan[0].cau_hoi.map((q) => q.ma_code), ['A', 'B'])
  const empty = await performRequest(client({ code: '1000', data: [], meta: { template_id: null } }), '/x')
  assert.equal(classifyTemplateFromApi(empty), null)
  const legacy = { ma_mau: 5, phan: [] }
  assert.equal(classifyTemplateFromApi(legacy), legacy)
})

test('answers list keeps the per-form grouping reachable in meta.forms, even when there are no answer rows', async () => {
  const forms = [{ form_id: '44', template_id: '26', type: 'BENH_AN', status: 'DANG_TRA_LOI', answers: {} }]
  const data = await performRequest(client({ code: '1000', data: [], meta: { medical_record_id: '236', forms } }), '/medical_records/236/answers')
  assert.deepEqual(data, [])
  assert.deepEqual(data.meta.forms, forms)
})
