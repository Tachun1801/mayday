// Sheet `17 GET /medical_records/classify-questions` (slide 5, medrec01): `data` is a flat array of questions
// {question_id, question_text, type_question, options:[{id, option_text, option_value}]}.
// `question_id` is the question code (the key `POST /medical_records/classify` accepts) and `option_value` the option code.
// The DB function does not return a numeric option key, so `options[].id` repeats the option code.
// The original fields stay on each question (section, required, unit, range, branching), and the template header goes to `meta`,
// so the web form keeps rendering the same structure.
const TYPE_QUESTION = Object.freeze({
  CHON_MOT: 'radio', CHON_NHIEU: 'checkbox', CO_KHONG: 'radio', CHU: 'text', SO: 'number', NGAY: 'date',
});

function toSheetClassifyQuestions(template) {
  if (!template || !Array.isArray(template.phan)) return { data: [], meta: { template_id: null } };
  const data = [];
  for (const section of template.phan) {
    for (const question of section.cau_hoi || []) {
      data.push({
        question_id: question.ma_code,
        question_text: question.noi_dung,
        type_question: TYPE_QUESTION[question.loai] ?? String(question.loai || '').toLowerCase(),
        options: (question.lua_chon || []).map((option) => ({
          id: option.ma_code, option_text: option.noi_dung, option_value: option.ma_code,
        })),
        ...question,
        ma_phan: section.ma_phan,
        tieu_de_phan: section.tieu_de,
        mo_ta_phan: section.mo_ta ?? null,
      });
    }
  }
  return {
    data,
    meta: {
      template_id: template.ma_mau == null ? null : String(template.ma_mau),
      template_code: template.ma_code ?? null,
      template_name: template.ten_mau ?? null,
      template_type: template.loai_mau ?? null,
      template_version: template.phien_ban ?? null,
      description: template.mo_ta ?? null,
    },
  };
}

module.exports = { toSheetClassifyQuestions };
