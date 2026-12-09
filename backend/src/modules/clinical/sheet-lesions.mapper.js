// Slide 9 response shapes. Every value is a string (or null). context_tags/context_other, local_auas input and annotated_url have no
// safe storage and are not returned; local_auas is read back as stored, like the legacy photo list. See doc/slide-gaps.md.
const text = (value) => (value === null || value === undefined ? null : String(value));
const time = (value) => (value instanceof Date ? value.toISOString() : text(value));

const episodeShape = (row) => ({
  episode_id: text(row.episode_id), medical_record_id: text(row.medical_record_id), patient_id: text(row.patient_id), name: row.name ?? null,
  occurred_at: time(row.occurred_at), medication_name: row.medication_name ?? null, medication_taken_ago: row.medication_taken_ago ?? null,
  medication_unit: row.medication_unit ?? null, description: row.description ?? null, created_at: time(row.created_at), updated_at: time(row.updated_at),
});
const episodeListShape = (row) => { const { episode_id, medical_record_id, patient_id, name, occurred_at, description, created_at, updated_at } = episodeShape(row); return { episode_id, medical_record_id, patient_id, name, occurred_at, description, created_at, updated_at }; };
const locationShape = (row) => ({
  lesion_location_id: text(row.lesion_location_id), episode_id: text(row.episode_id), body_part: row.body_part ?? null, occurred_at: time(row.occurred_at),
  medication_name: row.medication_name ?? null, medication_taken_ago: row.medication_taken_ago ?? null, medication_unit: row.medication_unit ?? null,
  created_at: time(row.created_at), updated_at: time(row.updated_at),
});
const photoShape = (row) => ({
  photo_id: text(row.photo_id), episode_id: text(row.episode_id), location_id: text(row.location_id), attachment_id: text(row.attachment_id), taken_at: time(row.taken_at),
  milestone: row.milestone ?? null, itch_score: text(row.itch_score), pain_score: text(row.pain_score), burn_score: text(row.burn_score), hives_count: text(row.hives_count),
  local_auas: text(row.local_auas), created_at: time(row.created_at), updated_at: time(row.updated_at),
});
const photoWithFileShape = (row) => ({
  ...photoShape(row),
  attachment: { attachment_id: text(row.attachment_id), file_url: `/api/v1/medical-records/${row.record_id}/attachments/${row.attachment_id}/content` },
});

module.exports = { episodeShape, episodeListShape, locationShape, photoShape, photoWithFileShape };
