// `GET /medical_records/classify-questions` returns the Sheet shape: an array of questions with the template header in `meta`
// (see backend/src/modules/forms/classify-questions.mapper.js). The forms below render the template {ma_mau, ten_mau, phan[]},
// so rebuild it here. An object that already has that shape (custom templates) passes through unchanged.
export function classifyTemplateFromApi(data) {
  if (!Array.isArray(data)) return data
  const meta = data.meta || {}
  if (!meta.template_id || data.length === 0) return null
  const sections = new Map()
  for (const question of data) {
    const key = question.ma_phan ?? 'default'
    if (!sections.has(key)) sections.set(key, { ma_phan: question.ma_phan ?? key, tieu_de: question.tieu_de_phan ?? '', mo_ta: question.mo_ta_phan ?? null, cau_hoi: [] })
    sections.get(key).cau_hoi.push(question)
  }
  return {
    ma_mau: meta.template_id,
    ma_code: meta.template_code,
    ten_mau: meta.template_name,
    loai_mau: meta.template_type,
    phien_ban: meta.template_version,
    mo_ta: meta.description,
    phan: [...sections.values()],
  }
}
