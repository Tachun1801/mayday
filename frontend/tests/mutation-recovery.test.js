import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRecoveryStore } from '../src/shared/recovery/store.js'
import { validateReadbackData } from '../src/shared/ui/readback-validate.js'
import * as readback from '../src/shared/ui/readback-validate.js'

test('readback awaits the real matcher and refuses evidence invalidated during matching', async () => {
  assert.equal(typeof readback.resolveReadbackTarget, 'function')
  const row = { id: '1' }
  const data = { items: [row] }
  assert.equal(await readback.resolveReadbackTarget(data, { paginated: true, findTarget: () => row }, () => true), row)
  assert.equal(await readback.resolveReadbackTarget(data, { paginated: true, findTarget: async () => null }, () => true), null)
  let current = true
  const pending = readback.resolveReadbackTarget(data, { paginated: true, findTarget: async () => { current = false; return row } }, () => current)
  await assert.rejects(pending, /hết hiệu lực/)
  await assert.rejects(readback.resolveReadbackTarget(data, { paginated: true, findTarget: async () => { throw new Error('synthetic matching failure') } }, () => true), /synthetic matching failure/)
})

test('an async matcher completing after session disposal cannot produce verified recovery evidence', async () => {
  const store = createRecoveryStore({ accountId: '11', sessionNonce: 'old-session' })
  const write = store.reserveWrite('screening', 'submit')
  store.finishUncertain('screening', 'submit', write)
  const token = store.beginReadback('screening', 'submit')
  let release
  const pending = readback.resolveReadbackTarget({ items: [{ id: '71' }] }, {
    paginated: true,
    findTarget: () => new Promise((resolve) => { release = resolve }),
  }, () => !store.getSnapshot().disposed && store.getEntry('screening', 'submit').readback.token === token)
  store.dispose()
  release({ id: '71' })
  await assert.rejects(pending, /hết hiệu lực/)
  assert.equal(store.reportReadback('screening', 'submit', token, 'success'), false)
})

test('reserveWrite allocates a single synchronous token per operation and isolates sibling operations', () => {
  const store = createRecoveryStore({ accountId: '1', sessionNonce: 's1' })
  const first = store.reserveWrite('visit:66', 'prescription', { draft: 'rx', password: 'MUST_NOT_STORE' })
  assert.ok(typeof first === 'string' && first.length > 0)
  assert.equal(store.reserveWrite('visit:66', 'prescription'), null)
  const sibling = store.reserveWrite('visit:66', 'lab', { wbc: '1.0000' })
  assert.ok(typeof sibling === 'string' && sibling !== first)
  const rxEntry = store.getEntry('visit:66', 'prescription')
  assert.equal(rxEntry.inFlight, true)
  assert.equal(rxEntry.context.draft, 'rx')
  assert.equal(rxEntry.context.password, undefined)
})

test('finishSaved increments generation only for resetForm creates and markRefreshFailed does not relock', () => {
  const store = createRecoveryStore({ accountId: '1', sessionNonce: 's1' })
  const token = store.reserveWrite('visit:66', 'prescription')
  assert.equal(store.finishSaved('visit:66', 'prescription', 'wrong-token', { resetForm: true }), false)
  assert.equal(store.finishSaved('visit:66', 'prescription', token, { resetForm: true }), true)
  const afterSave = store.getEntry('visit:66', 'prescription')
  assert.equal(afterSave.generation, 1)
  assert.equal(afterSave.inFlight, false)
  assert.equal(afterSave.lockMode, null)
  assert.equal(afterSave.notice, 'saved')
  assert.equal(store.markRefreshFailed('visit:66', 'prescription'), true)
  assert.equal(store.getEntry('visit:66', 'prescription').notice, 'refresh_failed')
  assert.equal(store.getEntry('visit:66', 'prescription').lockMode, null)
})

test('conflict and uncertain locks require verified readback with exact active token; failed or aborted GET never unlocks', () => {
  const store = createRecoveryStore({ accountId: '1', sessionNonce: 's1' })
  const w1 = store.reserveWrite('visit:66', 'content')
  assert.equal(store.finishConflict('visit:66', 'content', w1), true)
  assert.equal(store.reserveWrite('visit:66', 'content'), null)

  const r1 = store.beginReadback('visit:66', 'content')
  assert.ok(r1)
  assert.equal(store.beginReadback('visit:66', 'content'), null)
  assert.equal(store.reportReadback('visit:66', 'content', r1, 'error'), true)
  assert.equal(store.completeConflict('visit:66', 'content', r1), false)
  assert.equal(store.getEntry('visit:66', 'content').lockMode, 'conflict')

  const r2 = store.beginReadback('visit:66', 'content')
  assert.notEqual(r2, r1)
  assert.equal(store.reportReadback('visit:66', 'content', r1, 'success'), false)
  assert.equal(store.reportReadback('visit:66', 'content', r2, 'aborted'), true)
  assert.equal(store.getEntry('visit:66', 'content').lockMode, 'conflict')
  assert.equal(store.getEntry('visit:66', 'content').readback.state, 'aborted')

  const r3 = store.beginReadback('visit:66', 'content')
  assert.equal(store.reportReadback('visit:66', 'content', r3, 'success'), true)
  assert.equal(store.completeConflict('visit:66', 'content', r3), true)
  assert.equal(store.getEntry('visit:66', 'content').lockMode, null)
  assert.equal(store.getEntry('visit:66', 'content').generation, 0)
})

test('uncertain create keeps context across route leave/invalidateEvidence and resets generation only on confirmSaved', () => {
  const store = createRecoveryStore({ accountId: '1', sessionNonce: 's1' })
  const w1 = store.reserveWrite('first-contact', 'patient:11', { patient_id: '11', username: 'synthetic' })
  assert.equal(store.finishUncertain('first-contact', 'patient:11', w1), true)
  assert.equal(store.listUnresolved('first-contact').length, 1)

  const r1 = store.beginReadback('first-contact', 'patient:11')
  assert.equal(store.invalidateEvidence('first-contact', 'patient:11'), true)
  assert.equal(store.reportReadback('first-contact', 'patient:11', r1, 'success'), false)
  assert.equal(store.getEntry('first-contact', 'patient:11').lockMode, 'uncertain')
  assert.equal(store.getEntry('first-contact', 'patient:11').context.patient_id, '11')

  const r2 = store.beginReadback('first-contact', 'patient:11')
  assert.equal(store.reportReadback('first-contact', 'patient:11', r2, 'success'), true)
  assert.equal(store.confirmSaved('first-contact', 'patient:11', r2, { resetForm: true }), true)
  const resolved = store.getEntry('first-contact', 'patient:11')
  assert.equal(resolved.lockMode, null)
  assert.equal(resolved.context, null)
  assert.equal(resolved.generation, 1)
  assert.equal(store.listUnresolved('first-contact').length, 0)
})

test('dispose invalidates active tokens, aborts pending readback and isolates subsequent sessions', () => {
  const store = createRecoveryStore({ accountId: '1', sessionNonce: 's1' })
  const snapshotBefore = store.getSnapshot()
  assert.equal(store.getSnapshot(), snapshotBefore)
  const w1 = store.reserveWrite('intakes', 'create', { ho_ten: 'Synthetic' })
  store.finishUncertain('intakes', 'create', w1)
  const controller = new AbortController()
  const r1 = store.beginReadback('intakes', 'create', controller)
  store.dispose()
  assert.equal(controller.signal.aborted, true)
  assert.equal(store.reportReadback('intakes', 'create', r1, 'success'), false)
  assert.equal(store.reserveWrite('intakes', 'create'), null)
  assert.deepEqual(store.listUnresolved('intakes'), [])
})

test('validateReadbackData rejects malformed list/object payloads and enforces expected resource IDs', () => {
  const listConfig = { paginated: true, idField: 'ma_don_thuoc', columns: [['ma_don_thuoc', 'Mã đơn']] }
  assert.equal(validateReadbackData({}, listConfig), false)
  assert.equal(validateReadbackData(null, listConfig), false)
  assert.equal(validateReadbackData([], listConfig), false)
  assert.equal(validateReadbackData({ items: 'bad' }, listConfig), false)
  assert.equal(validateReadbackData({ items: [{}], total: 1 }, listConfig), false)
  assert.equal(validateReadbackData({ items: [{ ma_don_thuoc: '77' }], total: -1 }, listConfig), false)
  assert.equal(validateReadbackData({ items: [{ ma_don_thuoc: '77' }], total: 1 }, listConfig), true)
  assert.equal(validateReadbackData({ items: [], total: 0 }, listConfig), true)

  const singleConfig = { mode: 'update', expectedIdField: 'ma_phien_kham', expectedId: '55' }
  assert.equal(validateReadbackData({}, singleConfig), false)
  assert.equal(validateReadbackData({ ma_phien_kham: '99' }, singleConfig), false)
  assert.equal(validateReadbackData({ ma_phien_kham: '55', dan_do: 'ok' }, singleConfig), true)

  const acceptConfig = {
    mode: 'create',
    expectedIdField: 'ma_ho_so',
    expectedId: '301',
    validate: (data) => String(data?.ma_ho_so) === '301' && data?.assigned_to_current_doctor === true && data?.has_visit === true,
  }
  assert.equal(validateReadbackData({ items: [{ ma_ho_so: '999' }], total: 1 }, acceptConfig), false)
  assert.equal(validateReadbackData({ ma_ho_so: '999', assigned_to_current_doctor: true, has_visit: true }, acceptConfig), false)
  assert.equal(validateReadbackData({ ma_ho_so: '301', assigned_to_current_doctor: false, has_visit: true }, acceptConfig), false)
  assert.equal(validateReadbackData({ ma_ho_so: '301', assigned_to_current_doctor: true, has_visit: false }, acceptConfig), false)
  assert.equal(validateReadbackData({ ma_ho_so: '301', assigned_to_current_doctor: true, has_visit: true }, acceptConfig), true)
})
