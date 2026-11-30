const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { PERSONAL_HISTORY_PAIRS, SELF_REPORT_RECORD_FIELDS } = require('../src/modules/clinical/consultation.contract');

test('DDL supports pre-visit draft hosobenhan, CAP/MAN tiensubanthan FK and paired CHECK constraints', () => {
  const ddl = readFileSync(resolve(__dirname, '../../doc/mayday.sql'), 'utf8');

  const hosoBody = /CREATE TABLE public\.hosobenhan \(([\s\S]*?)\n\);/.exec(ddl)?.[1];
  assert.ok(hosoBody, 'hosobenhan table exists in DDL');
  for (const field of ['ma_ho_so', 'ma_benh_nhan', 'loai_benh_an', 'trang_thai', 'thoi_diem_kham_lan_dau', ...SELF_REPORT_RECORD_FIELDS]) {
    assert.match(hosoBody, new RegExp(`^\\s+${field}\\s+`, 'm'), `hosobenhan.${field}`);
  }
  assert.match(ddl, /ADD CONSTRAINT fk_hoso_bat_buoc_cap FOREIGN KEY \(ma_subtype_cap\) REFERENCES public\.benhanmaydaycap\(ma_ho_so\) DEFERRABLE INITIALLY DEFERRED/);
  assert.match(ddl, /ADD CONSTRAINT fk_hoso_bat_buoc_man FOREIGN KEY \(ma_subtype_man\) REFERENCES public\.benhanmaydayman\(ma_ho_so\) DEFERRABLE INITIALLY DEFERRED/);
  assert.doesNotMatch(hosoBody, /ma_phien_kham|ma_bac_si/);

  const historyBody = /CREATE TABLE public\.tiensubanthan \(([\s\S]*?)\n\);/.exec(ddl)?.[1];
  assert.ok(historyBody, 'tiensubanthan table exists in DDL');
  for (const [flagKey, detailKey] of PERSONAL_HISTORY_PAIRS) {
    assert.match(historyBody, new RegExp(`^\\s+${flagKey}\\s+boolean`, 'm'), `tiensubanthan.${flagKey}`);
    assert.match(historyBody, new RegExp(`^\\s+${detailKey}\\s+text`, 'm'), `tiensubanthan.${detailKey}`);
  }
  assert.match(ddl, /ADD CONSTRAINT fk_tiensubanthan_hoso FOREIGN KEY \(ma_ho_so\) REFERENCES public\.hosobenhan\(ma_ho_so\)/);
  assert.match(ddl, /ADD CONSTRAINT uq_tiensubanthan_hoso UNIQUE \(ma_ho_so\)/);
});
