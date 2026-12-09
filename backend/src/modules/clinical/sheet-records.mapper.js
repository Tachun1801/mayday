// Slide 5 response shapes. Fields with no column (created_by, template_id, completed_at, updated_at) are not returned.
const fullShape = (row) => ({ medical_record_id: row.medical_record_id, patient_id: row.patient_id, assigned_doctor_id: row.assigned_doctor_id,
  record_type: row.record_type, status: row.status, instructions: row.instructions, created_at: row.created_at });
const listShape = ({ medical_record_id: id, patient_id: patient, assigned_doctor_id: doctor, status, record_type: type, created_at: createdAt }) =>
  ({ medical_record_id: id, patient_id: patient, assigned_doctor_id: doctor, record_type: type, status, created_at: createdAt });
const historyShape = ({ medical_record_id: id, status, instructions, created_at: createdAt }) => ({ medical_record_id: id, status, instructions, created_at: createdAt });
const summaryShape = (row) => ({ medical_record_id: row.medical_record_id, status: row.status, patient_name: row.patient_name, created_at: row.created_at });
const statusShape = (row) => ({ id: row.medical_record_id, status: row.status });
const genderOut = (value) => (value === 'Nam' ? 'male' : value === 'Nu' ? 'female' : null);

module.exports = { fullShape, listShape, historyShape, summaryShape, statusShape, genderOut };
