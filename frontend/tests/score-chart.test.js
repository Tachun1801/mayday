import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeUasSeries, normalizeAasSeries, buildPolylinePoints } from '../src/features/medical-records/score-chart.js'

test('normalizeUasSeries sorts chronologically, preserves zero scores and skips malformed rows', () => {
  const result = normalizeUasSeries([
    { ngay_cham_diem: '2026-12-14', diem_san_phu_hss: '0', diem_ngua_iss: '3', diem_uas_ngay: '3' },
    { ngay_cham_diem: '2026-12-12', diem_san_phu_hss: 0, diem_ngua_iss: 0, diem_uas_ngay: 0 },
    { ngay_cham_diem: '', diem_uas_ngay: 4 },
  ])
  assert.deepEqual(result, [
    { date: '2026-12-12', hss: 0, iss: 0, uas: 0 },
    { date: '2026-12-14', hss: 0, iss: 3, uas: 3 },
  ])
})

test('normalizeAasSeries sorts chronologically and preserves zero score', () => {
  const result = normalizeAasSeries([
    { ngay_theo_doi: '2026-12-14', diem_aas_ngay: 8, co_dot_sung_phu: true },
    { ngay_theo_doi: '2026-12-13', diem_aas_ngay: '0', co_dot_sung_phu: false },
  ])
  assert.deepEqual(result, [
    { date: '2026-12-13', score: 0, hasSwelling: false },
    { date: '2026-12-14', score: 8, hasSwelling: true },
  ])
})

test('buildPolylinePoints handles single point without NaN', () => {
  const pts = buildPolylinePoints([3], { width: 320, height: 140, padX: 20, padY: 20, maxY: 6 })
  assert.equal(pts.includes('NaN'), false)
  assert.match(pts, /^\d+(?:\.\d+)?,\d+(?:\.\d+)?$/)
})

test('S3-#17: normalizeUasSeries skips non-HOP_LE days when trang_thai_ngay is present', () => {
  const result = normalizeUasSeries([
    { ngay_cham_diem: '2026-12-12', diem_san_phu_hss: 2, diem_ngua_iss: 2, diem_uas_ngay: 4, trang_thai_ngay: 'HOP_LE' },
    { ngay_cham_diem: '2026-12-13', diem_san_phu_hss: 1, diem_ngua_iss: 1, diem_uas_ngay: 2, trang_thai_ngay: 'KHONG_HOP_LE' },
    { ngay_cham_diem: '2026-12-14', diem_san_phu_hss: 0, diem_ngua_iss: 1, diem_uas_ngay: 1 },
  ])
  assert.deepEqual(result.map((r) => r.date), ['2026-12-12', '2026-12-14'])
})
