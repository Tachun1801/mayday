import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

test('RolePicker loads the full roles contract and renders over 20 choices without pagination', async () => {
  const toPosix = (value) => value.replace(/\\/g, '/')
  const sourceRoot = toPosix(fileURLToPath(new URL('../src/', import.meta.url)))
  const entry = toPosix(fileURLToPath(new URL('./render-fixture.js', import.meta.url)))
  const temporary = await mkdtemp(join(tmpdir(), 'mayday-role-picker-'))
  try {
    const result = await build({
      configFile: false, logLevel: 'silent', define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/') }, ssr: { noExternal: true },
      plugins: [react(), {
        name: 'role-picker-resource-fixture', enforce: 'pre',
        resolveId(id) {
          if (id === 'role-resource') return '\0role-resource'
          if (toPosix(id).endsWith('/use-resource.js')) return '\0role-resource'
        },
        load(id) {
          if (id === '\0role-resource') return `
            export let state = { data: null, error: null, loading: false }
            let request
            export function getRequest() { return request }
            export function configure(next) { state = next }
            export function useResource(path, options) { request = { path, ...options }; return state }
          `
          if (toPosix(id) === entry) return `
            export { createElement } from 'react'
            export { renderToStaticMarkup } from 'react-dom/server'
            export { RoleManagementPanel } from ${JSON.stringify(`${sourceRoot}features/admin/RoleManagementPanel.jsx`)}
            export { RolePicker } from ${JSON.stringify(`${sourceRoot}shared/ui/CatalogPickers.jsx`)}
            export { SessionContext } from ${JSON.stringify(`${sourceRoot}shared/session/context.js`)}
            export { configure, getRequest } from 'role-resource'
          `
        },
      }],
      build: { ssr: entry, write: false, rollupOptions: { output: { codeSplitting: false } } },
    })
    const modulePath = join(temporary, 'fixture.mjs')
    await writeFile(modulePath, result.output.find((item) => item.type === 'chunk' && item.isEntry).code)
    const ui = await import(pathToFileURL(modulePath).href)
    const render = (allowedActions = ['permissions.read'], props = {}, component = ui.RolePicker) => ui.renderToStaticMarkup(
      ui.createElement(ui.SessionContext.Provider, { value: { session: { user: { allowed_actions: allowedActions } } } },
        ui.createElement(component, props)),
    )
    ui.configure({ data: Array.from({ length: 25 }, (_, i) => ({ id: String(i + 1), name: `role_${i + 1}`, display_name: `Vai trò ${i + 1}` })) })
    const html = render(['permissions.read'], { defaultValue: '25' })
    assert.deepEqual(ui.getRequest(), { path: '/roles', enabled: true })
    assert.equal((html.match(/<option /g) || []).length, 26)
    assert.match(html, /value="25" selected="">#25 · Vai trò 25/)
    assert.doesNotMatch(html, /pagination|Trang|trang/)
    const management = render(['permissions.read'], { refreshKey: 3 }, ui.RoleManagementPanel)
    assert.deepEqual(ui.getRequest(), { path: '/roles', refreshKey: 3 })
    assert.equal((management.match(/<option /g) || []).length, 26)
    assert.match(management, /Chọn vai trò để quản lý/)
    assert.doesNotMatch(management, /<table|pagination|Trang/)
    for (const [state, message] of [
      [{ loading: true }, /Đang tải dữ liệu/],
      [{ data: [] }, /Chưa có vai trò/],
      [{ data: {} }, /không hợp lệ/],
      [{ error: 'Không tải được vai trò' }, /role="alert"/],
    ]) {
      ui.configure(state)
      assert.match(render(['permissions.read'], {}, ui.RoleManagementPanel), message)
    }
    assert.doesNotMatch(render([]), /<select/)
    assert.equal(ui.getRequest().enabled, false)
    for (const state of [{ loading: true }, { data: [] }, { error: 'Không tải được vai trò' }]) {
      ui.configure(state)
      assert.match(render(['permissions.read'], { defaultValue: '25' }), /<input[^>]*name="role_id"[^>]*value="25"/)
    }
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
})
