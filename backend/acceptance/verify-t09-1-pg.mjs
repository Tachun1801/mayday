import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

// Fail-closed: never allow ambient DATABASE_URL or backend/.env fallback.
delete process.env.DATABASE_URL;

function parseArgs(argv) {
  const out = { runIsolatedPg: false, scratchDir: '', outFile: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--run-isolated-pg') out.runIsolatedPg = true;
    else if (arg === '--scratch-dir' && argv[i + 1]) {
      out.scratchDir = argv[i + 1];
      i += 1;
    } else if (arg === '--out' && argv[i + 1]) {
      out.outFile = argv[i + 1];
      i += 1;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (!args.runIsolatedPg || process.env.MAYDAY_ISOLATED_PG_HARNESS !== '1' || !args.scratchDir) {
  console.error(
    'Refusing to run: requires MAYDAY_ISOLATED_PG_HARNESS=1, --run-isolated-pg and --scratch-dir <dir>.',
  );
  process.exit(2);
}

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const bcrypt = require('bcryptjs');
const { createApp } = require('../src/app/app');
const { DEFAULT_ACTION_PERMISSIONS } = require('../src/config/auth');

const scratchDir = resolve(args.scratchDir);
const secrets = JSON.parse(await readFile(resolve(scratchDir, 'local_secrets.json'), 'utf8'));
const actors = JSON.parse(await readFile(resolve(scratchDir, 'test_actors.json'), 'utf8'));
const manifest = JSON.parse(await readFile(resolve(scratchDir, 'manifest.json'), 'utf8'));

// Static URI validation before opening any socket.
assert.equal(typeof secrets.databaseUrl, 'string');
const uri = new URL(secrets.databaseUrl);
assert.ok(['postgres:', 'postgresql:'].includes(uri.protocol), 'Invalid DB protocol');
assert.equal(uri.hostname, '127.0.0.1', 'Harness only permits IPv4 loopback 127.0.0.1');
assert.equal(Number(uri.port), 5432, 'Harness only permits local port 5432');
assert.equal(Number(uri.port), Number(manifest.target?.port), 'Port mismatch with manifest');

const dbName = uri.pathname.replace(/^\//, '');
const dbUser = decodeURIComponent(uri.username);
assert.match(dbName, /^mayday_test_\d{8}_\d{4}$/, 'Database name must match mayday_test_<run_id>');
assert.equal(dbName, manifest.target?.dbName, 'Database name mismatch with manifest');
assert.match(dbUser, /^mayday_app_\d{8}_\d{4}$/, 'Database user must match mayday_app_<run_id>');
assert.equal(dbUser, manifest.target?.appUser, 'Database user mismatch with manifest');

const TRACKED_TABLES = [
  'nguoi',
  'benhnhan',
  'nhanvien',
  'taikhoan',
  'vaitro',
  'hosobenhan',
  'benhanmaydayman',
  'phienkham',
  'phienkhamman',
  'chukytheodoiuas7',
  'nhatkyuashangngay',
  'danhgiamucdohoatdongbenh',
];

const TRACKED_SEQUENCES = [
  'nguoi_ma_nguoi_seq',
  'taikhoan_ma_tai_khoan_seq',
  'vaitro_ma_vai_tro_seq',
  'hosobenhan_ma_ho_so_seq',
  'phienkham_ma_phien_kham_seq',
  'chukytheodoiuas7_ma_chu_ky_seq',
  'nhatkyuashangngay_ma_nhat_ky_uas_seq',
  'danhgiamucdohoatdongbenh_ma_danh_gia_hoat_dong_seq',
];

async function snapshotReadOnly(client) {
  await client.query('BEGIN TRANSACTION READ ONLY');
  try {
    const { rows: [identity] } = await client.query(`
      SELECT
        current_database() AS current_database,
        current_user AS current_user,
        host(inet_server_addr()) AS server_addr,
        inet_server_port()::int AS server_port,
        current_setting('transaction_read_only') AS transaction_read_only,
        (
          SELECT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
          FROM pg_roles WHERE rolname = current_user
        ) AS has_admin_privs
    `);
    assert.equal(identity.current_database, manifest.target.dbName);
    assert.equal(identity.current_user, manifest.target.appUser);
    assert.ok(['127.0.0.1', '::1'].includes(identity.server_addr));
    assert.equal(identity.server_port, 5432);
    assert.equal(identity.transaction_read_only, 'on');
    assert.equal(identity.has_admin_privs, false);

    const tableCounts = {};
    for (const table of TRACKED_TABLES) {
      const { rows: [row] } = await client.query(`SELECT count(*)::int AS total FROM public.${table}`);
      tableCounts[table] = row.total;
    }

    const sequences = {};
    for (const seq of TRACKED_SEQUENCES) {
      const { rows: [row] } = await client.query(
        `SELECT last_value::text AS last_value, is_called FROM public.${seq}`,
      );
      sequences[seq] = row;
    }
    await client.query('COMMIT');
    return { identity, tableCounts, sequences };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

const client = new Client({ connectionString: secrets.databaseUrl });
await client.connect();

let server;
const cases = [];
function recordCase(id, description, expected, actual) {
  assert.deepEqual(actual, expected, `Case ${id} failed`);
  cases.push({ id, description, expected, actual, status: 'PASS' });
}

try {
  const beforeSnapshot = await snapshotReadOnly(client);

  const txPool = {
    query: (text, params) => client.query(text, params),
    connect: async () => ({ query: (t, p) => client.query(t, p), release: () => {} }),
  };

  await client.query('BEGIN');
  try {
    const pHash = await bcrypt.hash(actors.password, 4);
    const suffix = String(Date.now() % 1000000);

    const { rows: [pRow] } = await client.query(
      `INSERT INTO public.nguoi (ho_ten, so_dien_thoai, gioi_tinh)
       VALUES ('Verify T09-1 Patient', '0900009999', 'Nu') RETURNING ma_nguoi::text AS id`,
    );
    await client.query(`INSERT INTO public.benhnhan (ma_benh_nhan) VALUES ($1)`, [pRow.id]);
    const pUsername = `verify_t09_1_p_${suffix}`;
    await client.query(
      `INSERT INTO public.taikhoan (ma_nguoi, ten_dang_nhap, mat_khau_ma_hoa, ma_vai_tro, trang_thai_hoat_dong)
       VALUES ($1, $2, $3, 4, true)`,
      [pRow.id, pUsername, pHash],
    );

    const { rows: [noUasRole] } = await client.query(
      `INSERT INTO public.vaitro (ten_vai_tro, ten_hien_thi)
       VALUES ($1, 'Verify No UAS') RETURNING ma_vai_tro::text AS id`,
      [`verify_no_uas_${suffix}`],
    );
    const { rows: [noUasStaff] } = await client.query(
      `INSERT INTO public.nguoi (ho_ten, so_dien_thoai, gioi_tinh)
       VALUES ('No UAS Staff', '0900008888', 'Nam') RETURNING ma_nguoi::text AS id`,
    );
    await client.query(
      `INSERT INTO public.nhanvien (ma_nhan_vien, ma_chi_nhanh) VALUES ($1, 1)`,
      [noUasStaff.id],
    );
    const noUasUser = `verify_no_uas_user_${suffix}`;
    await client.query(
      `INSERT INTO public.taikhoan (ma_nguoi, ten_dang_nhap, mat_khau_ma_hoa, ma_vai_tro, trang_thai_hoat_dong)
       VALUES ($1, $2, $3, $4, true)`,
      [noUasStaff.id, noUasUser, pHash, noUasRole.id],
    );

    const d1Id = actors.staff.DOCTOR_A1.personId;
    const d2Id = actors.staff.DOCTOR_A2.personId;
    await client.query(
      `INSERT INTO public.benhnhan (ma_benh_nhan) VALUES ($1) ON CONFLICT DO NOTHING`,
      [d1Id],
    );

    // R1 assigned to D1 with TWO visits (lan_kham_thu 1 and 2) to test join-multiplication prevention
    const { rows: [r1] } = await client.query(
      `INSERT INTO public.hosobenhan (ma_benh_nhan, loai_benh_an, trang_thai)
       VALUES ($1, 'MAN', 'in_progress') RETURNING ma_ho_so::text AS id`,
      [pRow.id],
    );
    await client.query(`INSERT INTO public.benhanmaydayman (ma_ho_so) VALUES ($1)`, [r1.id]);
    const { rows: [v1a] } = await client.query(
      `INSERT INTO public.phienkham (ma_ho_so, ma_bac_si, loai_benh_an, ngay_kham, lan_kham_thu)
       VALUES ($1, $2, 'MAN', '2026-11-20', 1) RETURNING ma_phien_kham::text AS id`,
      [r1.id, d1Id],
    );
    await client.query(`INSERT INTO public.phienkhamman (ma_phien_kham) VALUES ($1)`, [v1a.id]);
    const { rows: [v1b] } = await client.query(
      `INSERT INTO public.phienkham (ma_ho_so, ma_bac_si, loai_benh_an, ngay_kham, lan_kham_thu)
       VALUES ($1, $2, 'MAN', '2026-11-25', 2) RETURNING ma_phien_kham::text AS id`,
      [r1.id, d1Id],
    );
    await client.query(`INSERT INTO public.phienkhamman (ma_phien_kham) VALUES ($1)`, [v1b.id]);

    // R2 assigned to D2 with 1 visit
    const { rows: [r2] } = await client.query(
      `INSERT INTO public.hosobenhan (ma_benh_nhan, loai_benh_an, trang_thai)
       VALUES ($1, 'MAN', 'in_progress') RETURNING ma_ho_so::text AS id`,
      [pRow.id],
    );
    await client.query(`INSERT INTO public.benhanmaydayman (ma_ho_so) VALUES ($1)`, [r2.id]);
    const { rows: [v2a] } = await client.query(
      `INSERT INTO public.phienkham (ma_ho_so, ma_bac_si, loai_benh_an, ngay_kham, lan_kham_thu)
       VALUES ($1, $2, 'MAN', '2026-11-22', 1) RETURNING ma_phien_kham::text AS id`,
      [r2.id, d2Id],
    );
    await client.query(`INSERT INTO public.phienkhamman (ma_phien_kham) VALUES ($1)`, [v2a.id]);

    const { rows: [c1] } = await client.query(
      `INSERT INTO public.chukytheodoiuas7 (ma_benh_nhan, ngay_bat_dau, ngay_ket_thuc)
       VALUES ($1, '2026-11-18', '2026-11-24') RETURNING ma_chu_ky::text AS id`,
      [pRow.id],
    );
    const { rows: [c2] } = await client.query(
      `INSERT INTO public.chukytheodoiuas7 (ma_benh_nhan, ngay_bat_dau, ngay_ket_thuc)
       VALUES ($1, '2026-11-10', '2026-11-16') RETURNING ma_chu_ky::text AS id`,
      [pRow.id],
    );
    const { rows: [c3] } = await client.query(
      `INSERT INTO public.chukytheodoiuas7 (ma_benh_nhan, ngay_bat_dau, ngay_ket_thuc)
       VALUES ($1, '2026-11-01', '2026-11-07') RETURNING ma_chu_ky::text AS id`,
      [pRow.id],
    );

    for (const [cycleId, recId, day, dayNum, status] of [
      [c1.id, r1.id, '2026-11-18', 1, 'HOP_LE'],
      [c1.id, r1.id, '2026-11-19', 2, 'HOP_LE'],
      [c1.id, r1.id, '2026-11-20', 3, 'HOP_LE'],
      [c1.id, r1.id, '2026-11-21', 4, 'KHONG_HOP_LE'],
      [c1.id, r2.id, '2026-11-22', 5, 'HOP_LE'],
      [c1.id, r2.id, '2026-11-23', 6, 'HOP_LE'],
      [c2.id, r2.id, '2026-11-10', 1, 'HOP_LE'],
      [c2.id, r2.id, '2026-11-11', 2, 'HOP_LE'],
      [c3.id, null, '2026-11-01', 1, 'HOP_LE'],
    ]) {
      await client.query(
        `INSERT INTO public.nhatkyuashangngay
          (ma_chu_ky, ma_ho_so_man, ma_benh_nhan, ngay_cham_diem, ngay_thu_may_trong_chu_ky, diem_san_phu_hss, diem_ngua_iss, trang_thai_ngay)
         VALUES ($1, $2, $3, $4, $5, 1, 2, $6)`,
        [cycleId, recId, pRow.id, day, dayNum, status],
      );
    }

    const { rows: [a1] } = await client.query(
      `INSERT INTO public.danhgiamucdohoatdongbenh
        (ma_phien_kham_man, du_du_lieu_7_ngay, ma_nguoi_danh_gia, hss7_san_phu_khong_dung_thuoc, iss7_ngua_khong_dung_thuoc, uas7_tong_khong_dung_thuoc, ghi_chu)
       VALUES ($1, false, $2, 3, 6, 9, 'R1 assessment') RETURNING ma_danh_gia_hoat_dong::text AS id`,
      [v1a.id, d1Id],
    );
    const { rows: [a2] } = await client.query(
      `INSERT INTO public.danhgiamucdohoatdongbenh
        (ma_phien_kham_man, du_du_lieu_7_ngay, ma_nguoi_danh_gia, hss7_san_phu_khong_dung_thuoc, iss7_ngua_khong_dung_thuoc, uas7_tong_khong_dung_thuoc, ghi_chu)
       VALUES ($1, false, $2, 2, 4, 6, 'R2 assessment') RETURNING ma_danh_gia_hoat_dong::text AS id`,
      [v2a.id, d2Id],
    );

    await client.query('SET CONSTRAINTS ALL IMMEDIATE');

    const app = createApp({
      pool: txPool,
      authConfig: {
        jwtSecret: secrets.jwtSecret,
        actionPermissions: DEFAULT_ACTION_PERMISSIONS,
        patientSignupRoleId: '4',
      },
    });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;

    async function loginAs(username) {
      const res = await fetch(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: actors.password }),
      });
      assert.equal(res.status, 200);
      return (await res.json()).data;
    }

    const d1Auth = await loginAs(actors.staff.DOCTOR_A1.username);
    const d2Auth = await loginAs(actors.staff.DOCTOR_A2.username);
    const dBAuth = await loginAs(actors.staff.DOCTOR_B.username);
    const noUasAuth = await loginAs(noUasUser);
    const pAuth = await loginAs(pUsername);

    const getJson = async (path, token) => {
      const res = await fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json();
      return { status: res.status, code: body.code || null, data: body.data || null };
    };

    recordCase(
      'T01A-PG-01',
      'Login populates allowed_actions alongside permissions and returns empty array for ungranted role',
      {
        d1HasUasRead: true,
        d1DualIdentity: true,
        noUasAllowedActions: [],
      },
      {
        d1HasUasRead: d1Auth.user_info.allowed_actions.includes('uas.read'),
        d1DualIdentity: Boolean(d1Auth.user_info.patient_id && d1Auth.user_info.staff_id),
        noUasAllowedActions: noUasAuth.user_info.allowed_actions,
      },
    );

    const d1Cycles = await getJson(`/patients/${pRow.id}/uas-cycles`, d1Auth.token);
    recordCase(
      'T09-1-PG-01',
      'Doctor D1 with 2 visits on R1 sees only cycle C1 with valid day count 3 (not multiplied to 6, excludes R2 and unlinked C3)',
      { status: 200, code: '1000', cycles: [[c1.id, 3]] },
      {
        status: d1Cycles.status,
        code: d1Cycles.code,
        cycles: d1Cycles.data.items.map((x) => [x.ma_chu_ky, x.so_ngay_hop_le]),
      },
    );

    const d2Cycles = await getJson(`/patients/${pRow.id}/uas-cycles`, d2Auth.token);
    recordCase(
      'T09-1-PG-02',
      'Doctor D2 assigned to R2 sees C1=2 and C2=2, excluding R1 and unlinked C3',
      { status: 200, code: '1000', cycles: [[c1.id, 2], [c2.id, 2]] },
      {
        status: d2Cycles.status,
        code: d2Cycles.code,
        cycles: d2Cycles.data.items.map((x) => [x.ma_chu_ky, x.so_ngay_hop_le]),
      },
    );

    const pCycles = await getJson(`/patients/${pRow.id}/uas-cycles`, pAuth.token);
    recordCase(
      'T09-1-PG-03',
      'Patient owner sees full v_chukytheodoiuas7 cycles and counts including unlinked C3',
      { status: 200, code: '1000', cycles: [[c1.id, 5], [c2.id, 2], [c3.id, 1]] },
      {
        status: pCycles.status,
        code: pCycles.code,
        cycles: pCycles.data.items.map((x) => [x.ma_chu_ky, x.so_ngay_hop_le]),
      },
    );

    const d1R1Cycles = await getJson(`/medical-records/${r1.id}/uas-cycles`, d1Auth.token);
    const d1R2Cycles = await getJson(`/medical-records/${r2.id}/uas-cycles`, d1Auth.token);
    recordCase(
      'T09-1-PG-04',
      'Record-scoped uas-cycles returns R1 cycles for D1 (count=3) and 404/4001 on unassigned R2',
      { r1Status: 200, r1Cycles: [[c1.id, 3]], r2Status: 404, r2Code: '4001' },
      {
        r1Status: d1R1Cycles.status,
        r1Cycles: d1R1Cycles.data.items.map((x) => [x.ma_chu_ky, x.so_ngay_hop_le]),
        r2Status: d1R2Cycles.status,
        r2Code: d1R2Cycles.code,
      },
    );

    const d1R1Assess = await getJson(`/medical-records/${r1.id}/uas-assessments`, d1Auth.token);
    const d1R2Assess = await getJson(`/medical-records/${r2.id}/uas-assessments`, d1Auth.token);
    const d2R2Assess = await getJson(`/medical-records/${r2.id}/uas-assessments`, d2Auth.token);
    const d2R1Assess = await getJson(`/medical-records/${r1.id}/uas-assessments`, d2Auth.token);
    const pR1Assess = await getJson(`/medical-records/${r1.id}/uas-assessments`, pAuth.token);
    recordCase(
      'T09-1-PG-05',
      'Record-scoped uas-assessments isolates A1 on R1 and A2 on R2 across D1, D2 and patient owner',
      {
        d1R1: [a1.id],
        d1R2Status: 404,
        d2R2: [a2.id],
        d2R1Status: 404,
        pR1: [a1.id],
      },
      {
        d1R1: d1R1Assess.data.items.map((x) => x.ma_danh_gia_hoat_dong),
        d1R2Status: d1R2Assess.status,
        d2R2: d2R2Assess.data.items.map((x) => x.ma_danh_gia_hoat_dong),
        d2R1Status: d2R1Assess.status,
        pR1: pR1Assess.data.items.map((x) => x.ma_danh_gia_hoat_dong),
      },
    );

    const dBCycles = await getJson(`/patients/${pRow.id}/uas-cycles`, dBAuth.token);
    const dBR1Cycles = await getJson(`/medical-records/${r1.id}/uas-cycles`, dBAuth.token);
    const dBR1Assess = await getJson(`/medical-records/${r1.id}/uas-assessments`, dBAuth.token);
    const noUasP = await getJson(`/patients/${pRow.id}/uas-cycles`, noUasAuth.token);
    const noUasR1C = await getJson(`/medical-records/${r1.id}/uas-cycles`, noUasAuth.token);
    const noUasR1A = await getJson(`/medical-records/${r1.id}/uas-assessments`, noUasAuth.token);
    recordCase(
      'T09-1-PG-06',
      'Unassigned doctor receives 404 and staff lacking uas.read receives 403/3101 across all 3 endpoints',
      {
        unassignedStatuses: [404, 404, 404],
        noUasStatuses: [403, 403, 403],
        noUasCodes: ['3101', '3101', '3101'],
      },
      {
        unassignedStatuses: [dBCycles.status, dBR1Cycles.status, dBR1Assess.status],
        noUasStatuses: [noUasP.status, noUasR1C.status, noUasR1A.status],
        noUasCodes: [noUasP.code, noUasR1C.code, noUasR1A.code],
      },
    );
  } finally {
    if (server) {
      await new Promise((r) => server.close(r));
      server = null;
    }
    await client.query('ROLLBACK');
  }

  const afterSnapshot = await snapshotReadOnly(client);
  const tableRowDeltas = {};
  for (const table of TRACKED_TABLES) {
    tableRowDeltas[table] = afterSnapshot.tableCounts[table] - beforeSnapshot.tableCounts[table];
    assert.equal(tableRowDeltas[table], 0, `Table ${table} row count changed after ROLLBACK`);
  }

  const sequenceChanges = {};
  for (const seq of TRACKED_SEQUENCES) {
    sequenceChanges[seq] = {
      before: beforeSnapshot.sequences[seq],
      after: afterSnapshot.sequences[seq],
    };
  }

  const report = {
    suite: 'T01a_T09_1_isolated_pg_regression',
    run_id: manifest.run_id,
    executedAt: new Date().toISOString(),
    evidenceType: 'direct_isolated_postgresql_17_9_http_and_sql_in_rolled_back_tx',
    preflightReadOnly: beforeSnapshot.identity,
    tableCountsBefore: beforeSnapshot.tableCounts,
    tableCountsAfter: afterSnapshot.tableCounts,
    tableRowDeltas,
    sequenceNote:
      'PostgreSQL sequences are non-transactional by design; nextval advances sequence state even when the surrounding transaction rolls back.',
    sequenceChanges,
    totalCases: cases.length,
    passedCases: cases.length,
    failedCases: 0,
    cases,
  };

  const serialized = JSON.stringify(report, null, 2);
  for (const forbidden of [
    secrets.appPassword,
    secrets.jwtSecret,
    secrets.databaseUrl,
    actors.password,
    'postgresql://',
    'postgres://',
  ]) {
    if (forbidden) assert.equal(serialized.includes(forbidden), false, 'Secret leaked in report');
  }

  if (args.outFile) {
    await writeFile(resolve(args.outFile), `${serialized}\n`, 'utf8');
  }
  console.log(
    `PASS_ISOLATED_PG_HARNESS: ${cases.length}/${cases.length} cases passed on ${beforeSnapshot.identity.current_database} (table deltas all 0)`,
  );
} finally {
  if (server) await new Promise((r) => server.close(r));
  await client.end();
}
