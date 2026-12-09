// Slide 7 rx01 response. All values are strings; frequency and instruction have no column and are not returned.
const text = (value) => (value === null || value === undefined ? null : String(value));
const prescriptionShape = (row) => ({
  prescription_id: text(row.prescription_id), medical_record_id: text(row.medical_record_id), created_by: text(row.created_by), note: text(row.note),
  items: row.items.map((item) => ({ prescription_item_id: text(item.prescription_item_id), medicine_name: item.medicine_name, dosage: item.dosage, duration: item.duration })),
  created_at: row.created_at instanceof Date ? row.created_at.toISOString() : text(row.created_at),
});

module.exports = { prescriptionShape };
