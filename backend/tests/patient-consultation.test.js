const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createConsultationService } = require('../src/modules/clinical/consultation.service');
const { createConsultationTxRepositories } = require('../src/modules/clinical/consultation.repository');
const { createConsultationUow } = require('../src/modules/clinical/consultation.uow');

function createHarness({ existingVisit = false, owned = true, status = 'draft', existingHistory = false } = {}) {
  const calls = [];
  let hasVisit = existingVisit;
  const client = {
    async query(sql, values = []) {
      calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), values });
      if (sql.includes('INSERT INTO public.hosobenhan')) {
        return {
          rows: [{
            id: '401',
            patient_id: values[0],
            kind: values[1],
            status: 'draft',
            thoi_diem_kham_lan_dau: null,
          }],
        };
      }
      if (sql.includes('WHERE h.ma_ho_so = $1 AND h.ma_benh_nhan = $2')) {
        return {
          rows: owned
            ? [{ id: values[0], patient_id: values[1], kind: 'CAP', status, thoi_diem_kham_lan_dau: null }]
            : [],
        };
      }
      if (sql.includes('SELECT 1 FROM public.phienkham v WHERE v.ma_ho_so = $1')) {
        return { rows: hasVisit ? [{ '?column?': 1 }] : [] };
      }
      if (sql.includes('FROM public.tiensubanthan WHERE ma_ho_so = $1 FOR UPDATE')) {
        return { rows: existingHistory ? [{ id: '901' }] : [] };
      }
      if (sql.startsWith('UPDATE public.hosobenhan') || sql.startsWith('UPDATE public.tiensubanthan')) {
        return { rows: [{ ma_ho_so: '401', ma_tien_su_ban_than: '901' }] };
      }
      if (sql.startsWith('INSERT INTO public.tiensubanthan')) {
        return { rows: [{ ma_tien_su_ban_than: '902' }] };
      }
      return { rows: [] };
    },
    release() {
      calls.push({ sql: 'RELEASE', values: [] });
    },
  };
  const pool = { async connect() { return client; } };
  const service = createConsultationService({
    reads: { listQueue: async () => ({ items: [], total: 0, page: 1, limit: 20 }) },
    uow: createConsultationUow(pool, { createRepositories: createConsultationTxRepositories }),
  });
  return { calls, service, setAccepted: () => { hasVisit = true; } };
}

test('patient create consultation writes parent, subtype and paired personal_history atomically for CAP and MAN without creating a visit', async () => {
  for (const kind of ['CAP', 'MAN']) {
    const h = createHarness();
    const res = await h.service.create(
      { patient_id: '11' },
      {
        record: {
          loai_benh_an: kind,
          thoi_gian_khoi_phat_tuan: '1.50',
          tien_su_gia_dinh: 'Co',
          tien_su_gia_dinh_ghi_ro: 'Mẹ bị mề đay',
          da_dieu_tri_truoc_kham: true,
        },
        personal_history: {
          tien_su_di_ung: true,
          tien_su_di_ung_ghi_ro: 'Dị ứng hải sản',
          tien_su_co_dia: false,
          tien_su_co_dia_ghi_ro: null,
        },
      },
    );
    assert.deepEqual(res, { record_id: '401', status: 'draft' });
    assert.ok(h.calls.some((c) => c.sql.includes(`INSERT INTO public.benhanmayday${kind === 'CAP' ? 'cap' : 'man'}`)));
    assert.ok(h.calls.some((c) => c.sql.includes('INSERT INTO public.tiensubanthan')));
    assert.ok(!h.calls.some((c) => c.sql.includes('phienkham')));
  }
});

test('patient consultation validation rejects half-pairs, unsupported B02 fields, mass assignment and staff-only callers', async () => {
  const h = createHarness();
  await assert.rejects(
    h.service.create({ staff_id: '7' }, { record: { loai_benh_an: 'CAP' } }),
    (err) => err.status === 403,
  );
  for (const badBody of [
    {},
    { record: { loai_benh_an: 'OTHER' } },
    { record: { loai_benh_an: 'CAP', ma_benh_nhan: '99' } },
    { record: { loai_benh_an: 'CAP', chan_doan_ban_dau_phong_kham: 'Self diagnosis' } },
    { record: { loai_benh_an: 'CAP', symptoms: 'unsupported B02' } },
    { record: { loai_benh_an: 'CAP', tien_su_gia_dinh: 'Co' } },
    { record: { loai_benh_an: 'CAP', tien_su_gia_dinh: 'Khong', tien_su_gia_dinh_ghi_ro: 'Must be null' } },
    { record: { loai_benh_an: 'CAP' }, personal_history: { tien_su_di_ung: true } },
    { record: { loai_benh_an: 'CAP' }, personal_history: { tien_su_di_ung: true, tien_su_di_ung_ghi_ro: '   ' } },
    { record: { loai_benh_an: 'CAP' }, personal_history: { tien_su_di_ung: false, tien_su_di_ung_ghi_ro: 'Not null' } },
  ]) {
    await assert.rejects(h.service.create({ patient_id: '11' }, badBody), (err) => err.status === 400);
  }
  assert.equal(h.calls.length, 0);
});

test('patient patch updates only sent personal_history pairs before acceptance and returns 409 once accepted', async () => {
  const h = createHarness({ existingHistory: true });
  const patched = await h.service.patch(
    { patient_id: '11' },
    '401',
    {
      personal_history: {
        tien_su_tuyen_giap: true,
        tien_su_tuyen_giap_ghi_ro: 'Basedow',
      },
    },
  );
  assert.deepEqual(patched, { record_id: '401' });
  const updateCall = h.calls.find((c) => c.sql.startsWith('UPDATE public.tiensubanthan'));
  assert.ok(updateCall);
  assert.deepEqual(updateCall.values, ['901', true, 'Basedow']);

  // Once a doctor accepts (visit exists), patient PATCH is rejected with 409
  h.setAccepted();
  await assert.rejects(
    h.service.patch({ patient_id: '11' }, '401', { record: { da_dieu_tri_truoc_kham: false } }),
    (err) => err.status === 409,
  );

  // Wrong owner returns 404
  const notOwned = createHarness({ owned: false });
  await assert.rejects(
    notOwned.service.patch({ patient_id: '99' }, '401', { record: { da_dieu_tri_truoc_kham: false } }),
    (err) => err.status === 404,
  );
});
