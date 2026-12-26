const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createFacilityAdminRouters } = require('../src/modules/administration/facility-admin.routes');
const { createSheetAdminRouters } = require('../src/modules/administration/sheet-admin.routes');
const { createClinicalRouter } = require('../src/modules/clinical/clinical.routes');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return (method, path, body, headers = {}) => fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (response) => ({ status: response.status, body: await response.json() }));
}

test('rooms admin API derives branch from department_id, filters by department_id, updates department_id and still refuses description', async (t) => {
  const calls = [];
  const departments = new Map([['10', { branch_id: '2', name: 'Khoa Da liễu' }], ['11', { branch_id: '2', name: 'Khoa Miễn dịch' }]]);
  let roomRow = { id: '5', name: 'Phòng Khám Mề Đay 1', branch_id: '2', department_id: '10', department_name: 'Khoa Da liễu' };

  const run = async (sql, values = []) => {
    calls.push({ sql, values });
    if (sql.includes('SELECT ma_chi_nhanh::text AS branch_id FROM public.khoaphong WHERE ma_khoa_phong = $1')) {
      const dept = departments.get(String(values[0]));
      return { rows: dept ? [{ branch_id: dept.branch_id }] : [] };
    }
    if (sql.startsWith('INSERT INTO public.phongkham')) {
      return { rows: [{ id: '5' }] };
    }
    if (sql.startsWith('UPDATE public.phongkham')) {
      const nextDeptId = values[0] === null ? null : String(values[0]);
      roomRow = {
        ...roomRow,
        department_id: nextDeptId,
        department_name: nextDeptId ? departments.get(nextDeptId)?.name ?? null : null,
      };
      return { rowCount: 1, rows: [] };
    }
    if (sql.includes('FROM public.phongkham')) {
      return { rows: [roomRow] };
    }
    return { rows: [] };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => { req.auth = { account_id: '1', staff_id: '2', permissions: ['manage_users_v2'] }; next(); };
  const authorize = () => (_req, _res, next) => next();

  const routers = createFacilityAdminRouters({ pool, authenticate, authorize });
  const app = express();
  app.use(express.json());
  app.use('/rooms', routers.rooms);
  app.use(errorHandler);
  const call = await serve(t, app);

  // Sheet POST /rooms sends { name, department_id } without branch_id.
  const created = await call('POST', '/rooms', { name: ' Phòng Khám Mề Đay 1 ', department_id: 10 });
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.data, {
    id: '5',
    name: 'Phòng Khám Mề Đay 1',
    branch_id: '2',
    department_id: '10',
    department_name: 'Khoa Da liễu',
  });
  const insertCall = calls.find(({ sql }) => sql.startsWith('INSERT INTO public.phongkham'));
  assert.ok(insertCall);
  assert.match(insertCall.sql, /ma_khoa_phong/);
  assert.match(insertCall.sql, /ma_chi_nhanh/);

  // description still has no column in phongkham -> 400 / 1004.
  const withDesc = await call('POST', '/rooms', { name: 'P2', department_id: 10, description: 'Không có cột' });
  assert.deepEqual([withDesc.status, withDesc.body.code], [400, pc('2003')]);

  // Unknown department_id -> 400 / 1004.
  const badDept = await call('POST', '/rooms', { name: 'P2', department_id: 999 });
  assert.deepEqual([badDept.status, badDept.body.code], [400, pc('2003')]);

  // GET /rooms?department_id=10 filters by ma_khoa_phong.
  const listed = await call('GET', '/rooms?department_id=10');
  assert.equal(listed.status, 200);
  const listSql = calls.filter(({ sql }) => sql.includes('FROM public.phongkham')).at(-1);
  assert.match(listSql.sql, /ma_khoa_phong = \$1/);
  assert.deepEqual(listSql.values, ['10']);

  // PUT /rooms/:id updates department_id and supports null detachment.
  const moved = await call('PUT', '/rooms/5', { department_id: 11 });
  assert.equal(moved.status, 200);
  assert.equal(moved.body.data.department_id, '11');

  const detached = await call('PUT', '/rooms/5', { department_id: null });
  assert.equal(detached.status, 200);
  assert.equal(detached.body.data.department_id, null);
});

test('create-staff and PUT /admin/users/:id/assign persist department/room, reject patient targets, and clear stale room on department change', async (t) => {
  const calls = [];
  const staffState = new Map([
    ['4', { account_id: '4', person_id: '5', role_id: '2', branch_id: '9', department_id: '10', room_id: '20', is_patient: false }],
    ['7', { account_id: '7', person_id: '8', role_id: '4', branch_id: null, department_id: null, room_id: null, is_patient: true }],
  ]);
  const departments = new Map([
    ['10', { id: '10', branch_id: '9', name: 'Khoa Da liễu' }],
    ['11', { id: '11', branch_id: '9', name: 'Khoa Dị ứng' }],
  ]);
  const rooms = new Map([
    ['20', { id: '20', branch_id: '9', department_id: '10', name: 'Phòng 101' }],
    ['21', { id: '21', branch_id: '9', department_id: null, name: 'Phòng Chưa Gắn Khoa' }],
  ]);

  const query = async (sql, values = []) => {
    calls.push({ sql, values });
    if (sql.includes('FOR SHARE OF a, nv')) {
      return { rows: [{ account_id: '1', person_id: '2', role_id: '1', branch_id: '9' }] };
    }
    if (sql.startsWith('SELECT ma_vai_tro')) {
      return { rows: [{ id: String(values[0]) }] };
    }
    if (sql.startsWith('SELECT q.ma_quyen_han')) {
      return { rows: [{ id: '1', name: 'manage_users_v2' }, { id: '2', name: 'manage_clinical' }] };
    }
    if (sql.includes('FROM public.khoaphong WHERE ma_khoa_phong = $1 AND ma_chi_nhanh = $2')) {
      const dept = departments.get(String(values[0]));
      return { rows: dept && dept.branch_id === String(values[1]) ? [dept] : [] };
    }
    if (sql.includes('FROM public.phongkham WHERE ma_phong_kham = $1 AND ma_chi_nhanh = $2')) {
      const room = rooms.get(String(values[0]));
      return { rows: room && room.branch_id === String(values[1]) ? [room] : [] };
    }
    if (sql.startsWith('INSERT INTO public.nguoi')) {
      return { rows: [{ id: '50' }] };
    }
    if (sql.startsWith('INSERT INTO public.nhanvien')) {
      staffState.set('51', {
        account_id: '51',
        person_id: '50',
        role_id: '2',
        branch_id: String(values[1]),
        department_id: values[2] == null ? null : String(values[2]),
        room_id: values[3] == null ? null : String(values[3]),
        is_patient: false,
      });
      return { rows: [] };
    }
    if (sql.startsWith('INSERT INTO public.taikhoan')) {
      return { rows: [{ account_id: '51' }] };
    }
    if (sql.includes('FOR UPDATE OF a')) {
      const found = staffState.get(String(values[0]));
      return { rows: found ? [found] : [] };
    }
    if (sql.startsWith('UPDATE public.nhanvien')) {
      const [deptId, roomId, personId, branchId] = values;
      assert.doesNotMatch(sql, /SET[^W]*ma_chi_nhanh/i);
      const updated = [];
      for (const entry of staffState.values()) {
        if (entry.person_id === String(personId) && entry.branch_id === String(branchId)) {
          entry.department_id = deptId == null ? null : String(deptId);
          entry.room_id = roomId == null ? null : String(roomId);
          updated.push({ ma_nhan_vien: entry.person_id });
        }
      }
      return { rowCount: updated.length, rows: updated };
    }
    if (sql.includes('AND a.ma_tai_khoan = $2')) {
      const entry = staffState.get(String(values[1]));
      if (!entry) return { rows: [] };
      return {
        rows: [{
          user_id: entry.account_id,
          username: 'bs_new',
          full_name: 'BS. Nguyễn Minh',
          phone: '0912345678',
          role_id: entry.role_id,
          is_active: true,
          gender: 'Nam',
          birth_date: '1988-05-10',
          branch_id: entry.branch_id,
          department_id: entry.department_id,
          department_name: entry.department_id ? departments.get(entry.department_id)?.name ?? null : null,
          room_id: entry.room_id,
          room_name: entry.room_id ? rooms.get(entry.room_id)?.name ?? null : null,
          person_id: entry.person_id,
          is_patient: entry.is_patient,
        }],
      };
    }
    return { rows: [] };
  };

  const client = { query, release() {} };
  const pool = { query, async connect() { return client; } };
  const authenticate = (req, _res, next) => {
    req.auth = { account_id: '1', staff_id: '2', role_id: '1', branch_id: '9', permissions: ['manage_users_v2', 'manage_clinical'] };
    next();
  };
  const authorize = () => (_req, _res, next) => next();
  const routers = createSheetAdminRouters({ pool, authenticate, authorize });
  const app = express();
  app.use(express.json());
  app.use('/auth/admin/create-staff', routers.createStaff);
  app.use('/admin/users', routers.users);
  app.use(errorHandler);
  const call = await serve(t, app);

  // 1. Create staff with department_id + room_id
  const created = await call('POST', '/auth/admin/create-staff', {
    full_name: 'BS. Nguyễn Minh',
    phone: '0912345678',
    password: 'synthetic-password',
    role_id: 2,
    branch_id: 9,
    department_id: 10,
    room_id: 20,
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.department_id, '10');
  assert.equal(created.body.data.room_id, '20');

  // 2. Room without department violates ck_nv_phong_can_khoa -> 400 / 1004
  const orphanRoom = await call('POST', '/auth/admin/create-staff', {
    full_name: 'BS. Lỗi Phòng',
    phone: '0987654321',
    password: 'synthetic-password',
    role_id: 2,
    branch_id: 9,
    room_id: 21,
  });
  assert.deepEqual([orphanRoom.status, orphanRoom.body.code], [400, pc('2003')]);

  // 3. Review Focus #3a: Assigning a patient user_id is rejected with 400 / 1004
  const patientAssign = await call('PUT', '/admin/users/7/assign', { branch_id: 9, department_id: 10 });
  assert.deepEqual([patientAssign.status, patientAssign.body.code], [400, pc('2003')]);

  // 4. Review Focus #3b: Changing department_id without room_id resets stale ma_phong_kham to null
  const reassigned = await call('PUT', '/admin/users/4/assign', { branch_id: 9, department_id: 11 });
  assert.equal(reassigned.status, 200);
  assert.deepEqual(reassigned.body.data, {
    user_id: '4',
    branch_id: '9',
    department_id: '11',
    room_id: null,
  });
  assert.equal(staffState.get('4').room_id, null);
});

test('/facilities/rooms supports ma_khoa_phong on create/patch and department_id query filter', async (t) => {
  const calls = [];
  const run = async (sql, values = []) => {
    calls.push({ sql, values });
    if (sql.includes('SELECT ma_chi_nhanh::text AS id FROM public.nhanvien')) return { rows: [{ id: '9' }] };
    if (sql.includes('FROM public.khoaphong WHERE ma_khoa_phong = $1 AND ma_chi_nhanh = $2')) {
      return values[0] === '10' && values[1] === '9' ? { rows: [{ '?column?': 1 }] } : { rows: [] };
    }
    if (sql.startsWith('SELECT count(*)')) return { rows: [{ total: '1' }] };
    if (sql.includes('FROM public.phongkham f')) return { rows: [{ ma_phong_kham: '20', ten_phong_kham: 'Phòng 101', ma_chi_nhanh: '9', ma_khoa_phong: '10', ten_khoa_phong: 'Khoa Da liễu' }] };
    if (sql.startsWith('INSERT INTO public.phongkham') || sql.startsWith('UPDATE public.phongkham')) return { rows: [{ id: '20' }] };
    return { rows: [] };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => { req.auth = { account_id: '1', staff_id: '2', permissions: ['manage_clinical'] }; next(); };
  const authorize = () => (_req, _res, next) => next();

  const app = express();
  app.use(express.json());
  app.use('/api/v1', createClinicalRouter({ pool, authenticate, authorize }));
  app.use(errorHandler);
  const call = await serve(t, app);

  const created = await call('POST', '/api/v1/facilities/rooms', { ten_phong_kham: 'Phòng 101', ma_khoa_phong: '10' });
  assert.equal(created.status, 201);

  // S3-#7: reject room creation/update when ma_khoa_phong does not belong to staff's branch
  const crossBranch = await call('POST', '/api/v1/facilities/rooms', { ten_phong_kham: 'Phòng X', ma_khoa_phong: '99' });
  assert.equal(crossBranch.status, 400);
  const crossPatch = await call('PATCH', '/api/v1/facilities/rooms/20', { ma_khoa_phong: '99' });
  assert.equal(crossPatch.status, 400);

  const listed = await call('GET', '/api/v1/facilities/rooms?department_id=10');
  assert.equal(listed.status, 200);
  assert.equal(listed.body.data.items[0].ma_khoa_phong, '10');
  assert.ok(calls.some(({ sql }) => sql.includes('LEFT JOIN public.khoaphong kp ON kp.ma_khoa_phong = f.ma_khoa_phong')));
  assert.ok(calls.some(({ sql }) => sql.includes('AS department_name') && sql.includes('AS department_id')));
  assert.ok(calls.some(({ sql }) => sql.includes('f.ma_khoa_phong =')));
});
