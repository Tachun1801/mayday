import assert from 'node:assert/strict';

export function clinicalCases(ctx) {
  const cases = [];
  for (const type of ['CAP', 'MAN']) {
    let rx;
    const record = () => ctx.record(type, `clinical-${type}`);
    const add = (id, title, run) => cases.push({ id: `CLIN-${type}-${id}`, title: `${type}: ${title}`, run });
    add('01', 'record content persists subtype fields', async () => {
      const row = await record();
      const detail = type === 'CAP' ? { nhap_vien: false } : { chan_doan_chinh: 'CSU' };
      await ctx.api(`${row.path}/content`, ctx.doctor.token, { method: 'PATCH', body: { record: { chan_doan_tuyen_truoc: 'Synthetic clinical note' }, detail } });
      const saved = await ctx.api(row.path, ctx.patient.token);
      assert.equal(saved.chan_doan_tuyen_truoc, 'Synthetic clinical note');
      for (const [key, value] of Object.entries(detail)) assert.equal(saved.chi_tiet[key], value);
    });
    add('02', 'visit content preserves false and zero', async () => {
      const row = await record(), detail = type === 'CAP' ? { co_san_phu: false, so_lan_non: 0 } : { hien_tai_co_san_phu: false, so_lan_phu_mach_dot_nay: 0 };
      await ctx.api(row.visitPath, ctx.doctor.token, { method: 'PATCH', body: { visit: { dan_do: 'Synthetic advice' }, detail } });
      const saved = await ctx.api(row.visitPath, ctx.patient.token);
      for (const [key, value] of Object.entries(detail)) assert.equal(saved.chi_tiet[key], value);
    });
    add('03', 'unassigned doctor cannot edit the visit', async () => ctx.api((await record()).visitPath, ctx.otherDoctor.token,
      { method: 'PATCH', body: { visit: { dan_do: 'Denied' } }, status: 404, code: '4001' }));
    add('04', 'patient cannot edit clinical visit', async () => ctx.api((await record()).visitPath, ctx.patient.token,
      { method: 'PATCH', body: { visit: { dan_do: 'Denied' } }, status: 403, code: '3101' }));
    add('05', 'mass-assigned doctor ID is rejected', async () => ctx.api((await record()).visitPath, ctx.doctor.token,
      { method: 'PATCH', body: { visit: { ma_bac_si: ctx.otherDoctor.user_info.staff_id } }, status: 400 }));
    add('06', 'vitals accept decimal strings and reject non-string decimals', async () => {
      const row = await record();
      await ctx.api(`${row.visitPath}/details/vitals`, ctx.doctor.token, { method: 'POST', body: { nhiet_do: '37.5', spo2: '99.0' }, status: 201 });
      await ctx.api(`${row.visitPath}/details/vitals`, ctx.doctor.token, { method: 'POST', body: { nhiet_do: 37.5 }, status: 400 });
    });
    add('07', 'personal history writes are visible to the patient', async () => {
      const row = await record();
      await ctx.api(`${row.path}/clinical/personal-history`, ctx.doctor.token, { method: 'PATCH', body: { tien_su_di_ung: false, tien_su_di_ung_ghi_ro: null } });
      assert.equal((await ctx.api(`${row.path}/clinical/personal-history`, ctx.patient.token)).items[0].tien_su_di_ung, false);
    });
    add('08', 'prescription header, item and stop instructions persist atomically', async () => {
      const row = await record();
      rx = await ctx.api(`${row.visitPath}/prescriptions`, ctx.doctor.token, { method: 'POST', status: 201, body: { ngay_ke_don: ctx.today,
        items: [{ ten_thuoc_bo_sung: 'Synthetic medication', lieu_dung: 'Synthetic dose', thoi_gian_dung: 'Synthetic duration' }],
        stop_instructions: [{ thuoc_can_ngung: 'Synthetic previous drug', ngung_tu_ngay: ctx.today, thoi_gian_ngung_ngay: 2, muc_dich: 'Test kich thich' }] } });
      const saved = (await ctx.api(`${row.path}/prescriptions`, ctx.patient.token)).items.find((item) => item.ma_don_thuoc === rx.prescription_id);
      assert.equal(saved.items.length, 1); assert.equal(saved.stop_instructions.length, 1);
    });
    add('09', 'missing prescription items is invalid', async () => ctx.api(`${(await record()).visitPath}/prescriptions`, ctx.doctor.token,
      { method: 'POST', body: { ngay_ke_don: ctx.today, items: [] }, status: 400 }));
    add('10', 'bad second drug rolls back prescription header and valid first item', async () => {
      const row = await record();
      const before = (await ctx.api(`${row.path}/prescriptions`, ctx.doctor.token)).total;
      await ctx.api(`${row.visitPath}/prescriptions`, ctx.doctor.token, { method: 'POST', status: 400, body: { ngay_ke_don: ctx.today,
        items: [{ ten_thuoc_bo_sung: 'Synthetic valid first item', lieu_dung: 'Test', thoi_gian_dung: 'Test' },
          { ma_thuoc: 'MISSING_API_SUITE_DRUG', lieu_dung: 'Test', thoi_gian_dung: 'Test' }] } });
      assert.equal((await ctx.api(`${row.path}/prescriptions`, ctx.doctor.token)).total, before);
    });
    add('11', 'patient cannot cancel a prescription', async () => ctx.api(`${(await record()).visitPath}/prescriptions/${ctx.need(rx).prescription_id}/cancel`, ctx.patient.token,
      { method: 'PATCH', body: {}, status: 403, code: '3101' }));
    add('12', 'assigned doctor cancels an active prescription', async () => {
      const row = await record();
      await ctx.api(`${row.visitPath}/prescriptions/${ctx.need(rx).prescription_id}/cancel`, ctx.doctor.token, { method: 'PATCH', body: {} });
      const saved = (await ctx.api(`${row.path}/prescriptions`, ctx.patient.token)).items.find((item) => item.ma_don_thuoc === rx.prescription_id);
      assert.equal(saved.trang_thai_don, 'HUY');
    });
    add('13', 'repeated prescription cancellation returns controlled conflict', async () => ctx.api(`${(await record()).visitPath}/prescriptions/${ctx.need(rx).prescription_id}/cancel`, ctx.doctor.token,
      { method: 'PATCH', body: {}, status: 409, code: '4009' }));
    add('14', 'lab parent and matching subtype persist with numeric precision', async () => {
      const row = await record();
      const detail = type === 'CAP' ? { lym: '1.2345' } : { anti_tpo: '1.2345' };
      const result = await ctx.api(`${row.visitPath}/labs`, ctx.doctor.token, { method: 'POST', body: { result: { wbc: '1.0000' }, detail }, status: 201 });
      const saved = (await ctx.api(`${row.path}/labs`, ctx.patient.token)).items.find((item) => item.ma_ket_qua_can_lam_sang === result.result_id);
      assert.equal(saved.loai_ket_qua_can_lam_sang, type); assert.equal(saved.wbc, '1.0000');
      for (const [key, value] of Object.entries(detail)) assert.equal(saved.chi_tiet[key], value);
    });
    add('15', 'wrong lab subtype fields are rejected', async () => ctx.api(`${(await record()).visitPath}/labs`, ctx.doctor.token,
      { method: 'POST', body: { result: { wbc: '1.0000' }, detail: type === 'CAP' ? { anti_tpo: '1.0000' } : { lym: '1.0000' } }, status: 400 }));
    add('16', 'other patient cannot read lab or prescription lists', async () => {
      const row = await record();
      for (const kind of ['labs', 'prescriptions']) await ctx.api(`${row.path}/${kind}`, ctx.outsider.token, { status: 404, code: '4001' });
    });
  }
  return cases;
}
