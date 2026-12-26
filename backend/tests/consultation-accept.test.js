const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createConsultationService } = require('../src/modules/clinical/consultation.service');
const {
  QUEUE_PREDICATE,
  createConsultationReadsRepository,
  createConsultationTxRepositories,
} = require('../src/modules/clinical/consultation.repository');
const { createConsultationUow } = require('../src/modules/clinical/consultation.uow');

test('queue list and count share the exact draft-without-visit predicate and return minimal projection only', async () => {
  const calls = [];
  const pool = {
    async query(sql, values = []) {
      calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), values });
      if (sql.includes('count(*)')) return { rows: [{ total: '1' }] };
      return {
        rows: [{
          record_id: '401',
          patient_id: '11',
          full_name: 'Synthetic Queue Patient',
          loai_benh_an: 'CAP',
          status: 'draft',
          so_dien_thoai: '0912345678',
          chan_doan_ban_dau_phong_kham: 'Should not leak',
        }],
      };
    },
  };
  const service = createConsultationService({
    reads: createConsultationReadsRepository(pool),
    uow: { run: async () => {} },
  });

  await assert.rejects(service.queue({ patient_id: '11' }, {}), (err) => err.status === 403);
  const page = await service.queue({ staff_id: '7' }, { page: '1', limit: '20' });
  assert.equal(page.total, 1);
  assert.deepEqual(page.items, [{
    record_id: '401',
    patient_id: '11',
    full_name: 'Synthetic Queue Patient',
    loai_benh_an: 'CAP',
    status: 'draft',
    phone_masked: '091***5678',
  }]);
  assert.doesNotMatch(JSON.stringify(page), /0912345678|Should not leak/);
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.ok(call.sql.includes(QUEUE_PREDICATE.replace(/\s+/g, ' ').trim()));
  }
});

test('two doctors competing to accept the same queued record serialize under parent lock: winner 201, loser 409', async () => {
  let tail = Promise.resolve();
  let visitCreated = false;
  const calls = [];
  const pool = {
    async connect() {
      let unlock;
      let locked = false;
      return {
        async query(sql, values = []) {
          const text = sql.replace(/\s+/g, ' ').trim();
          calls.push({ text, values });
          if (text.includes('FOR UPDATE OF h')) {
            const prev = tail;
            tail = new Promise((resolve) => { unlock = resolve; });
            await prev;
            locked = true;
            return {
              rows: [{ id: '401', patient_id: '11', kind: 'MAN', status: 'draft', thoi_diem_kham_lan_dau: null }],
            };
          }
          if (text.includes('SELECT 1 FROM public.phienkham v WHERE v.ma_ho_so = $1')) {
            return { rows: visitCreated ? [{ '?column?': 1 }] : [] };
          }
          if (text.startsWith('SELECT ma_chi_nhanh')) return { rows: [{ branch_id: '9' }] };
          if (text.startsWith('SELECT ma_phong_kham')) return { rows: [{ ma_phong_kham: '3' }] };
          if (text.startsWith('INSERT INTO public.phienkham')) {
            visitCreated = true;
            return { rows: [{ visit_id: '501' }] };
          }
          return { rows: [] };
        },
        release() {
          if (locked && unlock) unlock();
        },
      };
    },
  };

  const service = createConsultationService({
    reads: { listQueue: async () => ({ items: [], total: 0, page: 1, limit: 20 }) },
    uow: createConsultationUow(pool, { createRepositories: createConsultationTxRepositories }),
  });

  const [first, second] = await Promise.allSettled([
    service.accept({ staff_id: '7', role_name: 'bac_si' }, '401', { visit: { ngay_kham: '2026-11-28', ma_phong_kham: '3' } }),
    service.accept({ staff_id: '8', role_name: 'bac_si' }, '401', { visit: { ngay_kham: '2026-11-28', ma_phong_kham: '3' } }),
  ]);

  const fulfilled = [first, second].filter((r) => r.status === 'fulfilled');
  const rejected = [first, second].filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.deepEqual(fulfilled[0].value, {
    patient_id: '11',
    record_id: '401',
    visit_id: '501',
    status: 'in_progress',
  });
  assert.equal(rejected[0].reason.status, 409);
  assert.equal(calls.filter((c) => c.text.startsWith('INSERT INTO public.phienkham ')).length, 1);
  const transitions = calls.filter((c) => c.text.includes("SET trang_thai = 'in_progress'"));
  assert.equal(transitions.length, 1);
  assert.match(transitions[0].text, /thoi_diem_kham_lan_dau = COALESCE\(thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP\)/);
});

test('dual-identity doctor cannot accept their own queued consultation (403/3101)', async () => {
  let visitInserted = false;
  const service = createConsultationService({
    reads: { listQueue: async () => ({ items: [], total: 0, page: 1, limit: 20 }) },
    uow: {
      async run(work) {
        return work({
          records: {
            async lockUnassigned() {
              return { id: '402', patientId: '77', kind: 'MAN', status: 'draft', firstExamAt: null };
            },
            async hasAnyVisit() { return false; },
          },
          staff: { async assertOwnBranchRoom() {} },
          visits: { async createInitial() { visitInserted = true; return { visitId: '502' }; } },
        });
      },
    },
  });

  await assert.rejects(
    service.accept({ staff_id: '77', patient_id: '77', role_name: 'bac_si' }, '402', { visit: { ngay_kham: '2026-12-26' } }),
    (err) => err.status === 403 && err.code === '3101',
  );
  assert.equal(visitInserted, false);
});

test('Bug #20: consultation UoW maps PostgreSQL P0001 to 409/4009 (state) or 400/2003 (validation), never 500', async () => {
  function uowWithP0001(message) {
    const client = {
      async query(sql) {
        if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
        throw Object.assign(new Error(message), { code: 'P0001' });
      },
      release() {},
    };
    return createConsultationUow(
      { async connect() { return client; } },
      { createRepositories: (c) => ({ trigger: () => c.query('SELECT trigger_fn()') }) },
    );
  }

  for (const stateMsg of [
    'Hồ sơ đã hoàn thành',
    'Mẫu biểu ở trạng thái NHAP chưa phát hành',
    'Đơn đã hủy',
    'Form already completed',
  ]) {
    await assert.rejects(
      uowWithP0001(stateMsg).run((repos) => repos.trigger()),
      (err) => err.status === 409 && err.code === '4009',
    );
  }

  await assert.rejects(
    uowWithP0001('Giá trị không hợp lệ từ trigger').run((repos) => repos.trigger()),
    (err) => err.status === 400 && err.code === '2003',
  );
});
