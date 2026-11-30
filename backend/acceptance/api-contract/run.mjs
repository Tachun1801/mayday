import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs, safeJson, renderHtml } from './helpers.mjs';
import { openEnvironment, unsupported } from './environment.mjs';
import { authCases } from './auth.mjs';
import { accessCases } from './access.mjs';
import { recordCases } from './records.mjs';
import { clinicalCases } from './clinical.mjs';
import { trackingCases } from './tracking.mjs';
import { mediaCases } from './media.mjs';

const factories = { auth: authCases, access: accessCases, records: recordCases, clinical: clinicalCases, tracking: trackingCases, media: mediaCases };
let config;
try { config = parseArgs(process.argv.slice(2)); }
catch (error) { console.error(error.message); process.exit(2); }
const catalog = config.suites.flatMap((suite) => factories[suite](null).map(({ id, title }) => ({ suite, id, title })));
if (config.list) {
  console.log(JSON.stringify({ cases: catalog.length, suites: config.suites, catalog, unsupported }, null, 2));
} else {
  const report = { version: 1, runId: randomUUID(), startedAt: new Date().toISOString(),
    contract: '/api/v1 — current repository, not the external workbook API',
    evidence: 'Real Express HTTP and private PostgreSQL; in-memory fake media provider',
    suites: config.suites, fixtures: { patients: [], records: [] }, cases: [], unsupported };
  let ctx;
  try {
    ctx = await openEnvironment(config, report);
    for (const suite of config.suites) {
      // Separate real Express instances reset only process-local rate limiters.
      // All use the same verified pool, auth contract and real repositories.
      await ctx.resetLimiter();
      for (const scenario of factories[suite](ctx)) {
        const result = { id: scenario.id, suite, title: scenario.title, status: 'RUNNING', requests: [] };
        report.cases.push(result);
        ctx.requests = result.requests;
        const started = performance.now();
        await test(`${scenario.id} ${scenario.title}`, async (t) => {
          try { await scenario.run(); result.status = 'PASS'; }
          catch (error) {
            result.status = error.code === 'FIXTURE_BLOCKED' ? 'BLOCKED' : 'FAIL';
            result.reason = result.status === 'BLOCKED' ? 'Prerequisite fixture failed; not counted as PASS' : 'Assertion/request failed; inspect HTTP expected/actual evidence';
            if (typeof error.code === 'string' && /^[A-Z0-9_]+$/.test(error.code)) result.errorCode = error.code;
            if (result.status === 'BLOCKED') { t.skip(result.reason); process.exitCode = 1; }
            // eslint-disable-next-line preserve-caught-error -- Driver/provider causes may contain credentials or private SQL.
            else throw new Error(`${scenario.id}: ${result.reason}`);
          } finally { result.durationMs = Math.round(performance.now() - started); }
        });
      }
    }
  } catch (error) {
    report.environmentError = { status: 'BLOCKED', reason: 'Private DB preflight, required actors or suite setup failed; no fallback used',
      ...(typeof error.code === 'string' && /^[A-Z0-9_]+$/.test(error.code) ? { code: error.code } : {}) };
    const recorded = new Set(report.cases.map((item) => item.id));
    for (const item of catalog) if (!recorded.has(item.id)) report.cases.push({ ...item, status: 'BLOCKED', reason: report.environmentError.reason, durationMs: 0, requests: [] });
    process.exitCode = 1;
  } finally {
    if (ctx) {
      try { await ctx.close(); }
      catch { report.schemaUnchanged = false; report.teardownError = 'Could not verify schema or close environment'; }
    }
    report.finishedAt = new Date().toISOString();
    report.summary = { total: report.cases.length, passed: report.cases.filter((item) => item.status === 'PASS').length,
      failed: report.cases.filter((item) => item.status === 'FAIL').length, blocked: report.cases.filter((item) => item.status === 'BLOCKED').length,
      unsupported: unsupported.length, schemaUnchanged: report.schemaUnchanged ?? null };
    report.status = report.summary.failed || report.summary.blocked || report.schemaUnchanged !== true ? 'FAIL' : 'PASS';
    if (report.status === 'FAIL') process.exitCode = 1;
    try {
      const json = safeJson(report, ctx?.secrets || new Set());
      const html = renderHtml(report);
      // HTML is built only from the already checked report and escaped text.
      await mkdir(config.outDir, { recursive: true });
      await writeFile(resolve(config.outDir, `${report.runId}.json`), json);
      await writeFile(resolve(config.outDir, `${report.runId}.html`), html);
      console.log(JSON.stringify({ status: report.status, ...report.summary, reportId: report.runId }));
    } catch { console.error('Report output failed or contained secrets; refusing output'); process.exitCode = 1; }
  }
}
