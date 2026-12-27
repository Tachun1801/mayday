const test = require('node:test');
const assert = require('node:assert/strict');
const { createE2eRuntime, DEFAULT_PASSWORD } = require('./helpers/e2e-runtime');

test.describe('E2E 02 — Administration, Same-Branch Isolation, RBAC, Topology & Catalogs', () => {
  let rt;

  test.before(async () => {
    rt = await createE2eRuntime();
  });

  test.after(async () => {
    await rt.close();
  });

  test('Same-branch Admin Isolation (Branch 1 vs Branch 2): read, create, assign, update, delete, sessions', async () => {
    const admin1 = await rt.loginAs('admin1');
    const admin2 = await rt.loginAs('admin2');
    const pat1 = await rt.loginAs('patient1');

    // Patient blocked from admin endpoints -> 403/1009
    const patAdmin = await rt.request('GET', '/api/v1/admin/accounts', { token: pat1.token });
    assert.equal(patAdmin.status, 403);
    assert.equal(patAdmin.json.code, '1009');

    // Admin 1 lists ONLY Branch 1 staff in /admin/accounts (never sees admin2 from Branch 2)
    const acc1 = await rt.request('GET', '/api/v1/admin/accounts?page=1&limit=50', { token: admin1.token });
    assert.equal(acc1.status, 200);
    assert.ok(acc1.json.data.items.every((a) => a.branch_id === '1'));
    assert.equal(acc1.json.data.items.some((a) => a.username === 'admin2'), false);

    // Admin 2 cannot read Admin 1 or Doctor 1 detail via /admin/users/:id -> 404/9992
    const crossDetail = await rt.request('GET', '/api/v1/admin/users/3', { token: admin2.token });
    assert.equal(crossDetail.status, 404);
    assert.equal(crossDetail.json.code, '9992');

    // Admin 1 cannot spoof branch_id=2 on create-staff -> 403/1009
    const spoofBranch = await rt.request('POST', '/api/v1/admin/staff', {
      token: admin1.token,
      body: { full_name: 'Spoof Staff', phone: '0908881111', password: DEFAULT_PASSWORD, role_id: '2', branch_id: '2' },
    });
    assert.equal(spoofBranch.status, 403);
    assert.equal(spoofBranch.json.code, '1009');

    // Create Branch 1 staff with department_id + room_id via Slide 2 alias
    const created = await rt.request('POST', '/api/v1/auth/admin/create-staff', {
      token: admin1.token,
      body: {
        full_name: 'BS Mới Chi Nhánh 1',
        phone: '0908881112',
        password: DEFAULT_PASSWORD,
        role_id: '2',
        department_id: '10',
        room_id: '100',
      },
    });
    assert.equal(created.status, 201);
    const newStaffId = created.json.data.user_id;

    // Admin 1 assigns new staff to Dept 11 / Room 101; cross-branch transfer rejected 403
    const crossAssign = await rt.request('PUT', `/api/v1/admin/users/${newStaffId}/assign`, {
      token: admin1.token,
      body: { branch_id: '2', department_id: '20', room_id: '200' },
    });
    assert.equal(crossAssign.status, 403);

    const mismatchRoomDept = await rt.request('PUT', `/api/v1/admin/users/${newStaffId}/assign`, {
      token: admin1.token,
      body: { department_id: '10', room_id: '101' }, // Room 101 is in Dept 11!
    });
    assert.equal(mismatchRoomDept.status, 400);

    const okAssign = await rt.request('PUT', `/api/v1/admin/users/${newStaffId}/assign`, {
      token: admin1.token,
      body: { department_id: '11', room_id: '101' },
    });
    assert.equal(okAssign.status, 200);
    assert.equal(okAssign.json.data.department_id, '11');
    assert.equal(okAssign.json.data.room_id, '101');

    // Admin 2 cannot assign or delete Branch 1 staff -> 404/9992
    const crossAssign2 = await rt.request('PUT', `/api/v1/admin/users/${newStaffId}/assign`, {
      token: admin2.token,
      body: { department_id: '20', room_id: '200' },
    });
    assert.equal(crossAssign2.status, 404);

    // Self-lockout & self-delete prevented -> 403/1009
    const selfDeactivate = await rt.request('PATCH', '/api/v1/admin/accounts/1', {
      token: admin1.token,
      body: { is_active: false },
    });
    assert.equal(selfDeactivate.status, 403);

    const selfDel = await rt.request('DELETE', '/api/v1/admin/users/1', { token: admin1.token });
    assert.equal(selfDel.status, 403);

    // Deleting staff with visits fails FK RESTRICT -> 409/1004
    const delDoctorWithVisits = await rt.request('DELETE', '/api/v1/admin/users/3', { token: admin1.token });
    assert.equal(delDoctorWithVisits.status, 409);

    // Deleting unused newly created staff succeeds -> 200
    const delUnused = await rt.request('DELETE', `/api/v1/admin/users/${newStaffId}`, { token: admin1.token });
    assert.equal(delUnused.status, 200);

    // Admin session inspection & revocation (same-branch only)
    const doc1 = await rt.loginAs('doctor1');
    const sessList = await rt.request('GET', '/api/v1/admin/users/3/sessions', { token: admin1.token });
    assert.equal(sessList.status, 200);
    const sessions = Array.isArray(sessList.json.data) ? sessList.json.data : sessList.json.data.items;
    assert.equal(sessions.length, 1);

    const crossSess = await rt.request('GET', '/api/v1/admin/users/3/sessions', { token: admin2.token });
    assert.equal(crossSess.status, 404);

    const revOne = await rt.request('DELETE', `/api/v1/admin/users/3/sessions/${sessions[0].session_id}`, { token: admin1.token });
    assert.equal(revOne.status, 200);
    const doc1After = await rt.request('GET', '/api/v1/auth/me', { token: doc1.token });
    assert.equal(doc1After.status, 401);
  });

  test('RBAC Roles, Permissions, Subset-Grant Protection, Core-Role Lock & Session TTL Policy', async () => {
    const admin1 = await rt.loginAs('admin1');
    const mgr1 = await rt.loginAs('mgr1');

    // Create custom role via legacy & Sheet
    const createRole = await rt.request('POST', '/api/v1/admin/roles', {
      token: admin1.token,
      body: { ten_vai_tro: 'ky_thuat_vien', ten_hien_thi: 'Kỹ thuật viên', mo_ta_vai_tro: 'Hỗ trợ CLS' },
    });
    assert.equal(createRole.status, 201);
    const customRoleId = createRole.json.data.role_id;

    // Sheet POST /roles refuses parent_role_id -> 400
    const parentRole = await rt.request('POST', '/api/v1/roles', {
      token: admin1.token,
      body: { name: 'sub_role', parent_role_id: '1' },
    });
    assert.equal(parentRole.status, 400);

    // Branch manager (lacking perm #4 THU_HOI_PHIEN_DANG_NHAP) cannot escalate privileges -> 403/1009
    const escalate = await rt.request('PUT', `/api/v1/admin/roles/${customRoleId}/permissions`, {
      token: mgr1.token,
      body: { permission_ids: ['4'] },
    });
    assert.equal(escalate.status, 403);

    // Admin grants perm #2 via Sheet POST /role_permissions and checks list
    const grant = await rt.request('POST', '/api/v1/role_permissions', {
      token: admin1.token,
      body: { role_id: customRoleId, permissions: ['2'] },
    });
    assert.equal(grant.status, 200);
    const listRp = await rt.request('GET', `/api/v1/role_permissions/role/${customRoleId}`, { token: admin1.token });
    assert.equal(listRp.status, 200);
    assert.equal(listRp.json.data.length, 1);

    // Cannot edit own role's permissions or session policy -> 403
    const ownPerm = await rt.request('PUT', '/api/v1/admin/roles/1/permissions', {
      token: admin1.token,
      body: { permission_ids: ['1'] },
    });
    assert.equal(ownPerm.status, 403);

    const ownTtl = await rt.request('PATCH', '/api/v1/admin/roles/1/session-policy', {
      token: admin1.token,
      body: { refresh_ttl_days: 5, absolute_ttl_days: 10 },
    });
    assert.equal(ownTtl.status, 403);

    // Valid session policy boundaries on custom role: invalid refresh > absolute -> 400; 366 days -> 400; valid -> 200
    const badTtl = await rt.request('PATCH', `/api/v1/admin/roles/${customRoleId}/session-policy`, {
      token: admin1.token,
      body: { refresh_ttl_days: 15, absolute_ttl_days: 10 },
    });
    assert.equal(badTtl.status, 400);

    const overTtl = await rt.request('PATCH', `/api/v1/admin/roles/${customRoleId}/session-policy`, {
      token: admin1.token,
      body: { refresh_ttl_days: 1, absolute_ttl_days: 366 },
    });
    assert.equal(overTtl.status, 400);

    const okTtl = await rt.request('PATCH', `/api/v1/admin/roles/${customRoleId}/session-policy`, {
      token: admin1.token,
      body: { refresh_ttl_hours: 12, absolute_ttl_hours: 48 },
    });
    assert.equal(okTtl.status, 200);

    // Protected permission cannot be renamed or deleted -> 403/1009
    const renameProtected = await rt.request('PUT', '/api/v1/permissions/1', {
      token: admin1.token,
      body: { name: 'renamed_admin_perm' },
    });
    assert.equal(renameProtected.status, 403);
    const delProtected = await rt.request('DELETE', '/api/v1/permissions/1', { token: admin1.token });
    assert.equal(delProtected.status, 403);

    // Core roles cannot be deleted -> 403; unused custom role can be deleted -> 200
    const delCore = await rt.request('DELETE', '/api/v1/admin/roles/2', { token: admin1.token });
    assert.equal(delCore.status, 403);
    const delCustom = await rt.request('DELETE', `/api/v1/admin/roles/${customRoleId}`, { token: admin1.token });
    assert.equal(delCustom.status, 200);
    assert.equal(delCustom.json.data.deleted, true);
  });

  test('Facilities/Topology & Clinical Catalogs CRUD + FK RESTRICT guards', async () => {
    const admin1 = await rt.loginAs('admin1');

    // Create Branch 3 -> Dept -> Room -> filter by department_id -> FK RESTRICT checks -> clean delete
    const br = await rt.request('POST', '/api/v1/branches', {
      token: admin1.token,
      body: { name: 'Cơ sở Đà Nẵng', address: '123 Bạch Đằng', phone: '0236333333' },
    });
    assert.equal(br.status, 201);
    const brId = br.json.data.id;

    // Duplicate branch name -> 409/9996
    const dupBr = await rt.request('POST', '/api/v1/branches', {
      token: admin1.token,
      body: { name: 'cơ sở đà nẵng', address: 'Khác', phone: '0236444444' },
    });
    assert.equal(dupBr.status, 409);

    const dept = await rt.request('POST', '/api/v1/departments', {
      token: admin1.token,
      body: { name: 'Khoa Dị Ứng ĐN', branch_id: brId },
    });
    assert.equal(dept.status, 201);
    const deptId = dept.json.data.id;

    // Room with unsupported description refused -> 400
    const badRoom = await rt.request('POST', '/api/v1/rooms', {
      token: admin1.token,
      body: { name: 'Phòng 301', department_id: deptId, description: 'Not allowed' },
    });
    assert.equal(badRoom.status, 400);

    const room = await rt.request('POST', '/api/v1/rooms', {
      token: admin1.token,
      body: { name: 'Phòng 301', department_id: deptId },
    });
    assert.equal(room.status, 201);
    const roomId = room.json.data.id;
    assert.equal(room.json.data.branch_id, brId);
    assert.equal(room.json.data.department_id, deptId);

    // Filter rooms by department_id
    const roomsByDept = await rt.request('GET', `/api/v1/rooms?department_id=${deptId}`, { token: admin1.token });
    assert.equal(roomsByDept.status, 200);
    assert.equal(roomsByDept.json.data.length, 1);

    // Deleting department with rooms fails 409; deleting branch with depts fails 409
    assert.equal((await rt.request('DELETE', `/api/v1/departments/${deptId}`, { token: admin1.token })).status, 409);
    assert.equal((await rt.request('DELETE', `/api/v1/branches/${brId}`, { token: admin1.token })).status, 409);

    // Delete in child -> parent order succeeds
    assert.equal((await rt.request('DELETE', `/api/v1/rooms/${roomId}`, { token: admin1.token })).status, 200);
    assert.equal((await rt.request('DELETE', `/api/v1/departments/${deptId}`, { token: admin1.token })).status, 200);
    assert.equal((await rt.request('DELETE', `/api/v1/branches/${brId}`, { token: admin1.token })).status, 200);

    // Clinical Catalogs: Drugs & Wheal Characteristics CRUD + FK RESTRICT
    const addDrug = await rt.request('POST', '/api/v1/catalogs/drugs', {
      token: admin1.token,
      body: { ma_thuoc: 'FEX180', ten_thuoc: 'Fexofenadine 180mg', hoat_chat: 'Fexofenadine', nhom_dieu_tri: 'Khang histamine H1 TH2' },
    });
    assert.equal(addDrug.status, 201);

    // Duplicate drug -> 409/9996
    const dupDrug = await rt.request('POST', '/api/v1/catalogs/drugs', {
      token: admin1.token,
      body: { ma_thuoc: 'FEX180', ten_thuoc: 'Dup', nhom_dieu_tri: 'Khang histamine H1 TH2' },
    });
    assert.equal(dupDrug.status, 409);
    assert.equal(dupDrug.json.code, '9996');

    // Referenced drug CET10 cannot be deleted -> 409; unused FEX180 can be deleted -> 200
    assert.equal((await rt.request('DELETE', '/api/v1/catalogs/drugs/CET10', { token: admin1.token })).status, 409);
    assert.equal((await rt.request('DELETE', '/api/v1/catalogs/drugs/FEX180', { token: admin1.token })).status, 200);

    // Referenced wheal characteristic #1 cannot be deleted -> 409
    assert.equal((await rt.request('DELETE', '/api/v1/catalogs/wheal-characteristics/1', { token: admin1.token })).status, 409);
  });

  // =========================================================================
  // BUG-REPRODUCING E2E TESTS
  // =========================================================================

  test('[BUG-24] Branch manager must NOT be able to DELETE/PUT a permission assigned to higher-privilege admin or own role via CASCADE', async () => {
    const mgr1 = await rt.loginAs('mgr1');
    const delPerm = await rt.request('DELETE', '/api/v1/permissions/5', { token: mgr1.token });
    assert.equal(delPerm.status, 403, `Expected 403 when branch_mgr deletes unheld permission assigned to admin, got HTTP ${delPerm.status}`);

    // Even if mgr1 holds a custom permission that is also assigned to admin (role 1), mgr1 cannot delete or rename it
    const admin1 = await rt.loginAs('admin1');
    const sharedPerm = await rt.request('POST', '/api/v1/permissions', {
      token: admin1.token,
      body: { name: 'shared_custom_perm', description: 'Shared with admin and branch_mgr' },
    });
    assert.equal(sharedPerm.status, 201);
    const sharedPermId = sharedPerm.json.data.id;
    // Assign shared custom permission to BOTH admin (role 1) and branch_mgr (role 5)
    rt.db.state.vaitroquyenhan.push(
      { ma_vai_tro: '1', ma_quyen_han: sharedPermId },
      { ma_vai_tro: '5', ma_quyen_han: sharedPermId },
    );

    const delShared = await rt.request('DELETE', `/api/v1/permissions/${sharedPermId}`, { token: mgr1.token });
    assert.equal(delShared.status, 403, `Expected 403 when branch_mgr deletes shared permission assigned to admin/own role, got HTTP ${delShared.status}`);
    const renameShared = await rt.request('PUT', `/api/v1/permissions/${sharedPermId}`, {
      token: mgr1.token, body: { name: 'hijacked_shared_perm' },
    });
    assert.equal(renameShared.status, 403);
  });

  test('[BUG-26] PUT /api/v1/departments/:id changing branch_id while rooms/staff exist must return 409 Conflict (not 400)', async () => {
    const admin1 = await rt.loginAs('admin1');
    const moveDept = await rt.request('PUT', '/api/v1/departments/10', {
      token: admin1.token,
      body: { branch_id: '2' },
    });
    assert.equal(moveDept.status, 409, `Expected 409 Conflict when moving Dept 10 with rooms/staff to Branch 2, got HTTP ${moveDept.status} (${JSON.stringify(moveDept.json)})`);
  });

  test('[BUG-28] GET /api/v1/admin/users must include role_name and role_display_name fetched by SQL', async () => {
    const admin1 = await rt.loginAs('admin1');
    const res = await rt.request('GET', '/api/v1/admin/users?user_type=patient&page=1&limit=10', { token: admin1.token });
    assert.equal(res.status, 200);
    assert.ok(res.json.data.length > 0);
    assert.equal(res.json.data[0].role_name, 'benh_nhan', `GET /admin/users stripped role_name: ${JSON.stringify(res.json.data[0])}`);
    assert.equal(res.json.data[0].role_display_name, 'Bệnh nhân');
  });

  test('[BUG-30] POST /api/v1/catalogs/drugs must trim keys before UNIQUE check; PATCH /facilities/branches/:id must block duplicate names', async () => {
    const admin1 = await rt.loginAs('admin1');
    const paddedDrug = await rt.request('POST', '/api/v1/catalogs/drugs', {
      token: admin1.token,
      body: { ma_thuoc: ' CET10 ', ten_thuoc: 'Cetirizine padded', nhom_dieu_tri: 'Khang histamine H1 TH2' },
    });
    assert.equal(paddedDrug.status, 409, `Whitespace-padded " CET10 " bypassed PK UNIQUE check (got HTTP ${paddedDrug.status})`);

    const dupBranchPatch = await rt.request('PATCH', '/api/v1/facilities/branches/1', {
      token: admin1.token,
      body: { ten_chi_nhanh: 'Cơ sở TP.HCM' },
    });
    assert.equal(dupBranchPatch.status, 409, `PATCH /facilities/branches/1 allowed duplicate branch name (got HTTP ${dupBranchPatch.status})`);
  });

  test('[BUG-32] GET /api/v1/admin/roles/:id/permissions must return 404 for nonexistent role (consistent with /role_permissions/role/:id)', async () => {
    const admin1 = await rt.loginAs('admin1');
    const legacy = await rt.request('GET', '/api/v1/admin/roles/999999/permissions', { token: admin1.token });
    const sheet = await rt.request('GET', '/api/v1/role_permissions/role/999999', { token: admin1.token });
    assert.equal(sheet.status, 404);
    assert.equal(legacy.status, 404, `GET /admin/roles/999999/permissions returned HTTP ${legacy.status} instead of 404`);
  });
});
