const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createSheetLesionRouters } = require('../src/modules/clinical/sheet-lesions.routes');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

// Fake pool only: no test here touches a real database.
const T = new Date('2026-12-08T01:00:00Z');
function setup(o = {}) {
  const cfg = { status: 'in_progress', visit: true, kind: 'MAN', recordOwner: '3', episode: { episode_id: '11', patient_id: '3', record_id: '5' },
    location: { location_id: '21', episode_id: '11', patient_id: '3', record_id: '5' }, photo: { photo_id: '31', episode_id: '11', patient_id: '3', record_id: '5' },
    attachment: true, locationInEpisode: true, active: true, fail: null, ...o };
  const calls = [];
  const episodeRow = { episode_id: '11', medical_record_id: '5', patient_id: '3', name: 'Dot 1', occurred_at: T, medication_name: null, medication_taken_ago: null, medication_unit: null, description: 'd', created_at: T, updated_at: T };
  const run = async (sql, values) => {
    calls.push({ sql, values });
    if (cfg.fail && sql.startsWith(cfg.fail.prefix)) throw Object.assign(new Error('synthetic private SQL'), { code: cfg.fail.code });
    if (sql.includes('FROM public.hosobenhan h WHERE h.ma_ho_so = $1') && !sql.includes('FOR UPDATE')) return { rows: cfg.record === null ? [] : [{ id: '5', patient_id: cfg.recordOwner, kind: cfg.kind, status: cfg.status }] };
    if (sql.includes('FOR UPDATE OF h')) return { rows: [{ status: cfg.status }] };
    if (sql.includes('FROM public.phienkham WHERE ma_ho_so')) return { rows: cfg.visit ? [{}] : [] };
    if (sql.includes('FROM public.dottonthuongda e WHERE e.ma_dot_ton_thuong_da = $1') && sql.includes('AS record_id')) return { rows: cfg.episode ? [cfg.episode] : [] };
    if (sql.includes('FROM public.vitritonthuong l JOIN public.dottonthuongda e')) return { rows: cfg.location ? [cfg.location] : [] };
    if (sql.includes('FROM public.anhchuptonthuong a JOIN public.tepdinhkem t JOIN') || (sql.includes('AS photo_id') && sql.includes('JOIN public.hosobenhan h'))) return { rows: cfg.photo ? [cfg.photo] : [] };
    if (sql.includes('FROM public.tepdinhkem WHERE ma_ho_so')) return { rows: cfg.attachment ? [{}] : [] };
    if (sql.includes('FROM public.vitritonthuong WHERE ma_dot_ton_thuong_da')) return { rows: cfg.locationInEpisode ? [{}] : [] };
    if (sql.includes("h.loai_benh_an = 'MAN' AND h.trang_thai IN")) return { rows: cfg.active ? [{ id: '5' }] : [] };
    if (sql.startsWith('INSERT INTO public.')) return { rows: [{ id: '77' }] };
    if (sql.startsWith('UPDATE public.')) return { rows: [], rowCount: cfg.updated ?? 1 };
    if (sql.startsWith('DELETE FROM public.')) return { rows: [], rowCount: cfg.deleted ?? 1 };
    if (sql.includes('FROM public.dottonthuongda e')) return { rows: [episodeRow] };
    if (sql.includes('FROM public.vitritonthuong l')) return { rows: [{ lesion_location_id: '21', episode_id: '11', body_part: 'Dui', created_at: T, updated_at: T }] };
    if (sql.includes('FROM public.anhchuptonthuong a')) return { rows: [{ photo_id: '31', episode_id: '11', location_id: '21', attachment_id: '9', record_id: '5', taken_at: T, milestone: 'start', itch_score: 5, pain_score: 0, burn_score: null, hives_count: 3, local_auas: '1.50', created_at: T, updated_at: T }] };
    return { rows: [], rowCount: 1 };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => {
    const who = req.get('x-who');
    req.auth = who === 'staff' ? { staff_id: '2', account_id: '20' }
      : who === 'dual' ? { staff_id: '2', patient_id: '3', account_id: '30' }
        : who === 'other' ? { patient_id: '4', account_id: '40' }
          : { patient_id: '3', account_id: '30' };
    next();
  };
  const authorize = (action) => (_req, _res, next) => { calls.push({ authorize: action }); next(); };
  const routers = createSheetLesionRouters({ pool, authenticate, authorize });
  const app = express(); app.use(express.json());
  app.use('/lesion-episodes', routers.episodes); app.use('/lesion-locations', routers.locations); app.use('/lesion-photos', routers.photos); app.use(errorHandler);
  return { app, calls };
}
async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return (method, path, body, who) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(who ? { 'x-who': who } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then(async (response) => ({ status: response.status, body: await response.json() }));
}
const pair = (r) => [r.status, r.body.code];

test('episodes: create maps Sheet fields to columns and returns strings; context fields refused', async (t) => {
  const { app, calls } = setup();
  const call = await serve(t, app);
  const r = await call('POST', '/lesion-episodes', { medical_record_id: '5', name: 'Dot 1', occurred_at: '2026-12-08T08:00:00+07:00', medication_name: 'X', description: 'd' });
  assert.deepEqual(pair(r), [201, pc('1000')]);
  assert.deepEqual(r.body.data, { episode_id: '11', medical_record_id: '5', patient_id: '3', name: 'Dot 1', occurred_at: '2026-12-08T01:00:00.000Z', medication_name: null, medication_taken_ago: null, medication_unit: null, description: 'd', created_at: '2026-12-08T01:00:00.000Z', updated_at: '2026-12-08T01:00:00.000Z' });
  const insert = calls.find((c) => c.sql?.startsWith('INSERT INTO public.dottonthuongda'));
  assert.match(insert.sql, /ma_benh_nhan, ma_ho_so_man, ten_dot_ton_thuong_da, ten_thuoc_dung_gan_thoi_diem_xuat_hien, chi_tiet_dot_ton_thuong, thoi_diem_xuat_hien/);
  assert.deepEqual(insert.values.slice(0, 3), ['3', '5', 'Dot 1']);
  assert.deepEqual(pair(await call('POST', '/lesion-episodes', { medical_record_id: '5', name: 'a', context_tags: '["x"]' })), [400, pc('2003')]);
  assert.deepEqual(pair(await call('POST', '/lesion-episodes', { medical_record_id: '5', name: 'a', context_other: 'x' })), [400, pc('2003')]);
  assert.deepEqual(pair(await call('POST', '/lesion-episodes', { medical_record_id: '5', name: '  ' })), [400, pc('7004')]);
  assert.deepEqual(pair(await call('POST', '/lesion-episodes', { medical_record_id: '5' })), [400, pc('7004')]);
  assert.deepEqual(pair(await call('POST', '/lesion-episodes', { name: 'a' })), [400, pc('2001')]);
  assert.deepEqual(pair(await call('POST', '/lesion-episodes', { medical_record_id: '5', name: 'a', occurred_at: '2026-04-24 10:30:00' })), [400, pc('2003')]);
});

test('episodes: record rules 4001, 3106, 3105, 2003 (not chronic), 4003, 4009', async (t) => {
  const post = async (options, who) => (await serve(t, setup(options).app))('POST', '/lesion-episodes', { medical_record_id: '5', name: 'a' }, who);
  assert.deepEqual(pair(await post({ record: null })), [404, pc('4001')]);
  assert.deepEqual(pair(await post({}, 'other')), [403, pc('3106')]);
  assert.deepEqual(pair(await post({ visit: false }, 'staff')), [403, pc('3105')]);
  assert.deepEqual(pair(await post({ kind: 'CAP' })), [400, pc('2003')]);
  assert.deepEqual(pair(await post({ status: 'completed' })), [409, pc('4003')]);
  assert.deepEqual(pair(await post({ status: 'cancelled' })), [409, pc('4009')]);
  assert.equal((await post({ visit: true }, 'staff')).status, 201);
});

test('episodes: /my needs a patient and an active chronic record (3104, 4002); get/patch/delete', async (t) => {
  const call = await serve(t, setup().app);
  const mine = await call('GET', '/lesion-episodes/my?medical_record_id=5');
  assert.deepEqual(pair(mine), [200, pc('1000')]);
  assert.equal(mine.body.data[0].episode_id, '11');
  assert.deepEqual(pair(await call('GET', '/lesion-episodes/my', undefined, 'staff')), [403, pc('3104')]);
  assert.deepEqual(pair(await (await serve(t, setup({ active: false }).app))('GET', '/lesion-episodes/my')), [409, pc('4002')]);
  assert.deepEqual(pair(await call('GET', '/lesion-episodes/11')), [200, pc('1000')]);
  assert.deepEqual(pair(await call('GET', '/lesion-episodes/11', undefined, 'other')), [403, pc('3106')]);
  assert.deepEqual(pair(await (await serve(t, setup({ episode: null }).app))('GET', '/lesion-episodes/11')), [404, pc('7001')]);
  assert.deepEqual(pair(await call('PATCH', '/lesion-episodes/11', { name: 'Moi' })), [200, pc('1000')]);
  assert.deepEqual(pair(await call('PATCH', '/lesion-episodes/11', {})), [400, pc('2001')]);
  assert.deepEqual(pair(await call('PATCH', '/lesion-episodes/11', { name: '' })), [400, pc('7004')]);
  assert.deepEqual(pair(await (await serve(t, setup({ status: 'completed' }).app))('PATCH', '/lesion-episodes/11', { name: 'x' })), [409, pc('4003')]);
  assert.deepEqual(pair(await call('DELETE', '/lesion-episodes/11')), [200, pc('1000')]);
  assert.deepEqual(pair(await (await serve(t, setup({ fail: { prefix: 'DELETE FROM public.dottonthuongda', code: '23001' } }).app))('DELETE', '/lesion-episodes/11')), [409, pc('2003')]);
});

test('locations: body_part 7005, episode 7001, update sets thoi_diem_cap_nhat, restrict on delete', async (t) => {
  const { app, calls } = setup();
  const call = await serve(t, app);
  const created = await call('POST', '/lesion-locations', { episode_id: '11', body_part: 'Dui trai', medication_name: 'M' });
  assert.deepEqual(pair(created), [201, pc('1000')]);
  assert.equal(created.body.data.lesion_location_id, '21');
  assert.deepEqual(pair(await call('POST', '/lesion-locations', { episode_id: '11', body_part: ' ' })), [400, pc('7005')]);
  assert.deepEqual(pair(await call('POST', '/lesion-locations', { episode_id: '11', body_part: 'a', context_tags: '[]' })), [400, pc('2003')]);
  assert.deepEqual(pair(await (await serve(t, setup({ episode: null }).app))('POST', '/lesion-locations', { episode_id: '11', body_part: 'a' })), [404, pc('7001')]);
  assert.equal((await call('GET', '/lesion-locations/episode/11')).body.data[0].body_part, 'Dui');
  assert.deepEqual(pair(await call('PATCH', '/lesion-locations/21', { body_part: 'Tay' })), [200, pc('1000')]);
  assert.match(calls.find((c) => c.sql?.startsWith('UPDATE public.vitritonthuong')).sql, /thoi_diem_cap_nhat = CURRENT_TIMESTAMP/);
  assert.deepEqual(pair(await (await serve(t, setup({ location: null }).app))('PATCH', '/lesion-locations/21', { body_part: 'x' })), [404, pc('7002')]);
  assert.deepEqual(pair(await (await serve(t, setup({ fail: { prefix: 'DELETE FROM public.vitritonthuong', code: '23001' } }).app))('DELETE', '/lesion-locations/21')), [409, pc('2003')]);
});

test('photos: validation 7006/7007/2001/2003, attachment 6005, location 7002, response strings', async (t) => {
  const { app, calls } = setup();
  const call = await serve(t, app);
  const body = { episode_id: '11', location_id: '21', attachment_id: '9', taken_at: '2026-12-08T08:00:00+07:00', milestone: 'start', itch_score: '5', pain_score: '0', hives_count: '3' };
  const r = await call('POST', '/lesion-photos', body);
  assert.deepEqual(pair(r), [201, pc('1000')]);
  assert.deepEqual([r.body.data.itch_score, r.body.data.pain_score, r.body.data.hives_count, r.body.data.milestone, r.body.data.photo_id], ['5', '0', '3', 'start', '31']);
  const insert = calls.find((c) => c.sql?.startsWith('INSERT INTO public.anhchuptonthuong'));
  assert.match(insert.sql, /ma_dot_ton_thuong_da, ma_tep_dinh_kem, thoi_diem_chup, moc_tien_trien, ma_vi_tri_ton_thuong, diem_ngua_nrs, diem_dau_nrs, so_luong_not_san/);
  assert.deepEqual(pair(await call('POST', '/lesion-photos', { ...body, milestone: 'later' })), [400, pc('7006')]);
  assert.deepEqual(pair(await call('POST', '/lesion-photos', { ...body, itch_score: '11' })), [400, pc('7007')]);
  assert.deepEqual(pair(await call('POST', '/lesion-photos', { ...body, burn_score: '-1' })), [400, pc('7007')]);
  assert.deepEqual(pair(await call('POST', '/lesion-photos', { ...body, milestone: undefined })), [400, pc('2001')]);
  assert.deepEqual(pair(await call('POST', '/lesion-photos', { ...body, taken_at: undefined })), [400, pc('2001')]);
  assert.deepEqual(pair(await call('POST', '/lesion-photos', { ...body, local_auas: '1' })), [400, pc('2003')]);
  assert.deepEqual(pair(await call('POST', '/lesion-photos', { ...body, annotated_url: 'https://x' })), [400, pc('2003')]);
  assert.deepEqual(pair(await call('POST', '/lesion-photos', { ...body, taken_at: '2026-12-08 08:00:00' })), [400, pc('2003')]);
  assert.deepEqual(pair(await (await serve(t, setup({ attachment: false }).app))('POST', '/lesion-photos', body)), [404, pc('6005')]);
  assert.deepEqual(pair(await (await serve(t, setup({ locationInEpisode: false }).app))('POST', '/lesion-photos', body)), [404, pc('7002')]);
});

test('photos: list by location adds the attachment content path, patch/delete rules', async (t) => {
  const call = await serve(t, setup().app);
  const list = await call('GET', '/lesion-photos/location/21');
  assert.deepEqual(list.body.data[0].attachment, { attachment_id: '9', file_url: '/api/v1/medical-records/5/attachments/9/content' });
  assert.equal(list.body.data[0].local_auas, '1.50');
  assert.equal(JSON.stringify(list.body).includes('annotated_url'), false);
  assert.deepEqual(pair(await call('GET', '/lesion-photos/location/21', undefined, 'other')), [403, pc('3106')]);
  assert.deepEqual(pair(await (await serve(t, setup({ location: null }).app))('GET', '/lesion-photos/location/21')), [404, pc('7002')]);
  assert.deepEqual(pair(await call('PATCH', '/lesion-photos/31/milestone', { milestone: 'peak', itch_score: '7' })), [200, pc('1000')]);
  assert.deepEqual(pair(await call('PATCH', '/lesion-photos/31/milestone', {})), [400, pc('2001')]);
  assert.deepEqual(pair(await call('PATCH', '/lesion-photos/31/milestone', { milestone: 'zzz' })), [400, pc('7006')]);
  assert.deepEqual(pair(await call('PATCH', '/lesion-photos/31/milestone', { annotated_url: 'x' })), [400, pc('2003')]);
  assert.deepEqual(pair(await (await serve(t, setup({ photo: null }).app))('PATCH', '/lesion-photos/31/milestone', { milestone: 'peak' })), [404, pc('7003')]);
  assert.deepEqual(pair(await (await serve(t, setup({ status: 'completed' }).app))('DELETE', '/lesion-photos/31')), [409, pc('4003')]);
  assert.deepEqual(pair(await call('DELETE', '/lesion-photos/31')), [200, pc('1000')]);
});

test('episodes without a record: owner reads, every write is refused 4002', async (t) => {
  const orphan = { episode_id: '11', patient_id: '3', record_id: null };
  const call = await serve(t, setup({ episode: orphan, photo: null }).app);
  assert.deepEqual(pair(await call('GET', '/lesion-episodes/11')), [200, pc('1000')]);
  assert.deepEqual(pair(await call('PATCH', '/lesion-episodes/11', { name: 'x' })), [409, pc('4002')]);
  assert.deepEqual(pair(await call('DELETE', '/lesion-episodes/11')), [409, pc('4002')]);
  assert.deepEqual(pair(await call('POST', '/lesion-locations', { episode_id: '11', body_part: 'a' })), [409, pc('4002')]);
  assert.deepEqual(pair(await call('GET', '/lesion-episodes/11', undefined, 'staff')), [403, pc('3105')]);
});

test('episodes by record: returns record episodes for owner or assigned doctor, enforces 4001/3105/3106/2003', async (t) => {
  const { app, calls } = setup();
  const call = await serve(t, app);
  const own = await call('GET', '/lesion-episodes/record/5');
  assert.deepEqual(pair(own), [200, pc('1000')]);
  assert.equal(own.body.data.length, 1);
  assert.equal(own.body.data[0].medical_record_id, '5');
  assert.match(calls.find((c) => c.sql?.includes('WHERE e.ma_ho_so_man = $1')).sql, /ORDER BY e\.ma_dot_ton_thuong_da DESC/);
  assert.deepEqual(pair(await call('GET', '/lesion-episodes/record/5', undefined, 'staff')), [200, pc('1000')]);
  assert.deepEqual(pair(await call('GET', '/lesion-episodes/record/5', undefined, 'other')), [403, pc('3106')]);
  assert.deepEqual(pair(await (await serve(t, setup({ visit: false }).app))('GET', '/lesion-episodes/record/5', undefined, 'staff')), [403, pc('3105')]);
  assert.deepEqual(pair(await (await serve(t, setup({ record: null }).app))('GET', '/lesion-episodes/record/5')), [404, pc('4001')]);
  assert.deepEqual(pair(await call('GET', '/lesion-episodes/record/abc')), [400, pc('2003')]);
  // Dual-identity user reading own patient record without a doctor visit succeeds; foreign record without visit still 403/3105.
  assert.deepEqual(pair(await (await serve(t, setup({ visit: false }).app))('GET', '/lesion-episodes/record/5', undefined, 'dual')), [200, pc('1000')]);
  assert.deepEqual(pair(await (await serve(t, setup({ visit: false, recordOwner: '9' }).app))('GET', '/lesion-episodes/record/5', undefined, 'dual')), [403, pc('3105')]);
});

test('S3-#20: sheet-lesions allows null NRS/hives_count and lesion-write normalizes accented Khác -> Khac', () => {
  const sheetVal = require('../src/modules/clinical/sheet-lesions.validation');
  const writeVal = require('../src/modules/clinical/lesion-write.validation');
  const patched = sheetVal.patchPhoto({ itch_score: null, pain_score: null, burn_score: null, hives_count: null });
  assert.deepEqual(patched, { diem_ngua_nrs: null, diem_dau_nrs: null, diem_bong_rat_nrs: null, so_luong_not_san: null });
  const ep = writeVal.episode({ ten_dot_ton_thuong_da: 'Đợt 1', hoan_canh_xuat_hien: 'Khác', hoan_canh_xuat_hien_khac: 'Sau khi tắm' });
  assert.equal(ep.hoan_canh_xuat_hien, 'Khac');
});
