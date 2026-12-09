// Slide 6 response shape. Everything is a string, as the Sheet requires. iss7 -> diem_ngua_iss and hss7 -> diem_san_phu_hss (matched by name,
// see doc/slide-gaps.md); daily_score = diem_uas_ngay; updated_at = thoi_diem_cap_nhat. created_at and note have no column and are not returned.
const text = (value) => (value === null || value === undefined ? null : String(value));
const scoreShape = (row) => ({
  patient_id: text(row.patient_id), medical_record_id: text(row.medical_record_id), score_date: row.score_date,
  iss7: text(row.diem_ngua_iss), hss7: text(row.diem_san_phu_hss), daily_score: text(row.diem_uas_ngay),
  updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : text(row.updated_at),
});

module.exports = { scoreShape };
