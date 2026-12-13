import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inputValue, changedFields, formatInterval } from '../src/features/medical-records/clinical-form.js'
import { editorFields } from '../src/features/medical-records/editor-fields.js'

test('clinical form preserves decimal strings, zero/false, nulls and untouched fields', () => {
  const definitions = { amount: { type: 'decimal' }, flag: { type: 'boolean' }, count: { type: 'integer' }, note: { type: 'text' } }
  const initial = { amount: '1.2345', flag: false, count: 0, note: 'Synthetic' }
  const form = new FormData()
  for (const [key, value] of Object.entries(initial)) form.set(`detail.${key}`, String(value))
  assert.deepEqual(changedFields(form, 'detail.', definitions, initial), {})
  form.set('detail.amount', '0.0000'); form.set('detail.flag', 'true'); form.set('detail.note', '')
  assert.deepEqual(changedFields(form, 'detail.', definitions, initial), { amount: '0.0000', flag: true, note: null })
})
test('interval values round-trip into explicit ISO durations, format cleanly for display including pg zero {} and never stringify unknown objects', () => {
  assert.equal(inputValue({ days: 2, hours: 3 }, { type: 'interval' }), 'P0Y0M2DT3H0M0S')
  assert.equal(inputValue({}, { type: 'interval' }), 'P0Y0M0DT0H0M0S')
  const zeroForm = new FormData()
  zeroForm.set('duration', 'P0Y0M0DT0H0M0S')
  assert.deepEqual(changedFields(zeroForm, '', { duration: { type: 'interval' } }, { duration: {} }), {})
  assert.equal(inputValue({ secret: 'MUST_NOT_RENDER' }, { type: 'text' }), '')
  assert.equal(inputValue({ secret: 'MUST_NOT_RENDER' }, { type: 'interval' }), '')
  assert.equal(inputValue(new Date(), { type: 'interval' }), '')
  assert.equal(inputValue(false, { type: 'boolean' }), 'false')
  assert.equal(formatInterval({ days: 2, hours: 3 }), '2 ngày 3 giờ')
  assert.equal(formatInterval({ years: 1, months: 2, minutes: 15, seconds: 4, milliseconds: 250 }), '1 năm 2 tháng 15 phút 4 giây 250 ms')
  assert.equal(formatInterval({}), '0 giây')
  assert.equal(formatInterval({ seconds: 0 }), '0 giây')
  assert.equal(formatInterval({ days: 0, hours: 0 }), '0 giây')
  assert.equal(formatInterval(null), '—')
  assert.equal(formatInterval(undefined), '—')
  assert.equal(formatInterval(''), '—')
  assert.equal(formatInterval([]), '—')
  assert.equal(formatInterval(new Date()), '—')
  assert.equal(formatInterval({ days: -1 }), '—')
  assert.equal(formatInterval({ secret: 'MUST_NOT_RENDER' }), '—')
  assert.equal(formatInterval({ days: 1, secret: 'MUST_NOT_RENDER' }), '—')
})
test('forms expose only fixed writable fields, with subtype precision and enum values', () => {
  assert.equal(editorFields.ketquacanlamsang.wbc.scale, 4)
  assert.equal(editorFields.ketquacanlamsangcap.nlr, undefined)
  assert.equal(editorFields.phienkham.ma_bac_si, undefined)
  assert.equal(editorFields.hosobenhan.trang_thai, undefined)
  assert.equal(editorFields.phienkhamman.diem_aas7, undefined)
  assert.ok(editorFields.benhanmaydayman.chan_doan_chinh.options.includes('CSU'))
})

test('invalid integer input cannot become JSON null and silently clear a stored count', () => {
  for (const value of ['NaN', 'Infinity', '1.5', '1e3', '99999999999999999']) {
    const form = new FormData(); form.set('count', value)
    assert.throws(() => changedFields(form, '', { count: { type: 'integer', min: 0, max: 2147483647 } }, { count: 1 }))
  }
})


test('vitals, acute lesion and chronic lab editor fields have unique explicit Vietnamese labels', () => {
  for (const table of ['dauhieusinhton', 'chitiettonthuongcaptinh', 'ketquacanlamsangman']) {
    const labels = Object.values(editorFields[table]).map((def) => def.label)
    for (const label of labels) assert.doesNotMatch(label, /^Đơn vị:/, `${table}: ${label}`)
    assert.equal(new Set(labels).size, labels.length, `Duplicate labels in ${table}`)
  }
})
