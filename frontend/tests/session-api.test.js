import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allowedActions, applyRefreshedTokens, applySessionUserUpdate, createSession, hasAllAllowedActions, hasAllowedAction, isSessionActive, isValidClientPassword, resolveLogoutNotice, sessionHome, shouldSignOutSession } from '../src/features/auth/session.js'
import { businessPath } from '../src/shared/api/business-path.js'
import { ApiError, performRequest } from '../src/shared/api/request.js'
import { shouldRequireReadback } from '../src/shared/use-mutation.js'

test('session lifetime is finite, each signIn allocates a distinct session ID and stale callbacks cannot mutate or sign out another session', () => {
  const sessionA1 = createSession({ token: 'synthetic-token-1', expires_in: 900, user_info: { account_id: '1', staff_id: '1', full_name: 'Doctor A' } }, 1000)
  const sessionA2 = createSession({ token: 'synthetic-token-2', expires_in: 900, user_info: { account_id: '1', staff_id: '1', full_name: 'Doctor A' } }, 2000)
  const sessionB = createSession({ token: 'synthetic-token-b', expires_in: 900, user_info: { account_id: '2', patient_id: '11', full_name: 'Patient B' } }, 3000)
  assert.ok(sessionA1.id && sessionA2.id && sessionA1.id !== sessionA2.id)
  assert.equal(isSessionActive(sessionA1, 1000), true)
  assert.equal(isSessionActive(sessionA1, 901000), false)
  assert.equal(isSessionActive(null), false)

  // Stale profile update from sessionA1 cannot overwrite sessionB or even re-login sessionA2 of the same account
  assert.equal(applySessionUserUpdate(sessionB, { account_id: '1', staff_id: '1', full_name: 'Stale A' }, sessionA1.id), sessionB)
  assert.equal(applySessionUserUpdate(sessionA2, { account_id: '1', staff_id: '1', full_name: 'Stale A1' }, sessionA1.id), sessionA2)
  assert.equal(applySessionUserUpdate(sessionA2, { account_id: '1', staff_id: '1', full_name: 'Missing SessionId' }), sessionA2)
  const updatedA2 = applySessionUserUpdate(sessionA2, { account_id: '1', staff_id: '1', full_name: 'Updated A2' }, sessionA2.id)
  assert.equal(updatedA2.user.full_name, 'Updated A2')

  // Stale 401 from sessionA1 cannot sign out sessionB or sessionA2, while active user click (undefined / click event) can
  assert.equal(shouldSignOutSession(sessionB, sessionA1.id), false)
  assert.equal(shouldSignOutSession(sessionA2, sessionA1.id), false)
  assert.equal(shouldSignOutSession(sessionA2, sessionA2.id), true)
  assert.equal(shouldSignOutSession(sessionA2, undefined), true)
  assert.equal(shouldSignOutSession(sessionA2, { type: 'click' }), true)

  // Client password helper rejects whitespace-only, NUL, <12 bytes, >72 bytes
  assert.equal(isValidClientPassword('            '), false)
  assert.equal(isValidClientPassword('valid-12-\0-b'), false)
  assert.equal(isValidClientPassword('short'), false)
  assert.equal(isValidClientPassword('é'.repeat(37)), false)
  assert.equal(isValidClientPassword('  kept-spaces  '), true)

  const patient = createSession({ token: 'synthetic-token', expires_in: 900, user_info: { patient_id: '1', staff_id: null } })
  assert.equal(sessionHome(patient.user), '/portal')
  assert.equal(sessionHome({ staff_id: '7', patient_id: '1' }), '/patients')
  assert.equal(sessionHome({ staff_id: '7' }), '/patients')
  assert.equal(sessionHome({}), '/login')
  assert.throws(() => createSession({ token: 'synthetic-token', expires_in: 900, user_info: {} }), /chưa có hồ sơ/)
  for (const data of [null, {}, { token: 'token', expires_in: -1, user_info: {} }]) {
    assert.throws(() => createSession(data), /không hợp lệ/)
  }
})

test('business endpoint prefix is included once for root and prefixed backends', () => {
  assert.equal(businessPath('/patients', '/'), 'api/v1/patients')
  assert.equal(businessPath('/patients?page=2', '/api/v1'), 'patients?page=2')
  assert.equal(businessPath('/auth/login', 'https://backend.example/api/v1/'), 'auth/login')
  assert.equal(businessPath('/auth/login', 'https://backend.example/'), 'api/v1/auth/login')
})

test('API adapter passes bearer token and returns only envelope data', async () => {
  const controller = new AbortController()
  let request
  const client = { request: async (config) => {
    request = config
    return { status: 200, data: { code: '1000', message: 'OK', data: { items: [] } } }
  } }
  assert.deepEqual(await performRequest(client, 'patients', { token: 'synthetic-token', signal: controller.signal }), { items: [] })
  assert.equal(request.headers.Authorization, 'Bearer synthetic-token')
  assert.equal(request.signal, controller.signal)
})

test('permission and network failures are errors without leaking backend details', async () => {
  const client = { request: async () => { throw { response: { status: 403, data: { message: 'synthetic private details' } } } } }
  await assert.rejects(performRequest(client, 'patients'), (error) => {
    assert.ok(error instanceof ApiError)
    assert.equal(error.status, 403)
    assert.doesNotMatch(error.message, /synthetic private/)
    return true
  })
  await assert.rejects(performRequest({ request: async () => { throw new Error('private network detail') } }, 'patients'), (error) => error.status === 0 && !error.message.includes('private network'))
})

test('HTTP success with a business failure is never treated as usable data', async () => {
  const client = { request: async () => ({ status: 200, data: { code: '3101', data: { items: [] } } }) }
  await assert.rejects(performRequest(client, 'patients'), ApiError)
})

test('allowlisted business codes and 429 Retry-After map to safe user guidance while 400 does not lock readback', async () => {
  const duplicateUas = { request: async () => { throw { response: { status: 409, data: { code: '1010', message: 'raw sql unique' } } } } }
  await assert.rejects(performRequest(duplicateUas, 'uas/daily'), (error) => {
    assert.equal(error.status, 409)
    assert.equal(error.code, '1010')
    assert.match(error.message, /Điểm UAS hôm nay/)
    assert.doesNotMatch(error.message, /raw sql/)
    return true
  })
  const completedRecord = { request: async () => { throw { response: { status: 409, data: { code: '1010' } } } } }
  await assert.rejects(performRequest(completedRecord, 'medical-records/1/content'), (error) => error.code === '1010' && /đã hoàn tất/.test(error.message))
  const wrongOldPassword = { request: async () => { throw { response: { status: 400, data: { code: '9995' } } } } }
  await assert.rejects(performRequest(wrongOldPassword, 'auth/change-password'), (error) => error.code === '9995' && /Mật khẩu hiện tại không đúng/.test(error.message))
  const rateLimited = { request: async () => { throw { response: { status: 429, headers: { 'retry-after': '15' }, data: { message: 'internal limiter' } } } } }
  await assert.rejects(performRequest(rateLimited, 'auth/login'), (error) => error.status === 429 && error.retryAfterSeconds === 15 && /15 giây/.test(error.message))

  assert.equal(shouldRequireReadback(400), false)
  assert.equal(shouldRequireReadback(403), false)
  assert.equal(shouldRequireReadback(404), false)
  assert.equal(shouldRequireReadback(429), false)
  assert.equal(shouldRequireReadback(409), true)
  assert.equal(shouldRequireReadback(500), true)
  assert.equal(shouldRequireReadback(503), true)
  assert.equal(shouldRequireReadback(0), true)
})

test('allowedActions helpers fail closed on legacy/missing fields and evaluate multi-action gates', () => {
  const legacyUser = { staff_id: '7', permissions: ['manage_clinical', 'manage_medical_records'] }
  assert.deepEqual(allowedActions(legacyUser), [])
  assert.equal(hasAllowedAction(legacyUser, 'facilities.read'), false)
  assert.equal(hasAllAllowedActions(legacyUser, ['patients.write', 'records.write']), false)

  const mappedUser = {
    staff_id: '7',
    permissions: ['manage_medical_records'],
    allowed_actions: ['records.read', 'records.write', 'catalogs.read', ''],
  }
  assert.deepEqual(allowedActions(mappedUser), ['records.read', 'records.write', 'catalogs.read'])
  assert.equal(hasAllowedAction(mappedUser, 'catalogs.read'), true)
  assert.equal(hasAllowedAction(mappedUser, 'facilities.read'), false)
  assert.equal(hasAllAllowedActions(mappedUser, ['patients.write', 'records.write']), false)
  assert.equal(hasAllAllowedActions(mappedUser, ['records.read', 'records.write']), true)
  assert.equal(hasAllAllowedActions(mappedUser, []), false)
})

test('refresh-token rotation keeps the client session id and user, ignores stale or malformed responses', () => {
  const session = createSession({ token: 't1', refresh_token: 'r1', expires_in: 900, user_info: { account_id: '1', patient_id: '4' } }, 1000, 'session-x')
  assert.equal(session.refreshToken, 'r1')
  assert.equal(session.canRefresh, true)
  assert.equal(createSession({ token: 't', expires_in: 900, user_info: { account_id: '1', patient_id: '4' } }).refreshToken, null)
  assert.equal(createSession({ token: 't', expires_in: 900, user_info: { account_id: '1', patient_id: '4' } }).canRefresh, false)
  const next = applyRefreshedTokens(session, { token: 't2', refresh_token: 'r2', expires_in: 900 }, 'session-x', 5000)
  assert.deepEqual([next.id, next.user, next.token, next.refreshToken, next.expiresAt], ['session-x', session.user, 't2', 'r2', 905000])
  assert.equal(applyRefreshedTokens(session, { token: 't2', refresh_token: 'r2', expires_in: 900 }, 'other-session'), session)
  assert.equal(applyRefreshedTokens(session, { token: 't2', expires_in: 900 }, 'session-x'), session)
  assert.equal(applyRefreshedTokens(null, { token: 't2', refresh_token: 'r2', expires_in: 900 }, 'session-x'), null)

  // HttpOnly cookie-backed web session (no refresh_token exposed to JS)
  const webSession = createSession({ token: 'wt1', expires_in: 900, user_info: { account_id: '1', staff_id: '2' }, web_session_id: '501', can_refresh: true }, 1000, 'session-web')
  assert.equal(webSession.refreshToken, null)
  assert.equal(webSession.canRefresh, true)
  assert.equal(webSession.webSessionId, '501')
  const rotatedWeb = applyRefreshedTokens(webSession, { token: 'wt2', expires_in: 900, web_session_id: '501', can_refresh: true }, 'session-web', 5000)
  assert.deepEqual([rotatedWeb.id, rotatedWeb.token, rotatedWeb.refreshToken, rotatedWeb.canRefresh, rotatedWeb.webSessionId, rotatedWeb.expiresAt],
    ['session-web', 'wt2', null, true, '501', 905000])
})

test('performRequest opts into HttpOnly web session header and withCredentials only when webSession is true', async () => {
  const requests = []
  const client = {
    async request(config) {
      requests.push(config)
      return { status: 200, data: { code: '1000', data: { ok: true } } }
    },
  }
  await performRequest(client, '/auth/me', { token: 't1' })
  assert.equal(requests[0].headers['X-Mayday-Web-Session'], undefined)
  assert.equal(requests[0].withCredentials, undefined)

  await performRequest(client, '/auth/web-session', { webSession: true })
  assert.equal(requests[1].headers['X-Mayday-Web-Session'], '1')
  assert.equal(requests[1].withCredentials, true)
})


test('sessionHome routes staff to an authorized landing page based on allowed_actions', () => {
  assert.equal(sessionHome({ staff_id: '1', allowed_actions: ['accounts.read', 'accounts.write'] }), '/admin')
  assert.equal(sessionHome({ staff_id: '1', role_name: 'admin', allowed_actions: ['accounts.read', 'patients.read', 'records.read'] }), '/admin')
  assert.equal(sessionHome({ staff_id: '583', role_name: 'bac_si', allowed_actions: ['patients.read', 'records.read'] }), '/emr')
  assert.equal(sessionHome({ staff_id: '583', role_name: 'bac_si', allowed_actions: ['accounts.read', 'permissions.read', 'records.read'] }), '/emr')
  assert.equal(sessionHome({ staff_id: '1', allowed_actions: ['catalogs.read'] }), '/drugs')
  assert.equal(sessionHome({ staff_id: '1', allowed_actions: ['facilities.read'] }), '/facilities')
  assert.equal(sessionHome({ staff_id: '1', allowed_actions: ['records.read'] }), '/medical-records')
  assert.equal(sessionHome({ staff_id: '1', allowed_actions: ['patients.read'] }), '/patients')
  assert.equal(sessionHome({ staff_id: '1', allowed_actions: [] }), '/profile')
})


test('resolveLogoutNotice distinguishes confirmed server revocation from unverified offline logout', () => {
  assert.match(resolveLogoutNotice(true), /thu hồi phiên trên máy chủ/)
  assert.match(resolveLogoutNotice(false), /chưa xác nhận được việc thu hồi phiên trên máy chủ/)
})

test('Task 9: useResource clears manualKey on normal fetches/errors and useWorkspaceCounters tracks single controller & session', async () => {
  const { readFile } = await import('node:fs/promises')
  const useResourceSrc = await readFile(new URL('../src/shared/use-resource.js', import.meta.url), 'utf8')
  assert.match(useResourceSrc, /manualKey:\s*isManualRefetch\s*\?\s*targetRequestKey\s*:\s*null/)
  assert.match(useResourceSrc, /manualKey:\s*null,\s*resourceKey,\s*data:\s*null,\s*error:\s*error\.message/)

  const countersSrc = await readFile(new URL('../src/shared/use-workspace-counters.js', import.meta.url), 'utf8')
  assert.match(countersSrc, /activeControllerRef/)
  assert.match(countersSrc, /sessionIdRef/)
})
