import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as scales from '../src/features/medical-records/chronic-scales.js'
import { createRecoveryStore } from '../src/shared/recovery/store.js'

test('provocation recovery fingerprints all 50 items and long fields without storing a truncated clinical payload', async () => {
  assert.equal(typeof scales.buildProvocationRecoveryContext, 'function')
  const payload = { ngung_khang_histamine: true, thoi_gian_ngung_histamine: '3.00', ngung_corticoid: null, thoi_gian_ngung_corticoid: null,
    items: Array.from({ length: 50 }, (_, i) => ({ loai_nghiem_phap: '2', ket_qua: 'Am tinh', nguong_gia_tri_so: `${i}.0000`, nguong_gia_tri_chu: null, don_vi_do: 'phut', diem_ngua_nrs: 0, diem_bong_rat_nrs: null, diem_dau_nrs: null, can_nguyen_khac_ten: 'x'.repeat(750) })) }
  const context = await scales.buildProvocationRecoveryContext('21', '55', payload)
  const store = createRecoveryStore()
  store.reserveWrite('visit', 'provocation', context)
  const stored = store.getEntry('visit', 'provocation').context
  assert.equal(stored.item_count, 50)
  assert.equal(stored.digest.length, 64)
  assert.equal(JSON.stringify(stored).includes('xxxx'), false)
  const row = { ...payload, ma_phien_nghiem_phap: '81', ma_phien_kham: '55', thoi_gian_ngung_histamine: '3', items: payload.items.toReversed() }
  assert.equal(await scales.matchProvocationReadback([row], stored, '21', '55'), row)
  for (const changed of [
    { ...row, ma_phien_kham: '56' },
    { ...row, items: row.items.slice(0, 20) },
    { ...row, items: row.items.map((item, i) => i === 25 ? { ...item, can_nguyen_khac_ten: 'x'.repeat(749) + 'y' } : item) },
    { ...row, items: row.items.map((item, i) => i === 49 ? { ...item, diem_ngua_nrs: 1 } : item) },
  ]) assert.equal(await scales.matchProvocationReadback([changed], stored, '21', '55'), null)
  assert.equal(await scales.matchProvocationReadback([row, row], stored, '21', '55'), null)
  assert.equal(await scales.matchProvocationReadback([row], stored, '22', '55'), null)
})

test('PROMs candidates preserve visit, zero and decimal precision without proving a new write', () => {
  const context = { visit_id: '55', payload: { uct_diem: 0, aect_diem: null, act_diem_legacy: null, dlqi_diem: 3, cu_q2ol_diem: '18.50' } }
  const row = { ...context.payload, ma_ket_qua_proms: '81', ma_phien_kham_man: '55', cu_q2ol_diem: '18.5' }
  assert.deepEqual(scales.matchPromsCandidates([row, { ...row, ma_phien_kham_man: '56' }], context, '55'), [row])
  assert.equal(scales.matchPromsCandidates([{ ...row, uct_diem: null }], context, '55'), null)
  assert.equal(scales.matchPromsCandidates([row], context, '56'), null)
})
