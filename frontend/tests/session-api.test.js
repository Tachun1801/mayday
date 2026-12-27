import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allowedActions, applyRefreshedTokens, applySessionUserUpdate, canAccessAnalytics, canAccessEmr, canAccessQueue, canActAsTreatingDoctor, classifyRefreshError, createSession, hasAllAllowedActions, hasAllowedAction, isSessionActive, isStaffPathCompatible, isValidClientPassword, nextRefreshRetryMs, resolveLogoutNotice, sessionHome, shouldSignOutSession } from '../src/features/auth/session.js'
import { createSessionRefresher, restoreWebSession } from '../src/features/auth/web-session-refresh.js'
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
  const arrayClient = { async request() { return { status: 200, data: { code: '1000', data: [{ user_id: '1' }], total: 136 } } } }
  const rows = await performRequest(arrayClient, '/admin/users?user_type=patient', { token: 'synthetic-token' })
  assert.deepEqual(rows, [{ user_id: '1' }])
  assert.equal(rows.total, 136)
  assert.equal(Object.keys(rows).includes('total'), false)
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
  assert.equal(sessionHome({ staff_id: '1', role_name: 'bac_si', allowed_actions: ['accounts.read', 'patients.read'] }), '/patients')
  assert.equal(sessionHome({ staff_id: '1', role_name: 'dieu_duong', allowed_actions: ['accounts.read', 'patients.read'] }), '/patients')
  assert.equal(sessionHome({ staff_id: '1', allowed_actions: [] }), '/profile')
})

test('Bug #10 & #22: custom staff roles are denied treating-doctor/EMR/analytics gates and Admin /medical-records routes require accounts.write', () => {
  const customClinical = {
    staff_id: '42',
    role_name: 'tro_ly_kham',
    allowed_actions: ['patients.read', 'patients.write', 'records.read', 'records.write', 'facilities.read', 'catalogs.read'],
  }
  assert.equal(canActAsTreatingDoctor(customClinical), false)
  assert.equal(canAccessEmr(customClinical), false)
  assert.equal(canAccessAnalytics(customClinical), false)
  assert.equal(canAccessQueue(customClinical), true)
  assert.equal(isStaffPathCompatible(customClinical, '/emr'), false)
  assert.equal(isStaffPathCompatible(customClinical, '/analytics'), false)
  assert.equal(isStaffPathCompatible(customClinical, '/patients'), true)
  assert.equal(isStaffPathCompatible(customClinical, '/consultations/queue'), true)
  assert.equal(sessionHome(customClinical), '/patients')
  assert.equal(sessionHome({ staff_id: '42', role_name: 'tro_ly_kham', allowed_actions: ['patients.write', 'records.write'] }), '/consultations/queue')
  assert.equal(sessionHome({ staff_id: '42', role_name: 'tro_ly_kham', allowed_actions: ['facilities.read'] }), '/facilities')
  assert.equal(sessionHome({ staff_id: '42', role_name: 'tro_ly_kham', allowed_actions: ['accounts.read'] }), '/admin')
  assert.equal(sessionHome({ staff_id: '42', role_name: 'tro_ly_kham', allowed_actions: [] }), '/profile')

  const doctor = {
    staff_id: '7',
    role_name: 'bac_si',
    allowed_actions: ['patients.read', 'patients.write', 'records.read', 'records.write'],
  }
  assert.equal(canActAsTreatingDoctor(doctor), true)
  assert.equal(canAccessEmr(doctor), true)
  assert.equal(canAccessAnalytics(doctor), true)
  assert.equal(canAccessQueue(doctor), true)

  const adminWrite = {
    staff_id: '1',
    role_name: 'admin',
    allowed_actions: ['accounts.write'],
  }
  assert.equal(canActAsTreatingDoctor(adminWrite), false)
  assert.equal(canAccessEmr(adminWrite), false)
  assert.equal(canAccessAnalytics(adminWrite), false)
  assert.equal(isStaffPathCompatible(adminWrite, '/medical-records'), true)
  assert.equal(isStaffPathCompatible(adminWrite, '/medical-records/55'), true)
  assert.equal(sessionHome(adminWrite), '/medical-records')

  const adminReadOnlyRecords = {
    staff_id: '1',
    role_name: 'admin',
    allowed_actions: ['records.read'],
  }
  assert.equal(isStaffPathCompatible(adminReadOnlyRecords, '/medical-records'), false)
  assert.equal(sessionHome(adminReadOnlyRecords), '/profile')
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

test('S1-01/02/03: classifyRefreshError, nextRefreshRetryMs, and applyRefreshedTokens user_info sync', () => {
  assert.equal(classifyRefreshError(new ApiError(401)), 'sign_out')
  assert.equal(classifyRefreshError(new ApiError(403)), 'sign_out')
  assert.equal(classifyRefreshError(new ApiError(400)), 'sign_out')
  assert.equal(classifyRefreshError(new ApiError(0)), 'retry')
  assert.equal(classifyRefreshError(new ApiError(429, { retryAfterSeconds: 12 })), 'retry')
  assert.equal(classifyRefreshError(new ApiError(500)), 'retry')
  assert.equal(classifyRefreshError(new ApiError(503)), 'retry')

  assert.equal(nextRefreshRetryMs(0, null), 5000)
  assert.equal(nextRefreshRetryMs(1, null), 10000)
  assert.equal(nextRefreshRetryMs(2, null), 20000)
  assert.equal(nextRefreshRetryMs(5, null), 30000)
  assert.equal(nextRefreshRetryMs(0, 12), 12000)

  const webSession = createSession({
    token: 'wt1', expires_in: 900, web_session_id: '501', can_refresh: true,
    user_info: { account_id: '1', staff_id: '2', full_name: 'Old Name' },
  }, 1000, 'session-web')
  const sameUser = applyRefreshedTokens(webSession, {
    token: 'wt2', expires_in: 900, web_session_id: '501', can_refresh: true,
    user_info: { account_id: '1', staff_id: '2', full_name: 'Updated Name' },
  }, 'session-web', 5000)
  assert.equal(sameUser.user.full_name, 'Updated Name')
  const foreignUser = applyRefreshedTokens(webSession, {
    token: 'wt3', expires_in: 900, web_session_id: '501', can_refresh: true,
    user_info: { account_id: '99', staff_id: '99', full_name: 'Wrong Account' },
  }, 'session-web', 5000)
  assert.equal(foreignUser, webSession)
  assert.equal(foreignUser.token, 'wt1')
  assert.equal(foreignUser.user.account_id, '1')

  const foreignSession = applyRefreshedTokens(webSession, {
    token: 'wt4', expires_in: 900, web_session_id: '999', can_refresh: true,
    user_info: { account_id: '1', staff_id: '2', full_name: 'Old Name' },
  }, 'session-web', 5000)
  assert.equal(foreignSession, webSession)
  assert.equal(foreignSession.token, 'wt1')
  assert.equal(foreignSession.webSessionId, '501')
})

test('S1-01/03: performRequest retries 401 once via onUnauthorized, skips auth routes, and preserves transient refresh errors', async () => {
  // 1. Business route 401 -> refreshes once -> succeeds with new token
  const authHeaders = []
  let refreshCalls = 0
  const retryingClient = {
    async request(config) {
      authHeaders.push(config.headers.Authorization)
      if (config.headers.Authorization === 'Bearer expired-token') {
        throw { response: { status: 401, data: { code: '9998' } } }
      }
      return { status: 200, data: { code: '1000', data: { ok: true } } }
    },
  }
  const result = await performRequest(retryingClient, '/workspace/counters', {
    token: 'expired-token',
    onUnauthorized: async (failedToken) => {
      refreshCalls += 1
      assert.equal(failedToken, 'expired-token')
      return 'fresh-token'
    },
  })
  assert.deepEqual(result, { ok: true })
  assert.equal(refreshCalls, 1)
  assert.deepEqual(authHeaders, ['Bearer expired-token', 'Bearer fresh-token'])

  // 2. Repeated 401 after retry does not loop
  let loopRefreshCalls = 0
  const always401 = { async request() { throw { response: { status: 401, data: { code: '9998' } } } } }
  await assert.rejects(
    performRequest(always401, '/patients', {
      token: 'stale',
      onUnauthorized: async () => { loopRefreshCalls += 1; return 'still-stale' },
    }),
    (err) => err instanceof ApiError && err.status === 401,
  )
  assert.equal(loopRefreshCalls, 1)

  // 3. Auth endpoints never trigger onUnauthorized retry
  let authRouteRefreshCalls = 0
  for (const authPath of ['/auth/login', '/auth/refresh-token', '/auth/web-session', '/auth/logout', '/auth/change-password']) {
    await assert.rejects(
      performRequest(always401, authPath, {
        token: 't1',
        onUnauthorized: async () => { authRouteRefreshCalls += 1; return 't2' },
      }),
      (err) => err instanceof ApiError && err.status === 401,
    )
  }
  assert.equal(authRouteRefreshCalls, 0)

  // 4. Transient refresh failure (status 0 / 503) surfaces transient error, NOT 401 (preventing spurious signOut)
  await assert.rejects(
    performRequest(always401, '/workspace/counters', {
      token: 'stale',
      onUnauthorized: async () => { throw new ApiError(503) },
    }),
    (err) => err instanceof ApiError && err.status === 503,
  )

  // 5. X-Mayday-Web-Refreshable header is preserved on ApiError.webRefreshable
  const refreshable401 = {
    async request() {
      throw { response: { status: 401, headers: { 'x-mayday-web-refreshable': '1' }, data: { code: '9998' } } }
    },
  }
  await assert.rejects(
    performRequest(refreshable401, '/auth/web-session', { webSession: true }),
    (err) => err instanceof ApiError && err.status === 401 && err.webRefreshable === true,
  )
  await assert.rejects(
    performRequest(always401, '/auth/web-session', { webSession: true }),
    (err) => err instanceof ApiError && err.status === 401 && err.webRefreshable === false,
  )
})

test('S1-01/02/03/05: restoreWebSession falls back to POST /auth/refresh-token only when webRefreshable, and createSessionRefresher blocks cross-account swap, deduplicates refreshes, and avoids transient signOut', async () => {
  // 1a. Unauthenticated F5 (no X-Mayday-Web-Refreshable) must NOT hit POST /auth/refresh-token
  const guestCalls = []
  const fakeLocks = {
    async request(name, fn) { lockNames.push(name); return fn() },
  }
  const lockNames = []
  await assert.rejects(
    restoreWebSession({
      locks: fakeLocks,
      request: async (path, opts) => {
        guestCalls.push({ path, method: opts?.method || 'GET' })
        throw new ApiError(401)
      },
    }),
    (err) => err instanceof ApiError && err.status === 401,
  )
  assert.deepEqual(guestCalls, [{ path: '/auth/web-session', method: 'GET' }])

  // 1b. F5 after 15m with refresh cookie present (webRefreshable: true) -> fallback POST /auth/refresh-token under lock
  const mountCalls = []
  lockNames.length = 0
  const restored = await restoreWebSession({
    locks: fakeLocks,
    request: async (path, opts) => {
      mountCalls.push({ path, method: opts?.method || 'GET', webSession: opts?.webSession })
      if (path === '/auth/web-session') throw new ApiError(401, { webRefreshable: true })
      return { token: 'new-jwt', expires_in: 900, web_session_id: '77', can_refresh: true, user_info: { account_id: '1', staff_id: '2' } }
    },
  })
  assert.equal(restored.token, 'new-jwt')
  assert.deepEqual(lockNames, ['mayday-web-session-refresh'])
  assert.deepEqual(mountCalls, [
    { path: '/auth/web-session', method: 'GET', webSession: true },
    { path: '/auth/refresh-token', method: 'POST', webSession: true },
  ])

  // 2. Two concurrent 401 callers share ONE single-flight refresh; Tab 2 adopts rotated cookie from /auth/web-session without calling /refresh-token
  let session = createSession({
    token: 't1', expires_in: 900, web_session_id: '77', can_refresh: true,
    user_info: { account_id: '1', staff_id: '2' },
  }, 1000, 's1')
  let refreshPostCount = 0
  let signOutCount = 0
  const refresher = createSessionRefresher({
    getSession: () => session,
    locks: fakeLocks,
    request: async (path) => {
      if (path === '/auth/web-session') return { token: 't2-from-other-tab', expires_in: 900, web_session_id: '77', can_refresh: true }
      refreshPostCount += 1
      return { token: 't3', expires_in: 900, web_session_id: '77', can_refresh: true }
    },
    onRotated: (data, sid) => { session = applyRefreshedTokens(session, data, sid) },
    onAuthFailed: () => { signOutCount += 1 },
  })
  const [tokA, tokB] = await Promise.all([refresher.refresh('t1'), refresher.refresh('t1')])
  assert.equal(tokA, 't2-from-other-tab')
  assert.equal(tokB, 't2-from-other-tab')
  assert.equal(refreshPostCount, 0)
  assert.equal(signOutCount, 0)
  // Fast-path: late caller with already-stale failedToken gets new token without any network call
  assert.equal(await refresher.refresh('t1'), 't2-from-other-tab')

  // 2b. Cross-account / cross-session swap on POST /auth/refresh-token MUST reject 401, NOT install foreign token, and call onAuthFailed exactly once
  let foreignRotated = 0
  let foreignSignOuts = 0
  const crossAccountRefresher = createSessionRefresher({
    getSession: () => session,
    locks: fakeLocks,
    request: async (path) => {
      if (path === '/auth/web-session') throw new ApiError(401, { webRefreshable: true })
      return { token: 'user-B-jwt', expires_in: 900, web_session_id: '88', can_refresh: true, user_info: { account_id: '99', staff_id: '99' } }
    },
    onRotated: () => { foreignRotated += 1 },
    onAuthFailed: () => { foreignSignOuts += 1 },
  })
  await assert.rejects(crossAccountRefresher.refresh('t2-from-other-tab'), (err) => err instanceof ApiError && err.status === 401)
  assert.equal(foreignRotated, 0)
  assert.equal(foreignSignOuts, 1)
  assert.equal(session.token, 't2-from-other-tab')

  // 3. Transient network error (status 0) throws transient ApiError and does NOT call onAuthFailed
  const transientRefresher = createSessionRefresher({
    getSession: () => session,
    locks: fakeLocks,
    request: async (path) => {
      if (path === '/auth/web-session') throw new ApiError(401)
      throw new ApiError(0)
    },
    onRotated: () => {},
    onAuthFailed: () => { signOutCount += 1 },
  })
  await assert.rejects(transientRefresher.refresh('t2-from-other-tab'), (err) => err instanceof ApiError && err.status === 0)
  assert.equal(signOutCount, 0)

  // 4. Confirmed 401 from /auth/refresh-token triggers onAuthFailed once
  const fatalRefresher = createSessionRefresher({
    getSession: () => session,
    locks: fakeLocks,
    request: async () => { throw new ApiError(401) },
    onRotated: () => {},
    onAuthFailed: () => { signOutCount += 1 },
  })
  await assert.rejects(fatalRefresher.refresh('t2-from-other-tab'), (err) => err instanceof ApiError && err.status === 401)
  assert.equal(signOutCount, 1)

  // 5. SessionProvider updates activeSessionRef.current synchronously inside onRotated (before deferred setSession)
  const { readFile } = await import('node:fs/promises')
  const providerSrc = await readFile(new URL('../src/features/auth/SessionProvider.jsx', import.meta.url), 'utf8')
  assert.match(providerSrc, /onRotated:\s*\(data,\s*expectedSessionId\)\s*=>\s*\{\s*const next = applyRefreshedTokens\(activeSessionRef\.current/)
})

test('refreshable session remains active across tab sleep while non-refreshable session expires, and in-memory refresh_token adopts fresher cookie session first', async () => {
  const refreshable = createSession({
    token: 't1', refresh_token: 'r1', expires_in: 900, can_refresh: true,
    user_info: { account_id: '1', staff_id: '2' },
  }, 1000, 'session-refreshable')
  assert.equal(isSessionActive(refreshable, 9999999), true)

  const fakeLocks = { request: async (_name, fn) => fn() }
  let session = refreshable
  let refreshPostCount = 0
  const refresher = createSessionRefresher({
    getSession: () => session,
    locks: fakeLocks,
    request: async (path, options) => {
      if (path === '/auth/web-session') return { token: 't2-cookie', expires_in: 900, can_refresh: true }
      refreshPostCount += 1
      return { token: 't3-body', refresh_token: options?.data?.refresh_token ? 'r2' : null, expires_in: 900, can_refresh: true }
    },
    onRotated: (data, sid) => { session = applyRefreshedTokens(session, data, sid) },
    onAuthFailed: () => {},
  })
  assert.equal(await refresher.refresh('t1'), 't2-cookie')
  assert.equal(refreshPostCount, 0)
  assert.equal(session.token, 't2-cookie')
})
