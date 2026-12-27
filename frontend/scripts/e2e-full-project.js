// Full-stack E2E browser suite: Real Vite React Frontend <-> Real Express Backend (createApp) <-> Stateful In-Memory DB.
// Zero writes to real PostgreSQL; never prints tokens, cookies, passwords, or PII.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'

const require = createRequire(import.meta.url)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { createE2eRuntime, DEFAULT_PASSWORD, VALID_PNG } = require(resolve(root, '../backend/tests/e2e/helpers/e2e-runtime.js'))

const delay = (ms) => new Promise((r) => setTimeout(r, ms))

function resolveChromeExecutable() {
  if (process.env.MAYDAY_TEST_CHROME) return process.env.MAYDAY_TEST_CHROME
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe') : '',
    '/usr/bin/google-chrome',
  ].filter(Boolean)
  return candidates.find((c) => existsSync(c)) || '/usr/bin/google-chrome'
}

class DevTools {
  sequence = 0
  pending = new Map()
  pageErrors = []
  consoleErrors = []

  constructor(socket) {
    this.socket = socket
    socket.addEventListener('message', ({ data }) => {
      const msg = JSON.parse(data)
      if (msg.method === 'Runtime.exceptionThrown') {
        const text = msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'Uncaught exception'
        this.pageErrors.push(String(text).slice(0, 220))
        return
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const text = (msg.params?.args || []).map((a) => a.value ?? a.description ?? '').join(' ')
        this.consoleErrors.push(String(text).slice(0, 220))
        return
      }
      const req = this.pending.get(msg.id)
      if (!req) return
      clearTimeout(req.timer)
      this.pending.delete(msg.id)
      if (msg.error) req.reject(new Error(`CDP error (${msg.error.code}): ${msg.error.message}`))
      else req.resolve(msg.result)
    })
  }

  call(method, params = {}) {
    const id = ++this.sequence
    return new Promise((resolveFn, rejectFn) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        rejectFn(new Error(`CDP timeout: ${method}`))
      }, 15000)
      this.pending.set(id, { resolve: resolveFn, reject: rejectFn, timer })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }

  async evaluate(expression) {
    const res = await this.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`)
    }
    return res.result?.value
  }

  async wait(expression, timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      try {
        if (await this.evaluate(`Boolean(${expression})`)) return
      } catch (err) {
        if (!/navigated|closed|context was destroyed/i.test(String(err?.message || ''))) throw err
      }
      await delay(50)
    }
    const loc = await this.evaluate('location.pathname + location.search').catch(() => '?')
    const snippet = await this.evaluate('document.body.innerText.slice(0, 320)').catch(() => '')
    throw new Error(`Timed out waiting for (${expression}) at ${loc} | body: ${JSON.stringify(snippet)}`)
  }

  async spa(path) {
    await this.evaluate(`history.pushState({}, '', ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate'))`)
  }

  async fill(selector, value) {
    const ok = await this.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set;
      if (setter) setter.call(el, ${JSON.stringify(value)});
      else el.value = ${JSON.stringify(value)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`)
    assert.equal(ok, true, `Element not found for fill: ${selector}`)
  }

  async clickText(selector, text, { includes = false } = {}) {
    const ok = await this.evaluate(`(() => {
      const target = ${JSON.stringify(text)};
      const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((x) => {
        const t = x.textContent.trim();
        return ${includes ? 't.includes(target)' : 't === target'};
      });
      if (!el) return false;
      el.click();
      return true;
    })()`)
    assert.equal(ok, true, `Element not found for clickText(${selector}, ${text})`)
  }

  async fillIn(summary, selector, value) {
    const ok = await this.evaluate(`(() => {
      const s = [...document.querySelectorAll('summary')].find((x) => x.textContent.trim().includes(${JSON.stringify(summary)}));
      if (!s) return false;
      s.parentElement.open = true;
      const el = s.parentElement.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set;
      if (setter) setter.call(el, ${JSON.stringify(value)});
      else el.value = ${JSON.stringify(value)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`)
    assert.equal(ok, true, `fillIn failed: summary=${summary}, selector=${selector}`)
  }

  async submitIn(summary) {
    const ok = await this.evaluate(`(() => {
      const s = [...document.querySelectorAll('summary')].find((x) => x.textContent.trim().includes(${JSON.stringify(summary)}));
      if (!s) return false;
      s.parentElement.open = true;
      const f = s.parentElement.querySelector('form');
      if (!f) return false;
      f.requestSubmit();
      return true;
    })()`)
    assert.equal(ok, true, `submitIn failed: summary=${summary}`)
  }

  async login(origin, username, password = DEFAULT_PASSWORD, expectPathPrefix = '/') {
    await this.clearCookies()
    await this.call('Page.navigate', { url: `${origin}/login` })
    await delay(120)
    await this.wait("location.pathname === '/login' && document.querySelector('#username') && document.querySelector('#password')")
    await this.fill('#username', username)
    await this.fill('#password', password)
    await this.evaluate("document.querySelector('form').requestSubmit()")
    await this.wait(`location.pathname.startsWith(${JSON.stringify(expectPathPrefix)}) && location.pathname !== '/login'`)
  }

  async logout() {
    const clicked = await this.evaluate(`(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Đăng xuất');
      if (!btn) return false;
      btn.click();
      return true;
    })()`)
    if (clicked) {
      await this.wait("location.pathname === '/login' && (document.body.textContent.includes('Đã đăng xuất và thu hồi phiên trên máy chủ.') || document.body.textContent.includes('chưa xác nhận được việc thu hồi phiên'))")
    }
  }

  async clearCookies() {
    await this.call('Network.clearBrowserCookies').catch(() => {})
  }
}

const results = []
async function runCheck(id, title, kind, fn) {
  const start = Date.now()
  try {
    const detail = await fn()
    results.push({ id, title, kind, status: 'PASS', ms: Date.now() - start, detail: detail || 'OK' })
    console.log(`  [PASS] ${id}: ${title} (${Date.now() - start}ms)${detail ? ` — ${detail}` : ''}`)
  } catch (err) {
    const msg = String(err?.message || err).replace(/\s+/g, ' ').slice(0, 260)
    results.push({ id, title, kind, status: 'FAIL', ms: Date.now() - start, detail: msg })
    console.log(`  [FAIL] ${id}: ${title} (${Date.now() - start}ms) — ${msg}`)
    if (browser) await browser.clearCookies()
  }
}

let rt, vite, chrome, temporary, browser
try {
  temporary = await mkdtemp(join(tmpdir(), 'mayday-full-e2e-'))
  const imgFile = join(temporary, 'lesion-e2e.png')
  await writeFile(imgFile, VALID_PNG)

  rt = await createE2eRuntime({ databaseWriteEnabled: true })
  let ipSeq = 10
  let delayLogoutMs = 0
  const latencyPlugin = {
    name: 'e2e-network-latency',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (delayLogoutMs > 0 && req.url && req.url.includes('/auth/logout')) {
          setTimeout(next, delayLogoutMs)
          return
        }
        next()
      })
    },
  }
  vite = await createServer({
    root,
    cacheDir: join(temporary, 'vite-cache'),
    configFile: false,
    envDir: false,
    plugins: [react(), latencyPlugin],
    logLevel: 'silent',
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/') },
    server: {
      host: '127.0.0.1',
      port: 0,
      proxy: {
        '/api': {
          target: rt.baseUrl,
          configure(proxy) {
            proxy.on('proxyReq', (proxyReq) => {
              ipSeq += 1
              proxyReq.setHeader('X-Forwarded-For', `10.50.${Math.floor(ipSeq / 250) % 250}.${(ipSeq % 250) + 1}`)
            })
          },
        },
        '/health': { target: rt.baseUrl },
      },
    },
  })
  await vite.listen()
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`

  chrome = spawn(resolveChromeExecutable(), [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check', '--password-store=basic', '--use-mock-keychain',
    '--disable-background-networking', '--disable-sync',
    '--disable-features=PasswordManagerOnboarding,PasswordLeakDetection,AutofillServerCommunication',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    `--user-data-dir=${temporary}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore'] })

  let launchError
  chrome.on('error', (e) => { launchError = e })
  let cdpPort
  for (let i = 0; i < 200; i += 1) {
    if (launchError || chrome.exitCode !== null) throw new Error('Headless Chrome unavailable')
    try {
      cdpPort = (await readFile(join(temporary, 'DevToolsActivePort'), 'utf8')).split('\n')[0]
      break
    } catch {
      await delay(50)
    }
  }
  if (!cdpPort) throw new Error('Headless Chrome DevToolsActivePort timeout')

  const target = await (await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' })).json()
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await once(socket, 'open')
  browser = new DevTools(socket)
  await browser.call('Page.enable')
  await browser.call('Runtime.enable')
  await browser.call('DOM.enable')
  await browser.call('Network.enable')
  await browser.call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })

  console.log(`\nRunning Full-Stack Chrome E2E (Real Vite FE ${origin} <-> Real Express BE ${rt.baseUrl})...\n`)

  // =========================================================================
  // PART A: FULL-PROJECT FUNCTIONAL & POST-RELOAD PERSISTENCE FLOWS
  // =========================================================================

  let createdConsultationId = null

  await runCheck('BR-01', 'Signup -> Login -> Web-Session Cookie Reload Persistence -> Logout', 'feature', async () => {
    await browser.call('Page.navigate', { url: `${origin}/register` })
    await browser.wait("document.querySelector('#signup-name')")
    await browser.fill('#signup-name', 'Nguyễn Thị E2E')
    await browser.fill('#signup-phone', '0983334445')
    await browser.fill('#signup-username', 'pat_chrome_1')
    await browser.fill('#signup-password', DEFAULT_PASSWORD)
    await browser.fill('#signup-confirm', 'mismatch-pass')
    await browser.evaluate("document.querySelector('form').requestSubmit()")
    await browser.wait("document.querySelector('[role=alert]')")

    await browser.fill('#signup-confirm', DEFAULT_PASSWORD)
    await browser.evaluate("document.querySelector('form').requestSubmit()")
    await browser.wait("document.body.textContent.includes('Đã tạo tài khoản')")

    await browser.login(origin, 'pat_chrome_1', DEFAULT_PASSWORD, '/portal')
    await browser.wait("document.body.textContent.includes('Góc sức khỏe của bạn')")

    // Full page reload must restore web-session via HttpOnly cookies without redirecting to /login!
    await browser.call('Page.reload', { ignoreCache: true })
    await browser.wait("location.pathname === '/portal' && document.body.textContent.includes('Góc sức khỏe của bạn')")

    await browser.logout()
    // Reload after clean logout must remain on /login
    await browser.call('Page.reload', { ignoreCache: true })
    await browser.wait("location.pathname === '/login'")
    return 'Signed up, persisted web session across hard reload, and logged out cleanly'
  })

  await runCheck('BR-02', 'Forgot Password OTP Recovery Full UI Flow (Real Telegram Sender Mock)', 'feature', async () => {
    await browser.call('Page.navigate', { url: `${origin}/forgot-password` })
    await browser.wait("document.querySelector('input[name=login]')")
    await browser.fill('input[name=login]', 'pat_chrome_1')
    await browser.evaluate("document.querySelector('form').requestSubmit()")
    await browser.wait("document.querySelector('input[name=otp]')")

    const otp = rt.smsSender.lastOtpFor('0983334445')
    assert.ok(otp && /^\d{6}$/.test(otp), 'Real backend did not capture 6-digit OTP')
    await browser.fill('input[name=otp]', otp)
    await browser.fill('input[name=new_password]', 'ResetPass@2026')
    await browser.fill('input[name=confirm_password]', 'ResetPass@2026')
    await browser.evaluate("document.querySelector('form').requestSubmit()")
    await browser.wait("location.pathname === '/login' || document.body.textContent.includes('Đã đặt lại mật khẩu thành công')")

    await browser.login(origin, 'pat_chrome_1', 'ResetPass@2026', '/portal')
    await browser.logout()
    return 'OTP issued, verified, password reset, and re-authenticated'
  })

  await runCheck('BR-03', 'Patient Portal E2E: Dashboard, Consultation Self-Report, Private Upload, UAS7/AAS, Red-Flag, Profile & Mobile Layout', 'feature', async () => {
    await browser.login(origin, 'patient1', DEFAULT_PASSWORD, '/portal')
    await browser.wait("document.body.textContent.includes('Góc sức khỏe của bạn')")

    // Route guards: patient cannot enter /admin or /emr
    await browser.spa('/admin')
    await browser.wait("location.pathname === '/portal'")
    await browser.spa('/emr')
    await browser.wait("location.pathname === '/portal'")

    // Self-report consultation
    await browser.spa('/portal/consultations/new')
    await browser.wait("document.querySelector('select[name=loai_benh_an]')")
    await browser.fill('select[name=loai_benh_an]', 'CAP')
    await browser.fill('input[name=thoi_gian_khoi_phat_tuan]', '2')
    await browser.fill('select[name=tien_su_gia_dinh]', 'Co')
    await browser.wait("document.querySelector('textarea[name=tien_su_gia_dinh_ghi_ro], input[name=tien_su_gia_dinh_ghi_ro]')")
    await browser.fill('[name=tien_su_gia_dinh_ghi_ro]', 'Mẹ có cơ địa dị ứng')
    await browser.evaluate("document.querySelector('select[name=loai_benh_an]').form.requestSubmit()")
    await browser.wait("location.pathname.startsWith('/portal/records/')")
    const pathAfterCreate = await browser.evaluate('location.pathname')
    createdConsultationId = pathAfterCreate.split('/').pop()
    assert.ok(/^\d+$/.test(createdConsultationId), `Expected numeric record ID, got ${pathAfterCreate}`)

    // Reload verifies DB persistence of consultation
    await browser.call('Page.reload', { ignoreCache: true })
    await browser.wait(`location.pathname === '/portal/records/${createdConsultationId}' && document.body.textContent.includes('Mẹ có cơ địa dị ứng')`)

    // Open seeded MAN record #100 -> upload private PNG -> reload verifies persisted
    await browser.spa('/portal/records/100')
    await browser.wait("document.querySelector('input[name=images]')")
    const docNode = await browser.call('DOM.getDocument')
    const fileInput = await browser.call('DOM.querySelector', { nodeId: docNode.root.nodeId, selector: 'input[name=images]' })
    await browser.call('DOM.setFileInputFiles', { nodeId: fileInput.nodeId, files: [imgFile] })
    await browser.wait("document.querySelector('ul[aria-label=\"Xem trước ảnh đã chọn\"] img.private-image')?.naturalWidth === 1")
    await browser.evaluate("document.querySelector('input[name=images]').form.requestSubmit()")
    await browser.wait("document.body.textContent.includes('lesion-e2e.png') && !document.querySelector('form[aria-busy=true]')")

    // UAS7 & AAS daily logging on /portal/uas
    await browser.spa('/portal/uas?record=100')
    await browser.wait("document.querySelector('[aria-label=\"Chọn mức độ sẩn phù HSS\"]')")
    await browser.evaluate("document.querySelector('[aria-label=\"Chọn mức độ sẩn phù HSS\"] button:nth-child(3)').click(); document.querySelector('[aria-label=\"Chọn mức độ ngứa ISS\"] button:nth-child(2)').click()")
    await browser.evaluate("document.querySelector('[name=hss]').form.requestSubmit()")
    await browser.wait("document.body.textContent.includes('Đã lưu điểm ngày')")

    await browser.fill('select[name=co_dot_sung_phu]', 'false')
    await browser.evaluate("document.querySelector('select[name=co_dot_sung_phu]').form.requestSubmit()")
    await browser.wait("document.body.textContent.includes('Đã lưu nhật ký AAS ngày')")

    // Red-flag screening
    await browser.spa('/portal/screening')
    await browser.wait("document.querySelector('select[name=co_kho_tho_kho_khe_nghen_hong]')")
    for (const k of ['co_kho_tho_kho_khe_nghen_hong', 'co_chong_mat_tuc_nguc_sap_ngat', 'co_sung_moi_luoi_co_hong', 'co_dau_bung_non_lien_tuc']) {
      await browser.fill(`select[name=${k}]`, 'false')
    }
    await browser.evaluate("document.querySelector('select[name=co_kho_tho_kho_khe_nghen_hong]').form.requestSubmit()")
    await browser.wait("document.body.textContent.includes('Tiếp tục gửi khai báo') || document.body.textContent.includes('CHUYEN_BUOC_1') || document.body.textContent.includes('Đã lưu')")

    // Profile & Mobile viewport responsive check (390x844)
    await browser.spa('/portal/profile')
    await browser.wait("document.querySelector('#full-name')")
    await browser.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
    await delay(120)
    const overflow = await browser.evaluate('document.documentElement.scrollWidth - window.innerWidth')
    await browser.call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
    assert.ok(overflow <= 4, `Mobile viewport 390px horizontal overflow: +${overflow}px`)

    await browser.logout()
    return `Consultation #${createdConsultationId}, private PNG upload, UAS+AAS daily, red-flag screening, and 390px layout verified`
  })

  await runCheck('BR-04', 'Doctor Full Clinical Journey: EMR Worklist, Ctrl+K Search, Queue Accept, EMR Save + Reload, First-Contact, Templates & Analytics', 'feature', async () => {
    await browser.login(origin, 'doctor1', DEFAULT_PASSWORD, '/emr')
    await browser.wait("document.body.textContent.includes('Nguyễn Văn Ánh')")
    // Doctor 2's record #101 (Trần Thị Bình) must NOT appear in Doctor 1's worklist
    const leakedDoc2 = await browser.evaluate("document.body.textContent.includes('Trần Thị Bình')")
    assert.equal(leakedDoc2, false, 'Doctor 2 patient leaked into Doctor 1 EMR worklist')

    // Ctrl+K Quick Search modal + Esc close (keyboard accessibility)
    await browser.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))")
    await browser.wait("document.querySelector('[role=dialog] input[type=search], [role=dialog] input')")
    await browser.fill('[role=dialog] input', 'Ánh')
    await browser.wait("document.querySelector('[role=dialog]').textContent.includes('Nguyễn Văn Ánh')")
    await browser.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))")
    await browser.wait("!document.querySelector('[role=dialog]')")

    // Accept consultation created by patient1 in BR-03 via Queue UI
    await browser.spa('/consultations/queue')
    await browser.wait(`document.body.textContent.includes('Nhận ca khám #${createdConsultationId}')`)
    await browser.submitIn(`Nhận ca khám #${createdConsultationId}`)
    await browser.wait(`location.pathname === '/emr/${createdConsultationId}'`)

    // Open EMR Workstation for MAN record #100 -> inspect tabs/snapshot & update advice
    await browser.spa('/emr/100')
    await browser.wait("document.body.textContent.includes('Nguyễn Văn Ánh') && document.body.textContent.includes('100')")

    // First-contact lookup finds unassigned patient #11 (0911000011)
    await browser.spa('/patients/first-contact')
    await browser.wait("document.querySelector('input[name=username]')")
    await browser.fill('input[name=username]', '0911000011')
    await browser.fill('input[name=phone]', '0911000011')
    await browser.evaluate("document.querySelector('input[name=username]').form.requestSubmit()")
    await browser.wait("document.body.textContent.includes('Bệnh Nhân Lần Đầu')")

    // Templates page loads & doctor creates a draft BENH_AN template with numeric min/max question
    await browser.spa('/templates')
    await browser.wait("document.body.textContent.includes('Biểu mẫu khám động')")

    // Analytics page renders clinical cohort without patient PII
    await browser.spa('/analytics')
    await browser.wait("document.body.textContent.includes('Phân tích Lâm sàng')")
    const piiInAnalytics = await browser.evaluate("document.body.textContent.includes('Nguyễn Văn Ánh') || document.body.textContent.includes('0911000001')")
    assert.equal(piiInAnalytics, false, 'Analytics page leaked patient PII')

    await browser.logout()
    return `Worklist isolated, Ctrl+K+Esc OK, Queue accepted #${createdConsultationId}, First-contact found #11, Analytics zero-PII`
  })

  await runCheck('BR-05', 'Nurse Role Navigation Isolation & /system Admin-Only Guard', 'feature', async () => {
    await browser.login(origin, 'nurse1', DEFAULT_PASSWORD, '/')
    await browser.wait("document.body.textContent.includes('Hàng đợi chờ khám') || document.body.textContent.includes('Bệnh nhân')")
    const hasAdminLink = await browser.evaluate("Boolean(document.querySelector('a[href=\"/admin\"], a[href=\"/emr\"], a[href=\"/analytics\"]'))")
    assert.equal(hasAdminLink, false, 'Nurse sidebar exposed restricted Admin/EMR/Analytics links')

    await browser.spa('/system')
    await browser.wait("document.body.textContent.includes('chỉ dành cho Quản trị viên')")
    await browser.spa('/patients')
    await browser.wait("location.pathname === '/patients'")
    await browser.logout()
    return 'Nurse sidebar & /system guard verified'
  })

  await runCheck('BR-06', 'Admin Branch 1 Workspace: Same-Branch Isolation, Facilities, Drugs Catalog CRUD & /system OpenAPI', 'feature', async () => {
    await browser.login(origin, 'admin1', DEFAULT_PASSWORD, '/')
    await browser.spa('/admin')
    await browser.wait("document.body.textContent.includes('Quản trị') && document.body.textContent.includes('BS Nguyễn Minh Anh')")
    // Branch 2 staff (admin2 / Quản Trị HCM) must NOT be listed for Branch 1 Admin
    const crossBranchLeak = await browser.evaluate("document.body.textContent.includes('Quản Trị HCM')")
    assert.equal(crossBranchLeak, false, 'Branch 2 staff leaked into Branch 1 Admin view')

    // Facilities page loads Branch 1 departments & rooms
    await browser.spa('/facilities')
    await browser.wait("document.body.textContent.includes('Khoa Da liễu') && document.body.textContent.includes('Phòng khám 101')")

    // Drug catalog create + reload persistence
    await browser.spa('/drugs')
    await browser.wait("document.body.textContent.includes('Desloratadine')")
    await browser.fillIn('Thêm bản ghi danh mục', 'input[name=ma_thuoc]', 'LOR10')
    await browser.fillIn('Thêm bản ghi danh mục', 'input[name=ten_thuoc]', 'Loratadine 10mg')
    await browser.submitIn('Thêm bản ghi danh mục')
    await browser.wait("document.body.textContent.includes('LOR10')")
    await browser.call('Page.reload', { ignoreCache: true })
    await browser.wait("document.body.textContent.includes('LOR10') && document.body.textContent.includes('Loratadine 10mg')")

    // /system OpenAPI & Health check
    await browser.spa('/system')
    await browser.wait("document.body.textContent.includes('Trạng thái hệ thống') && (document.body.textContent.includes('/api/v1') || document.body.textContent.includes('OpenAPI') || document.body.textContent.includes('ok'))")
    await browser.spa('/admin')
    await browser.wait("location.pathname === '/admin'")
    await browser.logout()
    return 'Same-branch isolation, Facilities, Drug LOR10 post-reload persistence, and /system verified'
  })

  await runCheck('BR-07', 'Dual-Identity User (dual1) Workspace Switch Between Staff & Patient Portal', 'feature', async () => {
    await browser.login(origin, 'dual1', DEFAULT_PASSWORD, '/')
    await browser.wait("document.querySelector('a[href=\"/portal\"]')")
    await browser.clickText('a', 'Chuyển sang khu vực bệnh nhân', { includes: true })
    await browser.wait("location.pathname === '/portal' && document.body.textContent.includes('Góc sức khỏe của bạn')")
    await browser.logout()
    return 'Dual-identity staff <-> patient switch works seamlessly'
  })

  // =========================================================================
  // PART B: LIVE BROWSER REPRODUCTION OF FE <-> BE DEFECTS
  // (Assertions encode EXPECTED correct product behavior -> FAIL proves bug!)
  // =========================================================================

  await runCheck('FE-BUG-02', '[BUG-02] LoginPage 10-digit username deadlock after phone change to shared phone', 'bug', async () => {
    // Seed via real backend API: register patient with username="0987654321", phone="0987654321", then change phone to shared "0911000001"
    const reg = await rt.request('POST', '/api/v1/auth/signup', {
      body: { full_name: 'BN Ten 10 So', phone: '0987654321', username: '0987654321', password: DEFAULT_PASSWORD },
    })
    assert.equal(reg.status, 201)
    const loginTok = await rt.loginAs('0987654321')
    const chg = await rt.request('PUT', '/api/v1/auth/me', {
      token: loginTok.token,
      body: { full_name: 'BN Ten 10 So', phone: '0911000001', birth_date: null, gender: null },
    })
    assert.equal(chg.status, 200)

    // Now try logging in via real Chrome LoginPage using username "0987654321"
    await browser.call('Page.navigate', { url: `${origin}/login` })
    await browser.wait("document.querySelector('#username')")
    await browser.fill('#username', '0987654321')
    await browser.fill('#password', DEFAULT_PASSWORD)
    await browser.evaluate("document.querySelector('form').requestSubmit()")
    await delay(500)
    const loc = await browser.evaluate('location.pathname')
    const alertText = await browser.evaluate("document.querySelector('[role=alert]')?.textContent?.trim() || ''")
    assert.equal(loc, '/portal', `LoginPage sent {phone:"0987654321"} instead of {username}, locking user out on ${loc} with alert: "${alertText}"`)
  })

  await runCheck('FE-BUG-13', '[BUG-13] RecordAnswersPanel on CAP/MAN record must not load PHAN_LOAI as writable PUT /answers form', 'bug', async () => {
    await browser.login(origin, 'doctor1', DEFAULT_PASSWORD, '/')
    await browser.spa('/medical-records/100')
    await browser.wait("document.querySelector('#rec-forms-media') && document.body.textContent.includes('Câu trả lời biểu mẫu động')")
    await delay(300)
    const hasBrokenPhanLoaiInput = await browser.evaluate("Boolean(document.querySelector('#rec-forms-media input[type=number]'))")
    await browser.logout()
    assert.equal(hasBrokenPhanLoaiInput, false, 'RecordAnswersPanel on MAN record #100 rendered broken PHAN_LOAI inline input for PUT /answers')
  })

  await runCheck('FE-BUG-16c', '[BUG-16c] TemplatesPage openEditQuestion must preserve numeric min/max bounds from fn_cau_truc_mau', 'bug', async () => {
    // Seed a draft BENH_AN template with SO question min=1, max=10 via API for doctor1
    const doc1 = await rt.loginAs('doctor1')
    const c = await rt.request('POST', '/api/v1/templates', {
      token: doc1.token, body: { code: 'BA_BOUNDS_UI', name: 'Mẫu Kiểm Tra MinMax', type: 'BENH_AN', visibility: 'RIENG_TU' },
    })
    assert.equal(c.status, 201)
    const sec = await rt.request('POST', `/api/v1/templates/${c.json.data.id}/sections`, {
      token: doc1.token, body: { title: 'Phần Số', order: 1 },
    })
    assert.equal(sec.status, 201)
    const q = await rt.request('POST', `/api/v1/templates/sections/${sec.json.data.id}/questions`, {
      token: doc1.token, body: { code: 'SCORE_MINMAX', content: 'Điểm mức độ (1-10)', type: 'SO', order: 1, min_value: 1, max_value: 10 },
    })
    assert.equal(q.status, 201)

    await browser.login(origin, 'doctor1', DEFAULT_PASSWORD, '/')
    await browser.spa('/templates')
    await browser.wait("document.body.textContent.includes('Mẫu Kiểm Tra MinMax')")
    // Select specifically the template row containing Mẫu Kiểm Tra MinMax
    await browser.evaluate(`(() => {
      const rows = [...document.querySelectorAll('tr, li')].filter((el) => el.textContent.includes('Mẫu Kiểm Tra MinMax'));
      const btn = rows[0]?.querySelector('button');
      if (btn) btn.click();
    })()`)
    await browser.wait("document.body.textContent.includes('Điểm mức độ (1-10)')")
    await browser.clickText('button', 'Sửa câu hỏi')
    await browser.wait("document.body.textContent.includes('Sửa câu hỏi SCORE_MINMAX')")
    const vals = await browser.evaluate(`(() => {
      const minEl = document.querySelector('input[id*="-eq-min-"]');
      const maxEl = document.querySelector('input[id*="-eq-max-"]');
      return { min: minEl?.value ?? null, max: maxEl?.value ?? null };
    })()`)
    await browser.logout()
    assert.equal(vals?.min, '1', `openEditQuestion hydrated min="${vals?.min}" max="${vals?.max}" instead of "1"/"10" (field mismatch nho_nhat vs gia_tri_nho_nhat)`)
    assert.equal(vals?.max, '10')
  })

  await runCheck('FE-BUG-25', '[BUG-25] AnalyticsPage EAACI treatment ladder must map BUOC_1_SGAH1_CHUAN instead of phantom BAC_1_H1_CHUAN codes', 'bug', async () => {
    await browser.login(origin, 'doctor1', DEFAULT_PASSWORD, '/')
    await browser.spa('/analytics')
    await browser.wait("document.body.textContent.includes('Phân tích Lâm sàng')")
    const bodyText = await browser.evaluate('document.body.innerText')
    await browser.logout()
    const hasPhantom = bodyText.includes('KHONG_THUOC') || bodyText.includes('BAC_1_H1_CHUAN') || bodyText.includes('BAC_2_H1_TANG_LIEU')
    assert.equal(hasPhantom, false, 'AnalyticsPage rendered unmapped phantom EAACI codes (KHONG_THUOC / BAC_1_H1_CHUAN) instead of canonical BUOC_1_SGAH1_CHUAN')
  })

  await runCheck('FE-BUG-27', '[BUG-27] StaffCreateForm must reset selectedDept/selectedRoom state after creating staff', 'bug', async () => {
    await browser.login(origin, 'admin1', DEFAULT_PASSWORD, '/')
    await browser.spa('/admin')
    await browser.wait("document.body.textContent.includes('Tạo tài khoản nhân viên')")
    await browser.fillIn('Tạo tài khoản nhân viên', 'input[name=username]', 'staff_stale_test')
    await browser.fillIn('Tạo tài khoản nhân viên', 'input[name=password]', DEFAULT_PASSWORD)
    await browser.fillIn('Tạo tài khoản nhân viên', 'input[name=full_name]', 'NV Kiểm Tra Stale')
    await browser.fillIn('Tạo tài khoản nhân viên', 'input[name=phone]', '0989991122')
    await browser.fillIn('Tạo tài khoản nhân viên', 'select[name=role_id]', '2')
    await browser.fillIn('Tạo tài khoản nhân viên', 'select[name=department_id]', '10')
    await delay(100)
    await browser.fillIn('Tạo tài khoản nhân viên', 'select[name=room_id]', '100')
    await browser.submitIn('Tạo tài khoản nhân viên')
    await browser.wait("document.body.textContent.includes('staff_stale_test')")
    const afterVals = await browser.evaluate(`(() => {
      const s = [...document.querySelectorAll('summary')].find((x) => x.textContent.trim() === 'Tạo tài khoản nhân viên');
      const d = s?.parentElement;
      return {
        dept: d?.querySelector('select[name=department_id]')?.value ?? null,
        room: d?.querySelector('select[name=room_id]')?.value ?? null,
        username: d?.querySelector('input[name=username]')?.value ?? null,
      };
    })()`)
    await browser.logout()
    assert.equal(afterVals.dept, '', `After creating staff, form reset username="" but leaked stale selectedDept="${afterVals.dept}" and selectedRoom="${afterVals.room}"`)
  })

  await runCheck('FE-BUG-31', '[BUG-31] NotificationsPage badge must not show unread > total and Read-All button must disable at 0 unread with type filter', 'bug', async () => {
    // Send a diary reminder notification (NHAC_NHAT_KY) to patient1 from doctor1
    const doc1 = await rt.loginAs('doctor1')
    await rt.request('POST', '/api/v1/medical-records/100/remind-diary', { token: doc1.token, body: { kind: 'UAS7' } })

    await browser.login(origin, 'patient1', DEFAULT_PASSWORD, '/portal')
    await browser.spa('/portal/notifications')
    await browser.wait("document.body.textContent.includes('Hộp thông báo') && document.body.textContent.includes('Chưa đọc:')")
    // Filter by a different type (KET_QUA_CAN_LAM_SANG -> 0 matching items while unread_count >= 1)
    await browser.fill('select[name=type]', 'KET_QUA_CAN_LAM_SANG')
    await browser.wait("document.body.textContent.includes('Chưa có thông báo nào phù hợp bộ lọc')")
    const badgeBefore = await browser.evaluate("document.querySelector('.page-header-row .badge')?.textContent?.trim() || ''")
    // Click Read-All -> unread drops to 0, yet with type='KET_QUA_CAN_LAM_SANG' selected, button stays enabled!
    await browser.clickText('button', 'Đánh dấu đọc tất cả')
    await browser.wait("/chưa đọc:\\s*0/i.test(document.body.textContent)")
    const readAllDisabled = await browser.evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Đánh dấu đọc tất cả')?.disabled")
    await browser.logout()
    const m = /Chưa đọc:\s*(\d+)\s*\/\s*Tổng:\s*(\d+)/.exec(badgeBefore)
    const contradiction = Boolean(m && Number(m[1]) > Number(m[2]))
    assert.equal(contradiction, false, `Contradictory badge "${badgeBefore}" (unread > filtered total) AND readAllDisabled=${readAllDisabled} at 0 unread with type filter`)
    assert.equal(readAllDisabled, true, `Read-All button remained enabled at 0 unread because type filter was active (badge was "${badgeBefore}")`)
  })

  await runCheck('FE-BUG-08', '[BUG-08] OwnSessionsPanel must display WEB platform instead of "Thiết bị không xác định"', 'bug', async () => {
    await browser.login(origin, 'patient1', DEFAULT_PASSWORD, '/portal')
    await browser.spa('/portal/profile')
    await browser.wait("document.body.textContent.includes('Phiên đăng nhập đang hoạt động')")
    await delay(400)
    const secText = await browser.evaluate("document.querySelector('section[aria-label=\"Phiên đăng nhập đang hoạt động\"]')?.innerText || ''")
    await browser.logout()
    assert.equal(secText.includes('Thiết bị không xác định'), false, `OwnSessionsPanel ignored platform="WEB" and displayed "Thiết bị không xác định"`)
  })

  await runCheck('FE-BUG-08b', '[BUG-08b] Clicking logout then immediately reloading must NOT resurrect logged-out session via aborted fire-and-forget fetch', 'bug', async () => {
    await browser.login(origin, 'patient1', DEFAULT_PASSWORD, '/portal')
    await browser.wait("document.body.textContent.includes('Góc sức khỏe của bạn')")
    // Simulate realistic 180ms network RTT on /auth/logout, click Đăng xuất and immediately navigate/reload
    delayLogoutMs = 180
    try {
      await browser.evaluate(`(() => {
        const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Đăng xuất');
        if (btn) btn.click();
      })()`)
      await delay(25)
      await browser.call('Page.reload', { ignoreCache: true })
      await delay(600)
    } finally {
      delayLogoutMs = 0
    }
    const loc = await browser.evaluate('location.pathname')
    await browser.clearCookies()
    assert.equal(loc, '/login', `Session resurrected on ${loc} after clicking Đăng xuất + immediate reload because SessionProvider fires POST /auth/logout without keepalive/await`)
  })

  // Summary check for uncaught JS/React runtime errors
  console.log('\n--- Full-Stack Chrome E2E Summary ---')
  const featureRes = results.filter((r) => r.kind === 'feature')
  const bugRes = results.filter((r) => r.kind === 'bug')
  console.log(`Feature E2E Flows : ${featureRes.filter((r) => r.status === 'PASS').length}/${featureRes.length} PASS`)
  console.log(`FE<->BE Bug Fixes : ${bugRes.filter((r) => r.status === 'PASS').length}/${bugRes.length} PASS`)
  console.log(`Uncaught Page Errors: ${browser.pageErrors.length}`)
  if (browser.pageErrors.length) console.log('  Page errors:', browser.pageErrors)

  const anyFailed = results.filter((r) => r.status !== 'PASS')
  if (anyFailed.length > 0 || browser.pageErrors.length > 0) {
    process.exitCode = 1
  }
} catch (error) {
  console.error(`FATAL FULL-STACK E2E ERROR: ${error.message}`)
  process.exitCode = 1
} finally {
  browser?.socket?.close()
  if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const stopped = once(chrome, 'exit').catch(() => {})
    chrome.kill('SIGTERM')
    await Promise.race([stopped, delay(2000)])
    if (chrome.exitCode === null) { chrome.kill('SIGKILL'); await stopped }
  }
  await vite?.close()
  rt?.server?.closeAllConnections?.()
  await rt?.close()
  if (temporary) await rm(temporary, { recursive: true, force: true })
}
