import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export function trackingCases(ctx) {
  const cases = [], add = (id, title, run) => cases.push({ id: `TRACK-${id}`, title, run });
  const record = () => ctx.record('MAN', 'tracking');
  let cycle, provocation, historicalCycle;
  const score = async () => ({ ma_ho_so_man: (await record()).id, ngay_cham_diem: ctx.today,
    ma_chu_ky: ctx.need(cycle).cycle_id, diem_san_phu_hss: 2, diem_ngua_iss: 3, trang_thai_dung_thuoc: 'DUNG_THUOC_DEU' });
  const aas = async () => ({ ma_ho_so_man: (await record()).id, ngay_theo_doi: ctx.today, co_dot_sung_phu: true,
    muc_kho_chiu: 1, han_che_hoat_dong: 2, anh_huong_ngoai_hinh: 1, do_nang_tong_the: 2 });
  add('001', 'UAS cycle cannot start on an arbitrary historical day', async () => ctx.api(`${(await record()).path}/uas-cycles`, ctx.patient.token,
    { method: 'POST', body: { ngay_bat_dau: '2000-01-01' }, status: 400 }));
  add('002', 'Other patient cannot create a cycle for this record', async () => ctx.api(`${(await record()).path}/uas-cycles`, ctx.outsider.token,
    { method: 'POST', body: { ngay_bat_dau: ctx.today }, status: 404, code: '4001' }));
  add('003', 'Concurrent overlapping cycle creation has one winner', async () => {
    const row = await record();
    const results = await Promise.all([0, 1].map(() => ctx.request(`${row.path}/uas-cycles`, ctx.patient.token, { method: 'POST', body: { ngay_bat_dau: ctx.today } })));
    assert.deepEqual(results.map((item) => item.status).sort(), [201, 409]);
    cycle = results.find((item) => item.status === 201).body.data;
    assert.equal(cycle.ngay_bat_dau, ctx.today); assert.match(cycle.cycle_id, /^[1-9]\d*$/);
    ctx.ids.cycle = cycle.cycle_id;
  });
  add('004', 'Daily score rejects HSS outside 0..3', async () => ctx.api('/uas/daily', ctx.patient.token,
    { method: 'POST', body: { ...await score(), diem_san_phu_hss: 4 }, status: 400 }));
  add('005', 'Daily score rejects string ISS instead of integer', async () => ctx.api('/uas/daily', ctx.patient.token,
    { method: 'POST', body: { ...await score(), diem_ngua_iss: '3' }, status: 400 }));
  add('006', 'Daily score rejects historical backfill', async () => ctx.api('/uas/daily', ctx.patient.token,
    { method: 'POST', body: { ...await score(), ngay_cham_diem: '2000-01-01' }, status: 400 }));
  add('007', 'Daily score rejects unapproved medication status', async () => ctx.api('/uas/daily', ctx.patient.token,
    { method: 'POST', body: { ...await score(), trang_thai_dung_thuoc: 'UNKNOWN' }, status: 400 }));
  add('008', 'Other patient cannot submit daily scores for the record', async () => ctx.api('/uas/daily', ctx.outsider.token,
    { method: 'POST', body: await score(), status: 404, code: '4001' }));
  add('009', 'Concurrent daily submission produces one generated score and one duplicate', async () => {
    const body = await score();
    const results = await Promise.all([0, 1].map(() => ctx.request('/uas/daily', ctx.patient.token, { method: 'POST', body })));
    assert.deepEqual(results.map((item) => item.status).sort(), [201, 409]);
    assert.equal(results.find((item) => item.status === 409).body.code, '5002');
    assert.equal(Number(results.find((item) => item.status === 201).body.data.diem_uas_ngay), 5);
  });
  add('010', 'Daily history preserves cycle, medication and patient scope', async () => {
    const rows = await ctx.api(`/patients/${ctx.patient.user_info.patient_id}/uas`, ctx.patient.token);
    const row = rows.items.find((item) => item.ngay_cham_diem === ctx.today);
    assert.equal(row.ma_chu_ky, cycle.cycle_id); assert.equal(row.trang_thai_dung_thuoc, 'DUNG_THUOC_DEU');
    // Patient-not-found currently omits code; record-not-found uses 4001.
    await ctx.api(`/patients/${ctx.patient.user_info.patient_id}/uas`, ctx.outsider.token, { status: 404, code: null });
  });
  add('011', 'Multiple visits do not multiply UAS daily totals or claim a full week', async () => {
    const row = await record();
    await ctx.api(`${row.path}/visits`, ctx.doctor.token, { method: 'POST', body: { ngay_kham: ctx.today }, status: 201 });
    const result = await ctx.api(`${row.path}/uas-cycles/${ctx.need(cycle).cycle_id}/summary`, ctx.doctor.token);
    assert.deepEqual([result.so_ngay_hop_le_trong_ho_so, result.tong_uas_hop_le, result.uas7_chinh_thuc_trong_ho_so], [1, 5, null]);
  });
  add('012', 'Seven owned historical fixture days aggregate to a complete UAS7 week', async () => {
    const row = await record(), start = new Date(`${ctx.today}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - 14);
    const day = (offset) => new Date(start.getTime() + offset * 86400000).toISOString().slice(0, 10);
    const client = await ctx.pool.connect();
    try {
      await client.query('BEGIN');
      const inserted = await client.query('INSERT INTO public.chukytheodoiuas7 (ma_benh_nhan,ngay_bat_dau,ngay_ket_thuc) VALUES ($1,$2,$3) RETURNING ma_chu_ky::text AS id',
        [ctx.patient.user_info.patient_id, day(0), day(6)]);
      historicalCycle = inserted.rows[0].id;
      for (let index = 0; index < 7; index += 1) await client.query(`INSERT INTO public.nhatkyuashangngay
        (ma_benh_nhan,ma_ho_so_man,ma_chu_ky,ngay_cham_diem,ngay_thu_may_trong_chu_ky,diem_san_phu_hss,diem_ngua_iss,trang_thai_dung_thuoc)
        VALUES ($1,$2,$3,$4,$5,1,2,'KHONG_DUNG_THUOC')`, [ctx.patient.user_info.patient_id, row.id, historicalCycle, day(index), index + 1]);
      await client.query('COMMIT');
      ctx.ids.historicalCycle = historicalCycle;
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
    const summary = await ctx.api(`${row.path}/uas-cycles/${historicalCycle}/summary`, ctx.doctor.token);
    assert.deepEqual([summary.so_ngay_hop_le_trong_ho_so, summary.uas7_chinh_thuc_trong_ho_so, summary.du_7_ngay_hop_le_trong_ho_so], [7, 21, true]);
  });
  add('013', 'Same-patient different record cannot read unrelated cycle days', async () => {
    const other = await ctx.record('MAN', 'tracking-scope');
    await ctx.api(`${other.path}/uas-cycles/${ctx.need(historicalCycle)}/summary`, ctx.doctor.token, { status: 404, code: '4001' });
  });
  add('014', 'AAS requires all four component scores when swelling is present', async () => {
    const body = await aas(); delete body.muc_kho_chiu;
    await ctx.api('/aas/daily', ctx.patient.token, { method: 'POST', body, status: 400 });
  });
  add('015', 'AAS refuses scores when swelling is absent', async () => ctx.api('/aas/daily', ctx.patient.token,
    { method: 'POST', body: { ...await aas(), co_dot_sung_phu: false }, status: 400 }));
  add('016', 'AAS stores generated score and refuses duplicate day', async () => {
    const body = await aas();
    assert.equal(Number((await ctx.api('/aas/daily', ctx.patient.token, { method: 'POST', body, status: 201 })).diem_aas_ngay), 6);
    await ctx.api('/aas/daily', ctx.patient.token, { method: 'POST', body, status: 409 });
  });
  add('017', 'AAS readback contains the saved day and components', async () => {
    const row = await record(), saved = (await ctx.api(`${row.path}/aas`, ctx.patient.token)).items[0];
    assert.equal(saved.ma_ho_so_man, row.id); assert.equal(saved.ngay_theo_doi, ctx.today); assert.equal(saved.muc_kho_chiu, 1);
  });
  add('018', 'PROMs accepts zero/bounds and preserves decimal precision', async () => {
    const row = await record();
    await ctx.api(`${row.visitPath}/proms`, ctx.doctor.token, { method: 'POST', status: 201, body: { uct_diem: 0, aect_diem: 16, dlqi_diem: 30, cu_q2ol_diem: '18.50' } });
    const saved = (await ctx.api(`${row.path}/proms`, ctx.patient.token)).items[0];
    assert.equal(saved.uct_diem, 0); assert.equal(saved.aect_diem, 16); assert.equal(saved.cu_q2ol_diem, '18.50');
  });
  for (const [index, body] of [{ uct_diem: 17 }, { dlqi_diem: -1 }, { cu_q2ol_diem: '1.234' }, {}, { cu_q2ol_diem: 18.5 }].entries()) {
    add(`02${index}`, `PROMs invalid input ${index + 1} is rejected`, async () => ctx.api(`${(await record()).visitPath}/proms`, ctx.doctor.token, { method: 'POST', body, status: 400 }));
  }
  add('025', 'Provocation uses an existing catalog type and persists details', async () => {
    const row = await record(), types = await ctx.all('/catalogs/provocation-types', ctx.doctor.token);
    const type = ctx.need(types.find((item) => !item.la_can_nguyen_khac));
    provocation = { ngung_khang_histamine: true, thoi_gian_ngung_histamine: '14.00', items: [{ loai_nghiem_phap: String(type.ma_nghiem_phap), ket_qua: 'Am tinh' }] };
    await ctx.api(`${row.visitPath}/provocation-tests`, ctx.doctor.token, { method: 'POST', body: provocation, status: 201 });
    const saved = (await ctx.api(`${row.path}/provocation-tests`, ctx.patient.token)).items[0];
    assert.equal(saved.ma_phien_kham, row.visitId); assert.equal(saved.items.length, 1);
  });
  add('026', 'Provocation session is unique per visit', async () => ctx.api(`${(await record()).visitPath}/provocation-tests`, ctx.doctor.token,
    { method: 'POST', body: ctx.need(provocation), status: 409 }));
  add('027', 'Provocation rejects invalid outcome before writing', async () => ctx.api(`${(await record()).visitPath}/provocation-tests`, ctx.doctor.token,
    { method: 'POST', body: { items: [{ loai_nghiem_phap: '1', ket_qua: 'UNKNOWN' }] }, status: 400 }));
  const flags = () => ({ co_kho_tho_kho_khe_nghen_hong: false, co_chong_mat_tuc_nguc_sap_ngat: false, co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false });
  add('028', 'Screening requires four explicit boolean answers', () => ctx.api('/red-flag-screenings', ctx.patient.token, { method: 'POST', body: {}, status: 400 }));
  add('029', 'Screening UUID and safe navigation roundtrip', async () => {
    const id = randomUUID();
    await ctx.api('/red-flag-screenings', ctx.patient.token, { method: 'POST', body: { ...flags(), ma_phien_ung_dung: id }, status: 201 });
    assert.ok((await ctx.api('/red-flag-screenings/me', ctx.patient.token)).items.some((row) => row.ma_phien_ung_dung === id && row.ket_qua_dieu_huong === 'CHUYEN_BUOC_1'));
  });
  add('030', 'Danger screening requires an explicit emergency-call choice', () => ctx.api('/red-flag-screenings', ctx.patient.token,
    { method: 'POST', body: { ...flags(), co_sung_moi_luoi_co_hong: true }, status: 400 }));
  add('031', 'Danger screening routes to emergency without fabricating provider success', async () => {
    const saved = await ctx.api('/red-flag-screenings', ctx.patient.token, { method: 'POST', status: 201,
      body: { ...flags(), co_sung_moi_luoi_co_hong: true, xac_nhan_muon_goi_cap_cuu: false } });
    assert.equal(saved.ket_qua_dieu_huong, 'NGUY_CO_PHAN_VE');
  });
  add('032', 'Completion races safely with a child clinical insert', async () => {
    const row = await record();
    const results = await Promise.all([
      ctx.request(`${row.path}/status`, ctx.doctor.token, { method: 'PATCH', body: { status: 'completed' } }),
      ctx.request(`${row.visitPath}/proms`, ctx.doctor.token, { method: 'POST', body: { uct_diem: 9 } }),
    ]);
    assert.equal(results[0].status, 200); assert.ok([201, 409].includes(results[1].status));
    const before = (await ctx.api(`${row.path}/proms`, ctx.doctor.token)).total;
    await ctx.api(`${row.visitPath}/proms`, ctx.doctor.token, { method: 'POST', body: { uct_diem: 8 }, status: 409, code: '4003' });
    assert.equal((await ctx.api(`${row.path}/proms`, ctx.doctor.token)).total, before);
  });
  return cases;
}
