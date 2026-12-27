import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

let ui
let temporary

before(async () => {
  const result = await build({
    configFile: false,
    plugins: [react()],
    logLevel: 'silent',
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/') },
    ssr: { noExternal: true },
    build: {
      ssr: fileURLToPath(new URL('./render-fixture.js', import.meta.url)),
      write: false,
      rollupOptions: { output: { codeSplitting: false } },
    },
  })
  const chunk = result.output.find((item) => item.type === 'chunk' && item.isEntry)
  temporary = await mkdtemp(join(tmpdir(), 'mayday-phase2-analytics-'))
  const modulePath = join(temporary, 'fixture.mjs')
  await writeFile(modulePath, chunk.code)
  ui = await import(pathToFileURL(modulePath).href)
})

after(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
})

function render(component, props, session = null) {
  const h = ui.createElement
  const store = ui.createRecoveryStore({ accountId: session?.user?.account_id || 'test-acc' })
  return ui.renderToStaticMarkup(
    h(
      ui.MemoryRouter,
      null,
      h(
        ui.SessionContext.Provider,
        { value: { session, signOut() {} } },
        h(ui.RecoveryContext.Provider, { value: store }, h(ui[component], props)),
      ),
    ),
  )
}

test('Workspace renders /analytics nav link for authorized clinical/admin staff and hides it when staff lacks records.read, facilities.read, and accounts.read', () => {
  const doctorHtml = render('Workspace', {}, {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: {
      staff_id: '7',
      role_name: 'bac_si',
      full_name: 'BS. Minh',
      allowed_actions: ['records.read'],
    },
  })
  assert.match(doctorHtml, /href="\/analytics"/)
  assert.match(doctorHtml, /Thống kê/)

  const catalogOnlyHtml = render('Workspace', {}, {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: {
      staff_id: '8',
      full_name: 'Dược sĩ Khoa Dược',
      allowed_actions: ['catalogs.read', 'catalogs.write'],
    },
  })
  assert.doesNotMatch(catalogOnlyHtml, /href="\/analytics"/)
})

test('AnalyticsPage renders SVG Donut/Bar charts for clinical_cohort & branch_operations and safely handles null branches or synthetic { items: [] } responses', () => {
  assert.equal(typeof ui.AnalyticsPage, 'function')

  const staffSession = {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: {
      staff_id: '7',
      role_name: 'bac_si',
      full_name: 'BS. Minh',
      allowed_actions: ['records.read', 'facilities.read'],
    },
  }

  const fullHtml = render('AnalyticsPage', {
    initialData: {
      generated_at: '2026-12-18T03:00:00Z',
      clinical_cohort: {
        total_assigned_records: 10,
        records_by_type: { CAP: 3, MAN: 6, TUY_CHINH: 1 },
        records_by_status: { draft: 1, in_progress: 7, completed: 2 },
        chronic_subtypes: {
          by_main_diagnosis: { CSU: 3, 'CSU + CIndU': 2, CIndU: 1 },
          by_csu_subgroup: { 'CSU Type IIb': 3, 'CSU Type I': 2 },
        },
        disease_control: {
          uas7_bands: {
            band_0: 1,
            band_1_6: 1,
            band_7_15: 2,
            band_16_27: 1,
            band_28_42: 1,
            note: 'Dải điểm tham chiếu mô tả theo đánh giá bác sĩ gần nhất (P07)',
          },
          uct_control: { controlled_gte_12: 3, uncontrolled_lt_12: 2, total_assessed: 5 },
        },
        treatment_ladder: [
          { step_code: 'BUOC_1_SGAH1_CHUAN', item_count: 5 },
          { step_code: 'BUOC_3_OMALIZUMAB', item_count: 2 },
        ],
        diary_adherence: {
          total_cycles: 4,
          full_7_day_cycles: 3,
          partial_cycles: 1,
          avg_valid_days: 6.25,
        },
        red_flag_alerts_count: 2,
      },
      branch_operations: {
        branch_summary: {
          branch_id: '1',
          branch_name: 'Cơ sở 1 - Da liễu Trung ương',
          total_departments: 4,
          total_rooms: 12,
          active_staff_count: 18,
          active_records_count: 47,
          pending_queue_count: 3,
        },
        departments_workload: [
          {
            department_id: '10',
            department_name: 'Khoa Dị ứng - Miễn dịch lâm sàng',
            department_type: 'LAM_SANG',
            room_count: 4,
            staff_count: 7,
            visit_count: 68,
          },
        ],
        lab_turnaround: {
          waiting_requests: 5,
          partial_requests: 2,
          completed_requests: 19,
          urgent_open_requests: 1,
          avg_turnaround_hours: 3.45,
        },
        classification_concordance: {
          total_confirmed: 20,
          matched_count: 18,
          mismatched_count: 2,
          concordance_rate_pct: 90,
        },
      },
    },
  }, staffSession)

  assert.match(fullHtml, /<svg/)
  assert.match(fullHtml, /CSU Type IIb/)
  assert.match(fullHtml, /Bước 3 · Phối hợp Omalizumab/)
  assert.match(fullHtml, /6\.25/)
  assert.match(fullHtml, /Cơ sở 1 - Da liễu Trung ương/)
  assert.match(fullHtml, /Khoa Dị ứng - Miễn dịch lâm sàng/)
  assert.match(fullHtml, /90%/)

  // Review Focus #5: synthetic { items: [], total: 0 } or null branches render cleanly without crashing
  const fallbackHtml = render('AnalyticsPage', { initialData: { items: [], total: 0 } }, staffSession)
  assert.match(fallbackHtml, /Phân tích Lâm sàng/)
})

test('OpenApiExplorerPanel filters endpoints and displays response codes, while SystemStatus without staff session renders only /health status card', () => {
  assert.equal(typeof ui.OpenApiExplorerPanel, 'function')
  assert.equal(typeof ui.SystemStatus, 'function')

  // Unauthenticated / patient SystemStatus renders ONLY /health status card
  const publicStatusHtml = render('SystemStatus', {}, null)
  assert.match(publicStatusHtml, /<h1[^>]*id="status-heading"/)
  assert.match(publicStatusHtml, /Trạng thái hệ thống/)
  assert.doesNotMatch(publicStatusHtml, /Trình tra cứu Hợp đồng API/i)

  const explorerHtml = render('OpenApiExplorerPanel', {
    initialTag: 'Clinical',
    initialMethod: 'GET',
    initialKeyword: 'analytics',
    initialSpec: {
      info: { openapi: '3.0.3', title: 'DrMayDay API', version: '2.0.0' },
      total_paths: 165,
      tags_summary: [
        { tag: 'Clinical', count: 52 },
        { tag: 'Auth', count: 14 },
      ],
      paths: {
        '/api/v1/analytics/overview': {
          get: {
            tags: ['Clinical'],
            summary: 'Tổng quan thống kê lâm sàng & vận hành chi nhánh',
            responses: { '200': { description: '1000 OK' }, '403': { description: '1009 Permission denied' } },
          },
        },
        '/api/v1/auth/sessions': {
          get: {
            tags: ['Auth'],
            summary: 'Danh sách phiên đăng nhập cá nhân',
            responses: { '200': { description: '1000 OK' } },
          },
        },
      },
    },
  }, {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: { staff_id: '7', full_name: 'BS. Minh' },
  })

  assert.match(explorerHtml, /\/api\/v1\/analytics\/overview/)
  assert.match(explorerHtml, /1009/)
  assert.doesNotMatch(explorerHtml, /\/api\/v1\/auth\/sessions/)

  // S3-15: OpenApiExplorerPanel renders expandable details with requestBody example and parameters
  const postExplorerHtml = render('OpenApiExplorerPanel', {
    initialSpec: {
      info: { openapi: '3.0.3', title: 'DrMayDay API', version: '2.0.0' },
      total_paths: 1,
      tags_summary: [{ tag: 'Auth', count: 1 }],
      paths: {
        '/api/v1/auth/signup': {
          post: {
            tags: ['Auth'],
            summary: 'Public patient registration',
            parameters: [{ name: 'X-Demo', in: 'header', required: false }],
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: { type: 'object' },
                  example: { username: 'bn_demo', phone: '0912345678' },
                },
              },
            },
            responses: { '201': { description: 'Created' } },
          },
        },
      },
    },
  }, {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: { staff_id: '7', full_name: 'BS. Minh' },
  })
  assert.match(postExplorerHtml, /<details class="openapi-op-card">/)
  assert.match(postExplorerHtml, /Mẫu Request body \(JSON\)/)
  assert.match(postExplorerHtml, /bn_demo/)
  assert.match(postExplorerHtml, /X-Demo \(header\)/)

  // Review Focus #5: synthetic { items: [] } fallback does not crash OpenApiExplorerPanel
  const fallbackExplorerHtml = render('OpenApiExplorerPanel', {
    initialSpec: { items: [], total: 0 },
  }, {
    token: 'synthetic',
    expiresAt: Date.now() + 900000,
    user: { staff_id: '7', full_name: 'BS. Minh' },
  })
  assert.match(fallbackExplorerHtml, /Trình tra cứu Hợp đồng API/i)
})
