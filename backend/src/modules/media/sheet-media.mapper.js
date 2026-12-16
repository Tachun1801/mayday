// Slide 8 img03 row. file_url is the authorized content path of the existing media route (derived, never a stored/public URL);
// file_type is returned as stored (jpg/png/webp). question_id and file_path are not returned (see doc/slide-gaps.md).
const attachmentShape = (row) => ({
  id: String(row.id), medical_record_id: String(row.medical_record_id),
  file_url: `/api/v1/medical-records/${row.medical_record_id}/attachments/${row.id}/content`,
  file_type: row.file_type ?? null,
  ...(row.category != null ? { category: row.category } : {}),
  ...(row.description != null ? { description: row.description } : {}),
  created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
});

// img01 response: no file_path or question_id; media_type is always image (only images are stored).
const uploadedShape = (row) => ({
  ...attachmentShape(row), user_id: row.user_id === null || row.user_id === undefined ? null : String(row.user_id), file_name: row.file_name, media_type: 'image',
});

module.exports = { attachmentShape, uploadedShape };
