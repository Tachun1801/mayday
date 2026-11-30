import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export function authCases(ctx) {
  const cases = [];
  const add = (id, title, run) => cases.push({ id: `AUTH-${id}`, title, run });
  add('001', 'Signup fixture has patient identity, string IDs and no staff escalation', async () => {
    const user = (await ctx.api('/auth/me', ctx.patient.token)).user_info;
    assert.match(user.patient_id, /^[1-9]\d*$/); assert.equal(user.staff_id, null);
    assert.equal(typeof user.account_id, 'string'); assert.ok(Array.isArray(user.allowed_actions));
    assert.ok(!('password' in user) && !('password_hash' in user));
  });
  add('002', 'Username/password login returns expiring Bearer token and safe user info', async () => {
    const auth = await ctx.login(ctx.patient.username);
    assert.equal(typeof auth.token, 'string'); assert.equal(auth.expires_in, 900);
    assert.equal(auth.user_info.patient_id, ctx.patient.user_info.patient_id);
  });
  add('003', 'Unknown username uses generic auth failure', () => ctx.api('/auth/login', null, { method: 'POST', body: { username: `missing_${randomUUID()}`, password: ctx.password }, status: 401, code: '3008' }));
  add('004', 'Wrong password uses the same auth error', () => ctx.api('/auth/login', null, { method: 'POST', body: { username: ctx.patient.username, password: 'Wrong-password-123' }, status: 401, code: '3008' }));
  add('005', 'Non-string login field is rejected', () => ctx.api('/auth/login', null, { method: 'POST', body: { username: [], password: ctx.password }, status: 400 }));
  add('006', 'Missing login password is rejected', () => ctx.api('/auth/login', null, { method: 'POST', body: { username: ctx.patient.username }, status: 400 }));
  add('007', 'Protected profile requires authentication', () => ctx.api('/auth/me', null, { status: 401, code: '3003' }));
  add('008', 'Malformed JWT is rejected', () => ctx.api('/auth/me', 'synthetic-invalid-token', { status: 401, code: '3001' }));
  add('009', 'Unsupported authorization scheme is rejected', () => ctx.api('/auth/me', null, { headers: { Authorization: 'Basic synthetic' }, status: 401, code: '3001' }));
  add('010', 'Profile update persists Vietnamese name and gender', async () => {
    const changed = await ctx.api('/auth/me', ctx.patient.token, { method: 'PUT', body: { full_name: 'Bệnh nhân tổng hợp API', gender: 'Nu' } });
    assert.equal(changed.user_info.full_name, 'Bệnh nhân tổng hợp API');
    assert.equal((await ctx.api('/auth/me', ctx.patient.token)).user_info.gender, 'Nu');
  });
  add('011', 'Profile cannot mass-assign role or account identity', () => ctx.api('/auth/me', ctx.patient.token, { method: 'PUT', body: { role_id: '1' }, status: 400 }));
  add('012', 'Malformed profile phone is rejected', () => ctx.api('/auth/me', ctx.patient.token, { method: 'PUT', body: { phone: 'not-a-phone' }, status: 400, code: '2004' }));
  add('013', 'Empty profile patch is rejected', () => ctx.api('/auth/me', ctx.patient.token, { method: 'PUT', body: {}, status: 400 }));
  add('014', 'Password change requires correct old password', () => ctx.api('/auth/change-password', ctx.outsider.token, { method: 'POST', body: { old_password: 'Wrong-old-password', new_password: 'Replacement-pass-123' }, status: 400, code: '3009' }));
  add('015', 'Password change rejects six-byte password under project policy', () => ctx.api('/auth/change-password', ctx.outsider.token, { method: 'POST', body: { old_password: ctx.password, new_password: 'abc123' }, status: 400 }));
  add('016', 'Password change revokes old JWT and replacement password authenticates', async () => {
    const replacement = `New-${randomUUID()}`; ctx.secrets.add(replacement);
    const oldToken = ctx.outsider.token;
    const result = await ctx.api('/auth/change-password', oldToken, { method: 'POST', body: { old_password: ctx.password, new_password: replacement } });
    assert.equal(result.reauthenticate, true);
    await ctx.api('/auth/me', oldToken, { status: 401, code: '3001' });
    const logged = await ctx.login(ctx.outsider.username, replacement);
    assert.equal(logged.user_info.account_id, ctx.outsider.user_info.account_id);
    Object.assign(ctx.outsider, logged);
  });
  const signup = () => ({ username: ctx.patient.username, password: ctx.password, full_name: 'Synthetic API signup', phone: '0000000000' });
  add('017', 'Duplicate username is rejected atomically', () => ctx.api('/auth/signup', null, { method: 'POST', body: signup(), status: 409 }));
  add('018', 'Missing signup username is rejected', () => { const body = signup(); delete body.username; return ctx.api('/auth/signup', null, { method: 'POST', body, status: 400 }); });
  add('019', 'Signup rejects whitespace-only password', () => ctx.api('/auth/signup', null, { method: 'POST', body: { ...signup(), password: '            ' }, status: 400 }));
  add('020', 'Signup rejects password shorter than 12 bytes', () => ctx.api('/auth/signup', null, { method: 'POST', body: { ...signup(), password: 'abc123' }, status: 400 }));
  add('021', 'Signup rejects privileged role field', () => ctx.api('/auth/signup', null, { method: 'POST', body: { ...signup(), role_id: '1' }, status: 400 }));
  add('022', 'Sixth signup attempt is rate limited with Retry-After', async () => {
    const res = await ctx.request('/auth/signup', null, { method: 'POST', body: signup() });
    assert.equal(res.status, 429); assert.ok(Number(res.headers.get('retry-after')) > 0);
    assert.equal(res.body.data, null);
  });
  return cases;
}
