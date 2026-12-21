// GET /medical_records/:id/answers in the Sheet's shape: `data` is a flat list, one row per stored answer
// (a multi-choice answer gives one row per selected option).
// Sheet fields with no column: `created_at` (the table only records the last update, so both timestamps use it).
// The grouped-by-form view the web client needs (form status, template, visit, answers by question code) travels in
// `meta.forms` so nothing is lost; `form_id` on each row links the two.
function toSheetAnswers({ medical_record_id: recordId, forms, rows }) {
  return {
    data: rows.map((row) => ({
      id: row.id,
      medical_record_id: row.medical_record_id,
      question_id: row.question_id,
      question_option_id: row.question_option_id ?? null,
      answer_text: row.answer_text ?? null,
      answer_value: row.answer_value ?? null,
      answered_by: row.answered_by ?? null,
      created_at: row.updated_at,
      updated_at: row.updated_at,
      form_id: row.form_id,
    })),
    meta: { medical_record_id: recordId, forms },
  };
}

module.exports = { toSheetAnswers };
