const test = require('node:test');
const assert = require('node:assert/strict');
const { nameMatchSql, nameWords, escapeLike } = require('../src/shared/name-search');
const sheetRepository = require('../src/modules/clinical/sheet-records.repository');
const { createWorkstationNavRepository } = require('../src/modules/clinical/workstation-nav.repository');

test('nameWords splits on any whitespace, drops blanks and caps the word count', () => {
  assert.deepEqual(nameWords('  Nam \t Tran\n'), ['Nam', 'Tran']);
  assert.deepEqual(nameWords('   '), []);
  assert.deepEqual(nameWords(null), []);
  assert.equal(nameWords('a b c d e f g h').length, 6);
});

test('nameMatchSql requires every word in any order and escapes wildcards', () => {
  const values = ['x'];
  const sql = nameMatchSql('n.ho_ten', 'Tran 50%', values);
  assert.equal(sql, "(n.ho_ten ILIKE $2 ESCAPE '\\' AND n.ho_ten ILIKE $3 ESCAPE '\\')");
  assert.deepEqual(values, ['x', '%Tran%', '%50\\%%']);
  const single = [];
  assert.equal(nameMatchSql('n.ho_ten', 'Nam', single), "n.ho_ten ILIKE $1 ESCAPE '\\'");
  assert.equal(nameMatchSql('n.ho_ten', '   ', []), null);
  assert.equal(escapeLike('a_b\\c'), 'a\\_b\\\\c');
});

test('doctor and nurse patient search finds a name typed in reverse order', async () => {
  const seen = [];
  const db = { async query(sql, values) { seen.push({ sql, values }); return { rows: [] }; } };
  await sheetRepository.searchPatients(db, { word: 'Nam Van Tran', limit: 20, offset: 0, staffId: '7' });
  const { sql, values } = seen[0];
  assert.equal((sql.match(/n\.ho_ten ILIKE/g) || []).length, 3);
  assert.match(sql, /OR n\.so_dien_thoai ILIKE/);
  assert.deepEqual(values.slice(1, 4), ['%Nam%', '%Van%', '%Tran%']);
  assert.equal(values[4], '%Nam Van Tran%');
});

test('EMR workspace patient and record search accept reversed names without shifting parameters', async () => {
  const seen = [];
  const pool = { async query(sql, values) { seen.push({ sql, values }); return { rows: [] }; } };
  const repository = createWorkstationNavRepository(pool);
  await repository.searchAssignedPatients('7', 'Nam Tran');
  await repository.searchAccessibleRecords('7', 'Nam Tran', false);
  for (const { sql, values } of seen) {
    assert.deepEqual(values.slice(0, 3).map((v) => typeof v), ['string', 'string', 'string']);
    assert.match(sql, /n\.ho_ten ILIKE \$2 ESCAPE '\\' OR \(n\.ho_ten ILIKE \$\d ESCAPE '\\' AND n\.ho_ten ILIKE \$\d ESCAPE '\\'\)/);
    const used = Math.max(...[...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
    assert.equal(used, values.length, 'every bound parameter is referenced');
  }
  assert.deepEqual(seen[0].values.slice(3), ['%Nam%', '%Tran%']);
  assert.equal(seen[1].values[3], false);
  assert.deepEqual(seen[1].values.slice(4), ['%Nam%', '%Tran%']);
});

test('EMR worklist keyword filter accepts reversed names and keeps every parameter referenced', async () => {
  const seen = [];
  const pool = { async query(sql, values) { seen.push({ sql, values }); return { rows: [{ total: '0' }] }; } };
  const repository = createWorkstationNavRepository(pool);
  await repository.listWorklistItems('7', { includePending: false, status: undefined, type: undefined, keyword: 'Nam Tran', limit: 10, offset: 0 });
  const filtered = seen.filter(({ sql }) => /n\.ho_ten ILIKE/.test(sql));
  assert.ok(filtered.length > 0, 'keyword query ran');
  for (const { sql, values } of filtered) {
    assert.match(sql, /\(n\.ho_ten ILIKE \$\d ESCAPE '\\' OR \(n\.ho_ten ILIKE \$\d ESCAPE '\\' AND n\.ho_ten ILIKE \$\d ESCAPE '\\'\)\)/);
    const used = new Set([...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
    for (let i = 1; i <= values.length; i += 1) assert.ok(used.has(i), `parameter $${i} is referenced`);
  }
});
