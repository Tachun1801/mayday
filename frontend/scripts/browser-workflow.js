// Opt-in browser acceptance against a stateful synthetic API only.
import assert from 'node:assert/strict'
import { createServer as httpServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const list = (items) => ({ items, total: items.length, page: 1, limit: 20 })
const patientMode = process.argv[2] === 'PATIENT'
const recoveryMode = process.argv[2] === 'RECOVERY'
const consultationMode = process.argv[2] === 'CONSULTATION'
const caseType = patientMode || process.argv[2] === 'MAN' ? 'MAN' : 'CAP'
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLzQAAAAASUVORK5CYII=', 'base64')
const state = {
  attachments: [], id: '21', visitId: '55', status: 'draft', advice: '', hasVisit: true, firstExamAt: null,
  recordCommon: {}, personalHistory: [], queueItems: [],
  recordDetail: caseType === 'CAP'
    ? { thoi_gian_tiep_xuc_den_khoi_phat: { days: 2, hours: 3 }, thoi_gian_keo_dai_tb: {} }
    : {},
  intakes: 0, newIntakes: 0, firstLookups: 0, firstIntakes: 0, updates: 0, prescriptions: [], labs: [], expire: false,
  signups: 0, daily: [], dailyAttempts: 0, uasCycles: Array.from({ length: 20 }, (_, idx) => ({
    ma_chu_ky: String(101 + idx),
    ngay_bat_dau: '2026-10-01',
    ngay_ket_thuc: '2026-10-07',
    trang_thai_chu_ky: 'DANG_THEO_DOI',
    so_ngay_hop_le: 0,
  })), cycleCreateAttempts: 0, failCyclesGet: false, failNextCycleCreate500AfterCommit: false,
  episodes: [], locations: [], photos: [], denyRead: false, staffCalls: 0,
  allergyContext: [], clinicalSectionGets: 0, lesionChildGets: 0,
  patientsList: [{ ma_benh_nhan: '11', ho_ten: 'Synthetic browser patient', so_dien_thoai: '0000000000' }],
  drugsList: Array.from({ length: 21 }, (_, idx) => ({
    ma_thuoc: `DRUG-${idx + 1}`,
    ten_thuoc: `Synthetic drug ${idx + 1}`,
    hoat_chat: 'Cetirizine',
    nhom_dieu_tri: 'Khang histamine H1 TH2',
  })),
  failNextPost500: false, failNextPatch409: false, failNextStatus409: false, hangNextStatusPatch: false,
  failNextRecordGet: false, failNextReadbackGet: false, malformedNextReadbackGet: false, hangNextReadbackGet: false,
  hangNextProfilePut: false, failNextAccept409: false, failNextAccept500AfterCommit: false,
  mockRecordOverride: null, queuePageSize: 20,
  promsList: [{ ma_ket_qua_proms: '801', ma_phien_kham_man: '55', ngay_kham: '2026-11-07', lan_kham_thu: 1, uct_diem: 12, aect_diem: 14, act_diem_legacy: null, dlqi_diem: 5, cu_q2ol_diem: '18.50' }],
  aasList: [{ ma_nhat_ky_aas: '802', ma_ho_so_man: '21', ngay_theo_doi: '2026-11-07', co_dot_sung_phu: false, diem_aas_ngay: 0 }],
  provocationList: [{
    ma_phien_nghiem_phap: '803',
    ma_phien_kham: '55',
    ngay_kham: '2026-11-07',
    lan_kham_thu: 1,
    ngung_khang_histamine: true,
    thoi_gian_ngung_histamine: '3.00',
    ngung_corticoid: false,
    thoi_gian_ngung_corticoid: null,
    items: [{ ma_chi_tiet_ket_qua_nghiem_phap: '804', ten_nghiem_phap: 'Test da vẻ nổi', ket_qua: 'Duong tinh', nguong_gia_tri_so: null, nguong_gia_tri_chu: '+', don_vi_do: 'diem' }],
  }],
  provocationTypes: [
    { ma_nghiem_phap: '2', ten_nghiem_phap: 'Test da vẻ nổi', phuong_phap_thuc_hien: 'Vẽ da cơ học', thoi_gian_chuan: '15.00', la_can_nguyen_khac: false },
    { ma_nghiem_phap: '9', ten_nghiem_phap: 'Khac', phuong_phap_thuc_hien: null, thoi_gian_chuan: null, la_can_nguyen_khac: true },
  ],
  redFlagList: [], screeningAttempts: 0, aasAttempts: 0, promsAttempts: 0, provocationAttempts: 0,
  failNextScreeningAfterCommit: false, screeningPaged: false,
  failNextAasAfterCommit: false, hideAasReadback: false,
  failNextPromsAfterCommit: false, failNextProvocationAfterCommit: false, hideProvocationReadback: false,
}
const person = state.patientsList[0]
const patientPrincipal = {
  account_id: '8', person_id: '11', patient_id: '11', staff_id: null, branch_id: null, role_id: '4', username: 'synthetic-patient',
  full_name: 'Synthetic browser patient', phone: '0000000000', birth_date: null, gender: null,
  permissions: ['manage_medical_records'],
  allowed_actions: ['labs.read', 'lesions.write', 'media.read', 'media.write', 'patients.read', 'prescriptions.read', 'records.read', 'records.write', 'uas.read', 'uas.write'],
}
const staffPrincipal = {
  account_id: '1', person_id: '7', staff_id: '7', branch_id: '9', role_id: '2', role_name: 'bac_si', role_display_name: 'Bác sĩ', username: 'synthetic',
  full_name: 'Synthetic browser staff',
  permissions: ['manage_medical_records', 'manage_clinical'],
  allowed_actions: ['catalogs.read', 'catalogs.write', 'facilities.read', 'facilities.write', 'labs.read', 'lesions.write', 'media.read', 'media.write', 'patients.read', 'patients.write', 'prescriptions.read', 'records.read', 'records.write', 'uas.read', 'uas.write'],
}
let principal = patientMode ? patientPrincipal : staffPrincipal
if (patientMode) {
  state.advice = 'Synthetic doctor advice'
  state.prescriptions = [{ ma_don_thuoc: '77', items: [{ ma_chi_tiet_don_thuoc: '78', ten_thuoc: 'Synthetic prescribed medicine', lieu_dung: 'Synthetic dose', thoi_gian_dung: 'Synthetic duration' }], stop_instructions: [] }]
  state.labs = [{ ma_ket_qua_can_lam_sang: '88', loai_ket_qua_can_lam_sang: 'MAN', wbc: '0.0000', chi_tiet: { anti_tpo: '1.2345' } }]
}
const record = () => ({
  ma_ho_so: state.id,
  ma_benh_nhan: '11',
  loai_benh_an: caseType,
  trang_thai: state.status,
  has_visit: state.hasVisit,
  thoi_diem_kham_lan_dau: state.firstExamAt,
  assigned_to_current_doctor: state.hasVisit,
  ...state.recordCommon,
  chi_tiet: state.recordDetail,
})
const visit = () => ({ ma_phien_kham: state.visitId, ma_ho_so: state.id, ma_bac_si: '7', loai_benh_an: caseType, ngay_kham: '2026-11-07', lan_kham_thu: 1, dan_do: state.advice, chi_tiet: {} })
let stage = 'setup'
const api = httpServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost'), path = url.pathname.replace(/^\/api\/v1/, '')
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = req.headers['content-type']?.startsWith('image/') ? Buffer.concat(chunks) : chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}
    function respond(data, status = 200, code = status < 400 ? '1000' : '9999') {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify({ code, message: status < 400 ? 'OK' : 'Synthetic controlled error', data }))
    }
    if (path === '/auth/signup') {
      assert.deepEqual(Object.keys(body).sort(), ['birth_date', 'full_name', 'gender', 'password', 'phone', 'username'])
      state.signups++; await delay(80)
      if (body.username === 'synthetic-malformed') return respond({ account_id: '', patient_id: '' }, 201)
      return body.username === 'synthetic-uncertain' ? respond(null, 500) : respond({ account_id: '8', patient_id: '11' }, 201)
    }
    if (path === '/auth/login') {
      if (consultationMode) {
        principal = body.username === 'synthetic-patient' ? { ...patientPrincipal } : { ...staffPrincipal }
      }
      return respond({ token: 'synthetic-browser-token', user_info: principal, expires_in: 900 })
    }
    if (state.expire || req.headers.authorization !== 'Bearer synthetic-browser-token') return respond(null, 401)
    if (path === '/auth/me') {
      if (req.method === 'PUT') {
        if (state.hangNextProfilePut) {
          state.hangNextProfilePut = false
          await delay(700)
          return respond({ user_info: { ...patientPrincipal, full_name: body.full_name } })
        }
        assert.deepEqual(Object.keys(body).sort(), ['birth_date', 'full_name', 'gender', 'phone'])
        Object.assign(principal, body)
      }
      return respond({ user_info: principal })
    }
    if (path === '/patient-consultations' && req.method === 'POST') {
      state.id = '301'
      state.status = 'draft'
      state.hasVisit = false
      state.firstExamAt = null
      state.recordCommon = { ...body.record }
      if (body.personal_history) {
        state.personalHistory = [{ ma_tien_su_ban_than: '901', ma_ho_so: '301', ...body.personal_history }]
      }
      state.queueItems = [{ record_id: '301', patient_id: '11', full_name: patientPrincipal.full_name, loai_benh_an: body.record.loai_benh_an, status: 'draft' }]
      return respond({ record_id: '301', status: 'draft' }, 201)
    }
    if (path === `/patient-consultations/${state.id}` && req.method === 'PATCH') {
      if (state.hasVisit) return respond(null, 409, '1004')
      if (body.record) Object.assign(state.recordCommon, body.record)
      if (body.personal_history) {
        const current = state.personalHistory[0] || { ma_tien_su_ban_than: '901', ma_ho_so: state.id }
        state.personalHistory = [{ ...current, ...body.personal_history }]
      }
      return respond({ record_id: state.id })
    }
    if (path === '/patient-consultations/queue' && req.method === 'GET') {
      const pageNum = Math.max(1, Number(url.searchParams.get('page') || 1))
      const limitNum = Math.max(1, Number(url.searchParams.get('limit') || 20))
      const slice = state.queueItems.slice((pageNum - 1) * limitNum, pageNum * limitNum)
      return respond({ items: slice, total: state.queueItems.length, page: pageNum, limit: limitNum })
    }
    if (path.startsWith('/patient-consultations/') && path.endsWith('/accept') && req.method === 'POST') {
      const acceptId = decodeURIComponent(path.split('/')[2])
      if (state.failNextAccept409) {
        state.failNextAccept409 = false
        return respond(null, 409, '1004')
      }
      state.id = acceptId
      state.hasVisit = true
      state.visitId = '501'
      state.queueItems = state.queueItems.filter((item) => String(item.record_id) !== String(acceptId))
      if (state.failNextAccept500AfterCommit) {
        state.failNextAccept500AfterCommit = false
        return respond(null, 500)
      }
      return respond({ patient_id: '11', record_id: acceptId, visit_id: state.visitId, status: 'draft' }, 201)
    }
    if (path === `/medical-records/${state.id}/clinical/personal-history`) {
      if (req.method === 'GET') { state.clinicalSectionGets++; return respond(list(state.personalHistory)) }
      if (req.method === 'PATCH') {
        const current = state.personalHistory[0] || { ma_tien_su_ban_than: '901', ma_ho_so: state.id }
        state.personalHistory = [{ ...current, ...body }]
        return respond({ record_id: state.id })
      }
    }
    if (patientMode) {
      if (path === '/auth/me') {
        if (req.method === 'PUT') { assert.deepEqual(Object.keys(body).sort(), ['birth_date', 'full_name', 'gender', 'phone']); Object.assign(principal, body) }
        return respond({ user_info: principal })
      }
      if (path.startsWith('/admin') || path.startsWith('/facilities') || path === '/intakes') { state.staffCalls++; return respond(null, 403) }
      if (state.denyRead) return respond(null, 403)
      if (req.method === 'GET' && path.startsWith('/medical-records/') && !path.startsWith(`/medical-records/${state.id}`)) return respond(null, 404)
      if (path === '/patients/11/uas' && req.method === 'GET') return respond(list(state.daily))
      if (path === '/patients/11/uas-cycles' && req.method === 'GET') {
        if (state.failCyclesGet) {
          return respond(null, 500)
        }
        const pageNum = Math.max(1, Number(url.searchParams.get('page') || 1))
        const limitNum = Math.max(1, Number(url.searchParams.get('limit') || 20))
        const slice = state.uasCycles.slice((pageNum - 1) * limitNum, pageNum * limitNum)
        return respond({ items: slice, total: state.uasCycles.length, page: pageNum, limit: limitNum })
      }
      if (path === `/medical-records/${state.id}/uas-cycles` && req.method === 'POST') {
        state.cycleCreateAttempts++
        assert.deepEqual(Object.keys(body), ['ngay_bat_dau'])
        const start = body.ngay_bat_dau
        const [y, m, d] = start.split('-').map(Number)
        const utcEnd = new Date(Date.UTC(y, m - 1, d + 6))
        const end = `${String(utcEnd.getUTCFullYear()).padStart(4, '0')}-${String(utcEnd.getUTCMonth() + 1).padStart(2, '0')}-${String(utcEnd.getUTCDate()).padStart(2, '0')}`
        if (state.uasCycles.some((item) => item.ngay_bat_dau <= end && item.ngay_ket_thuc >= start)) {
          return respond(null, 409, '1004')
        }
        const created = {
          cycle_id: '421',
          ma_chu_ky: '421',
          ngay_bat_dau: start,
          ngay_ket_thuc: end,
          trang_thai_chu_ky: 'DANG_THEO_DOI',
          so_ngay_hop_le: 0,
        }
        state.uasCycles.push(created)
        await delay(60)
        if (state.failNextCycleCreate500AfterCommit) {
          state.failNextCycleCreate500AfterCommit = false
          return respond(null, 500)
        }
        return respond(created, 201)
      }
      if (path === '/uas/daily' && req.method === 'POST') {
        state.dailyAttempts++
        const allowedKeys = ['diem_ngua_iss', 'diem_san_phu_hss', 'ma_ho_so_man', 'ngay_cham_diem']
        if (body.ma_chu_ky !== undefined) allowedKeys.push('ma_chu_ky')
        if (body.trang_thai_dung_thuoc !== undefined) {
          assert.ok(['KHONG_DUNG_THUOC', 'DUNG_THUOC_DEU', 'DUNG_THUOC_KHONG_DEU'].includes(body.trang_thai_dung_thuoc))
          allowedKeys.push('trang_thai_dung_thuoc')
        }
        assert.deepEqual(Object.keys(body).sort(), allowedKeys.sort())
        assert.equal(body.ma_ho_so_man, state.id); assert.equal(body.diem_san_phu_hss, 0); assert.equal(body.diem_ngua_iss, 3)
        if (state.daily.some((row) => row.ngay_cham_diem === body.ngay_cham_diem)) return respond(null, 409, '1010')
        const row = {
          id: '91',
          ma_nhat_ky_uas: '91',
          ...body,
          diem_uas_ngay: 3,
          ma_chu_ky: body.ma_chu_ky || null,
          ngay_thu_may_trong_chu_ky: body.ma_chu_ky ? 1 : null,
          trang_thai_dung_thuoc: body.trang_thai_dung_thuoc || null,
        }
        state.daily.push(row); await delay(80); return respond(row, 201)
      }
      if (path === '/aas/daily' && req.method === 'POST') {
        state.aasAttempts++
        assert.deepEqual(Object.keys(body).sort(), ['anh_huong_ngoai_hinh', 'co_dot_sung_phu', 'do_nang_tong_the', 'han_che_hoat_dong', 'ma_ho_so_man', 'muc_kho_chiu', 'ngay_theo_doi', 'thoi_diem_xuat_hien'])
        if (state.aasList.some((row) => row.ngay_theo_doi === body.ngay_theo_doi)) return respond(null, 409, '1004')
        const score = body.co_dot_sung_phu
          ? body.muc_kho_chiu + body.han_che_hoat_dong + body.anh_huong_ngoai_hinh + body.do_nang_tong_the
          : 0
        const row = { id: '807', ma_nhat_ky_aas: '807', ...body, diem_aas_ngay: score }
        state.aasList.push(row)
        await delay(50)
        if (state.failNextAasAfterCommit) { state.failNextAasAfterCommit = false; return respond(null, 500) }
        return respond(row, 201)
      }
      if (path === '/red-flag-screenings/me' && req.method === 'GET') {
        if (state.screeningPaged) {
          const items = [...Array.from({ length: 20 }, (_, idx) => ({ ...state.redFlagList[0], ma_luot_sang_loc: String(2000 + idx), ma_phien_ung_dung: '22222222-2222-4222-8222-222222222222' })), ...state.redFlagList]
          const page = Number(url.searchParams.get('page') || 1)
          return respond({ items: items.slice((page - 1) * 20, page * 20), total: items.length, page, limit: 20 })
        }
        return respond(list(state.redFlagList))
      }
      if (path === '/red-flag-screenings' && req.method === 'POST') {
        state.screeningAttempts++
        for (const key of ['co_kho_tho_kho_khe_nghen_hong', 'co_chong_mat_tuc_nguc_sap_ngat', 'co_sung_moi_luoi_co_hong', 'co_dau_bung_non_lien_tuc']) assert.equal(typeof body[key], 'boolean')
        assert.match(body.ma_phien_ung_dung, /^[0-9a-f-]{36}$/)
        const hasDanger = Boolean(
          body.co_kho_tho_kho_khe_nghen_hong || body.co_chong_mat_tuc_nguc_sap_ngat
          || body.co_sung_moi_luoi_co_hong || body.co_dau_bung_non_lien_tuc,
        )
        const created = {
          id: String(900 + state.redFlagList.length + 1),
          ma_luot_sang_loc: String(900 + state.redFlagList.length + 1),
          ma_phien_ung_dung: '11111111-1111-4111-8111-111111111111',
          phien_ban_bo_cau_hoi: 'APP_GD1_V1',
          ...body,
          co_nguy_co_phan_ve: hasDanger,
          ket_qua_dieu_huong: hasDanger ? 'NGUY_CO_PHAN_VE' : 'CHUYEN_BUOC_1',
          thoi_diem_hoan_tat: '2026-11-30T09:00:00Z',
        }
        state.redFlagList.unshift(created)
        await delay(50)
        if (state.failNextScreeningAfterCommit) { state.failNextScreeningAfterCommit = false; return respond(null, 500) }
        return respond(created, 201)
      }
      if (path === `/medical-records/${state.id}/lesions`) {
        if (req.method === 'GET') return respond(list(state.episodes))
        assert.deepEqual(Object.keys(body).sort(), ['chi_tiet_dot_ton_thuong', 'ten_dot_ton_thuong_da'])
        state.episodes.push({ ma_dot_ton_thuong_da: '41', ...body }); await delay(80); return respond({ id: '41' }, 201)
      }
      if (path.endsWith('/lesions/41/locations')) {
        if (req.method === 'GET') { state.lesionChildGets++; return respond(list(state.locations)) }
        assert.deepEqual(Object.keys(body), ['vi_tri_co_the'])
        state.locations.push({ ma_vi_tri_ton_thuong: '51', ...body }); return respond({ id: '51' }, 201)
      }
      if (path.endsWith('/lesions/41/photos')) {
        if (req.method === 'GET') { state.lesionChildGets++; return respond(list(state.photos)) }
        assert.deepEqual(Object.keys(body).sort(), ['ma_tep_dinh_kem', 'ma_vi_tri_ton_thuong', 'moc_tien_trien', 'thoi_diem_chup'])
        assert.equal(body.ma_tep_dinh_kem, '31'); assert.equal(body.ma_vi_tri_ton_thuong, '51'); assert.equal(body.moc_tien_trien, 'start')
        state.photos.push({ ma_anh: '61', ...body }); await delay(80); return respond({ id: '61' }, 201)
      }
      if (path.endsWith('/lesions/41/photos/61') && req.method === 'PATCH') { Object.assign(state.photos[0], body); return respond({ id: '61' }) }
    }
    if (req.method === 'POST' && path === '/patients/first-contact/lookup') {
      state.firstLookups++
      assert.deepEqual(Object.keys(body).sort(), ['phone', 'username'])
      if (body.username === 'synthetic-denied') return respond(null, 403, '1009')
      if (body.username !== 'synthetic-first-contact' || body.phone !== '0000000000' || state.firstIntakes) return respond(null, 404)
      await delay(80)
      return respond({ patient_id: '11', full_name: person.ho_ten, birth_date: null, gender: null })
    }
    if (req.method === 'POST' && path === '/patients/11/first-contact') {
      assert.deepEqual(Object.keys(body).sort(), ['phone', 'record', 'username', 'visit'])
      assert.equal(body.username, 'synthetic-first-contact'); assert.equal(body.phone, '0000000000')
      assert.equal(body.record.loai_benh_an, caseType)
      if (state.firstIntakes) return respond(null, 409, '1004')
      state.firstIntakes++; state.id = '20'; state.visitId = '54'; state.status = 'draft'
      await delay(80)
      if (state.failNextPost500) { state.failNextPost500 = false; return respond(null, 500) }
      return respond({ patient_id: '11', record_id: state.id, visit_id: state.visitId, status: state.status }, 201)
    }
    if (req.method === 'POST' && path === '/intakes') {
      state.newIntakes++
      state.patientsList.push({ ma_benh_nhan: '12', ho_ten: body.patient?.ho_ten || 'Synthetic new patient', so_dien_thoai: body.patient?.so_dien_thoai || '0912345678' })
      await delay(80)
      if (state.failNextPost500) { state.failNextPost500 = false; return respond(null, 500) }
      return respond({ patient_id: '12', record_id: '25', visit_id: '67', status: 'draft' }, 201)
    }
    if (path === `/medical-records/${state.id}/clinical/allergy-context`) {
      if (req.method === 'GET') { state.clinicalSectionGets++; return respond(list(state.allergyContext)) }
      if (req.method === 'PATCH') {
        const current = state.allergyContext[0] || { ma_hoan_canh_khoi_phat: '101' }
        state.allergyContext = [{ ...current, ...body }]
        return respond({ record_id: state.id })
      }
    }
    if (path === `/medical-records/${state.id}/lesions`) {
      if (req.method === 'GET') return respond(list(state.episodes))
      assert.ok(typeof body.ten_dot_ton_thuong_da === 'string' && body.ten_dot_ton_thuong_da.trim())
      state.episodes.push({ ma_dot_ton_thuong_da: '41', ...body }); await delay(80); return respond({ id: '41' }, 201)
    }
    if (path.endsWith('/lesions/41/locations')) {
      if (req.method === 'GET') { state.lesionChildGets++; return respond(list(state.locations)) }
      assert.ok(typeof body.vi_tri_co_the === 'string' && body.vi_tri_co_the.trim())
      state.locations.push({ ma_vi_tri_ton_thuong: '51', ...body }); return respond({ id: '51' }, 201)
    }
    if (path.endsWith('/lesions/41/photos')) {
      if (req.method === 'GET') { state.lesionChildGets++; return respond(list(state.photos)) }
      assert.ok(/^[1-9][0-9]*$/.test(String(body.ma_tep_dinh_kem || '')))
      state.photos.push({ ma_anh: '61', ...body }); await delay(80); return respond({ id: '61' }, 201)
    }
    if (req.method === 'GET') {
      if (state.hangNextReadbackGet && (path === '/patients' || path.endsWith('/prescriptions'))) {
        await delay(5000)
      }
      if (state.failNextRecordGet && path === `/medical-records/${state.id}`) {
        state.failNextRecordGet = false
        return respond(null, 500)
      }
      if (state.malformedNextReadbackGet && path.endsWith('/prescriptions')) {
        state.malformedNextReadbackGet = false
        return respond({}, 200, '1000')
      }
      if (state.failNextReadbackGet && (path.endsWith('/prescriptions') || path === `/medical-records/${state.id}/visits/${state.visitId}`)) {
        state.failNextReadbackGet = false
        return respond(null, 500)
      }
      if (path === '/catalogs/drugs') {
        const pageNum = Number(url.searchParams.get('page') || 1)
        const limitNum = Number(url.searchParams.get('limit') || 20)
        const slice = state.drugsList.slice((pageNum - 1) * limitNum, pageNum * limitNum)
        return respond({ items: slice, total: state.drugsList.length, page: pageNum, limit: limitNum })
      }
      if (path === '/catalogs/provocation-types') {
        return respond(list(state.provocationTypes))
      }
      if (path === '/doctor/worklist') {
        return respond({ ...list([]), counts: { all: 0, pending: state.queueItems.length, draft: 0, in_progress: 0, completed: 0 } })
      }
      if (path === '/workspace/counters') {
        return respond({ unread_notifications: 0, pending_queue_count: state.queueItems.length, active_records_count: 1, staff_assignment: null })
      }
      if (path.includes('/clinical/')) { state.clinicalSectionGets++; return respond(list([])) }
      if (path === '/patients') return respond(list(state.patientsList))
      if (path === '/patients/11') return respond(person)
      if (path === '/patients/11/medical-records' || path === '/medical-records') {
        return respond(list([record(), { ma_ho_so: '999', ma_benh_nhan: '99', loai_benh_an: 'CAP', trang_thai: 'draft', has_visit: true, assigned_to_current_doctor: true }]))
      }
      if (path === `/medical-records/${state.id}`) {
        if (state.mockRecordOverride) {
          const override = state.mockRecordOverride
          state.mockRecordOverride = null
          return respond(override)
        }
        return respond(record())
      }
      if (path === `/medical-records/${state.id}/visits`) return respond(list([visit()]))
      if (path === `/medical-records/${state.id}/visits/${state.visitId}`) return respond(visit())
      if (path.endsWith('/attachments')) {
        const pageNum = Number(url.searchParams.get('page') || 1)
        const limitNum = Number(url.searchParams.get('limit') || 20)
        return respond({ items: state.attachments.slice((pageNum - 1) * limitNum, pageNum * limitNum), total: state.attachments.length, page: pageNum, limit: limitNum })
      }
      if (path.endsWith('/attachments/31/content')) { res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, no-store' }); res.end(PNG); return }
      if (path.endsWith('/uas-cycles/421/summary')) {
        return respond({
          cycle_id: '421',
          record_id: state.id,
          ngay_bat_dau: '2026-11-28',
          ngay_ket_thuc: '2026-12-04',
          trang_thai_chu_ky: 'DANG_THEO_DOI',
          so_ngay_ghi_nhan_trong_ho_so: 2,
          so_ngay_hop_le_trong_ho_so: 2,
          so_ngay_khong_hop_le_trong_ho_so: 0,
          so_ngay_thieu_trong_ho_so: 5,
          du_7_ngay_hop_le_trong_ho_so: false,
          tong_hss_hop_le: 0,
          tong_iss_hop_le: 3,
          tong_uas_hop_le: 3,
          uas7_chinh_thuc_trong_ho_so: null,
          theo_nhom_thuoc: {
            KHONG_DUNG_THUOC: { so_ngay_hop_le: 1, tong_hss: 0, tong_iss: 3, tong_uas: 3 },
            DUNG_THUOC_DEU: { so_ngay_hop_le: 0, tong_hss: 0, tong_iss: 0, tong_uas: 0 },
            DUNG_THUOC_KHONG_DEU: { so_ngay_hop_le: 0, tong_hss: 0, tong_iss: 0, tong_uas: 0 },
            chua_ghi_nhan_thuoc: { so_ngay_hop_le: 0, tong_hss: 0, tong_iss: 0, tong_uas: 0 },
          },
          days: [
            { ma_nhat_ky_uas: '91', ngay_cham_diem: '2026-11-28', ngay_thu_may_trong_chu_ky: 1, diem_san_phu_hss: 0, diem_ngua_iss: 3, diem_uas_ngay: 3, trang_thai_ngay: 'HOP_LE', trang_thai_dung_thuoc: 'KHONG_DUNG_THUOC' },
          ],
        })
      }
      if (path.endsWith('/uas-cycles')) {
        return respond(list([{ ma_chu_ky: '421', ngay_bat_dau: '2026-11-28', ngay_ket_thuc: '2026-12-04', trang_thai_chu_ky: 'DANG_THEO_DOI', so_ngay_hop_le: 2 }]))
      }
      if (path.endsWith('/proms')) {
        return respond(list(state.promsList))
      }
      if (path.endsWith('/aas')) {
        return respond(list(state.hideAasReadback ? state.aasList.slice(0, 1) : state.aasList))
      }
      if (path.endsWith('/provocation-tests')) {
        return respond(list(state.hideProvocationReadback ? state.provocationList.slice(0, 1) : state.provocationList))
      }
      if (path.endsWith('/prescriptions')) return respond(list(state.prescriptions))
      if (path.endsWith('/labs')) return respond(list(state.labs))
      return respond(list([]))
    }
    if (req.method === 'POST' && path === '/patients/11/intakes') {
      state.intakes++
      assert.deepEqual(Object.keys(body).sort(), ['record', 'visit'])
      assert.equal(body.record.loai_benh_an, caseType)
      state.id = '22'; state.visitId = '66'; state.status = 'draft'
      await delay(80)
      return respond({ patient_id: '11', record_id: state.id, visit_id: state.visitId, status: state.status }, 201)
    }
    if (req.method === 'POST' && path.endsWith('/attachments')) {
      assert.deepEqual(body, PNG)
      const attachmentId = state.attachments.length === 0 ? '31' : String(30 + state.attachments.length + 1)
      state.attachments.push({ id: attachmentId, ten_tep_goc: attachmentId === '31' ? 'synthetic.png' : `synthetic-${attachmentId}.png`, dinh_dang_tep: 'png', dung_luong_byte: String(PNG.length) })
      await delay(80)
      return respond({ id: attachmentId, record_id: state.id }, 201)
    }
    if (req.method === 'PATCH' && path.startsWith('/catalogs/drugs/')) {
      const code = decodeURIComponent(path.split('/').pop())
      const drug = state.drugsList.find((item) => item.ma_thuoc === code)
      if (!drug) return respond(null, 404)
      if (state.failNextPatch409) {
        state.failNextPatch409 = false
        drug.ten_thuoc = 'Server updated drug 21'
        return respond(null, 409, '1004')
      }
      Object.assign(drug, body)
      return respond({ id: code })
    }
    if (req.method === 'PATCH' && path.endsWith('/status')) {
      if (state.hangNextStatusPatch) {
        state.hangNextStatusPatch = false
        await delay(5000)
      }
      if (state.failNextStatus409) {
        state.failNextStatus409 = false
        state.status = 'in_progress'
        return respond(null, 409, '1004')
      }
      assert.equal(body.status, state.status === 'draft' ? 'in_progress' : 'completed')
      state.status = body.status
      if (state.status === 'in_progress' && !state.firstExamAt) {
        state.firstExamAt = '2026-11-28T10:30:00Z'
      }
      return respond({ id: state.id, status: state.status })
    }
    if (req.method === 'PATCH' && path.endsWith(`/visits/${state.visitId}`)) {
      if (body.visit?.dan_do === 'Synthetic invalid 400') return respond(null, 400, '1004')
      if (state.failNextPatch409) {
        state.failNextPatch409 = false
        state.advice = 'Server concurrent advice'
        return respond(null, 409, '1004')
      }
      state.updates++
      state.advice = body.visit.dan_do
      // Simulate an ambiguous mutation outcome: persistence happened, but the
      // first response is a controlled failure. The UI must force readback.
      return state.updates === 1 ? respond(null, 500) : respond({ id: state.visitId, record_id: state.id })
    }
    if (req.method === 'POST' && path.endsWith('/prescriptions')) {
      assert.equal(body.items.length, 1)
      assert.equal(body.items[0].ten_thuoc_bo_sung, 'Synthetic medication')
      state.prescriptions.push({ ma_don_thuoc: '77', ma_phien_kham: state.visitId, ngay_ke_don: body.ngay_ke_don, trang_thai_don: 'DANG_DIEU_TRI', items: [{ ma_chi_tiet_don_thuoc: '78', ...body.items[0] }], stop_instructions: [] })
      await delay(80)
      if (state.failNextPost500) { state.failNextPost500 = false; return respond(null, 500) }
      return respond({ prescription_id: '77', record_id: state.id }, 201)
    }
    if (req.method === 'PATCH' && path.endsWith('/prescriptions/77/cancel')) {
      assert.deepEqual(Object.keys(body), [])
      const rx = state.prescriptions.find((item) => item.ma_don_thuoc === '77')
      if (!rx || rx.trang_thai_don !== 'DANG_DIEU_TRI') return respond(null, 409, '1004')
      rx.trang_thai_don = 'HUY'
      return respond({ prescription_id: '77', record_id: state.id, visit_id: state.visitId, status: 'HUY' })
    }
    if (req.method === 'POST' && path.endsWith('/labs')) {
      assert.equal(body.result.wbc, '0.0000'); assert.equal(body.detail[caseType === 'CAP' ? 'lym' : 'anti_tpo'], '1.2345')
      state.labs.push({ ma_ket_qua_can_lam_sang: '88', ma_phien_kham: state.visitId, loai_ket_qua_can_lam_sang: caseType, ...body.result, chi_tiet: body.detail })
      return respond({ result_id: '88', record_id: state.id }, 201)
    }
    if (req.method === 'POST' && path.endsWith('/proms')) {
      state.promsAttempts++
      const row = { ma_ket_qua_proms: '805', ma_phien_kham_man: state.visitId, ngay_kham: '2026-11-07', lan_kham_thu: 1, ...body }
      state.promsList.push(row)
      if (state.failNextPromsAfterCommit) { state.failNextPromsAfterCommit = false; return respond(null, 500) }
      return respond({ prom_id: '805', visit_id: state.visitId }, 201)
    }
    if (req.method === 'POST' && path.endsWith('/provocation-tests')) {
      state.provocationAttempts++
      assert.ok(Array.isArray(body.items) && body.items.length >= 1)
      const created = {
        ma_phien_nghiem_phap: '806',
        ma_phien_kham: state.visitId,
        ngay_kham: '2026-11-07',
        lan_kham_thu: 1,
        ...body,
        items: body.items.map((item, idx) => ({
          ma_chi_tiet_ket_qua_nghiem_phap: String(810 + idx),
          ten_nghiem_phap: state.provocationTypes.find((t) => t.ma_nghiem_phap === item.loai_nghiem_phap)?.ten_nghiem_phap || 'Test',
          ...item,
        })),
      }
      state.provocationList.push(created)
      if (state.failNextProvocationAfterCommit) { state.failNextProvocationAfterCommit = false; return respond(null, 500) }
      return respond({ provocation_id: '806' }, 201)
    }
    respond(null, 404)
  } catch {
    // Never print request bodies. These fixtures contain no real records.
    res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ code: '9999', data: null }))
  }
})

function resolveChromeExecutable() {
  if (process.env.MAYDAY_TEST_CHROME) return process.env.MAYDAY_TEST_CHROME
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe') : '',
    '/usr/bin/google-chrome',
  ].filter(Boolean)
  return candidates.find((candidate) => existsSync(candidate)) || '/usr/bin/google-chrome'
}

class DevTools {
  sequence = 0
  pending = new Map()
  constructor(socket) {
    this.socket = socket
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data)
      const request = this.pending.get(message.id)
      if (!request) return
      clearTimeout(request.timer); this.pending.delete(message.id)
      if (message.error) request.reject(new Error(`Browser protocol: ${message.error.message}`))
      else request.resolve(message.result)
    })
  }
  call(method, params = {}) {
    const id = ++this.sequence
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Browser command timeout: ${method}`)) }, 10000)
      this.pending.set(id, { resolve, reject, timer })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }
  async evaluate(expression) {
    const response = await this.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (response.exceptionDetails) throw new Error('Browser evaluation failed')
    return response.result?.value
  }
  async wait(expression) {
    const deadline = Date.now() + 15000
    while (Date.now() < deadline) { if (await this.evaluate(`Boolean(${expression})`)) return; await delay(40) }
    throw new Error(`Browser condition timed out: ${expression}`)
  }
  async fill(selector, value) {
    assert.equal(await this.evaluate(`(() => { const el=document.querySelector(${JSON.stringify(selector)}); if(!el)return false; const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value')?.set; if(setter)setter.call(el,${JSON.stringify(value)}); else el.value=${JSON.stringify(value)}; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`), true)
  }
  async clickText(selector, text) {
    assert.equal(await this.evaluate(`(() => { const el=[...document.querySelectorAll(${JSON.stringify(selector)})].find(x=>x.textContent.trim()===${JSON.stringify(text)}); if(!el)return false; el.click(); return true; })()`), true)
  }
  async submitIn(summary, twice = false) {
    const expression = `(() => { const el=[...document.querySelectorAll('details > summary')].find(x=>x.textContent.trim()===${JSON.stringify(summary)}); if(!el)return false; el.parentElement.open=true; const f=el.parentElement.querySelector('form'); if(!f)return false; f.requestSubmit(); ${twice ? 'f.requestSubmit();' : ''} return true; })()`
    assert.equal(await this.evaluate(expression), true)
  }
  async fillIn(summary, selector, value) {
    assert.equal(await this.evaluate(`(() => { const s=[...document.querySelectorAll('summary')].find(x=>x.textContent.trim()===${JSON.stringify(summary)}); if(!s)return false; s.parentElement.open=true; const el=s.parentElement.querySelector(${JSON.stringify(selector)}); if(!el)return false; const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value')?.set; if(setter)setter.call(el,${JSON.stringify(value)}); else el.value=${JSON.stringify(value)}; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`), true)
  }
}
async function patientWorkflow(browser, origin, temporary) {
  const spa = async (path) => browser.evaluate(`history.pushState({},'',${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate'))`)
  stage = 'patient signup and duplicate submit'
  await browser.call('Page.navigate', { url: `${origin}/register` })
  await browser.wait("document.querySelector('#signup-name')")
  await browser.fill('#signup-name', 'Synthetic browser patient'); await browser.fill('#signup-phone', '0900000000')
  await browser.fill('#signup-username', 'synthetic-patient'); await browser.fill('#signup-password', 'synthetic-patient-password'); await browser.fill('#signup-confirm', 'different-password')
  await browser.evaluate("document.querySelector('form').requestSubmit()")
  await browser.wait("document.querySelector('[role=alert]')")
  assert.equal(state.signups, 0)
  await browser.fill('#signup-confirm', 'synthetic-patient-password')
  await browser.evaluate("(() => { const f=document.querySelector('form'); f.requestSubmit(); f.requestSubmit(); })()")
  await browser.wait("document.body.textContent.includes('Đã tạo tài khoản')")
  assert.equal(state.signups, 1)
  await browser.clickText('a', 'Đăng nhập')
  await browser.wait("document.querySelector('#username')")
  await browser.fill('#username', 'synthetic-patient'); await browser.fill('#password', 'synthetic-patient-password')
  await browser.evaluate("document.querySelector('form').requestSubmit()")
  await browser.wait("location.pathname==='/portal' && document.body.textContent.includes('Góc sức khỏe của bạn')")
  assert.equal(await browser.evaluate("Boolean(document.querySelector('a[href=\"/admin\"],a[href=\"/patients/new\"]'))"), false)
  stage = 'patient workspace guards and read permission error'
  await spa('/admin')
  await browser.wait("location.pathname==='/portal'")
  assert.equal(state.staffCalls, 0)
  state.denyRead = true
  await browser.clickText('a', 'Hồ sơ của tôi')
  await browser.wait("document.querySelector('[role=alert]') && document.body.textContent.includes('không có quyền')")
  state.denyRead = false
  await browser.clickText('button', 'Thử lại')
  await browser.wait("document.querySelector('a[href=\"/portal/records/21\"]')")
  stage = 'patient owned record, prescriptions, labs and guessed ID'
  await spa('/portal/records/999')
  await browser.wait("document.querySelector('[role=alert]')")
  assert.equal(await browser.evaluate("Boolean(document.querySelector('input[name=images]'))"), false)
  await spa('/portal/records/21')
  await browser.wait("[...document.querySelectorAll('summary')].some(x=>x.textContent.trim()==='Xem chi tiết 55') && [...document.querySelectorAll('summary')].some(x=>x.textContent.trim()==='Xem chi tiết 77') && [...document.querySelectorAll('summary')].some(x=>x.textContent.trim()==='Xem chi tiết 88')")
  assert.equal(await browser.evaluate("document.body.textContent.includes('Synthetic doctor advice') || document.body.textContent.includes('Synthetic prescribed medicine')"), false)
  await browser.clickText('summary', 'Xem chi tiết 55')
  await browser.clickText('summary', 'Xem chi tiết 77')
  await browser.clickText('summary', 'Xem chi tiết 88')
  await browser.wait("document.body.textContent.includes('Synthetic doctor advice') && document.body.textContent.includes('Synthetic prescribed medicine') && document.body.textContent.includes('1.2345')")
  assert.equal(await browser.evaluate("Boolean(document.querySelector('[name=\"visit.dan_do\"], [name=\"dose-0\"], [name=\"result.wbc\"]'))"), false)
  stage = 'deferred episode details do not fetch child resources before open'
  await browser.fillIn('Ghi nhận đợt tổn thương mới', '[name=name]', 'Synthetic episode')
  await browser.submitIn('Ghi nhận đợt tổn thương mới', true)
  await browser.wait("document.body.textContent.includes('Synthetic episode') && [...document.querySelectorAll('summary')].some(x=>x.textContent.trim()==='Xem chi tiết 41')")
  assert.equal(state.episodes.length, 1)
  assert.equal(state.lesionChildGets, 0)
  assert.equal(await browser.evaluate("Boolean(document.querySelector('select[name=attachment]'))"), false)
  stage = 'open episode 41 details while attachments are empty'
  await browser.clickText('summary', 'Xem chi tiết 41')
  await browser.wait("Boolean(document.querySelector('select[name=attachment]')) && ![...document.querySelectorAll('p[role=status]')].some(x=>x.textContent.includes('Đang tải dữ liệu'))")
  assert.ok(state.lesionChildGets >= 2)
  stage = 'fill photo draft before uploading image'
  await browser.fillIn('Thêm ảnh tiến triển vào đợt này', '[name=taken]', '2026-11-07T10:00')
  await browser.fillIn('Thêm ảnh tiến triển vào đợt này', '[name=stage]', 'start')
  stage = 'upload private image and verify live selector sync'
  await browser.wait("document.querySelector('input[name=images]')")
  const imagePath = join(temporary, 'synthetic.png'); await writeFile(imagePath, PNG)
  const document = await browser.call('DOM.getDocument')
  const input = await browser.call('DOM.querySelector', { nodeId: document.root.nodeId, selector: 'input[name=images]' })
  await browser.call('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [imagePath] })
  await browser.wait("document.querySelector('ul[aria-label=\"Xem trước ảnh đã chọn\"] img.private-image')?.naturalWidth===1")
  await browser.evaluate("(() => { const f=document.querySelector('input[name=images]').form; f.requestSubmit(); f.requestSubmit(); })()")
  await browser.wait("document.body.textContent.includes('synthetic.png') && !document.querySelector('form[aria-busy=true]') && [...document.querySelectorAll('select[name=attachment] option')].some(x=>x.value==='31')")
  assert.equal(await browser.evaluate("Boolean(document.querySelector('ul[aria-label=\"Xem trước ảnh đã chọn\"]'))"), false)
  assert.equal(state.attachments.length, 1)
  assert.equal(await browser.evaluate("document.querySelector('[name=taken]')?.value"), '2026-11-07T10:00')
  assert.equal(await browser.evaluate("document.querySelector('[name=stage]')?.value"), 'start')
  stage = 'view private uploaded image'
  await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Xem thu nhỏ bảo mật')")
  await browser.clickText('button', 'Xem thu nhỏ bảo mật')
  await browser.wait("document.querySelector('img.media-gallery-thumb')?.naturalWidth===1")
  await browser.clickText('button', 'Phóng to')
  await browser.wait("document.querySelector('[role=dialog] img')?.naturalWidth===1")
  await browser.clickText('button', 'Đóng')
  await browser.wait("!document.querySelector('[role=dialog]')")
  stage = 'create lesion location and link uploaded photo'
  await browser.fillIn('Thêm vị trí trên cơ thể', '[name=name]', 'Synthetic body location')
  await browser.submitIn('Thêm vị trí trên cơ thể')
  await browser.wait("[...document.querySelectorAll('select[name=location] option')].some(x=>x.value==='51')")
  await browser.fill('select[name=attachment]', '31'); await browser.fill('select[name=location]', '51')
  await browser.submitIn('Thêm ảnh tiến triển vào đợt này', true)
  await browser.wait("document.body.textContent.includes('Xem chi tiết 61')")
  assert.equal(state.photos.length, 1)
  stage = 'update lesion photo NRS score'
  await browser.clickText('summary', 'Xem chi tiết 61')
  await browser.wait("[...document.querySelectorAll('summary')].some(x=>x.textContent.trim()==='Cập nhật mốc và triệu chứng đã ghi nhận')")
  await browser.fillIn('Cập nhật mốc và triệu chứng đã ghi nhận', '[name=diem_ngua_nrs]', '0')
  await browser.submitIn('Cập nhật mốc và triệu chứng đã ghi nhận')
  await browser.wait("!document.querySelector('form[aria-busy=true]') && document.querySelector('[name=diem_ngua_nrs]')?.value==='0'")
  assert.equal(state.photos[0].diem_ngua_nrs, 0)
  stage = 'patient UAS zero/three and duplicate/readback'
  await browser.evaluate(`(() => {
    const RealDate = window.Date
    let mockNow = RealDate.parse('2026-11-28T16:59:58.000Z')
    class MockDate extends RealDate {
      constructor(...args) {
        super(...(args.length === 0 ? [mockNow] : args))
      }
      static now() { return mockNow }
    }
    MockDate.parse = RealDate.parse
    MockDate.UTC = RealDate.UTC
    window.__setMockNow = (iso) => { mockNow = RealDate.parse(iso) }
    window.__restoreClock = () => { window.Date = RealDate }
    window.Date = MockDate
  })()`)
  state.failCyclesGet = true
  await browser.clickText('a', 'Nhật ký UAS')
  await browser.wait("[...document.querySelectorAll('summary')].some(x=>x.textContent.trim()==='Xem chi tiết 21')")
  await browser.clickText('summary', 'Xem chi tiết 21')
  await browser.wait("document.body.textContent.includes('Chọn hồ sơ này để ghi UAS')")
  await browser.clickText('button', 'Chọn hồ sơ này để ghi UAS')
  await browser.wait("document.querySelector('[name=hss]') && document.body.textContent.includes('Không tải được danh sách chu kỳ UAS7')")
  await browser.evaluate("document.querySelector('[aria-label=\"Chọn mức độ sẩn phù HSS\"] button:nth-child(1)').click(); document.querySelector('[aria-label=\"Chọn mức độ ngứa ISS\"] button:nth-child(4)').click()")
  stage = 'patient UAS cycle fetch error blocks silent unlinked submit and preserves HSS/ISS draft on retry'
  await browser.evaluate("document.querySelector('[name=hss]').form.requestSubmit()")
  await browser.wait("document.body.textContent.includes('Hãy bấm \"Thử lại tải chu kỳ\"')")
  assert.equal(state.dailyAttempts, 0)
  state.failCyclesGet = false
  await browser.clickText('button', 'Thử lại tải chu kỳ')
  await browser.wait("!document.body.textContent.includes('Không tải được danh sách chu kỳ UAS7') && document.body.textContent.includes('Trang chu kỳ hiện tại không có chu kỳ đang theo dõi phủ ngày 2026-11-28')")
  assert.equal(await browser.evaluate("document.querySelector('[name=hss]')?.value"), '0')
  assert.equal(await browser.evaluate("document.querySelector('[name=iss]')?.value"), '3')
  stage = 'patient create cycle uncertain POST 500 -> page 1 readback stays unresolved -> page 2 readback confirms without losing HSS/ISS draft'
  state.failNextCycleCreate500AfterCommit = true
  await browser.clickText('button', 'Bắt đầu chu kỳ 7 ngày từ hôm nay')
  await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đọc lại dữ liệu')")
  assert.equal(state.cycleCreateAttempts, 1)
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("document.body.textContent.includes('Chưa tìm thấy bản ghi cần đối soát ở trang này')")
  assert.equal(await browser.evaluate("[...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đã thấy bản ghi đã lưu'))"), false)
  await browser.clickText('button', 'Trang sau')
  await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đã thấy bản ghi đã lưu'))")
  await browser.clickText('button', 'Đã thấy bản ghi đã lưu — kết thúc thao tác này')
  await browser.wait("document.body.textContent.includes('Đã tạo chu kỳ #421 (2026-11-28 → 2026-12-04)') && [...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Trang chu kỳ sau')")
  assert.equal(await browser.evaluate("document.querySelector('[name=hss]')?.value"), '0')
  assert.equal(await browser.evaluate("document.querySelector('[name=iss]')?.value"), '3')
  assert.equal(await browser.evaluate("document.querySelector('[name=cycle_id]')?.value"), '421')
  stage = 'patient UAS cycle pagination keeps explicit selection and submits linked daily score with medication status'
  await browser.clickText('button', 'Trang chu kỳ sau')
  await browser.wait("document.body.textContent.includes('Trang chu kỳ 2 · 21 chu kỳ')")
  await browser.fill('[name=cycle_id]', '421')
  await browser.fill('[name=medication_status]', 'DUNG_THUOC_DEU')
  await browser.clickText('button', 'Trang chu kỳ trước')
  await browser.wait("document.body.textContent.includes('Trang chu kỳ 1 · 21 chu kỳ')")
  assert.equal(await browser.evaluate("document.querySelector('[name=cycle_id]')?.value"), '421')
  assert.equal(await browser.evaluate("document.querySelector('[name=medication_status]')?.value"), 'DUNG_THUOC_DEU')
  await browser.evaluate("(() => { const f=document.querySelector('[name=hss]').form; f.requestSubmit(); f.requestSubmit(); })()")
  await browser.wait("document.body.textContent.includes('Đã lưu điểm ngày') && document.body.textContent.includes('Chu kỳ #421 (ngày 1/7)') && document.body.textContent.includes('DUNG_THUOC_DEU')")
  assert.equal(state.dailyAttempts, 1); assert.equal(state.daily.length, 1); assert.equal(state.daily[0].ma_chu_ky, '421'); assert.equal(state.daily[0].trang_thai_dung_thuoc, 'DUNG_THUOC_DEU')
  stage = 'N03b patient records daily AAS independently on selected MAN record'
  await browser.fill('select[name=co_dot_sung_phu]', 'true')
  await browser.wait("!document.querySelector('select[name=muc_kho_chiu]').disabled")
  await browser.fill('select[name=muc_kho_chiu]', '1')
  await browser.fill('select[name=han_che_hoat_dong]', '2')
  await browser.fill('select[name=anh_huong_ngoai_hinh]', '1')
  await browser.fill('select[name=do_nang_tong_the]', '2')
  state.failNextAasAfterCommit = true
  state.hideAasReadback = true
  await browser.evaluate("document.querySelector('select[name=co_dot_sung_phu]').form.requestSubmit()")
  await browser.wait("document.querySelector('select[name=co_dot_sung_phu]').closest('form').querySelector('.readback-panel')")
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("document.body.textContent.includes('Chưa tìm thấy bản ghi cần đối soát')")
  assert.equal(await browser.evaluate("document.querySelector('select[name=co_dot_sung_phu]').closest('fieldset').disabled"), true)
  assert.equal(state.aasAttempts, 1)
  state.hideAasReadback = false
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đã thấy bản ghi đã lưu — kết thúc thao tác này' && !x.disabled)")
  await browser.clickText('button', 'Đã thấy bản ghi đã lưu — kết thúc thao tác này')
  await browser.wait("document.body.textContent.includes('Đã lưu nhật ký AAS ngày') && document.body.textContent.includes('6')")
  assert.equal(state.aasList.length, 2)
  assert.equal(state.aasList[1].diem_aas_ngay, 6)
  stage = 'patient UAS duplicate selection'
  await browser.clickText('a', 'Tổng quan'); await browser.wait("location.pathname==='/portal'")
  await browser.clickText('a', 'Nhật ký UAS')
  await browser.wait("[...document.querySelectorAll('summary')].some(x=>x.textContent.trim()==='Xem chi tiết 21')")
  await browser.clickText('summary', 'Xem chi tiết 21')
  await browser.wait("document.body.textContent.includes('Chọn hồ sơ này để ghi UAS')")
  await browser.clickText('button', 'Chọn hồ sơ này để ghi UAS')
  await browser.wait("document.querySelector('[name=hss]')")
  await browser.wait("document.body.textContent.includes('Đã lưu nhật ký AAS ngày')")
  assert.equal(await browser.evaluate("document.querySelector('select[name=co_dot_sung_phu]').closest('fieldset').disabled"), true)
  assert.equal(await browser.evaluate("document.querySelector('select[name=co_dot_sung_phu]').closest('fieldset').hidden"), true)
  assert.equal(state.aasAttempts, 1)
  stage = 'patient UAS duplicate blocked by existingState'
  await browser.wait("document.querySelector('[name=hss]').closest('fieldset').disabled && document.querySelector('[name=hss]').closest('fieldset').hidden")
  assert.equal(state.dailyAttempts, 1)
  stage = 'patient UAS automatic midnight timer rollover and focus reset without re-submitting'
  await browser.evaluate("window.__setMockNow('2026-11-28T17:01:00.000Z')")
  await browser.wait("document.body.textContent.includes('Điểm ngày 2026-11-29') && !document.body.textContent.includes('Đã lưu điểm ngày 2026-11-28') && document.querySelector('input[name=hss]')?.value==='' && document.querySelector('input[name=iss]')?.value===''")
  assert.equal(state.dailyAttempts, 1)
  await browser.evaluate("document.querySelector('[aria-label=\"Chọn mức độ sẩn phù HSS\"] button:nth-child(2)').click()")
  await browser.evaluate("window.__setMockNow('2026-11-29T17:01:00.000Z'); window.dispatchEvent(new Event('focus'))")
  await browser.wait("document.body.textContent.includes('Điểm ngày 2026-11-30') && document.querySelector('input[name=hss]')?.value===''")
  assert.equal(state.dailyAttempts, 1)
  await browser.evaluate("window.__restoreClock?.()")
  stage = 'patient own profile remains signed in and responsive layout'
  await browser.clickText('a', 'Tài khoản')
  await browser.wait("document.querySelector('#full-name')")
  assert.equal(await browser.evaluate("[...document.querySelectorAll('input,select')].every(x=>x.labels.length>0)"), true)
  await browser.fill('#full-name', 'Synthetic updated patient')
  await browser.evaluate("document.querySelector('#full-name').form.requestSubmit()")
  await browser.wait("document.body.textContent.includes('Đã cập nhật thông tin cá nhân') && document.querySelector('aside').textContent.includes('Synthetic updated patient')")
  stage = 'N03d patient red-flag screening page checks danger confirmation and saves'
  await browser.clickText('a', 'Sàng lọc')
  await browser.wait("document.querySelector('select[name=co_kho_tho_kho_khe_nghen_hong]')")
  await browser.evaluate("document.querySelector('select[name=co_kho_tho_kho_khe_nghen_hong]').form.requestSubmit()")
  assert.equal(state.screeningAttempts, 0)
  for (const key of ['co_kho_tho_kho_khe_nghen_hong', 'co_chong_mat_tuc_nguc_sap_ngat', 'co_sung_moi_luoi_co_hong', 'co_dau_bung_non_lien_tuc']) await browser.fill(`select[name=${key}]`, 'false')
  state.failNextScreeningAfterCommit = true
  state.screeningPaged = true
  await browser.evaluate("document.querySelector('select[name=co_kho_tho_kho_khe_nghen_hong]').form.requestSubmit()")
  await browser.wait("document.querySelector('.readback-panel')")
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("document.body.textContent.includes('Chưa tìm thấy bản ghi cần đối soát')")
  assert.equal(await browser.evaluate("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đã thấy bản ghi đã lưu — kết thúc thao tác này')"), false)
  await browser.clickText('button', 'Trang sau')
  await browser.wait("document.body.textContent.includes('Tiếp tục gửi khai báo và ảnh vết thương')")
  await browser.clickText('button', 'Đã thấy bản ghi đã lưu — kết thúc thao tác này')
  assert.equal(state.screeningAttempts, 1)
  const firstUuid = state.redFlagList[0].ma_phien_ung_dung
  await browser.fill('select[name=co_kho_tho_kho_khe_nghen_hong]', 'true')
  await browser.wait("!document.body.textContent.includes('Tiếp tục gửi khai báo và ảnh vết thương')")
  for (const key of ['co_chong_mat_tuc_nguc_sap_ngat', 'co_sung_moi_luoi_co_hong', 'co_dau_bung_non_lien_tuc']) await browser.fill(`select[name=${key}]`, 'false')
  await browser.wait("document.querySelector('select[name=xac_nhan_muon_goi_cap_cuu]')")
  await browser.fill('select[name=xac_nhan_muon_goi_cap_cuu]', 'false')
  await browser.evaluate("document.querySelector('select[name=xac_nhan_muon_goi_cap_cuu]').form.requestSubmit()")
  await browser.wait("document.body.textContent.includes('Nguy cơ phản vệ (Cấp cứu)') && document.body.textContent.includes('902')")
  assert.equal(state.redFlagList.length, 2)
  assert.notEqual(state.redFlagList[0].ma_phien_ung_dung, firstUuid)
  assert.equal(state.screeningAttempts, 2)
  await browser.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  assert.equal(await browser.evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
  stage = 'patient completed record and 401 logout'
  state.status = 'completed'
  await spa('/portal/records/21')
  await browser.wait("document.body.textContent.includes('Hồ sơ chỉ được xem.') && document.body.textContent.includes('Synthetic episode')")
  assert.equal(await browser.evaluate("Boolean(document.querySelector('input[name=images], input[name=name], select[name=attachment], input[name=diem_ngua_nrs]'))"), false)
  state.expire = true
  await browser.clickText('a', 'Hồ sơ của tôi')
  await browser.wait("location.pathname==='/login' && document.querySelector('#password')")
  stage = 'ambiguous signup outcome does not resend'
  for (const username of ['synthetic-malformed', 'synthetic-uncertain']) {
    await browser.clickText('a', 'Đăng ký tài khoản')
    await browser.wait("document.querySelector('#signup-name')")
    await browser.fill('#signup-name', 'Synthetic uncertain patient'); await browser.fill('#signup-phone', '0900000000')
    await browser.fill('#signup-username', username); await browser.fill('#signup-password', 'synthetic-patient-password'); await browser.fill('#signup-confirm', 'synthetic-patient-password')
    await browser.evaluate("document.querySelector('form').requestSubmit()")
    await browser.wait("document.querySelector('[role=alert]') && document.querySelector('fieldset:disabled')")
    await browser.evaluate("document.querySelector('form').requestSubmit()")
    await browser.clickText('a', 'Đăng nhập'); await browser.wait("document.querySelector('#password')")
  }
  assert.equal(state.signups, 3); assert.equal(state.staffCalls, 0)
  console.log('PASS PATIENT: signup/mismatch/duplicate/uncertain recovery, subtype guards, own records/RX/labs/403/404, deferred episode details, live attachment selector sync after upload, daily UAS/5002/readback, own profile, mobile layout, completed read-only and 401. Synthetic localhost API; no real DB/provider writes.')
}
async function recoveryWorkflow(browser, origin) {
  const spa = async (path) => browser.evaluate(`history.pushState({},'',${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate'))`)
  stage = 'recovery login'
  await browser.call('Page.navigate', { url: `${origin}/login` })
  await browser.wait("Boolean(document.querySelector('#username'))")
  await browser.fill('#username', 'synthetic'); await browser.fill('#password', 'synthetic-browser-password')
  await browser.evaluate("document.querySelector('form').requestSubmit()")
  await browser.wait("location.pathname==='/emr'")

  stage = 'R2 & R3: uncertain POST 500 -> GET 500 stays locked without confirmation -> GET 200 renders evidence -> confirm resets form and keeps sibling draft'
  await spa('/medical-records/21/visits/55')
  await browser.wait("Boolean(document.querySelector('[name=\"visit.dan_do\"]'))")
  await browser.fillIn('Thêm lần ghi nhận sinh hiệu', '[name="nhiet_do"]', '37.5')
  await browser.fill('input[name="date"]', '2026-11-07')
  await browser.fill('input[name="name-0"]', 'Synthetic medication')
  await browser.fill('input[name="dose-0"]', 'Synthetic dose')
  await browser.fill('input[name="duration-0"]', 'Synthetic duration')
  state.failNextPost500 = true
  await browser.submitIn('Kê đơn cho phiên khám')
  await browser.wait("document.querySelector('[role=alert]') && [...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đọc lại dữ liệu')")
  assert.equal(state.prescriptions.length, 1)
  assert.equal(await browser.evaluate("[...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đã thấy bản ghi đã lưu'))"), false)
  state.failNextReadbackGet = true
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("document.querySelectorAll('[role=alert]').length >= 2 && ![...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đang đọc lại'))")
  assert.equal(await browser.evaluate("Boolean(document.querySelector('input[name=\"name-0\"]')?.matches(':disabled'))"), true)
  assert.equal(await browser.evaluate("[...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đã thấy bản ghi đã lưu'))"), false)
  state.malformedNextReadbackGet = true
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("document.body.textContent.includes('không đúng cấu trúc dự kiến') && ![...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đang đọc lại'))")
  assert.equal(await browser.evaluate("Boolean(document.querySelector('input[name=\"name-0\"]')?.matches(':disabled'))"), true)
  assert.equal(await browser.evaluate("[...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đã thấy bản ghi đã lưu'))"), false)
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đã thấy bản ghi đã lưu')) && document.querySelector('.readback-evidence')?.textContent.includes('77')")
  assert.equal(await browser.evaluate("Boolean(document.querySelector('input[name=\"name-0\"]')?.matches(':disabled'))"), true)
  await browser.clickText('button', 'Đã thấy bản ghi đã lưu — kết thúc thao tác này')
  await browser.wait("document.querySelector('input[name=\"name-0\"]')?.value==='' && !document.querySelector('input[name=\"name-0\"]')?.matches(':disabled')")
  await browser.submitIn('Kê đơn cho phiên khám')
  assert.equal(state.prescriptions.length, 1)
  assert.equal(await browser.evaluate("document.querySelector('[name=\"nhiet_do\"]')?.value"), '37.5')

  stage = 'R4 & R13: 409 conflict -> GET 500 stays locked -> GET 200 updates baseline and unlocks'
  state.failNextPatch409 = true
  await browser.fill('[name="visit.dan_do"]', 'Stale client draft')
  await browser.submitIn('Nhập và sửa nội dung khám')
  await browser.wait("document.querySelector('[role=alert]') && [...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đọc lại dữ liệu')")
  assert.equal(await browser.evaluate("Boolean(document.querySelector('[name=\"visit.dan_do\"]')?.matches(':disabled'))"), true)
  state.failNextReadbackGet = true
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("document.querySelectorAll('[role=alert]').length >= 2 && ![...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đang đọc lại'))")
  assert.equal(await browser.evaluate("Boolean(document.querySelector('[name=\"visit.dan_do\"]')?.matches(':disabled'))"), true)
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("document.querySelector('[name=\"visit.dan_do\"]')?.value==='Server concurrent advice' && !document.querySelector('[name=\"visit.dan_do\"]')?.matches(':disabled')")
  await browser.submitIn('Nhập và sửa nội dung khám')
  await browser.wait("document.body.textContent.includes('Chưa có thay đổi để lưu.')")
  assert.equal(state.updates, 0)

  stage = 'RecordWorkflow: 409 -> GET 500 stays locked -> GET 200 updates status; unmount during PATCH -> return shows uncertain reload button'
  await spa('/medical-records/21')
  await browser.wait("location.pathname==='/medical-records/21' && [...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Bắt đầu khám')")
  state.failNextStatus409 = true
  await browser.clickText('button', 'Bắt đầu khám')
  await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Tải lại trạng thái hồ sơ')")
  assert.equal(await browser.evaluate("Boolean([...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Bắt đầu khám')?.disabled)"), true)
  state.failNextRecordGet = true
  await browser.clickText('button', 'Tải lại trạng thái hồ sơ')
  await browser.wait("document.querySelector('[role=alert]') && ![...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đang tải lại trạng thái'))")
  assert.equal(await browser.evaluate("Boolean([...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Bắt đầu khám')?.disabled)"), true)
  assert.equal(await browser.evaluate("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Tải lại trạng thái hồ sơ')"), true)
  await browser.clickText('button', 'Tải lại trạng thái hồ sơ')
  await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Hoàn tất hồ sơ' && !x.disabled)")
  state.hangNextStatusPatch = true
  await browser.clickText('button', 'Hoàn tất hồ sơ')
  await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Xác nhận hoàn tất & khóa hồ sơ')")
  await browser.clickText('button', 'Xác nhận hoàn tất & khóa hồ sơ')
  await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đang cập nhật'))")
  await spa('/patients')
  await browser.wait("location.pathname==='/patients' && document.body.textContent.includes('Synthetic browser patient')")
  await spa('/medical-records/21')
  await browser.wait("location.pathname==='/medical-records/21' && [...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Tải lại trạng thái hồ sơ' && !x.disabled)")
  assert.equal(await browser.evaluate("Boolean([...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Hoàn tất hồ sơ')?.disabled)"), true)
  await browser.clickText('button', 'Tải lại trạng thái hồ sơ')
  await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Hoàn tất hồ sơ' && !x.disabled)")

  stage = 'CatalogForm edit on page 2: 409 -> page 1 readback keeps lock and shows pagination -> page 2 applies baseline and unlocks'
  await spa('/drugs')
  await browser.wait("location.pathname==='/drugs' && document.body.textContent.includes('DRUG-1')")
  await browser.clickText('button', 'Sau')
  await browser.wait("document.body.textContent.includes('DRUG-21')")
  await browser.clickText('summary', 'Xem chi tiết DRUG-21')
  await browser.wait("Boolean(document.querySelector('input[name=ten_thuoc][value=\"Synthetic drug 21\"]'))")
  state.failNextPatch409 = true
  await browser.fill('input[name=ten_thuoc][value="Synthetic drug 21"]', 'Client stale drug 21')
  await browser.evaluate("document.querySelector('input[name=ten_thuoc][value=\"Synthetic drug 21\"]').form.requestSubmit()")
  await browser.wait("document.querySelector('[role=alert]') && [...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đọc lại dữ liệu')")
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("document.body.textContent.includes('Chưa tìm thấy bản ghi cần đối soát ở trang này') && [...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Trang sau' && !x.disabled)")
  assert.equal(await browser.evaluate("Boolean(document.querySelector('input[name=ten_thuoc][value=\"Synthetic drug 21\"]')?.matches(':disabled'))"), true)
  await browser.clickText('button', 'Trang sau')
  await browser.wait("Boolean(document.querySelector('input[name=ten_thuoc][value=\"Server updated drug 21\"]')) && !document.querySelector('input[name=ten_thuoc][value=\"Server updated drug 21\"]').matches(':disabled')")

  stage = 'R5 & R10: NewIntake readback pending -> route leave aborts GET -> return keeps lock/context and button is not stuck -> confirm resets form'
  await spa('/patients/new')
  await browser.wait("location.pathname==='/patients/new' && document.querySelector('[name=ho_ten]')")
  await browser.fill('[name=ho_ten]', 'Synthetic intake recovery')
  await browser.fill('[name=so_dien_thoai]', '0912345678')
  await browser.fill('[name=ngay_kham]', '2026-11-07')
  await browser.fill('[name=loai_benh_an]', 'CAP')
  state.failNextPost500 = true
  await browser.evaluate("document.querySelector('form').requestSubmit()")
  await browser.wait("document.querySelector('[role=alert]') && [...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đọc lại dữ liệu')")
  assert.equal(state.newIntakes, 1)
  state.hangNextReadbackGet = true
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đang đọc lại dữ liệu'))")
  await spa('/patients')
  await browser.wait("location.pathname==='/patients'")
  state.hangNextReadbackGet = false
  await spa('/patients/new')
  await browser.wait("location.pathname==='/patients/new' && document.querySelector('[name=ho_ten]')")
  assert.equal(await browser.evaluate("document.querySelector('[name=ho_ten]')?.value"), 'Synthetic intake recovery')
  assert.equal(await browser.evaluate("Boolean(document.querySelector('fieldset:disabled'))"), true)
  assert.equal(await browser.evaluate("Boolean([...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Đọc lại dữ liệu' && !x.disabled))"), true)
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("Boolean(document.querySelector('input[aria-label=\"Chọn bản ghi 12\"]'))")
  await browser.evaluate("document.querySelector('input[aria-label=\"Chọn bản ghi 12\"]').click()")
  await browser.clickText('button', 'Đã thấy bản ghi đã lưu — kết thúc thao tác này')
  await browser.wait("document.querySelector('[name=ho_ten]')?.value==='' && !document.querySelector('fieldset:disabled')")

  stage = 'R9 & R10: FirstContact POST 500 -> leave -> return when lookup would 404 -> restores pending context without lookup -> confirm resets'
  await spa('/patients/first-contact')
  await browser.wait("location.pathname==='/patients/first-contact' && document.querySelector('[name=username]')")
  await browser.fill('[name=username]', 'synthetic-first-contact')
  await browser.fill('[name=phone]', '0000000000')
  await browser.evaluate("document.querySelector('form').requestSubmit()")
  await browser.wait("document.querySelector('[name=type]') && document.body.textContent.includes('Synthetic browser patient')")
  const lookupsBeforeIntake = state.firstLookups
  await browser.fill('[name=date]', '2026-11-07')
  await browser.fill('[name=type]', 'CAP')
  state.failNextPost500 = true
  await browser.evaluate("document.querySelector('[name=type]').form.requestSubmit()")
  await browser.wait("document.querySelector('[role=alert]') && [...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đọc lại dữ liệu')")
  assert.equal(state.firstIntakes, 1)
  await spa('/patients')
  await browser.wait("location.pathname==='/patients'")
  await spa('/patients/first-contact')
  await browser.wait("location.pathname==='/patients/first-contact' && document.body.textContent.includes('Tiếp nhận đang chờ đối soát') && document.body.textContent.includes('Synthetic browser patient')")
  assert.equal(state.firstLookups, lookupsBeforeIntake)
  assert.equal(await browser.evaluate("Boolean(document.querySelector('[name=type]')?.closest('fieldset')?.disabled)"), true)
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("Boolean(document.querySelector('input[aria-label=\"Chọn bản ghi 20\"]'))")
  await browser.evaluate("document.querySelector('input[aria-label=\"Chọn bản ghi 20\"]').click()")
  await browser.clickText('button', 'Đã thấy bản ghi đã lưu — kết thúc thao tác này')
  await browser.wait("!document.body.textContent.includes('Tiếp nhận đang chờ đối soát') && !document.querySelector('[name=type]') && document.querySelector('[name=username]')?.value===''")

  console.log('PASS RECOVERY: R2/R3 uncertain POST 500 -> GET 500 locked -> GET 200 evidence confirm & form reset, R4/R13 409 conflict -> GET 500 locked -> GET 200 baseline apply, R5/R10 NewIntake abort-on-navigate & restore/confirm, R9/R10 FirstContact pending context restore without 404 lookup & confirm reset. Synthetic localhost API only.')
}
async function consultationWorkflow(browser, origin, temporary) {
  const spa = async (path) => browser.evaluate(`history.pushState({},'',${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate'))`)
  stage = 'I01: stale profile PUT from Session A cannot overwrite Session B after logout/login'
  await browser.call('Page.navigate', { url: `${origin}/login` })
  await browser.wait("Boolean(document.querySelector('#username'))")
  await browser.fill('#username', 'synthetic-patient'); await browser.fill('#password', 'synthetic-patient-password')
  await browser.evaluate("document.querySelector('form').requestSubmit()")
  await browser.wait("location.pathname==='/portal' && document.querySelector('aside')?.textContent.includes('Synthetic browser patient')")
  await browser.clickText('a', 'Tài khoản')
  await browser.wait("Boolean(document.querySelector('#full-name'))")
  state.hangNextProfilePut = true
  await browser.fill('#full-name', 'Stale Session A Name')
  await browser.evaluate("document.querySelector('#full-name').form.requestSubmit()")
  await browser.clickText('button', 'Đăng xuất')
  await browser.wait("location.pathname==='/login' && document.querySelector('#username')")
  await browser.fill('#username', 'synthetic'); await browser.fill('#password', 'synthetic-browser-password')
  await browser.evaluate("document.querySelector('form').requestSubmit()")
  await browser.wait("location.pathname==='/emr' && document.querySelector('aside')?.textContent.includes('Synthetic browser staff')")
  await delay(900)
  assert.equal(await browser.evaluate("document.querySelector('aside')?.textContent.includes('Synthetic browser staff') && !document.querySelector('aside')?.textContent.includes('Stale Session A Name')"), true)

  stage = 'I05 & I06: patient submits initial consultation + personal history, patches before acceptance, and uploads lesion photo'
  await browser.clickText('button', 'Đăng xuất')
  await browser.wait("location.pathname==='/login'")
  await browser.fill('#username', 'synthetic-patient'); await browser.fill('#password', 'synthetic-patient-password')
  await browser.evaluate("document.querySelector('form').requestSubmit()")
  await browser.wait("location.pathname==='/portal'")
  await browser.clickText('a', 'Khai báo')
  await browser.wait("location.pathname==='/portal/consultations/new' && document.querySelector('select[name=loai_benh_an]')")
  await browser.fill('select[name=loai_benh_an]', 'CAP')
  await browser.fill('input[name=thoi_gian_khoi_phat_tuan]', '2.5')
  await browser.fill('select[name=tien_su_gia_dinh]', 'Co')
  await browser.fill('textarea[name=tien_su_gia_dinh_ghi_ro]', 'Mẹ bị mề đay')
  await browser.fill('select[name=da_dieu_tri_truoc_kham]', 'true')
  await browser.fill('select[name=tien_su_di_ung]', 'true')
  await browser.fill('input[name=tien_su_di_ung_ghi_ro]', 'Dị ứng hải sản')
  await browser.evaluate("document.querySelector('form').requestSubmit()")
  await browser.wait("location.pathname==='/portal/records/301' && document.body.textContent.includes('Chờ bác sĩ tiếp nhận') && document.body.textContent.includes('Dị ứng hải sản')")
  await browser.fillIn('Sửa khai báo', 'input[name=tien_su_di_ung_ghi_ro]', 'Dị ứng hải sản và phấn hoa')
  await browser.submitIn('Sửa khai báo')
  await browser.wait("document.body.textContent.includes('Dị ứng hải sản và phấn hoa') && !document.querySelector('form[aria-busy=true]')")
  const imagePath = join(temporary, 'synthetic.png'); await writeFile(imagePath, PNG)
  const document = await browser.call('DOM.getDocument')
  const input = await browser.call('DOM.querySelector', { nodeId: document.root.nodeId, selector: 'input[name=images]' })
  await browser.call('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [imagePath] })
  await browser.wait("document.querySelector('ul[aria-label=\"Xem trước ảnh đã chọn\"] img.private-image')?.naturalWidth===1")
  await browser.evaluate("document.querySelector('input[name=images]').form.requestSubmit()")
  await browser.wait("document.body.textContent.includes('synthetic.png') && !document.querySelector('form[aria-busy=true]')")

  stage = 'I07 & I08: doctor views queue, handles 409 competing accept, then accepts consultation'
  await browser.clickText('button', 'Đăng xuất')
  await browser.wait("location.pathname==='/login'")
  await browser.fill('#username', 'synthetic'); await browser.fill('#password', 'synthetic-browser-password')
  await browser.evaluate("document.querySelector('form').requestSubmit()")
  await browser.wait("location.pathname==='/emr'")
  await spa('/consultations/queue')
  await browser.wait("location.pathname==='/consultations/queue' && document.body.textContent.includes('301') && document.body.textContent.includes('Synthetic browser patient')")
  state.failNextAccept409 = true
  await browser.submitIn('Nhận ca khám #301')
  await browser.wait("document.querySelector('[role=alert]') && [...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đọc lại dữ liệu')")
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("!document.querySelector('[role=alert]')")
  await browser.submitIn('Nhận ca khám #301')
  await browser.wait("location.pathname==='/emr/301'")
  await spa('/medical-records/301')
  await browser.wait("location.pathname==='/medical-records/301' && document.body.textContent.includes('Bắt đầu khám')")

  stage = 'I09 & R20: doctor sees CAP personal-history, starts exam setting firstExamAt, prescribes, and patient sees read-only self-report + treatment'
  await browser.clickText('summary', 'Tiền sử bản thân')
  await browser.wait("document.body.textContent.includes('Dị ứng hải sản và phấn hoa')")
  await browser.clickText('button', 'Bắt đầu khám')
  await browser.wait("document.body.textContent.includes('28/11/2026 17:30') && document.body.textContent.includes('Hoàn tất hồ sơ')")
  await browser.clickText('a', 'Xem 501')
  await browser.wait("location.pathname.endsWith('/visits/501') && document.querySelector('[name=\"visit.dan_do\"]')")
  state.updates = 1 // Next PATCH succeeds directly
  await browser.fill('[name="visit.dan_do"]', 'Uống thuốc kháng histamine đều đặn')
  await browser.submitIn('Nhập và sửa nội dung khám')
  await browser.wait("document.querySelector('[name=\"visit.dan_do\"]')?.value==='Uống thuốc kháng histamine đều đặn' && !document.querySelector('form[aria-busy=true]')")
  await browser.fill('input[name="date"]', '2026-11-28')
  await browser.fill('input[name="name-0"]', 'Synthetic medication')
  await browser.fill('input[name="dose-0"]', '1 viên/ngày')
  await browser.fill('input[name="duration-0"]', '7 ngày')
  await browser.submitIn('Kê đơn cho phiên khám')
  await browser.wait("document.body.textContent.includes('77') && !document.querySelector('form[aria-busy=true]')")
  await browser.clickText('button', 'Đăng xuất')
  await browser.wait("location.pathname==='/login'")
  await browser.fill('#username', 'synthetic-patient'); await browser.fill('#password', 'synthetic-patient-password')
  await browser.evaluate("document.querySelector('form').requestSubmit()")
  await browser.wait("location.pathname==='/portal'")
  await spa('/portal/records/301')
  await browser.wait("document.body.textContent.includes('Bác sĩ đã tiếp nhận hồ sơ; phần khai báo ban đầu đã chuyển sang chỉ đọc.') && [...document.querySelectorAll('summary')].some(x=>x.textContent.trim()==='Xem chi tiết 501')")
  assert.equal(await browser.evaluate("[...document.querySelectorAll('summary')].some(x=>x.textContent.trim()==='Sửa khai báo')"), false)
  await browser.clickText('summary', 'Xem chi tiết 501')
  await browser.clickText('summary', 'Xem chi tiết 77')
  await browser.wait("document.body.textContent.includes('Uống thuốc kháng histamine đều đặn') && document.body.textContent.includes('Synthetic medication')")

  stage = 'Queue P2 regressions: commit+POST500 persists across queue clear & route change, rejects #999/unassigned, confirms exact #302, and clamps a disappearing last page'
  await browser.clickText('button', 'Đăng xuất')
  await browser.wait("location.pathname==='/login'")
  await browser.fill('#username', 'synthetic'); await browser.fill('#password', 'synthetic-browser-password')
  await browser.evaluate("document.querySelector('form').requestSubmit()")
  await browser.wait("location.pathname==='/emr'")
  state.queueItems = [{ record_id: '302', patient_id: '11', full_name: 'Synthetic queue patient', loai_benh_an: 'CAP', status: 'draft' }]
  await spa('/consultations/queue')
  await browser.wait("location.pathname==='/consultations/queue' && document.body.textContent.includes('Nhận ca khám #302')")
  state.failNextAccept500AfterCommit = true
  await browser.submitIn('Nhận ca khám #302')
  await browser.wait("document.body.textContent.includes('Phục hồi nhận ca cho hồ sơ #302') && [...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đọc lại dữ liệu')")
  await browser.clickText('button', 'Làm mới hàng đợi')
  await browser.wait("document.body.textContent.includes('Hiện không có hồ sơ nào đang chờ tiếp nhận') && document.body.textContent.includes('Phục hồi nhận ca cho hồ sơ #302')")
  await spa('/patients')
  await browser.wait("location.pathname==='/patients'")
  await spa('/consultations/queue')
  await browser.wait("location.pathname==='/consultations/queue' && document.body.textContent.includes('Phục hồi nhận ca cho hồ sơ #302') && [...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đọc lại dữ liệu')")
  assert.equal(await browser.evaluate("[...document.querySelectorAll('input[type=radio]')].length"), 0)
  state.mockRecordOverride = { ma_ho_so: '999', ma_benh_nhan: '99', loai_benh_an: 'CAP', trang_thai: 'draft', has_visit: true, assigned_to_current_doctor: true }
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("document.body.textContent.includes('không đúng cấu trúc dự kiến') && ![...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đã thấy bản ghi đã lưu'))")
  assert.equal(await browser.evaluate("location.pathname"), '/consultations/queue')
  state.mockRecordOverride = { ma_ho_so: '302', ma_benh_nhan: '11', loai_benh_an: 'CAP', trang_thai: 'draft', has_visit: true, assigned_to_current_doctor: false }
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("document.body.textContent.includes('không đúng cấu trúc dự kiến') && ![...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đã thấy bản ghi đã lưu'))")
  await browser.clickText('button', 'Đọc lại dữ liệu')
  await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đã thấy bản ghi đã lưu — kết thúc thao tác này') && document.querySelector('.readback-evidence')?.textContent.includes('302')")
  await browser.clickText('button', 'Đã thấy bản ghi đã lưu — kết thúc thao tác này')
  await browser.wait("location.pathname==='/emr/302'")

  state.queueItems = Array.from({ length: 21 }, (_, idx) => ({
    record_id: String(401 + idx),
    patient_id: '11',
    full_name: `Queue patient ${idx + 1}`,
    loai_benh_an: 'CAP',
    status: 'draft',
  }))
  await spa('/consultations/queue')
  await browser.wait("location.pathname==='/consultations/queue' && document.body.textContent.includes('Nhận ca khám #401')")
  await browser.clickText('button', 'Sau')
  await browser.wait("document.body.textContent.includes('Nhận ca khám #421') && document.body.textContent.includes('Trang 2/2 · 21 bản ghi')")
  state.queueItems.pop()
  await browser.clickText('button', 'Làm mới hàng đợi')
  await browser.wait("document.body.textContent.includes('Nhận ca khám #401') && document.body.textContent.includes('Trang 1/1 · 20 bản ghi')")
  assert.equal(await browser.evaluate("[...document.querySelectorAll('.pagination button')].every(button=>button.disabled)"), true)

  console.log('PASS CONSULTATION: I01 cross-session isolation, I05/I06 patient self-report + paired history + patch + image upload, I07/I08 queue & 409/500-after-commit recovery + exact record guard + empty-page pagination, I09 CAP personal-history + firstExamAt + treatment -> patient readback. Synthetic localhost API only.')
}
let vite, chrome, temporary, browser
try {
  temporary = await mkdtemp(join(tmpdir(), 'mayday-browser-'))
  api.listen(0, '127.0.0.1'); await once(api, 'listening')
  vite = await createServer({
    root, cacheDir: join(temporary, 'vite-cache'), configFile: false, envDir: false, plugins: [react()], logLevel: 'silent',
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/') },
    server: { host: '127.0.0.1', port: 0, proxy: { '/api': { target: `http://127.0.0.1:${api.address().port}` } } }
  })
  await vite.listen()
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`
  chrome = spawn(resolveChromeExecutable(), [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check',
    '--password-store=basic', '--use-mock-keychain', '--disable-background-networking', '--disable-sync',
    '--disable-features=PasswordManagerOnboarding,PasswordLeakDetection,AutofillServerCommunication',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0', `--user-data-dir=${temporary}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore'] })
  let launchError
  chrome.on('error', (error) => { launchError = error })
  let port
  for (let attempt = 0; attempt < 200; attempt++) {
    if (launchError || chrome.exitCode !== null) throw new Error('Isolated browser unavailable')
    try { port = (await readFile(join(temporary, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break } catch { await delay(50) }
  }
  if (!port) throw new Error('Isolated browser did not start')
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
  const socket = new WebSocket(target.webSocketDebuggerUrl); await once(socket, 'open')
  browser = new DevTools(socket)
  await browser.call('Page.enable'); await browser.call('Runtime.enable')
  if (patientMode) await patientWorkflow(browser, origin, temporary)
  else if (recoveryMode) await recoveryWorkflow(browser, origin)
  else if (consultationMode) await consultationWorkflow(browser, origin, temporary)
  else {
    const spa = async (path) => browser.evaluate(`history.pushState({},'',${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate'))`)
    stage = 'login and keyboard'
    await browser.call('Page.navigate', { url: `${origin}/login` })
    await browser.wait("Boolean(document.querySelector('#username'))")
    assert.equal(await browser.evaluate("Boolean(document.querySelector('p[role=status]'))"), false)
    await browser.evaluate("document.querySelector('#username').focus()")
    await browser.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    await browser.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    assert.equal(await browser.evaluate('document.activeElement.id'), 'password')
    await browser.fill('#username', 'synthetic'); await browser.fill('#password', 'synthetic-browser-password')
    await browser.evaluate("document.querySelector('form').requestSubmit()")
    await browser.wait("location.pathname==='/emr' && Boolean(document.querySelector('a[href=\"/patients\"]'))")
    await browser.clickText('a', 'Bệnh nhân')
    await browser.wait("location.pathname==='/patients' && document.body.textContent.includes('Synthetic browser patient')")
    stage = 'first contact no match and permission errors keep input editable without readback lock'
    await browser.clickText('a', 'Tiếp nhận tài khoản bệnh nhân lần đầu')
    await browser.wait("location.pathname==='/patients/first-contact' && document.querySelector('[name=username]')")
    assert.equal(await browser.evaluate("[...document.querySelectorAll('input,select')].every(x=>x.labels.length>0)"), true)
    for (const username of ['synthetic-no-match', 'synthetic-denied']) {
      await browser.fill('[name=username]', username); await browser.fill('[name=phone]', '0000000000')
      await browser.evaluate("document.querySelector('form').requestSubmit()")
      await browser.wait("document.querySelector('[role=alert]') && !document.querySelector('form[aria-busy=true]')")
      assert.equal(await browser.evaluate("Boolean(document.querySelector('fieldset:disabled'))"), false)
      assert.equal(await browser.evaluate("document.querySelector('[name=username]')?.value"), username)
      assert.equal(await browser.evaluate("document.body.textContent.includes('Synthetic browser patient')"), false)
    }
    stage = 'first contact exact identity and duplicate submits'
    await browser.fill('[name=username]', 'synthetic-first-contact'); await browser.fill('[name=phone]', '0000000000')
    await browser.evaluate("(() => { const f=document.querySelector('form'); f.requestSubmit(); f.requestSubmit(); })()")
    await browser.wait("document.querySelector('[name=type]') && document.body.textContent.includes('Synthetic browser patient')")
    assert.equal(state.firstLookups, 3)
    await browser.fill('[name=date]', '2026-11-07'); await browser.fill('[name=type]', caseType)
    await browser.evaluate("(() => { const f=document.querySelector('[name=type]').form; f.requestSubmit(); f.requestSubmit(); })()")
    await browser.wait("location.pathname==='/emr/20'")
    assert.equal(state.firstIntakes, 1)
    await browser.clickText('a', 'Bệnh nhân')
    await browser.wait("location.pathname==='/patients' && document.body.textContent.includes('Synthetic browser patient')")
    stage = 'existing patient and duplicate intake'
    await browser.clickText('a', 'Xem 11')
    await browser.wait("location.pathname==='/patients/11' && document.body.textContent.includes('Tạo hồ sơ mới cho bệnh nhân này')")
    stage = 'existing patient form loaded'
    await browser.fill('input[name="date"]', '2026-11-07')
    await browser.fill('select[name="type"]', caseType)
    await browser.submitIn('Tạo hồ sơ mới cho bệnh nhân này', true)
    stage = 'existing patient intake response, deferred clinical history and interval display'
    await browser.wait("location.pathname==='/emr/22'")
    await spa('/medical-records/22')
    await browser.wait("location.pathname==='/medical-records/22' && document.body.textContent.includes('Bắt đầu khám')")
    assert.equal(state.intakes, 1)
    assert.equal(state.clinicalSectionGets, 0)
    if (caseType === 'CAP') {
      assert.equal(await browser.evaluate("document.body.textContent.includes('2 ngày 3 giờ') && document.body.textContent.includes('0 giây')"), true)
    }
    stage = 'clinical history section opens on demand, syncs table after PATCH and keeps draft across toggle'
    await browser.clickText('summary', 'Hoàn cảnh khởi phát dị ứng')
    await browser.wait("Boolean(document.querySelector('textarea[name=thuc_an_nghi_ngo]'))")
    assert.equal(state.clinicalSectionGets, 2)
    await browser.fill('textarea[name=thuc_an_nghi_ngo]', 'Synthetic allergy trigger')
    await browser.clickText('summary', 'Hoàn cảnh khởi phát dị ứng')
    await browser.clickText('summary', 'Hoàn cảnh khởi phát dị ứng')
    assert.equal(await browser.evaluate("document.querySelector('textarea[name=thuc_an_nghi_ngo]')?.value"), 'Synthetic allergy trigger')
    assert.equal(state.clinicalSectionGets, 2)
    await browser.evaluate("document.querySelector('textarea[name=thuc_an_nghi_ngo]').form.requestSubmit()")
    await browser.wait("!document.querySelector('form[aria-busy=true]') && [...document.querySelectorAll('td')].some(x=>x.textContent.trim()==='101') && [...document.querySelectorAll('td')].some(x=>x.textContent.trim()==='Synthetic allergy trigger')")
    if (caseType === 'MAN') {
      stage = 'staff MAN lesion episode, location and open photo form with draft'
      await browser.fillIn('Tạo đợt tổn thương da', 'input[name=ten_dot_ton_thuong_da]', 'Đợt khám nhân viên')
      await browser.submitIn('Tạo đợt tổn thương da')
      await browser.wait("[...document.querySelectorAll('summary')].some(x=>x.textContent.trim()==='Xem chi tiết 41')")
      await browser.clickText('summary', 'Xem chi tiết 41')
      await browser.wait("Boolean(document.querySelector('select[name=attachment]')) && Boolean(document.querySelector('select[name=location]'))")
      assert.equal(await browser.evaluate("Boolean(document.querySelector('input[name=attachment], input[name=location]'))"), false)
      await browser.fillIn('Thêm vị trí tổn thương', 'input[name=vi_tri_co_the]', 'Cẳng tay trái')
      await browser.submitIn('Thêm vị trí tổn thương')
      await browser.wait("[...document.querySelectorAll('select[name=location] option')].some(x=>x.value==='51')")
      await browser.fillIn('Gắn ảnh đã upload vào đợt tổn thương', 'input[name=diem_ngua_nrs]', '4')
    }
    stage = 'private media upload and authorized blob view'
    await browser.wait("Boolean(document.querySelector('input[name=images]'))")
    const imagePath = join(temporary, 'synthetic.png'); await writeFile(imagePath, PNG)
    const document = await browser.call('DOM.getDocument')
    const input = await browser.call('DOM.querySelector', { nodeId: document.root.nodeId, selector: 'input[name=images]' })
    await browser.call('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [imagePath] })
    await browser.wait("document.querySelector('ul[aria-label=\"Xem trước ảnh đã chọn\"] img.private-image')?.naturalWidth===1")
    await browser.evaluate("(() => { const f=document.querySelector('input[name=images]').form; f.requestSubmit(); f.requestSubmit(); })()")
    await browser.wait("document.body.textContent.includes('synthetic.png') && !document.querySelector('form[aria-busy=true]')")
    assert.equal(await browser.evaluate("Boolean(document.querySelector('ul[aria-label=\"Xem trước ảnh đã chọn\"]'))"), false)
    assert.equal(state.attachments.length, 1)
    if (caseType === 'MAN') {
      await browser.wait("[...document.querySelectorAll('select[name=attachment] option')].some(x=>x.value==='31')")
      assert.equal(await browser.evaluate("document.querySelector('input[name=diem_ngua_nrs]')?.value"), '4')
    }
    await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Xem thu nhỏ bảo mật')")
    await browser.clickText('button', 'Xem thu nhỏ bảo mật')
    await browser.wait("document.querySelector('img.media-gallery-thumb')?.complete && document.querySelector('img.media-gallery-thumb')?.naturalWidth===1")
    await browser.clickText('button', 'Phóng to')
    await browser.wait("document.querySelector('[role=dialog] img')?.complete && document.querySelector('[role=dialog] img')?.naturalWidth===1")
    await browser.clickText('button', 'Đóng')
    assert.equal(await browser.evaluate("Boolean(document.querySelector('[role=dialog]'))"), false)
    if (caseType === 'MAN') {
      stage = 'staff lesion selector preserves selection across pagination and submits with kept draft'
      for (let idx = 101; idx <= 120; idx++) {
        state.attachments.push({ id: String(idx), ten_tep_goc: `synthetic-page-${idx}.png`, dinh_dang_tep: 'png', dung_luong_byte: String(PNG.length) })
      }
      const doc2 = await browser.call('DOM.getDocument')
      const input2 = await browser.call('DOM.querySelector', { nodeId: doc2.root.nodeId, selector: 'input[name=images]' })
      await browser.call('DOM.setFileInputFiles', { nodeId: input2.nodeId, files: [imagePath] })
      await browser.wait("document.querySelector('ul[aria-label=\"Xem trước ảnh đã chọn\"] img.private-image')?.naturalWidth===1")
      await browser.evaluate("document.querySelector('input[name=images]').form.requestSubmit()")
      await browser.wait("!document.querySelector('form[aria-busy=true]') && !document.querySelector('nav[aria-label=\"Phân trang Ảnh đã tải lên hồ sơ\"] button:last-child')?.disabled")
      assert.equal(await browser.evaluate("document.querySelector('input[name=diem_ngua_nrs]')?.value"), '4')
      await browser.evaluate("document.querySelector('nav[aria-label=\"Phân trang Ảnh đã tải lên hồ sơ\"] button:last-child').click()")
      await browser.wait("[...document.querySelectorAll('select[name=attachment] option')].some(x=>x.value==='120')")
      await browser.fill('select[name=attachment]', '120')
      await browser.evaluate("document.querySelector('nav[aria-label=\"Phân trang Ảnh đã tải lên hồ sơ\"] button:first-child').click()")
      await browser.wait("[...document.querySelectorAll('select[name=attachment] option')].some(x=>x.value==='31')")
      assert.equal(await browser.evaluate("document.querySelector('select[name=attachment]')?.value"), '120')
      await browser.fill('select[name=attachment]', '31')
      await browser.fill('select[name=location]', '51')
      await browser.fillIn('Gắn ảnh đã upload vào đợt tổn thương', 'input[name=taken]', '2026-11-07T09:30')
      await browser.fill('select[name=stage]', 'start')
      await browser.submitIn('Gắn ảnh đã upload vào đợt tổn thương')
      await browser.wait("!document.querySelector('form[aria-busy=true]') && document.body.textContent.includes('Mã ảnh') && document.body.textContent.includes('61')")
      assert.equal(state.photos.length, 1)
      assert.equal(state.photos[0].ma_tep_dinh_kem, '31')
      assert.equal(state.photos[0].ma_vi_tri_ton_thuong, '51')
      assert.equal(state.photos[0].diem_ngua_nrs, 4)
    }
    await browser.clickText('button', 'Bắt đầu khám')
    await browser.wait("document.body.textContent.includes('Hoàn tất hồ sơ') && document.querySelector('a[href=\"/medical-records/22/visits/66\"]')")
    await browser.clickText('a', 'Xem 66')
    await browser.wait("location.pathname.endsWith('/visits/66') && document.querySelector('[name=\"visit.dan_do\"]')")
    stage = 'visit 400 validation error keeps input editable without readback lock'
    assert.equal(await browser.evaluate("[...document.querySelectorAll('input,select,textarea')].every(x=>x.labels.length>0)"), true)
    await browser.fill('[name="visit.dan_do"]', 'Synthetic invalid 400')
    await browser.submitIn('Nhập và sửa nội dung khám')
    await browser.wait("document.querySelector('[role=alert]') && !document.querySelector('form[aria-busy=true]')")
    assert.equal(await browser.evaluate("Boolean(document.querySelector('[name=\"visit.dan_do\"]').closest('fieldset').disabled)"), false)
    assert.equal(await browser.evaluate("document.querySelector('[name=\"visit.dan_do\"]')?.value"), 'Synthetic invalid 400')
    stage = 'visit 500 ambiguous failure forces readback'
    await browser.fill('[name="visit.dan_do"]', 'Synthetic committed advice')
    await browser.submitIn('Nhập và sửa nội dung khám')
    await browser.wait("document.querySelector('[role=alert]') && [...document.querySelectorAll('button')].some(x=>x.textContent==='Đọc lại dữ liệu')")
    await browser.submitIn('Nhập và sửa nội dung khám', true)
    assert.equal(state.updates, 1)
    stage = 'visit readback verifies GET and unlocks on confirmation, then subsequent save succeeds'
    await browser.clickText('button', 'Đọc lại dữ liệu')
    await browser.wait("document.querySelector('[name=\"visit.dan_do\"]')?.value==='Synthetic committed advice' && [...document.querySelectorAll('button')].some(x=>x.textContent.includes('Đã thấy bản ghi đã lưu'))")
    await browser.clickText('button', 'Đã thấy bản ghi đã lưu — kết thúc thao tác này')
    await browser.wait("!document.querySelector('[name=\"visit.dan_do\"]').closest('fieldset').disabled && !document.querySelector('[role=alert]')")
    await browser.fill('[name="visit.dan_do"]', 'Synthetic confirmed advice')
    await browser.submitIn('Nhập và sửa nội dung khám')
    await browser.wait("document.querySelector('[name=\"visit.dan_do\"]')?.value==='Synthetic confirmed advice' && !document.querySelector('form[aria-busy=true]')")
    assert.equal(state.updates, 2)
    stage = 'prescribing and lab save reset their own create form while refreshing tables and preserving dirty sibling form draft'
    await browser.fillIn('Thêm lần ghi nhận sinh hiệu', '[name="nhiet_do"]', '37.5')
    await browser.fill('input[name="date"]', '2026-11-07')
    await browser.fill('input[name="name-0"]', 'Synthetic medication')
    await browser.fill('input[name="dose-0"]', 'Synthetic dose')
    await browser.fill('input[name="duration-0"]', 'Synthetic duration')
    await browser.submitIn('Kê đơn cho phiên khám', true)
    await browser.wait("document.body.textContent.includes('77') && !document.querySelector('form[aria-busy=true]')")
    assert.equal(state.prescriptions.length, 1)
    assert.equal(await browser.evaluate("document.querySelector('input[name=\"name-0\"]')?.value"), '')
    await browser.submitIn('Kê đơn cho phiên khám')
    assert.equal(state.prescriptions.length, 1)
    assert.equal(await browser.evaluate("document.querySelector('[name=\"nhiet_do\"]')?.value"), '37.5')
    await browser.fill('[name="result.wbc"]', '0.0000'); await browser.fill(`[name="detail.${caseType === 'CAP' ? 'lym' : 'anti_tpo'}"]`, '1.2345')
    await browser.submitIn(`Nhập kết quả cận lâm sàng ${caseType === 'CAP' ? 'cấp' : 'mạn'}`)
    await browser.wait("document.body.textContent.includes('88') && !document.querySelector('form[aria-busy=true]')")
    assert.equal(state.labs.length, 1)
    assert.equal(await browser.evaluate("document.querySelector('[name=\"result.wbc\"]')?.value"), '')
    assert.equal(await browser.evaluate("document.querySelector('[name=\"nhiet_do\"]')?.value"), '37.5')
    if (caseType === 'MAN') {
      stage = 'N03a & N03c staff MAN visit submits PROMs and provocation test session'
      await browser.clickText('summary', 'Nhập thang điểm PROMs (mạn)')
      await browser.fill('[name="uct_diem"]', '13')
      await browser.fill('[name="cu_q2ol_diem"]', '21.25')
      state.failNextPromsAfterCommit = true
      await browser.submitIn('Nhập thang điểm PROMs (mạn)')
      await browser.wait("document.body.textContent.includes('PROMs không có mã thao tác')")
      await browser.clickText('button', 'Đọc lại dữ liệu')
      await browser.wait("document.querySelector('.readback-evidence')")
      assert.equal(await browser.evaluate("[...document.querySelectorAll('.readback-evidence td')].some(x=>x.textContent.trim()==='801')"), false)
      assert.equal(await browser.evaluate("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đã thấy bản ghi đã lưu — kết thúc thao tác này')"), false)
      await browser.submitIn('Nhập thang điểm PROMs (mạn)')
      assert.equal(state.promsAttempts, 1)

      await browser.clickText('summary', 'Nhập phiên nghiệm pháp kích thích (mạn)')
      await browser.fill('[name="ngung_khang_histamine"]', 'true')
      await browser.wait("!document.querySelector('[name=\"thoi_gian_ngung_histamine\"]').disabled")
      await browser.fill('[name="thoi_gian_ngung_histamine"]', '14')
      await browser.fill('[name="loai_nghiem_phap_0"]', '2')
      await browser.fill('[name="ket_qua_0"]', 'Duong tinh')
      await browser.fill('[name="nguong_gia_tri_so_0"]', '15.5')
      await browser.fill('[name="don_vi_do_0"]', 'phut')
      state.failNextProvocationAfterCommit = true
      state.hideProvocationReadback = true
      await browser.submitIn('Nhập phiên nghiệm pháp kích thích (mạn)')
      await browser.wait("document.querySelector('[name=loai_nghiem_phap_0]').closest('form').querySelector('.readback-panel')")
      await browser.evaluate("[...document.querySelectorAll('summary')].find(x=>x.textContent.trim()==='Nhập phiên nghiệm pháp kích thích (mạn)').parentElement.querySelector('.readback-panel button').click()")
      await browser.wait("document.body.textContent.includes('Chưa tìm thấy bản ghi cần đối soát')")
      state.hideProvocationReadback = false
      await browser.evaluate("[...document.querySelectorAll('summary')].find(x=>x.textContent.trim()==='Nhập phiên nghiệm pháp kích thích (mạn)').parentElement.querySelector('.readback-panel button').click()")
      await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Đã thấy bản ghi đã lưu — kết thúc thao tác này' && !x.disabled)")
      await browser.clickText('button', 'Đã thấy bản ghi đã lưu — kết thúc thao tác này')
      assert.equal(state.provocationAttempts, 1)
      await browser.wait("document.body.textContent.includes('Đã lưu phiên nghiệm pháp #806')")
      assert.equal(await browser.evaluate("document.querySelector('[name=loai_nghiem_phap_0]').closest('form').querySelector('fieldset').disabled"), true)
      stage = 'reopening visit shows existing provocation and keeps create locked'
      const savedVisitPath = await browser.evaluate('location.pathname')
      await browser.evaluate("history.pushState({},'', '/medical-records/22'); dispatchEvent(new PopStateEvent('popstate'))")
      await browser.wait("location.pathname==='/medical-records/22' && document.body.textContent.includes('Chi tiết hồ sơ')")
      await browser.evaluate(`history.pushState({},'',${JSON.stringify(savedVisitPath)}); dispatchEvent(new PopStateEvent('popstate'))`)
      await browser.wait("document.body.textContent.includes('Phiên khám đã có kết quả nghiệm pháp #806')")
      assert.equal(await browser.evaluate("document.querySelector('[name=loai_nghiem_phap_0]').closest('form').querySelector('fieldset').hidden"), true)
      assert.equal(state.provocationAttempts, 1)
    }
    stage = 'completion removes write affordances'
    await browser.clickText('a', '← Hồ sơ bệnh án')
    await browser.wait("location.pathname==='/medical-records/22' && document.body.textContent.includes('Hoàn tất hồ sơ')")
    stage = 'N04 prescription cancellation on active record updates trang_thai_don to HUY'
    await browser.wait("[...document.querySelectorAll('summary')].some(x=>x.textContent.trim()==='Xem chi tiết 77')")
    await browser.clickText('summary', 'Xem chi tiết 77')
    await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Hủy đơn thuốc #77')")
    await browser.clickText('button', 'Hủy đơn thuốc #77')
    await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Xác nhận hủy đơn #77')")
    await browser.clickText('button', 'Xác nhận hủy đơn #77')
    await browser.wait("![...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Hủy đơn thuốc #77') && [...document.querySelectorAll('td')].some(x=>x.textContent.trim()==='Đã hủy')")
    assert.equal(state.prescriptions[0].trang_thai_don, 'HUY')
    if (caseType === 'MAN') {
      stage = 'N02 & N03 read-only UAS cycle summary and chronic scales on MAN record'
      await browser.clickText('summary', 'Theo dõi UAS7 đã lưu (chỉ đọc)')
      await browser.wait("[...document.querySelectorAll('summary')].some(x=>x.textContent.trim()==='Xem chi tiết 421')")
      await browser.clickText('summary', 'Xem chi tiết 421')
      await browser.wait("document.body.textContent.includes('Dữ liệu hiển thị trong phạm vi hồ sơ hiện tại.') && document.body.textContent.includes('Chưa đủ 7 ngày hợp lệ') && document.body.textContent.includes('Không dùng thuốc') && !document.body.textContent.includes('nhật ký nằm ngoài phạm vi')")
      await browser.clickText('summary', 'PROMs, nhật ký AAS và nghiệm pháp kích thích đã lưu (chỉ đọc)')
      await browser.wait("document.body.textContent.includes('18.50') && document.body.textContent.includes('21.25') && document.body.textContent.includes('803') && document.body.textContent.includes('806')")
    }
    await browser.clickText('button', 'Hoàn tất hồ sơ')
    await browser.wait("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Xác nhận hoàn tất & khóa hồ sơ')")
    await browser.clickText('button', 'Xác nhận hoàn tất & khóa hồ sơ')
    await browser.wait("document.body.textContent.includes('Hồ sơ đã hoàn tất.') && document.querySelector('a[href=\"/medical-records/22/visits/66\"]')")
    assert.equal(await browser.evaluate("Boolean(document.querySelector('input[name=images]'))"), false)
    await browser.clickText('a', 'Xem 66')
    await browser.wait("document.body.textContent.includes('Nội dung chỉ được xem.')")
    assert.equal(await browser.evaluate("Boolean(document.querySelector('[name=\"visit.dan_do\"], [name=\"dose-0\"], [name=\"result.wbc\"]'))"), false)
    stage = '401 expires memory session'
    state.expire = true
    await browser.clickText('a', '← Hồ sơ bệnh án')
    await browser.wait("location.pathname==='/login' && document.querySelector('#password')")
    console.log(`PASS ${caseType}: first-contact exact lookup/404/403 editable without readback lock, one-time intake, existing intake, deferred clinical history, interval formatting, history PATCH table+editor sync, private upload/blob view, 400 vs 500 mutation readback, prescribing/labs table refresh preserving sibling drafts, completed read-only, 401 session expiry. Stateful synthetic API only; no PostgreSQL writes.`)
  }
} catch (error) {
  console.error(`FAIL at ${stage}: ${error.message}`)
  process.exitCode = 1
} finally {
  browser?.socket.close()
  if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const stopped = once(chrome, 'exit').catch(() => { })
    chrome.kill('SIGTERM')
    await Promise.race([stopped, delay(2000)])
    if (chrome.exitCode === null) { chrome.kill('SIGKILL'); await stopped }
  }
  await vite?.close()
  api.closeAllConnections()
  if (api.listening) await new Promise((resolve) => api.close(resolve))
  if (temporary) await rm(temporary, { recursive: true, force: true })
}
