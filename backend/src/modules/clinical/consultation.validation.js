const { HttpError } = require('../../shared/errors');
const { PERSONAL_HISTORY_PAIRS, SELF_REPORT_RECORD_FIELDS } = require('./consultation.contract');
const { object, patch, text, visitInput } = require('./clinical-write.validation');

function invalid() {
  return new HttpError(400, '2003', 'Invalid consultation request');
}

function validateFamilyHistoryPair(recordInput, isCreate = false) {
  const hasChoice = Object.hasOwn(recordInput, 'tien_su_gia_dinh');
  const hasDetail = Object.hasOwn(recordInput, 'tien_su_gia_dinh_ghi_ro');
  if (!hasChoice && !hasDetail) return;
  if (hasChoice !== hasDetail && !isCreate) {
    throw invalid();
  }
  const choice = recordInput.tien_su_gia_dinh ?? null;
  const rawDetail = recordInput.tien_su_gia_dinh_ghi_ro ?? null;
  if (choice === 'Co') {
    const cleaned = text(rawDetail, 8000, true);
    if (!cleaned || !cleaned.trim()) throw invalid();
    recordInput.tien_su_gia_dinh_ghi_ro = cleaned.trim();
  } else {
    if (rawDetail !== null) throw invalid();
    recordInput.tien_su_gia_dinh_ghi_ro = null;
  }
}

function validateSelfReportRecord(rawRecord, { requireType = false } = {}) {
  if (!rawRecord || typeof rawRecord !== 'object' || Array.isArray(rawRecord)) throw invalid();
  const allowed = requireType ? ['loai_benh_an', ...SELF_REPORT_RECORD_FIELDS] : [...SELF_REPORT_RECORD_FIELDS];
  object(rawRecord, allowed);
  let kind = null;
  if (requireType) {
    if (!['CAP', 'MAN'].includes(rawRecord.loai_benh_an)) throw invalid();
    kind = rawRecord.loai_benh_an;
  }
  const subset = Object.fromEntries(
    Object.entries(rawRecord).filter(([key]) => SELF_REPORT_RECORD_FIELDS.includes(key)),
  );
  const validated = Object.keys(subset).length ? patch('hosobenhan', subset, true) : {};
  validateFamilyHistoryPair(validated, requireType);
  return { kind, recordFields: validated };
}

function validatePersonalHistoryPairs(rawHistory) {
  if (rawHistory === undefined) return {};
  if (!rawHistory || typeof rawHistory !== 'object' || Array.isArray(rawHistory)) throw invalid();
  const allowedKeys = PERSONAL_HISTORY_PAIRS.flatMap((pair) => pair);
  object(rawHistory, allowedKeys);
  const result = {};
  for (const [flagKey, detailKey] of PERSONAL_HISTORY_PAIRS) {
    const hasFlag = Object.hasOwn(rawHistory, flagKey);
    const hasDetail = Object.hasOwn(rawHistory, detailKey);
    if (!hasFlag && !hasDetail) continue;
    if (!hasFlag || !hasDetail) throw invalid();
    const flag = rawHistory[flagKey];
    const detail = rawHistory[detailKey];
    if (flag !== null && typeof flag !== 'boolean') throw invalid();
    if (flag === true) {
      const cleaned = text(detail, 8000, true);
      if (!cleaned || !cleaned.trim()) throw invalid();
      result[flagKey] = true;
      result[detailKey] = cleaned.trim();
    } else {
      if (detail !== null) throw invalid();
      result[flagKey] = flag;
      result[detailKey] = null;
    }
  }
  return result;
}

function validateCreateConsultation(body) {
  object(body, ['record', 'personal_history']);
  const { kind, recordFields } = validateSelfReportRecord(body.record, { requireType: true });
  const personalHistory = validatePersonalHistoryPairs(body.personal_history);
  return { kind, recordFields, personalHistory };
}

function validatePatchConsultation(body) {
  object(body, ['record', 'personal_history']);
  const hasRecord = body.record !== undefined;
  const hasHistory = body.personal_history !== undefined;
  if (!hasRecord && !hasHistory) throw invalid();
  const recordFields = hasRecord ? validateSelfReportRecord(body.record, { requireType: false }).recordFields : {};
  const personalHistory = hasHistory ? validatePersonalHistoryPairs(body.personal_history) : {};
  if (!Object.keys(recordFields).length && !Object.keys(personalHistory).length) throw invalid();
  return { recordFields, personalHistory };
}

function validateAcceptConsultation(body) {
  object(body, ['visit']);
  const visit = visitInput(body.visit);
  if (visit.ma_mau !== null) throw invalid();
  return { visit };
}

module.exports = {
  invalid,
  validateCreateConsultation,
  validatePatchConsultation,
  validateAcceptConsultation,
};
