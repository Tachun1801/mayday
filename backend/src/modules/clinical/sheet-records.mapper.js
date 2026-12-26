// Slide 5 response shapes. Optional template_id/template_name are included for custom TUY_CHINH records.
const fullShape = (row) => ({
  medical_record_id: row.medical_record_id,
  patient_id: row.patient_id,
  assigned_doctor_id: row.assigned_doctor_id,
  ...(row.assigned_doctor_name != null ? { assigned_doctor_name: row.assigned_doctor_name } : {}),
  record_type: row.record_type,
  ...(row.template_id != null ? { template_id: String(row.template_id) } : {}),
  ...(row.template_name != null ? { template_name: row.template_name } : {}),
  status: row.status,
  instructions: row.instructions,
  created_at: row.created_at,
  thoi_diem_kham_lan_dau: row.thoi_diem_kham_lan_dau ?? null,
  ngay_kham_lan_dau: row.ngay_kham_lan_dau ?? null,
});
const listShape = ({
  medical_record_id: id,
  patient_id: patient,
  patient_name: patientName,
  assigned_doctor_id: doctor,
  assigned_doctor_name: doctorName,
  status,
  record_type: type,
  template_id: templateId,
  template_name: templateName,
  instructions,
  created_at: createdAt,
  thoi_diem_kham_lan_dau: firstExam,
  ngay_kham_lan_dau: firstExamDate,
}) => ({
  medical_record_id: id,
  patient_id: patient,
  ...(patientName != null ? { patient_name: patientName } : {}),
  assigned_doctor_id: doctor,
  ...(doctorName != null ? { assigned_doctor_name: doctorName } : {}),
  record_type: type,
  ...(templateId != null ? { template_id: String(templateId) } : {}),
  ...(templateName != null ? { template_name: templateName } : {}),
  status,
  ...(instructions != null ? { instructions } : {}),
  created_at: createdAt,
  thoi_diem_kham_lan_dau: firstExam ?? null,
  ngay_kham_lan_dau: firstExamDate ?? null,
});
const historyShape = ({ medical_record_id: id, status, instructions, created_at: createdAt }) => ({ medical_record_id: id, status, instructions, created_at: createdAt });
const summaryShape = (row) => ({ medical_record_id: row.medical_record_id, status: row.status, patient_name: row.patient_name, created_at: row.created_at });
const statusShape = (row) => ({ id: row.medical_record_id, status: row.status });
const genderOut = (value) => (value === 'Nam' ? 'male' : value === 'Nu' ? 'female' : null);

module.exports = { fullShape, listShape, historyShape, summaryShape, statusShape, genderOut };
