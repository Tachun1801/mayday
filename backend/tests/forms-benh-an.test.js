const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createFormsRouter } = require('../src/modules/forms/forms.routes');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

function buildHarness({
  templateRow = {
    id: '12',
    code: 'BA_MEDAY_BS1',
    version: 1,
    type: 'BENH_AN',
    name: 'Mau benh an BS1',
    description: 'Kham me day',
    status: 'NHAP',
    visibility: 'RIENG_TU',
    created_by: '2',
  },
  templateTree = {
    ma_mau: 12,
    ma_code: 'BA_MEDAY_BS1',
    phien_ban: 1,
    loai_mau: 'BENH_AN',
    ten_mau: 'Mau benh an BS1',
    mo_ta: 'Kham me day',
    trang_thai: 'DANG_DUNG',
    phan: [{ ma_phan: 10, tieu_de: 'Trieu chung', cau_hoi: [] }],
  },
  copiedId = '25',
  fail42501On = null,
  failDuplicateCopy = false,
} = {}) {
  const calls = [];
  let activeActor = null;
  let inTx = false;

  const run = async (sql, values = []) => {
    calls.push({ sql, values, inTx, activeActor });

    if (sql === 'BEGIN') {
      inTx = true;
      return { rows: [] };
    }
    if (sql === 'COMMIT' || sql === 'ROLLBACK') {
      inTx = false;
      activeActor = null;
      return { rows: [] };
    }
    if (sql.includes("set_config('mayday.ma_nguoi'")) {
      assert.equal(inTx, true, 'set_config must execute inside an active transaction');
      activeActor = values[0];
      return { rows: [{ set_config: values[0] }] };
    }

    if (fail42501On && sql.includes(fail42501On)) {
      throw Object.assign(new Error('Cần bác sĩ là tác giả mẫu'), { code: '42501' });
    }

    if (sql.includes('fn_danh_sach_mau_benh_an')) {
      return {
        rows: activeActor === '2'
          ? [templateRow]
          : templateRow && templateRow.status === 'DANG_DUNG' && templateRow.visibility === 'CONG_KHAI'
            ? [templateRow]
            : [],
      };
    }

    if (sql.includes('INSERT INTO public.maubieu')) {
      return {
        rows: [{
          id: '12',
          code: values[0],
          version: values[1],
          type: values[2],
          name: values[3],
          description: values[4],
          status: 'NHAP',
          created_by: values[5],
          visibility: values[6],
        }],
      };
    }

    if (sql.includes('fn_sao_chep_mau_benh_an')) {
      if (failDuplicateCopy) {
        throw Object.assign(new Error('Bản sao phải có mã mới'), { code: 'P0001' });
      }
      return { rows: [{ id: copiedId }] };
    }

    if (sql.includes('fn_cau_truc_mau')) {
      if (!templateRow) return { rows: [] };
      if (!templateTree) {
        return {
          rows: [{
            template: null,
            type: templateRow.type,
            status: templateRow.status,
            visibility: templateRow.visibility,
            created_by: templateRow.created_by,
          }],
        };
      }
      const isCopy = String(values[0]) === String(copiedId);
      return {
        rows: [{
          template: isCopy
            ? { ...templateTree, ma_mau: Number(copiedId), ma_code: 'BA_BS2_COPY', trang_thai: 'NHAP' }
            : templateTree,
          type: templateRow.type,
          status: isCopy ? 'NHAP' : templateRow.status,
          visibility: isCopy ? 'RIENG_TU' : (templateRow?.visibility ?? 'RIENG_TU'),
          created_by: isCopy ? (activeActor || '2') : (templateRow?.created_by || '2'),
        }],
      };
    }

    if (sql.includes('FROM public.maubieu WHERE ma_mau = $1')) {
      return { rows: templateRow ? [templateRow] : [] };
    }

    if (sql.includes('UPDATE public.maubieu')) {
      const nextVis = sql.includes('pham_vi_chia_se') ? values[0] : templateRow?.visibility;
      return {
        rows: templateRow ? [{ ...templateRow, visibility: nextVis }] : [],
      };
    }

    if (sql.includes('fn_phat_hanh_mau')) {
      return { rows: [] };
    }

    return { rows: [] };
  };

  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => {
    const who = req.get('x-who') || 'doc1';
    if (who === 'doc2') req.auth = { staff_id: '9', person_id: '9', account_id: '90', role: 'bac_si' };
    else if (who === 'nurse') req.auth = { staff_id: '7', person_id: '7', account_id: '70', role: 'dieu_duong' };
    else req.auth = { staff_id: '2', person_id: '2', account_id: '20', role: 'bac_si' };
    next();
  };
  const authorize = () => (_req, _res, next) => next();

  const app = express();
  app.use(express.json());
  app.use('/api/v1/templates', createFormsRouter({ pool, authenticate, authorize }));
  app.use(errorHandler);
  return { app, calls };
}

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return (method, path, body, who) => fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(who ? { 'x-who': who } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (res) => ({ status: res.status, body: await res.json() }));
}

test('BENH_AN template creation sets transaction-local mayday.ma_nguoi, validates visibility, and maps 42501 to 403/1009', async (t) => {
  const h = buildHarness();
  const call = await serve(t, h.app);

  // visibility on PHAN_LOAI is rejected with 400 / 1004
  const badType = await call('POST', '/api/v1/templates', {
    code_template: 'PL_BAD',
    type: 'PHAN_LOAI',
    name: 'Phan loai',
    visibility: 'CONG_KHAI',
  });
  assert.deepEqual([badType.status, badType.body.code], [400, pc('2003')]);

  // Doctor creates BENH_AN template with CONG_KHAI visibility
  const created = await call('POST', '/api/v1/templates', {
    code_template: 'BA_MEDAY_BS1',
    type: 'BENH_AN',
    name: 'Mẫu mề đay BS1',
    visibility: 'CONG_KHAI',
  });
  assert.deepEqual([created.status, created.body.code], [201, '1000']);
  assert.equal(created.body.data.visibility, 'CONG_KHAI');
  assert.equal(created.body.data.type, 'BENH_AN');

  const setCfg = h.calls.find((c) => c.sql.includes("set_config('mayday.ma_nguoi'"));
  assert.ok(setCfg, 'Expected parameterized set_config call');
  assert.equal(setCfg.inTx, true);
  assert.deepEqual(setCfg.values, ['2']);

  // Non-doctor triggering DB 42501 maps cleanly to 403 / 1009 (internal 3103)
  const nurseHarness = buildHarness({ fail42501On: 'INSERT INTO public.maubieu' });
  const callNurse = await serve(t, nurseHarness.app);
  const forbidden = await callNurse('POST', '/api/v1/templates', {
    code_template: 'BA_NURSE',
    type: 'BENH_AN',
    name: 'Mẫu điều dưỡng',
  }, 'nurse');
  assert.deepEqual([forbidden.status, forbidden.body.code], [403, pc('3103')]);
});

test('BENH_AN listing uses fn_danh_sach_mau_benh_an and visibility can be toggled even after publish (DANG_DUNG)', async (t) => {
  const publishedPrivate = {
    id: '12',
    code: 'BA_MEDAY_BS1',
    version: 1,
    type: 'BENH_AN',
    name: 'Mau BS1',
    description: null,
    status: 'DANG_DUNG',
    visibility: 'RIENG_TU',
    created_by: '2',
  };
  const h = buildHarness({ templateRow: publishedPrivate });
  const call = await serve(t, h.app);

  // Author sees own RIENG_TU BENH_AN template; another doctor does not
  const listOwner = await call('GET', '/api/v1/templates?type=BENH_AN', undefined, 'doc1');
  assert.equal(listOwner.status, 200);
  assert.equal(listOwner.body.data.items.length, 1);

  const listOther = await call('GET', '/api/v1/templates?type=BENH_AN', undefined, 'doc2');
  assert.equal(listOther.status, 200);
  assert.equal(listOther.body.data.items.length, 0);

  // Author toggles visibility on DANG_DUNG template via PATCH /:id/visibility and PUT /:id
  const patched = await call('PATCH', '/api/v1/templates/12/visibility', { visibility: 'CONG_KHAI' }, 'doc1');
  assert.deepEqual([patched.status, patched.body.code, patched.body.data.visibility], [200, '1000', 'CONG_KHAI']);

  const putVis = await call('PUT', '/api/v1/templates/12', { pham_vi_chia_se: 'RIENG_TU' }, 'doc1');
  assert.deepEqual([putVis.status, putVis.body.code, putVis.body.data.visibility], [200, '1000', 'RIENG_TU']);

  // Editing name/description on DANG_DUNG is still blocked with 409 / 1010 (4105)
  const putName = await call('PUT', '/api/v1/templates/12', { name: 'Doi ten' }, 'doc1');
  assert.deepEqual([putName.status, putName.body.code], [409, pc('4105')]);

  // Author can read own RIENG_TU BENH_AN tree via GET /templates/12; another doctor is denied with 403 / 1009 (3103)
  const treeOwner = await call('GET', '/api/v1/templates/12', undefined, 'doc1');
  assert.equal(treeOwner.status, 200);
  const treeOtherPrivate = await call('GET', '/api/v1/templates/12', undefined, 'doc2');
  assert.deepEqual([treeOtherPrivate.status, treeOtherPrivate.body.code], [403, pc('3103')]);

  // 42501 on GET /templates or GET /templates/:id maps cleanly to 403 / 1009 (never 500)
  const read42501 = await serve(t, buildHarness({ fail42501On: 'fn_cau_truc_mau' }).app);
  const deniedTree = await read42501('GET', '/api/v1/templates/12', undefined, 'nurse');
  assert.deepEqual([deniedTree.status, deniedTree.body.code], [403, pc('3103')]);
  const list42501 = await serve(t, buildHarness({ fail42501On: 'fn_danh_sach_mau_benh_an' }).app);
  const deniedList = await list42501('GET', '/api/v1/templates?type=BENH_AN', undefined, 'nurse');
  assert.deepEqual([deniedList.status, deniedList.body.code], [403, pc('3103')]);

  // Live PG parity: when fn_cau_truc_mau returns NULL for an existing BENH_AN row (non-author on RIENG_TU), still returns 403/1009; absent row returns 404/9992
  const pgNullTree = await serve(t, buildHarness({ templateRow: publishedPrivate, templateTree: null }).app);
  const pgDenied = await pgNullTree('GET', '/api/v1/templates/12', undefined, 'doc2');
  assert.deepEqual([pgDenied.status, pgDenied.body.code], [403, pc('3103')]);
  const missingRow = await serve(t, buildHarness({ templateRow: null, templateTree: null }).app);
  const notFoundRes = await missingRow('GET', '/api/v1/templates/999', undefined, 'doc1');
  assert.deepEqual([notFoundRes.status, notFoundRes.body.code], [404, pc('4101')]);

  // Another doctor trying to toggle visibility is blocked with 403 / 1009
  const badActor = await call('PATCH', '/api/v1/templates/12/visibility', { visibility: 'CONG_KHAI' }, 'doc2');
  assert.deepEqual([badActor.status, badActor.body.code], [403, pc('3103')]);
});

test('POST /api/v1/templates/:id/copy clones a BENH_AN template via fn_sao_chep_mau_benh_an and maps duplicate code to 409', async (t) => {
  const h = buildHarness();
  const call = await serve(t, h.app);

  const copied = await call('POST', '/api/v1/templates/12/copy', { code: 'BA_BS2_COPY' }, 'doc2');
  assert.deepEqual([copied.status, copied.body.code], [201, '1000']);
  assert.equal(copied.body.data.ma_mau, 25);
  assert.equal(copied.body.data.ma_code, 'BA_BS2_COPY');
  assert.equal(copied.body.data.visibility, 'RIENG_TU');

  const copySql = h.calls.find((c) => c.sql.includes('fn_sao_chep_mau_benh_an'));
  assert.ok(copySql);
  assert.equal(copySql.inTx, true);
  assert.equal(copySql.activeActor, '9');
  assert.deepEqual(copySql.values, ['12', 'BA_BS2_COPY']);

  const dupHarness = buildHarness({ failDuplicateCopy: true });
  const callDup = await serve(t, dupHarness.app);
  const dupRes = await callDup('POST', '/api/v1/templates/12/copy', { new_code: 'BA_MEDAY_BS1' }, 'doc2');
  assert.deepEqual([dupRes.status, dupRes.body.code], [409, pc('4102')]);
});

test('S2-19 & S3-#18: BENH_AN draft mutators enforce owner check, updateQuestionInput validates partial patches, and POST /classify requires records.write', async (t) => {
  const { updateQuestionInput } = require('../src/modules/forms/forms.validation');
  const { readFileSync } = require('node:fs');
  const { resolve } = require('node:path');

  // 1) POST /classify route requires records.write
  const routesSrc = readFileSync(resolve(__dirname, '../src/modules/clinical/sheet-records.routes.js'), 'utf8');
  assert.match(routesSrc, /records\.post\('\/classify',\s*anyone,\s*authorize\('records\.write'\)/);

  // 2) updateQuestionInput checks partial patch min_value > existing.max_value & self-parent
  assert.throws(
    () => updateQuestionInput({ min_value: 20 }, 'SO', { id: '5', min_value: 0, max_value: 10 }),
    { status: 400, code: '2003' },
  );
  assert.throws(
    () => updateQuestionInput({ parent_question_id: '5' }, 'CHU', { id: '5' }),
    { status: 400, code: '2003' },
  );

  // 3) Another doctor trying to publish/delete BENH_AN draft is blocked 403/3103 at service layer
  const h = buildHarness();
  const call = await serve(t, h.app);
  const pubDenied = await call('POST', '/api/v1/templates/12/publish', {}, 'doc2');
  assert.deepEqual([pubDenied.status, pubDenied.body.code], [403, pc('3103')]);
  const delDenied = await call('DELETE', '/api/v1/templates/12', undefined, 'doc2');
  assert.deepEqual([delDenied.status, delDenied.body.code], [403, pc('3103')]);
});
