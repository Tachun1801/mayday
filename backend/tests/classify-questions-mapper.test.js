const { test } = require('node:test');
const assert = require('node:assert/strict');
const { toSheetClassifyQuestions } = require('../src/modules/forms/classify-questions.mapper');
const { parseAnswersMap } = require('../src/modules/forms/forms.validation');

const template = {
  ma_mau: 23, ma_code: 'SANG_LOC', ten_mau: 'Sang loc', loai_mau: 'PHAN_LOAI', phien_ban: 1, mo_ta: null,
  phan: [{ ma_phan: 22, tieu_de: 'Dien bien', mo_ta: null, cau_hoi: [
    { ma_cau_hoi: 37, ma_code: 'THOI_GIAN', noi_dung: 'Keo dai bao lau?', loai: 'CHON_MOT', bat_buoc: true,
      lua_chon: [{ ma_code: 'DUOI_6_TUAN', noi_dung: 'Duoi 6 tuan' }, { ma_code: 'TREN_6_TUAN', noi_dung: 'Tren 6 tuan' }] },
    { ma_cau_hoi: 40, ma_code: 'MO_TA', noi_dung: 'Mo ta', loai: 'CHU', bat_buoc: false, lua_chon: [] },
  ] }],
};

test('classify-questions follows Sheet 17: flat array of question_id/question_text/type_question/options', () => {
  const { data, meta } = toSheetClassifyQuestions(template);
  assert.equal(data.length, 2);
  assert.deepEqual(
    { id: data[0].question_id, text: data[0].question_text, type: data[0].type_question, options: data[0].options },
    { id: 'THOI_GIAN', text: 'Keo dai bao bau?'.replace('bau', 'lau'), type: 'radio', options: [
      { id: 'DUOI_6_TUAN', option_text: 'Duoi 6 tuan', option_value: 'DUOI_6_TUAN' },
      { id: 'TREN_6_TUAN', option_text: 'Tren 6 tuan', option_value: 'TREN_6_TUAN' },
    ] },
  );
  assert.equal(data[1].type_question, 'text');
  assert.equal(data[0].tieu_de_phan, 'Dien bien'); // the web form still groups by section
  assert.equal(data[0].bat_buoc, true);
  assert.deepEqual([meta.template_id, meta.template_name, meta.template_type], ['23', 'Sang loc', 'PHAN_LOAI']);
});

test('classify-questions without an active template is an empty array', () => {
  assert.deepEqual(toSheetClassifyQuestions(null), { data: [], meta: { template_id: null } });
});

test('classify accepts the Sheet 18 answer item {question_id, option_value}', () => {
  assert.deepEqual(parseAnswersMap([{ question_id: 'THOI_GIAN', option_value: 'TREN_6_TUAN' }]), { THOI_GIAN: 'TREN_6_TUAN' });
});
