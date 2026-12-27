const { HttpError } = require('../../shared/errors');
const { isBigintId } = require('../../shared/ids');

const CODE_RE = /^[A-Z0-9_]+$/;
const QUESTION_TYPES = new Set(['CHU', 'SO', 'NGAY', 'CO_KHONG', 'CHON_MOT', 'CHON_NHIEU']);
const CHOICE_TYPES = new Set(['CHON_MOT', 'CHON_NHIEU']);
const TEMPLATE_STATUSES = new Set(['NHAP', 'DANG_DUNG', 'NGUNG_DUNG']);
const TEMPLATE_VISIBILITIES = new Set(['RIENG_TU', 'CONG_KHAI']);
const fail = (status, code, message) => new HttpError(status, code, message);

function parseVisibility(raw) {
  if (raw === undefined || raw === null || raw === '') throw fail(400, '2001', 'Missing visibility');
  if (typeof raw !== 'string' || raw.includes('\0')) throw fail(400, '2002', 'Invalid visibility');
  const text = raw.trim().toUpperCase();
  if (!TEMPLATE_VISIBILITIES.has(text)) throw fail(400, '2003', 'Invalid template visibility');
  return text;
}

function plainObject(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail(400, '2007', 'Request body invalid');
  if (Object.keys(body).some((key) => !allowed.includes(key))) throw fail(400, '2003', 'Invalid parameter value');
}

function bigintId(raw) {
  const text = String(raw ?? '');
  if (!isBigintId(text)) throw fail(400, '2003', 'Invalid identifier');
  return text;
}

function requiredText(raw, maxLen, fieldName) {
  if (raw === undefined || raw === null || raw === '') throw fail(400, '2001', `Missing ${fieldName}`);
  if (typeof raw !== 'string' || raw.includes('\0')) throw fail(400, '2002', `Invalid ${fieldName}`);
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLen) throw fail(400, '2003', `Invalid ${fieldName}`);
  return trimmed;
}

function optionalText(raw, maxLen) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string' || raw.includes('\0') || raw.length > maxLen) throw fail(400, '2003', 'Invalid text parameter');
  const trimmed = raw.trim();
  return trimmed.length ? trimmed : null;
}

function upperCode(raw, maxLen, fieldName) {
  const text = requiredText(raw, maxLen, fieldName).toUpperCase();
  if (!CODE_RE.test(text)) throw fail(400, '2003', `Invalid ${fieldName} format`);
  return text;
}

const MAX_PG_INT = 2147483647;

function positiveInt(raw, fieldName) {
  if (raw === undefined || raw === null) throw fail(400, '2001', `Missing ${fieldName}`);
  if (typeof raw === 'boolean' || (typeof raw === 'string' && !/^\d+$/.test(raw.trim()))) throw fail(400, '2003', `Invalid ${fieldName}`);
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > MAX_PG_INT) throw fail(400, '2003', `Invalid ${fieldName}`);
  return num;
}

function listTemplatesFilter(query = {}) {
  let type = null;
  if (query.type !== undefined && query.type !== '') type = upperCode(query.type, 30, 'type');
  let status = null;
  if (query.status !== undefined && query.status !== '') {
    status = String(query.status).trim().toUpperCase();
    if (!TEMPLATE_STATUSES.has(status)) throw fail(400, '2003', 'Invalid template status');
  }
  return { type, status };
}

function createTemplateInput(body) {
  plainObject(body, [
    'code_template', 'ma_code', 'code',
    'name', 'ten_mau',
    'type', 'loai_mau',
    'version', 'phien_ban',
    'description', 'mo_ta',
    'visibility', 'pham_vi_chia_se',
  ]);
  const code = upperCode(body.code_template ?? body.ma_code ?? body.code, 50, 'code_template');
  const name = requiredText(body.name ?? body.ten_mau, 200, 'name');
  const rawType = body.type ?? body.loai_mau;
  const type = rawType === undefined || rawType === null || rawType === '' ? 'PHAN_LOAI' : upperCode(rawType, 30, 'type');
  const rawVersion = body.version ?? body.phien_ban;
  const version = rawVersion === undefined || rawVersion === null ? 1 : positiveInt(rawVersion, 'version');
  const description = optionalText(body.description ?? body.mo_ta, 4000);
  const rawVis = body.visibility ?? body.pham_vi_chia_se;
  let visibility = null;
  if (type === 'BENH_AN') {
    visibility = rawVis === undefined || rawVis === null || rawVis === '' ? 'RIENG_TU' : parseVisibility(rawVis);
  } else if (rawVis !== undefined && rawVis !== null && rawVis !== '') {
    throw fail(400, '2003', 'visibility is only supported for BENH_AN templates');
  }
  return { code, name, type, version, description, visibility };
}

function updateTemplateInput(body) {
  plainObject(body, ['name', 'ten_mau', 'description', 'mo_ta', 'visibility', 'pham_vi_chia_se']);
  const changes = {};
  if (body.name !== undefined || body.ten_mau !== undefined) {
    changes.name = requiredText(body.name ?? body.ten_mau, 200, 'name');
  }
  if (body.description !== undefined || body.mo_ta !== undefined) {
    changes.description = optionalText(body.description ?? body.mo_ta, 4000);
  }
  if (body.visibility !== undefined || body.pham_vi_chia_se !== undefined) {
    changes.visibility = parseVisibility(body.visibility ?? body.pham_vi_chia_se);
  }
  if (!Object.keys(changes).length) throw fail(400, '2001', 'No updatable fields provided');
  return changes;
}

function updateVisibilityInput(body) {
  plainObject(body, ['visibility', 'pham_vi_chia_se']);
  return { visibility: parseVisibility(body.visibility ?? body.pham_vi_chia_se) };
}

function copyTemplateInput(body = {}) {
  const safeBody = body === undefined || body === null ? {} : body;
  plainObject(safeBody, ['code', 'new_code', 'code_template', 'ma_code', 'ma_moi']);
  const raw = safeBody.code ?? safeBody.new_code ?? safeBody.code_template ?? safeBody.ma_code ?? safeBody.ma_moi;
  if (raw === undefined || raw === null || raw === '') return { newCode: null };
  return { newCode: upperCode(raw, 50, 'code') };
}

function createSectionInput(body) {
  plainObject(body, ['title', 'tieu_de', 'description', 'mo_ta', 'order', 'thu_tu']);
  const title = requiredText(body.title ?? body.tieu_de, 200, 'title');
  const description = optionalText(body.description ?? body.mo_ta, 4000);
  const order = positiveInt(body.order ?? body.thu_tu, 'order');
  return { title, description, order };
}

function updateSectionInput(body) {
  plainObject(body, ['title', 'tieu_de', 'description', 'mo_ta', 'order', 'thu_tu']);
  const changes = {};
  if (body.title !== undefined || body.tieu_de !== undefined) changes.title = requiredText(body.title ?? body.tieu_de, 200, 'title');
  if (body.description !== undefined || body.mo_ta !== undefined) changes.description = optionalText(body.description ?? body.mo_ta, 4000);
  if (body.order !== undefined || body.thu_tu !== undefined) changes.order = positiveInt(body.order ?? body.thu_tu, 'order');
  if (!Object.keys(changes).length) throw fail(400, '2001', 'No updatable fields provided');
  return changes;
}

function parseOptions(rawOptions, questionType) {
  if (rawOptions === undefined || rawOptions === null) return undefined;
  if (!Array.isArray(rawOptions)) throw fail(400, '2002', 'options must be an array');
  if (rawOptions.length > 0 && !CHOICE_TYPES.has(questionType)) throw fail(400, '2003', 'Options are only allowed for CHON_MOT/CHON_NHIEU');
  const seen = new Set();
  return rawOptions.map((item, idx) => {
    plainObject(item, ['code', 'ma_code', 'content', 'noi_dung', 'option_text', 'option_value', 'order', 'thu_tu']);
    const code = upperCode(item.code ?? item.ma_code ?? item.option_value, 50, 'option.code');
    if (seen.has(code)) throw fail(400, '2003', 'Duplicate option code');
    seen.add(code);
    const content = requiredText(item.content ?? item.noi_dung ?? item.option_text, 1000, 'option.content');
    const order = item.order !== undefined || item.thu_tu !== undefined ? positiveInt(item.order ?? item.thu_tu, 'option.order') : idx + 1;
    return { code, content, order };
  });
}

function parseBoolean(raw, fieldName) {
  if (typeof raw !== 'boolean') throw fail(400, '2002', `${fieldName} must be a boolean`);
  return raw;
}

function parseNumeric(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'boolean' || (typeof raw === 'string' && !raw.trim())) throw fail(400, '2003', 'Invalid numeric bound');
  const num = Number(raw);
  if (!Number.isFinite(num)) throw fail(400, '2003', 'Invalid numeric bound');
  return num;
}

function createQuestionInput(body) {
  plainObject(body, [
    'code', 'ma_code', 'content', 'noi_dung', 'type', 'loai_cau_hoi',
    'required', 'bat_buoc', 'order', 'thu_tu', 'unit', 'don_vi',
    'min_value', 'gia_tri_nho_nhat', 'max_value', 'gia_tri_lon_nhat',
    'parent_question_id', 'ma_cau_hoi_cha', 'display_condition', 'dieu_kien_hien_thi', 'options',
  ]);
  const code = upperCode(body.code ?? body.ma_code, 50, 'code');
  const content = requiredText(body.content ?? body.noi_dung, 4000, 'content');
  const type = upperCode(body.type ?? body.loai_cau_hoi, 20, 'type');
  if (!QUESTION_TYPES.has(type)) throw fail(400, '2003', 'Invalid question type');
  const rawReq = body.required ?? body.bat_buoc;
  const required = rawReq === undefined ? true : parseBoolean(rawReq, 'required');
  const order = positiveInt(body.order ?? body.thu_tu, 'order');
  const unit = optionalText(body.unit ?? body.don_vi, 30);
  const minValue = parseNumeric(body.min_value ?? body.gia_tri_nho_nhat);
  const maxValue = parseNumeric(body.max_value ?? body.gia_tri_lon_nhat);
  if ((unit !== null || minValue !== null || maxValue !== null) && type !== 'SO') {
    throw fail(400, '2003', 'Numeric bounds and unit require question type SO');
  }
  if (minValue !== null && maxValue !== null && minValue > maxValue) throw fail(400, '2003', 'min_value cannot exceed max_value');
  const rawParent = body.parent_question_id ?? body.ma_cau_hoi_cha;
  const parentQuestionId = rawParent !== undefined && rawParent !== null ? bigintId(rawParent) : null;
  const rawCond = body.display_condition ?? body.dieu_kien_hien_thi;
  let displayCondition = null;
  if (rawCond !== undefined && rawCond !== null) {
    if (typeof rawCond !== 'object' || Array.isArray(rawCond) || !parentQuestionId) throw fail(400, '2003', 'Invalid display_condition');
    if (JSON.stringify(rawCond).includes('\\u0000')) throw fail(400, '2003', 'Invalid display_condition');
    displayCondition = rawCond;
  }
  const options = parseOptions(body.options, type) || [];
  return { code, content, type, required, order, unit, minValue, maxValue, parentQuestionId, displayCondition, options };
}

function updateQuestionInput(body, currentType, existing = null) {
  plainObject(body, [
    'content', 'noi_dung', 'required', 'bat_buoc', 'order', 'thu_tu', 'unit', 'don_vi',
    'min_value', 'gia_tri_nho_nhat', 'max_value', 'gia_tri_lon_nhat',
    'parent_question_id', 'ma_cau_hoi_cha', 'display_condition', 'dieu_kien_hien_thi', 'options',
  ]);
  const changes = {};
  if (body.content !== undefined || body.noi_dung !== undefined) changes.content = requiredText(body.content ?? body.noi_dung, 4000, 'content');
  if (body.required !== undefined || body.bat_buoc !== undefined) changes.required = parseBoolean(body.required ?? body.bat_buoc, 'required');
  if (body.order !== undefined || body.thu_tu !== undefined) changes.order = positiveInt(body.order ?? body.thu_tu, 'order');
  if (body.unit !== undefined || body.don_vi !== undefined) changes.unit = optionalText(body.unit ?? body.don_vi, 30);
  if (body.min_value !== undefined || body.gia_tri_nho_nhat !== undefined) changes.minValue = parseNumeric(body.min_value ?? body.gia_tri_nho_nhat);
  if (body.max_value !== undefined || body.gia_tri_lon_nhat !== undefined) changes.maxValue = parseNumeric(body.max_value ?? body.gia_tri_lon_nhat);
  if (
    ((changes.unit !== undefined && changes.unit !== null)
      || (changes.minValue !== undefined && changes.minValue !== null)
      || (changes.maxValue !== undefined && changes.maxValue !== null))
    && currentType !== 'SO'
  ) {
    throw fail(400, '2003', 'Numeric bounds and unit require question type SO');
  }
  const effMin = Object.hasOwn(changes, 'minValue')
    ? changes.minValue
    : (existing?.min_value != null ? Number(existing.min_value) : null);
  const effMax = Object.hasOwn(changes, 'maxValue')
    ? changes.maxValue
    : (existing?.max_value != null ? Number(existing.max_value) : null);
  if (effMin !== null && effMax !== null && effMin > effMax) {
    throw fail(400, '2003', 'min_value cannot exceed max_value');
  }
  if (Object.hasOwn(body, 'parent_question_id') || Object.hasOwn(body, 'ma_cau_hoi_cha')) {
    const rawParent = Object.hasOwn(body, 'parent_question_id') ? body.parent_question_id : body.ma_cau_hoi_cha;
    changes.parentQuestionId = rawParent === null ? null : bigintId(rawParent);
  }
  if (Object.hasOwn(body, 'display_condition') || Object.hasOwn(body, 'dieu_kien_hien_thi')) {
    const rawCond = Object.hasOwn(body, 'display_condition') ? body.display_condition : body.dieu_kien_hien_thi;
    if (rawCond !== null && (typeof rawCond !== 'object' || Array.isArray(rawCond) || JSON.stringify(rawCond).includes('\\u0000'))) {
      throw fail(400, '2003', 'Invalid display_condition');
    }
    if (rawCond !== null && changes.parentQuestionId === null) throw fail(400, '2003', 'Invalid display_condition');
    changes.displayCondition = rawCond;
  }
  const effParent = Object.hasOwn(changes, 'parentQuestionId')
    ? changes.parentQuestionId
    : (existing?.parent_question_id ?? null);
  const effCond = Object.hasOwn(changes, 'displayCondition')
    ? changes.displayCondition
    : (existing?.display_condition ?? null);
  if (effParent !== null && existing?.id && String(effParent) === String(existing.id)) {
    throw fail(400, '2003', 'Question cannot reference itself as parent');
  }
  if (effCond !== null && effParent === null) {
    throw fail(400, '2003', 'Invalid display_condition');
  }
  const options = parseOptions(body.options, currentType);
  if (options !== undefined && CHOICE_TYPES.has(currentType) && options.length === 0) {
    throw fail(400, '2003', 'Choice questions require at least one option');
  }
  if (!Object.keys(changes).length && options === undefined) throw fail(400, '2001', 'No updatable fields provided');
  return { changes, options };
}

function parseAnswersMap(rawAnswers, { emptyCode = '2001' } = {}) {
  if (rawAnswers === undefined || rawAnswers === null) throw fail(400, emptyCode, 'Missing answers');
  const answersMap = {};
  if (Array.isArray(rawAnswers)) {
    for (const item of rawAnswers) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw fail(400, '2002', 'Invalid answer item');
      const rawKey = item.question_code ?? item.ma_code ?? item.question_id;
      if (rawKey === undefined || rawKey === null || rawKey === '') throw fail(400, emptyCode, 'Missing question identifier');
      const keyText = String(rawKey).trim();
      const key = isBigintId(keyText) ? keyText : upperCode(keyText, 50, 'question_code');
      answersMap[key] = item.value !== undefined ? item.value : (item.option_value ?? item.answer_value ?? item.answer_text ?? null);
    }
  } else if (typeof rawAnswers === 'object') {
    for (const [rawKey, value] of Object.entries(rawAnswers)) {
      const keyText = String(rawKey).trim();
      const key = isBigintId(keyText) ? keyText : upperCode(keyText, 50, 'question_code');
      answersMap[key] = value;
    }
  } else {
    throw fail(400, '2002', 'answers must be an object or array');
  }
  if (!Object.keys(answersMap).length) throw fail(400, emptyCode, 'answers cannot be empty');
  if (JSON.stringify(answersMap).includes('\\u0000')) throw fail(400, '2003', 'Invalid answer value');
  return answersMap;
}

function putAnswersInput(body) {
  plainObject(body, ['form_id', 'ma_phieu', 'template_id', 'ma_mau', 'visit_id', 'ma_phien_kham', 'answers']);
  const rawForm = body.form_id ?? body.ma_phieu;
  const rawTemplate = body.template_id ?? body.ma_mau;
  const rawVisit = body.visit_id ?? body.ma_phien_kham;
  const formId = rawForm !== undefined && rawForm !== null ? bigintId(rawForm) : null;
  const templateId = rawTemplate !== undefined && rawTemplate !== null ? bigintId(rawTemplate) : null;
  const visitId = rawVisit !== undefined && rawVisit !== null ? bigintId(rawVisit) : null;
  const answersMap = parseAnswersMap(body.answers, { emptyCode: '2001' });
  return { formId, templateId, visitId, answersMap };
}

function classifyInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail(400, '2007', 'Request body invalid');
  plainObject(body, ['patient_id', 'ma_benh_nhan', 'answers']);
  const rawPatient = body.patient_id ?? body.ma_benh_nhan;
  const patientId = rawPatient !== undefined && rawPatient !== null && rawPatient !== '' ? bigintId(rawPatient) : null;
  const answersMap = parseAnswersMap(body.answers, { emptyCode: '4006' });
  return { patientId, answersMap };
}

function confirmClassificationInput(body) {
  plainObject(body, ['classification_form_id', 'form_id', 'ma_phieu']);
  const rawForm = body.classification_form_id ?? body.form_id ?? body.ma_phieu;
  if (rawForm === undefined || rawForm === null || rawForm === '') {
    throw fail(400, '2001', 'Missing classification_form_id');
  }
  return { formId: bigintId(rawForm) };
}

function isChronicOptionToken(raw) {
  if (typeof raw !== 'string') return false;
  const u = raw.trim().toUpperCase();
  return /^(?:MAN|MAN_TINH|CHRONIC|CO_MAN|TREN_6_TUAN|TU_6_TUAN|GE_6W|LON_HON_6_TUAN|KEO_DAI)$/.test(u)
    || /MAN_TINH|TREN_6|>=?\s*6/.test(u);
}

function evaluateSuggestedRecordType(answersMap = {}) {
  for (const [key, value] of Object.entries(answersMap)) {
    if (typeof value === 'boolean' && value === true && /OVER_6|TREN_6|6_WEEK|6_TUAN|MAN|CHRONIC/i.test(key)) {
      return 'MAN';
    }
    if (typeof value === 'number' && Number.isFinite(value) && value >= 6 && /WEEK|TUAN|DURATION|THOI_GIAN/i.test(key)) {
      return 'MAN';
    }
    if (typeof value === 'string') {
      if (isChronicOptionToken(value)) return 'MAN';
      const trimmed = value.trim();
      if (/^\d+(?:\.\d+)?$/.test(trimmed) && Number(trimmed) >= 6 && /WEEK|TUAN|DURATION|THOI_GIAN/i.test(key)) {
        return 'MAN';
      }
    }
    if (Array.isArray(value) && value.some(isChronicOptionToken)) return 'MAN';
  }
  return 'CAP';
}

module.exports = {
  bigintId,
  listTemplatesFilter,
  createTemplateInput,
  updateTemplateInput,
  updateVisibilityInput,
  copyTemplateInput,
  createSectionInput,
  updateSectionInput,
  createQuestionInput,
  updateQuestionInput,
  parseAnswersMap,
  putAnswersInput,
  classifyInput,
  confirmClassificationInput,
  evaluateSuggestedRecordType,
};
