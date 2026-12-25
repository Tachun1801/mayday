const { HttpError } = require('../../shared/errors');
const { identifier } = require('./clinical.validation');
const { timestamp } = require('./lesion-write.validation');

const fail = (code, message, status = 400) => new HttpError(status, code, message);
const blank = (value) => value === undefined || value === null || (typeof value === 'string' && !value.trim());
// Sheet fields with no column or no safe storage (see doc/slide-gaps.md): refused, not dropped.
const REFUSED = ['context_tags', 'context_other'];
const REFUSED_PHOTO = ['local_auas', 'annotated_url'];

function shape(body, allowed, refused) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail('2007', 'Request body invalid');
  for (const key of Object.keys(body)) {
    if (refused.includes(key)) throw fail('2003', `${key} is not supported`);
    if (!allowed.includes(key)) throw fail('2003', 'Invalid parameter value');
  }
}
function text(value, max, label) {
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) throw fail('2003', `${label} is invalid`);
  return value.trim();
}
function optionalText(body, key, column, max, out) {
  if (!Object.hasOwn(body, key)) return;
  out[column] = body[key] === null ? null : text(body[key], max, key);
}
function when(value) {
  if (typeof value !== 'string') throw fail('2003', 'Invalid parameter value');
  try { return timestamp(value); } catch { throw fail('2003', 'Timestamps must be ISO 8601 with a UTC offset'); }
}
// NRS symptom scores arrive as strings "0".."10" (integers tolerated).
function score(value) {
  const textual = typeof value === 'number' ? String(value) : value;
  if (typeof textual !== 'string' || !/^(?:10|[0-9])$/.test(textual)) throw fail('7007', 'Symptom score must be from 0 to 10');
  return Number(textual);
}
function count(value) {
  const textual = typeof value === 'number' ? String(value) : value;
  if (typeof textual !== 'string' || !/^\d{1,9}$/.test(textual)) throw fail('2003', 'hives_count is invalid');
  return Number(textual);
}

function episodeFields(body, out) {
  optionalText(body, 'medication_name', 'ten_thuoc_dung_gan_thoi_diem_xuat_hien', 255, out);
  optionalText(body, 'medication_taken_ago', 'thoi_gian_dung_thuoc_truoc_khi_xuat_hien', 100, out);
  optionalText(body, 'medication_unit', 'don_vi_thoi_gian', 50, out);
  optionalText(body, 'description', 'chi_tiet_dot_ton_thuong', 8000, out);
  if (Object.hasOwn(body, 'occurred_at')) out.thoi_diem_xuat_hien = body.occurred_at === null ? null : when(body.occurred_at);
}
const EPISODE_KEYS = ['name', 'occurred_at', 'medication_name', 'medication_taken_ago', 'medication_unit', 'description'];
function createEpisode(body) {
  shape(body, ['medical_record_id', ...EPISODE_KEYS], REFUSED);
  if (blank(body.medical_record_id)) throw fail('2001', 'Missing required parameter');
  if (blank(body.name)) throw fail('7004', 'Lesion name cannot be empty');
  const values = { ten_dot_ton_thuong_da: text(body.name, 255, 'name') };
  episodeFields(body, values);
  return { recordId: identifier(body.medical_record_id), values };
}
function patchEpisode(body) {
  shape(body, EPISODE_KEYS, REFUSED);
  if (!Object.keys(body).length) throw fail('2001', 'Missing required parameter');
  const values = {};
  if (Object.hasOwn(body, 'name')) { if (blank(body.name)) throw fail('7004', 'Lesion name cannot be empty'); values.ten_dot_ton_thuong_da = text(body.name, 255, 'name'); }
  episodeFields(body, values);
  return values;
}
const LOCATION_KEYS = ['body_part', 'occurred_at', 'medication_name', 'medication_taken_ago', 'medication_unit'];
function locationFields(body, out) {
  optionalText(body, 'medication_name', 'ten_thuoc_lien_quan', 255, out);
  optionalText(body, 'medication_taken_ago', 'thoi_gian_dung_thuoc_truoc_khi_xuat_hien', 100, out);
  optionalText(body, 'medication_unit', 'don_vi_thoi_gian', 50, out);
  if (Object.hasOwn(body, 'occurred_at')) out.thoi_diem_xuat_hien = body.occurred_at === null ? null : when(body.occurred_at);
}
function createLocation(body) {
  shape(body, ['episode_id', ...LOCATION_KEYS], REFUSED);
  if (blank(body.episode_id)) throw fail('2001', 'Missing required parameter');
  if (blank(body.body_part)) throw fail('7005', 'Body part cannot be empty');
  const values = { vi_tri_co_the: text(body.body_part, 255, 'body_part') };
  locationFields(body, values);
  return { episodeId: identifier(body.episode_id), values };
}
function patchLocation(body) {
  shape(body, LOCATION_KEYS, REFUSED);
  if (!Object.keys(body).length) throw fail('2001', 'Missing required parameter');
  const values = {};
  if (Object.hasOwn(body, 'body_part')) { if (blank(body.body_part)) throw fail('7005', 'Body part cannot be empty'); values.vi_tri_co_the = text(body.body_part, 255, 'body_part'); }
  locationFields(body, values);
  return values;
}
function milestone(value) {
  if (!['start', 'peak', 'normal'].includes(value)) throw fail('7006', 'Milestone must be start, peak or normal');
  return value;
}
function symptoms(body, out) {
  if (Object.hasOwn(body, 'itch_score')) out.diem_ngua_nrs = body.itch_score === null ? null : score(body.itch_score);
  if (Object.hasOwn(body, 'pain_score')) out.diem_dau_nrs = body.pain_score === null ? null : score(body.pain_score);
  if (Object.hasOwn(body, 'burn_score')) out.diem_bong_rat_nrs = body.burn_score === null ? null : score(body.burn_score);
  if (Object.hasOwn(body, 'hives_count')) out.so_luong_not_san = body.hives_count === null ? null : count(body.hives_count);
}
// taken_at is required: thoi_diem_chup is NOT NULL while the Sheet marks it optional.
function createPhoto(body) {
  shape(body, ['episode_id', 'location_id', 'attachment_id', 'taken_at', 'milestone', 'itch_score', 'pain_score', 'burn_score', 'hives_count'], REFUSED_PHOTO);
  if (blank(body.episode_id) || blank(body.attachment_id) || blank(body.taken_at) || blank(body.milestone)) throw fail('2001', 'Missing required parameter');
  const values = { ma_tep_dinh_kem: identifier(body.attachment_id), thoi_diem_chup: when(body.taken_at), moc_tien_trien: milestone(body.milestone),
    ma_vi_tri_ton_thuong: blank(body.location_id) ? null : identifier(body.location_id) };
  symptoms(body, values);
  return { episodeId: identifier(body.episode_id), values };
}
function patchPhoto(body) {
  shape(body, ['milestone', 'itch_score', 'pain_score', 'burn_score', 'hives_count'], REFUSED_PHOTO);
  if (!Object.keys(body).length) throw fail('2001', 'Missing required parameter');
  const values = {};
  if (Object.hasOwn(body, 'milestone')) values.moc_tien_trien = milestone(body.milestone);
  symptoms(body, values);
  return values;
}

module.exports = { createEpisode, patchEpisode, createLocation, patchLocation, createPhoto, patchPhoto, identifier };
