import { resolve } from 'node:path';

export const SUITES = ['auth', 'access', 'records', 'clinical', 'tracking', 'media'];
export function parseArgs(argv, env = process.env) {
  const result = { list: false, run: false, scratchDir: '', outDir: resolve('acceptance-results'), suites: [...SUITES] };
  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index];
    if (name === '--list') result.list = true;
    else if (name === '--run-isolated-pg') result.run = true;
    else if (['--scratch-dir', '--out-dir', '--suite'].includes(name)) {
      const value = argv[++index];
      if (!value || value.startsWith('--')) throw new Error('Missing CLI argument');
      if (name === '--suite') result.suites = [...new Set(value.split(','))];
      else result[name === '--scratch-dir' ? 'scratchDir' : 'outDir'] = resolve(value);
    } else throw new Error('Unknown CLI argument');
  }
  if (result.suites.some((suite) => !SUITES.includes(suite))) throw new Error('Unknown suite');
  if (!result.list && (!result.run || !result.scratchDir || env.MAYDAY_ISOLATED_PG_HARNESS !== '1')) {
    throw new Error('Explicit opt-in required: --run-isolated-pg, --scratch-dir and MAYDAY_ISOLATED_PG_HARNESS=1');
  }
  return result;
}

export function validateTarget(databaseUrl, manifest) {
  try {
    const uri = new URL(databaseUrl);
    if (!['postgres:', 'postgresql:'].includes(uri.protocol) || uri.hostname !== '127.0.0.1' || uri.port !== '5432' ||
        uri.pathname !== '/mayday_test_20261129_2238' || decodeURIComponent(uri.username) !== 'mayday_app_20261129_2238' ||
        manifest.target?.dbName !== uri.pathname.slice(1) || manifest.target?.appUser !== decodeURIComponent(uri.username) ||
        Number(manifest.target?.port) !== 5432 || (uri.search && uri.search !== '?sslmode=disable') || uri.hash) throw new Error();
  } catch { throw new Error('Refusing unverified private database target'); }
}

export function safeJson(value, secrets) {
  const text = JSON.stringify(value, null, 2);
  if ([...secrets].some((secret) => typeof secret === 'string' && secret.length > 0 && text.includes(secret)) ||
      /Authorization[^\n]{0,8}Bearer\s+\S+|Bearer\s+[A-Za-z0-9_.-]{20,}|postgres(?:ql)?:\/\/|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(text)) {
    throw new Error('Refusing report containing secret material');
  }
  return text;
}
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export function renderHtml(report) {
  return `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Mayday API test report</title>
<style>body{font:16px system-ui;margin:2rem auto;padding:0 1rem;max-width:1200px;color:#172b3a}table{border-collapse:collapse;width:100%}td,th{text-align:left;border:1px solid #ccc;padding:.6rem}th{background:#eaf1f7}.FAIL,.BLOCKED{color:#9e1717}.PASS{color:#176135}small{color:#49576a}</style>
<h1>Mayday — API integration tests</h1><p>Run: ${escape(report.runId)}</p><p>${escape(JSON.stringify(report.summary))}</p>
<p>Backend/SQL thật trên DB riêng. Provider ảnh: adapter giả trong memory. Fixture được giữ lại; schema bất biến.</p>
<table><thead><tr><th>Case</th><th>Suite</th><th>Kiểm tra</th><th>Kết quả</th><th>ms</th><th>Chi tiết</th></tr></thead><tbody>${report.cases.map((item) => `<tr><td>${escape(item.id)}</td><td>${escape(item.suite)}</td><td>${escape(item.title)}</td><td class="${escape(item.status)}">${escape(item.status)}</td><td>${escape(item.durationMs)}</td><td>${escape(item.reason || '')}<details><summary>HTTP assertions</summary><pre>${escape(JSON.stringify(item.requests || [], null, 2))}</pre></details></td></tr>`).join('')}</tbody></table>
<h2>Chưa hỗ trợ — không tính PASS</h2><ul>${report.unsupported.map((item) => `<li>${escape(item)}</li>`).join('')}</ul></html>`;
}
