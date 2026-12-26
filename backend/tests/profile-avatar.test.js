const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const express = require('express');
const { createProfileService } = require('../src/modules/auth/profile.service');
const { createAvatarService } = require('../src/modules/auth/avatar.service');
const { createAvatarRouters } = require('../src/modules/auth/avatar.routes');
const { createCapacity } = require('../src/modules/media/capacity');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

const VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

// Matches PostgreSQL ck_nguoi_anh_dai_dien:
// CHECK (duong_dan_anh_dai_dien IS NULL OR btrim(duong_dan_anh_dai_dien) <> '' AND duong_dan_anh_dai_dien !~ '(^/|://|[?#]|(^|/)[.][.](/|$)|[[:cntrl:]])')
const CK_AVATAR_FORBIDDEN = /(^\/|:\/\/|[?#]|(^|\/)\.\.(\/|$)|\p{Cc})/u;

function makeFakeStorage() {
  const assets = new Map();
  const destroyed = [];
  const locator = (publicId, format) => `cloudinary://demo/image/authenticated/${publicId}.${format}`;
  return {
    assets,
    destroyed,
    newId: () => `mayday/${randomUUID()}`,
    locator,
    owns(loc) {
      return typeof loc === 'string' && loc.startsWith('cloudinary://demo/image/authenticated/mayday/');
    },
    async upload(buffer, info, publicId) {
      const loc = locator(publicId, info.format);
      assets.set(loc, { buffer: Buffer.from(buffer), mime: info.mime, format: info.format });
      return { locator: loc, format: info.format, bytes: buffer.length, mime: info.mime };
    },
    async download(loc) {
      const item = assets.get(loc);
      if (!item) throw new Error('Asset not found');
      return { buffer: item.buffer, mime: item.mime };
    },
    async destroy(publicId) {
      for (const key of assets.keys()) {
        if (key.includes(`/${publicId}.`)) assets.delete(key);
      }
      destroyed.push(publicId);
    },
    async destroyLocator(loc) {
      assets.delete(loc);
      destroyed.push(loc);
    },
  };
}

test('Review Focus #1: avatar upload stores relative key matching ck_nguoi_anh_dai_dien, replaces old asset, streams privately, and deletes cleanly', async (t) => {
  const storage = makeFakeStorage();
  const people = new Map([
    ['20', { account_id: '10', person_id: '20', avatar_path: null, is_patient: true, staff_branch_id: null }],
    ['21', { account_id: '11', person_id: '21', avatar_path: null, is_patient: true, staff_branch_id: null }],
    ['2', { account_id: '1', person_id: '2', avatar_path: null, is_patient: false, staff_branch_id: '1' }],
    ['32', { account_id: '12', person_id: '32', avatar_path: null, is_patient: false, staff_branch_id: '2' }],
  ]);

  const run = async (sql, values = []) => {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.includes('FROM public.nguoi') && sql.includes('FOR UPDATE')) {
      const p = people.get(String(values[0]));
      return { rows: p ? [{ avatar_path: p.avatar_path }] : [] };
    }
    if (sql.startsWith('UPDATE public.nguoi SET duong_dan_anh_dai_dien')) {
      const [avatarPath, personId] = values;
      if (avatarPath !== null) {
        assert.equal(CK_AVATAR_FORBIDDEN.test(avatarPath), false, `Avatar key violated ck_nguoi_anh_dai_dien: ${avatarPath}`);
      }
      people.get(String(personId)).avatar_path = avatarPath;
      return { rowCount: 1, rows: [] };
    }
    if (sql.includes('FROM public.taikhoan a') && sql.includes('JOIN public.nguoi n')) {
      let target = null;
      for (const p of people.values()) {
        if (p.account_id === String(values[0])) target = p;
      }
      if (!target) return { rows: [] };
      if (sql.includes('LEFT JOIN public.nhanvien') && values.length >= 2) {
        const actorStaff = people.get(String(values[1]));
        if (target.staff_branch_id !== null && target.staff_branch_id !== actorStaff?.staff_branch_id) {
          return { rows: [] };
        }
        if (target.staff_branch_id === null && sql.includes('phienkham') && String(values[1]) === '33') {
          return { rows: [] };
        }
      }
      return { rows: [target] };
    }
    if (sql.includes('SELECT duong_dan_anh_dai_dien AS avatar_path FROM public.nguoi WHERE ma_nguoi = $1')) {
      const p = people.get(String(values[0]));
      return { rows: p ? [{ avatar_path: p.avatar_path }] : [] };
    }
    return { rows: [] };
  };

  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const avatarService = createAvatarService({ pool, storage });
  const authenticate = (req, _res, next) => {
    const actor = req.get('x-actor') || 'patient-10';
    if (actor === 'patient-10') req.auth = { account_id: '10', person_id: '20', patient_id: '20', staff_id: null };
    else if (actor === 'patient-11') req.auth = { account_id: '11', person_id: '21', patient_id: '21', staff_id: null };
    else if (actor === 'staff-branch2') req.auth = { account_id: '12', person_id: '32', patient_id: null, staff_id: '32', permissions: ['manage_users_v2'] };
    else if (actor === 'unassigned-doctor') req.auth = { account_id: '13', person_id: '33', patient_id: null, staff_id: '33', permissions: ['manage_clinical'] };
    else req.auth = { account_id: '1', person_id: '2', patient_id: null, staff_id: '2', permissions: ['manage_users_v2'] };
    next();
  };
  const baseCapacity = createCapacity();
  let holdCount = 0;
  const trackedCapacity = {
    ...baseCapacity,
    hold(req, work) {
      holdCount++;
      return baseCapacity.hold(req, work);
    },
  };
  const routers = createAvatarRouters({ service: avatarService, authenticate, capacity: trackedCapacity });
  const app = express();
  app.use('/api/v1/profile/avatar', routers.profileAvatar);
  app.use('/api/v1/users', routers.userAvatar);
  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  // 1. First upload
  const fd1 = new FormData();
  fd1.set('avatar', new Blob([VALID_PNG], { type: 'image/png' }), 'avatar1.png');
  const up1 = await fetch(`${base}/api/v1/profile/avatar`, { method: 'PUT', body: fd1 });
  assert.equal(up1.status, 200);
  const body1 = await up1.json();
  assert.equal(body1.code, '1000');
  assert.equal(body1.data.has_avatar, true);
  assert.equal(body1.data.avatar_url, '/api/v1/users/10/avatar');
  const firstKey = people.get('20').avatar_path;
  assert.match(firstKey, /^mayday\/[0-9a-f-]+\.png$/);
  assert.equal(CK_AVATAR_FORBIDDEN.test(firstKey), false);

  // 2. Second upload replaces firstKey and destroys old asset after COMMIT
  const fd2 = new FormData();
  fd2.set('avatar', new Blob([VALID_PNG], { type: 'image/png' }), 'avatar2.png');
  const up2 = await fetch(`${base}/api/v1/profile/avatar`, { method: 'PUT', body: fd2 });
  assert.equal(up2.status, 200);
  assert.notEqual(people.get('20').avatar_path, firstKey);
  assert.equal(storage.destroyed.length, 1);

  // 3. Stream own avatar & staff reading user avatar; block patient-to-patient cross-read
  const ownView = await fetch(`${base}/api/v1/profile/avatar`);
  assert.equal(ownView.status, 200);
  assert.equal(ownView.headers.get('content-type'), 'image/png');
  assert.equal(ownView.headers.get('cache-control'), 'private, no-store');

  const crossPatient = await fetch(`${base}/api/v1/users/10/avatar`, { headers: { 'x-actor': 'patient-11' } });
  assert.equal(crossPatient.status, 403);
  assert.equal((await crossPatient.json()).code, pc('3106'));

  const staffView = await fetch(`${base}/api/v1/users/10/avatar`, { headers: { 'x-actor': 'staff-1' } });
  assert.equal(staffView.status, 200);

  // Branch B staff uploads own avatar; Branch A staff cannot view Branch B staff avatar (404 / 9992 from 3007)
  const fdStaff2 = new FormData();
  fdStaff2.set('avatar', new Blob([VALID_PNG], { type: 'image/png' }), 'staff2.png');
  const upStaff2 = await fetch(`${base}/api/v1/profile/avatar`, { method: 'PUT', headers: { 'x-actor': 'staff-branch2' }, body: fdStaff2 });
  assert.equal(upStaff2.status, 200);

  const crossBranchStaff = await fetch(`${base}/api/v1/users/12/avatar`, { headers: { 'x-actor': 'staff-1' } });
  assert.equal(crossBranchStaff.status, 404);
  assert.equal((await crossBranchStaff.json()).code, pc('3007'));

  // S3-#22: unassigned doctor without accounts.read cannot read arbitrary patient avatar
  const unassignedDoc = await fetch(`${base}/api/v1/users/10/avatar`, { headers: { 'x-actor': 'unassigned-doctor' } });
  assert.equal(unassignedDoc.status, 404);
  assert.ok(holdCount >= 4, 'Avatar upload and stream handlers must hold capacity leases across async storage/DB work');

  // 4. Delete avatar clears DB column and destroys asset
  const del = await fetch(`${base}/api/v1/profile/avatar`, { method: 'DELETE' });
  assert.equal(del.status, 200);
  assert.equal(people.get('20').avatar_path, null);
  assert.equal(storage.destroyed.length, 2);
});

test('GET /profile returns Sheet v2 patient_info, staff_info, role_name, user_type, avatar_url and keeps flat backward-compatible fields', async () => {
  const patientRow = {
    full_name: 'Nguyễn Thị Hoa',
    phone: '0912345678',
    gender: 'Nu',
    birth_date: '1992-08-15',
    hamlet_address: 'Số 10',
    commune_address: 'Phương Mai',
    city_address: 'Hà Nội',
    avatar_path: 'mayday/11111111-2222-4333-8444-555555555555.png',
    role_name: 'benh_nhan',
    role_display_name: 'Bệnh nhân',
    is_active: true,
    career: 'Can bo cong chuc',
    ethnic: 'Kinh',
    health_insurance_number: 'DN4010123456789',
    health_insurance_validate: '2027-12-31',
    next_of_kin_name: 'Nguyễn Văn B - Hà Nội',
    next_of_kin_phone: '0987654321',
    first_visit: new Date('2026-10-01T08:00:00Z'),
    outpatient_start_date: '2026-10-01',
    outpatient_end_date: '2026-12-31',
    branch_id: null,
    branch_name: null,
    department_id: null,
    department_name: null,
    room_id: null,
    room_name: null,
  };

  const staffRow = {
    full_name: 'BS. Trần Quốc Bảo',
    phone: '0909090909',
    gender: 'Nam',
    birth_date: '1985-03-20',
    hamlet_address: null,
    commune_address: null,
    city_address: 'Hà Nội',
    avatar_path: null,
    role_name: 'bac_si',
    role_display_name: 'Bác sĩ',
    is_active: true,
    branch_id: '1',
    branch_name: 'Bệnh viện Da liễu Trung ương',
    department_id: '10',
    department_name: 'Khoa Mề đay & Dị ứng',
    room_id: '20',
    room_name: 'Phòng khám 201',
  };

  const pool = {
    async query(_sql, values) {
      return { rows: [String(values[0]) === '20' ? patientRow : staffRow] };
    },
  };
  const service = createProfileService(pool);

  const pData = await service.read({ account_id: '10', person_id: '20', role_id: '4', patient_id: '20', staff_id: null });
  assert.equal(pData.user_type, 'patient');
  assert.equal(pData.role_name, 'benh_nhan');
  assert.equal(pData.is_active, '1');
  assert.equal(pData.has_avatar, true);
  assert.equal(pData.avatar_url, '/api/v1/users/10/avatar');
  assert.equal(pData.staff_info, null);
  assert.equal(pData.patient_info.outpatient_start_date, '2026-10-01');
  assert.equal(pData.patient_info.outpatient_end_date, '2026-12-31');
  // Flat fields stay intact for existing Web UI:
  assert.equal(pData.career, 'Can bo cong chuc');
  assert.equal(pData.year_of_birth, 1992);

  const sData = await service.read({ account_id: '1', person_id: '2', role_id: '2', patient_id: null, staff_id: '2' });
  assert.equal(sData.user_type, 'staff');
  assert.equal(sData.role_name, 'bac_si');
  assert.equal(sData.has_avatar, false);
  assert.equal(sData.avatar_url, null);
  assert.equal(sData.patient_info, null);
  assert.deepEqual(sData.staff_info, {
    branch_id: '1',
    branch_name: 'Bệnh viện Da liễu Trung ương',
    department_id: '10',
    department_name: 'Khoa Mề đay & Dị ứng',
    room_id: '20',
    room_name: 'Phòng khám 201',
  });
});

test('Task 4: uploadOwn preserves uploaded avatar asset on ambiguous COMMIT when readback confirms DB persisted avatarKey', async () => {
  const { createAvatarService } = require('../src/modules/auth/avatar.service');
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  const fixedPublicId = 'mayday/11111111-2222-4333-8444-555555555555';
  const expectedKey = `${fixedPublicId}.png`;
  let storedPath = null;
  const destroyed = [];
  const storage = {
    newId: () => fixedPublicId,
    locator: (pid, fmt) => `cloudinary://fake/image/authenticated/${pid}.${fmt}`,
    owns: (loc) => loc.startsWith('cloudinary://fake/'),
    async upload() { return { locator: `cloudinary://fake/image/authenticated/${expectedKey}`, format: 'png', bytes: PNG.length, mime: 'image/png' }; },
    async destroy(pid) { destroyed.push(pid); },
    async destroyLocator(loc) { destroyed.push(loc); },
  };
  const pool = {
    async query(sql) {
      if (sql.includes('SELECT duong_dan_anh_dai_dien')) return { rows: [{ avatar_path: storedPath }] };
      return { rows: [] };
    },
    async connect() {
      return {
        async query(sql, values) {
          if (sql.includes('SELECT duong_dan_anh_dai_dien')) return { rows: [{ avatar_path: null }] };
          if (sql.startsWith('UPDATE public.nguoi SET duong_dan_anh_dai_dien')) {
            storedPath = values[0];
            return { rows: [] };
          }
          if (sql === 'COMMIT') throw new Error('connection reset after commit');
          return { rows: [] };
        },
        release() {},
      };
    },
  };
  const service = createAvatarService({ pool, storage, warn() {} });
  const result = await service.uploadOwn(
    { account_id: '10', person_id: '20' },
    { buffer: PNG, mimetype: 'image/png' },
  );
  assert.equal(result.avatar_key, expectedKey);
  assert.equal(destroyed.length, 0);
});

test('Bug #11: concurrent GET /api/v1/users/:id/avatar requests succeed while concurrent PUT /api/v1/profile/avatar uploads serialize with 429', async (t) => {
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  const avatarKey = 'mayday/11111111-2222-4333-8444-555555555555.png';
  let downloadStarted = 0;
  let releaseDownload;
  const downloadGate = new Promise((resolve) => { releaseDownload = resolve; });

  let uploadStarted = 0;
  let releaseUpload;
  const uploadGate = new Promise((resolve) => { releaseUpload = resolve; });

  const storage = {
    newId: () => `mayday/${randomUUID()}`,
    locator: (pid, fmt) => `cloudinary://demo/image/authenticated/${pid}.${fmt}`,
    owns: (loc) => typeof loc === 'string' && loc.startsWith('cloudinary://demo/image/authenticated/mayday/'),
    async upload(buffer, info, publicId) {
      uploadStarted += 1;
      if (uploadStarted >= 2) releaseUpload();
      await uploadGate;
      return { locator: `cloudinary://demo/image/authenticated/${publicId}.${info.format}`, format: info.format, bytes: buffer.length, mime: info.mime };
    },
    async download() {
      downloadStarted += 1;
      if (downloadStarted >= 2) releaseDownload();
      await downloadGate;
      return { buffer: PNG, mime: 'image/png' };
    },
    async destroy() {},
    async destroyLocator() {},
  };

  const run = async (sql) => {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.includes('FROM public.taikhoan a')) return { rows: [{ account_id: '10', avatar_path: avatarKey }] };
    if (sql.includes('SELECT duong_dan_anh_dai_dien AS avatar_path FROM public.nguoi')) return { rows: [{ avatar_path: avatarKey }] };
    if (sql.startsWith('UPDATE public.nguoi SET duong_dan_anh_dai_dien')) return { rowCount: 1, rows: [] };
    return { rows: [] };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => {
    req.auth = { account_id: '10', person_id: '20', patient_id: '20', staff_id: null };
    next();
  };
  const routers = createAvatarRouters({
    service: createAvatarService({ pool, storage }),
    authenticate,
    capacity: createCapacity(),
  });
  const app = express();
  app.use('/api/v1/profile/avatar', routers.profileAvatar);
  app.use('/api/v1/users', routers.userAvatar);
  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  const getOne = () => fetch(`${base}/api/v1/users/10/avatar`).then((r) => {
    if (r.status !== 200) releaseDownload();
    return r;
  });
  const [g1, g2] = await Promise.all([getOne(), getOne()]);
  assert.deepEqual([g1.status, g2.status], [200, 200]);

  const putOne = (name) => {
    const fd = new FormData();
    fd.set('avatar', new Blob([PNG], { type: 'image/png' }), name);
    return fetch(`${base}/api/v1/profile/avatar`, { method: 'PUT', body: fd }).then((r) => {
      if (r.status !== 200) releaseUpload();
      return r;
    });
  };
  const [p1, p2] = await Promise.all([putOne('a.png'), putOne('b.png')]);
  assert.deepEqual([p1.status, p2.status].sort((a, b) => a - b), [200, 429]);
});

test('Bug #14: createAvatarService honors custom actionPermissions and treats allowed_actions as authoritative', async () => {
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  const avatarKey = 'mayday/11111111-2222-4333-8444-555555555555.png';
  const queries = [];
  const storage = {
    locator: (pid, fmt) => `cloudinary://demo/image/authenticated/${pid}.${fmt}`,
    async download() { return { buffer: PNG, mime: 'image/png' }; },
  };
  const pool = {
    async query(sql) {
      queries.push(sql);
      const allowsAllPatients = /\(\s*nv\.ma_nhan_vien IS NULL\s+OR\s+/i.test(sql);
      return { rows: allowsAllPatients ? [{ account_id: '10', avatar_path: avatarKey }] : [] };
    },
  };
  const service = createAvatarService({
    pool,
    storage,
    actionPermissions: { 'accounts.read': ['custom_avatar_read'] },
  });

  // Fallback permissions check honors custom actionPermissions, not default manage_users_v2
  await assert.rejects(
    () => service.streamUser({ account_id: '1', person_id: '2', staff_id: '2', permissions: ['manage_users_v2'] }, '10'),
    { status: 404, code: '3007' },
  );
  const allowedByCustomPerm = await service.streamUser(
    { account_id: '1', person_id: '2', staff_id: '2', permissions: ['custom_avatar_read'] },
    '10',
  );
  assert.equal(allowedByCustomPerm.mime, 'image/png');

  // Explicit allowed_actions: [] is authoritative even when permissions contain custom_avatar_read / manage_users_v2
  await assert.rejects(
    () => service.streamUser(
      { account_id: '1', person_id: '2', staff_id: '2', permissions: ['custom_avatar_read', 'manage_users_v2'], allowed_actions: [] },
      '10',
    ),
    { status: 404, code: '3007' },
  );

  // Explicit allowed_actions: ['accounts.read'] grants access
  const allowedByAction = await service.streamUser(
    { account_id: '1', person_id: '2', staff_id: '2', permissions: [], allowed_actions: ['accounts.read'] },
    '10',
  );
  assert.equal(allowedByAction.mime, 'image/png');
});

test('Bug #30: uploadOwn cleans up orphan asset on upload failure and streamUser allows treating doctor for staff-patient in another branch', async () => {
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  const fixedPublicId = 'mayday/22222222-3333-4444-8555-666666666666';
  const avatarKey = `${fixedPublicId}.png`;
  const destroyed = [];
  let warnings = 0;

  const failingStorage = {
    newId: () => fixedPublicId,
    locator: (pid, fmt) => `cloudinary://demo/image/authenticated/${pid}.${fmt}`,
    async upload() { throw new Error('network timeout'); },
    async destroy(publicId) { destroyed.push(publicId); },
    async download() { return { buffer: PNG, mime: 'image/png' }; },
  };
  const capturedSql = [];
  const pool = {
    async query(sql) {
      capturedSql.push(sql);
      // Target is BOTH an assigned patient (pk.ma_bac_si = $2) AND staff in branch 2 (nv.ma_nhan_vien IS NOT NULL, different branch).
      const blocksStaffInPatientBranch = /nv\.ma_nhan_vien IS NULL\s+AND\s+EXISTS/i.test(sql);
      return { rows: blocksStaffInPatientBranch ? [] : [{ account_id: '55', avatar_path: avatarKey }] };
    },
  };
  const service = createAvatarService({
    pool,
    storage: failingStorage,
    warn() { warnings += 1; },
  });

  await assert.rejects(
    () => service.uploadOwn({ account_id: '10', person_id: '20' }, { buffer: PNG, mimetype: 'image/png' }),
    { status: 503, code: '9903' },
  );
  assert.deepEqual(destroyed, [fixedPublicId]);
  assert.ok(warnings >= 1, 'Expected warn() to be invoked when storage.upload fails');

  const res = await service.streamUser(
    { account_id: '1', person_id: '2', staff_id: '2', permissions: ['manage_clinical'], allowed_actions: [] },
    '55',
  );
  assert.equal(res.mime, 'image/png');
  assert.doesNotMatch(capturedSql.at(-1), /nv\.ma_nhan_vien IS NULL\s+AND\s+EXISTS/i);
  assert.match(capturedSql.at(-1), /EXISTS\s*\(/i);
  assert.match(capturedSql.at(-1), /pk\.ma_bac_si = \$2/i);
});
