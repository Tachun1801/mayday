import assert from 'node:assert/strict';

export function recordCases(ctx) {
  const cases = [];
  for (const type of ['CAP', 'MAN']) {
    let record, visitId;
    const add = (id, title, run) => cases.push({ id: `REC-${type}-${id}`, title: `${type}: ${title}`, run });
    const path = () => `/medical-records/${ctx.need(record).record_id}`;
    add('01', 'patient submits consultation with paired personal history', async () => {
      record = await ctx.api('/patient-consultations', ctx.patient.token, { method: 'POST', status: 201,
        body: { record: { loai_benh_an: type }, personal_history: { tien_su_di_ung: true, tien_su_di_ung_ghi_ro: 'Synthetic history' } } });
      assert.match(record.record_id, /^[1-9]\d*$/);
      ctx.ids.records.push({ type, name: 'record-workflow', recordId: record.record_id });
    });
    add('02', 'unaccepted record has no first-exam timestamp', async () => {
      const row = await ctx.api(path(), ctx.patient.token);
      assert.equal(row.has_visit, false); assert.equal(row.thoi_diem_kham_lan_dau, null);
    });
    add('03', 'patient can edit supported self-report before acceptance', () => ctx.api(`/patient-consultations/${ctx.need(record).record_id}`, ctx.patient.token,
      { method: 'PATCH', body: { record: { thoi_gian_khoi_phat_tuan: '2.50' } } }));
    add('04', 'self-report rejects incomplete personal-history pair', () => ctx.api(`/patient-consultations/${ctx.need(record).record_id}`, ctx.patient.token,
      { method: 'PATCH', body: { personal_history: { tien_su_di_ung: true } }, status: 400 }));
    add('05', 'other patient cannot edit the consultation', () => ctx.api(`/patient-consultations/${ctx.need(record).record_id}`, ctx.outsider.token,
      { method: 'PATCH', body: { record: { thoi_gian_khoi_phat_tuan: '1.00' } }, status: 404, code: '4001' }));
    add('06', 'patient cannot read staff queue', () => ctx.api('/patient-consultations/queue', ctx.patient.token, { status: 403, code: '3101' }));
    add('07', 'submitted record is present in the paginated queue', async () => {
      assert.ok((await ctx.all('/patient-consultations/queue', ctx.doctor.token)).some((row) => String(row.record_id || row.ma_ho_so) === ctx.need(record).record_id));
    });
    add('08', 'accept rejects impossible calendar date', () => ctx.api(`/patient-consultations/${ctx.need(record).record_id}/accept`, ctx.doctor.token,
      { method: 'POST', body: { visit: { ngay_kham: '2026-02-30' } }, status: 400 }));
    add('09', 'concurrent acceptance assigns exactly one initial visit', async () => {
      const url = `/patient-consultations/${ctx.need(record).record_id}/accept`;
      const results = await Promise.all([0, 1].map(() => ctx.request(url, ctx.doctor.token, { method: 'POST', body: { visit: { ngay_kham: ctx.today } } })));
      assert.deepEqual(results.map((row) => row.status).sort(), [201, 409]);
      const winner = results.find((row) => row.status === 201);
      assert.equal(winner.body.code, '1000'); assert.equal(results.find((row) => row.status === 409).body.code, '2003');
      visitId = winner.body.data.visit_id;
      const visits = await ctx.api(`${path()}/visits`, ctx.doctor.token);
      assert.equal(visits.items.length, 1); assert.equal(visits.items[0].ma_phien_kham, visitId);
    });
    add('10', 'accepted record no longer accepts patient self-report edits', () => ctx.api(`/patient-consultations/${ctx.need(record).record_id}`, ctx.patient.token,
      { method: 'PATCH', body: { record: { thoi_gian_khoi_phat_tuan: '1.00' } }, status: 409, code: '4009' }));
    add('11', 'patient cannot change clinical record status', () => ctx.api(`${path()}/status`, ctx.patient.token, { method: 'PATCH', body: { status: 'in_progress' }, status: 403, code: '3101' }));
    add('12', 'assigned doctor starts examination and sets first-exam timestamp', async () => {
      await ctx.api(`${path()}/status`, ctx.doctor.token, { method: 'PATCH', body: { status: 'in_progress' } });
      const row = await ctx.api(path(), ctx.doctor.token);
      assert.equal(row.trang_thai, 'in_progress'); assert.ok(row.thoi_diem_kham_lan_dau);
      record.firstExam = row.thoi_diem_kham_lan_dau;
    });
    add('13', 'repeating start is a controlled conflict', () => ctx.api(`${path()}/status`, ctx.doctor.token,
      { method: 'PATCH', body: { status: 'in_progress' }, status: 409, code: '4009' }));
    add('14', 'unapproved cancelled transition is rejected', () => ctx.api(`${path()}/status`, ctx.doctor.token,
      { method: 'PATCH', body: { status: 'cancelled' }, status: 400, code: '4009' }));
    add('15', 'assigned doctor creates a follow-up visit without replacing first-exam time', async () => {
      const visit = await ctx.api(`${path()}/visits`, ctx.doctor.token, { method: 'POST', body: { ngay_kham: ctx.today }, status: 201 });
      assert.match(visit.visit_id, /^[1-9]\d*$/);
      assert.equal((await ctx.api(path(), ctx.doctor.token)).thoi_diem_kham_lan_dau, record.firstExam);
    });
    add('16', 'assigned doctor completes the record', async () => {
      const row = await ctx.api(`${path()}/status`, ctx.doctor.token, { method: 'PATCH', body: { status: 'completed' } });
      assert.equal(row.status, 'completed');
    });
    add('17', 'completed record blocks visit creation', () => ctx.api(`${path()}/visits`, ctx.doctor.token,
      { method: 'POST', body: { ngay_kham: ctx.today }, status: 409, code: '4003' }));
    add('18', 'completed record blocks content edits', () => ctx.api(`${path()}/content`, ctx.doctor.token,
      { method: 'PATCH', body: { record: { chan_doan_tuyen_truoc: 'Denied after closure' } }, status: 409, code: '4003' }));
    add('19', 'completed record cannot be reopened', () => ctx.api(`${path()}/status`, ctx.doctor.token,
      { method: 'PATCH', body: { status: 'in_progress' }, status: 409, code: '4003' }));
    add('20', 'patient retains read access to completed visit', async () => {
      const visit = await ctx.api(`${path()}/visits/${ctx.need(visitId)}`, ctx.patient.token);
      assert.equal(visit.ma_phien_kham, visitId); assert.equal(visit.loai_benh_an, type);
    });
  }
  return cases;
}
