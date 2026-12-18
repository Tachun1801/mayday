import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findExistingEntry, buildExistingEntryKey } from '../src/shared/existing-entry.js'

test('existing entry can be on a later page; absence needs the full list', async () => {
  const pages = []
  const fetch = async (page) => {
    pages.push(page)
    return { items: [{ visit: String(page) }], total: 2, page, limit: 1 }
  }
  assert.equal((await findExistingEntry(fetch, 'visit', '2')).visit, '2')
  assert.deepEqual(pages, [1, 2])
  assert.equal(await findExistingEntry(fetch, 'visit', '3'), null)
})

test('failed, malformed or incomplete history cannot unlock a create form', async () => {
  await assert.rejects(findExistingEntry(async () => { throw new Error('offline') }, 'visit', '2'), /offline/)
  await assert.rejects(findExistingEntry(async () => ({ items: [], total: 1, page: 1, limit: 20 }), 'visit', '2'), /Chưa đọc đủ/)
  await assert.rejects(findExistingEntry(async () => ({ items: [] }), 'visit', '2'), /không hợp lệ/)
})

test('buildExistingEntryKey skips disabled queries and invalidates on refreshKey changes', () => {
  assert.equal(buildExistingEntryKey('/patients/1/uas', 'ngay_cham_diem', '2026-12-18', 's1', 0, { enabled: false, refreshKey: 0 }), null)
  const k1 = buildExistingEntryKey('/patients/1/uas', 'ngay_cham_diem', '2026-12-18', 's1', 0, { enabled: true, refreshKey: 0 })
  const k2 = buildExistingEntryKey('/patients/1/uas', 'ngay_cham_diem', '2026-12-18', 's1', 0, { enabled: true, refreshKey: 1 })
  assert.ok(k1)
  assert.notEqual(k1, k2)
})
