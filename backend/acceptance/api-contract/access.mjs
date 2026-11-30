import assert from 'node:assert/strict';

export function accessCases(ctx) {
  const cases = [], add = (id, title, run) => cases.push({ id: `ACCESS-${id}`, title, run });
  add('001', 'Principal allowed_actions agrees with configured capability names', async () => {
    const user = (await ctx.api('/auth/me', ctx.doctor.token)).user_info;
    assert.ok(['records.read', 'records.write', 'patients.write'].every((name) => user.allowed_actions.includes(name)));
  });
  for (const [index, kind] of ['accounts', 'roles', 'permissions'].entries()) {
    add(`01${index}`, `Admin can page ${kind} without leaking hashes`, async () => {
      const data = await ctx.api(`/admin/${kind}?page=1&limit=2`, ctx.admin.token);
      assert.ok(Array.isArray(data.items)); assert.equal(data.page, 1); assert.equal(data.limit, 2);
      assert.ok(Number.isInteger(data.total)); assert.doesNotMatch(JSON.stringify(data), /password_hash|\$2[aby]\$/);
    });
    add(`02${index}`, `Patient cannot access admin ${kind}`, () => ctx.api(`/admin/${kind}`, ctx.patient.token, { status: 403, code: '3101' }));
  }
  for (const [index, path] of ['/facilities/branches', '/facilities/departments', '/facilities/rooms', '/catalogs/drugs', '/catalogs/wheal-characteristics', '/catalogs/provocation-types'].entries()) {
    add(`03${index}`, `Authorized catalog pagination: ${path}`, async () => {
      const data = await ctx.api(`${path}?page=1&limit=2`, ctx.admin.token);
      assert.ok(Array.isArray(data.items)); assert.equal(data.page, 1); assert.equal(data.limit, 2); assert.ok(data.items.length <= 2);
    });
  }
  for (const [index, query] of ['page=0', 'page=-1', 'limit=101', 'limit=1.5', 'page=abc'].entries()) {
    add(`04${index}`, `Clinical pagination rejects ${query}`, () => ctx.api(`/medical-records?${query}`, ctx.doctor.token, { status: 400 }));
  }
  for (const [index, id] of ['0', '-1', 'abc', '1.5', '9223372036854775808'].entries()) {
    add(`05${index}`, `Clinical ID validation rejects ${id}`, () => ctx.api(`/medical-records/${id}`, ctx.doctor.token, { status: 400 }));
  }
  add('060', 'Wrong patient receives 404 for private record', async () => {
    const record = await ctx.record('MAN', 'access');
    await ctx.api(record.path, ctx.outsider.token, { status: 404, code: '4001' });
  });
  add('061', 'Unassigned doctor receives the same record 404', async () => {
    const record = await ctx.record('MAN', 'access');
    await ctx.api(record.path, ctx.otherDoctor.token, { status: 404, code: '4001' });
  });
  add('062', 'Capability-denied backend still allows read but refuses record mutation', async () => {
    const record = await ctx.record('MAN', 'access'), base = await ctx.newClient('no-records-write');
    await ctx.api(record.path, ctx.doctor.token, { base });
    await ctx.api(`${record.path}/content`, ctx.doctor.token, { base, method: 'PATCH', body: { record: { chan_doan_tuyen_truoc: 'Denied' } }, status: 403, code: '3101' });
  });
  add('063', 'Readonly environment denies clinical, media and signup writes before side effects', async () => {
    const record = await ctx.record('MAN', 'access'), base = await ctx.newClient('readonly');
    for (const path of [`${record.path}/content`, `${record.path}/attachments`, '/auth/signup']) {
      await ctx.api(path, ctx.doctor.token, { base, method: path.endsWith('/content') ? 'PATCH' : 'POST', body: {}, status: 403, code: '3101' });
    }
    await ctx.api('/auth/me', ctx.doctor.token, { base });
  });
  add('064', 'SQL-shaped patient search is handled as data', async () => {
    const result = await ctx.api(`/patients?keyword=${encodeURIComponent("' OR 1=1 --")}`, ctx.doctor.token);
    assert.ok(Array.isArray(result.items)); assert.equal(result.items.length, 0);
  });
  return cases;
}
