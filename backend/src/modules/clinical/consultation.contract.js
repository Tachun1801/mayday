/**
 * @typedef {Object} ConsultationRecord
 * @property {string} id
 * @property {string} patientId
 * @property {'CAP'|'MAN'} kind
 * @property {'draft'|'pending'|'in_progress'|'completed'|'cancelled'} status
 * @property {string|null} firstExamAt
 * @property {boolean} [hasVisit]
 */

/**
 * @typedef {Object} ConsultationReadsPort
 * @property {(paging: {page: number, limit: number, offset: number}) => Promise<{items: Array<Object>, total: number, page: number, limit: number}>} listQueue
 */

/**
 * @typedef {Object} ConsultationTxRepositories
 * @property {{
 *   createDraft: (input: {patientId: string, kind: 'CAP'|'MAN', recordFields: Object}) => Promise<ConsultationRecord>,
 *   lockOwned: (recordId: string, patientId: string) => Promise<ConsultationRecord|null>,
 *   lockUnassigned: (recordId: string) => Promise<ConsultationRecord|null>,
 *   hasAnyVisit: (recordId: string) => Promise<boolean>,
 *   patchSelfReport: (recordId: string, recordFields: Object) => Promise<void>
 * }} records
 * @property {{
 *   patchPersonal: (recordId: string, fields: Object) => Promise<void>
 * }} histories
 * @property {{
 *   assertOwnBranchRoom: (staffId: string, roomId: string|null) => Promise<void>
 * }} staff
 * @property {{
 *   createInitial: (input: {recordId: string, staffId: string, kind: 'CAP'|'MAN', date: string, roomId: string|null}) => Promise<{visitId: string}>
 * }} visits
 */

/**
 * @typedef {Object} ConsultationUowPort
 * @property {<T>(work: (repos: ConsultationTxRepositories) => Promise<T>) => Promise<T>} run
 */

const PERSONAL_HISTORY_PAIRS = Object.freeze([
  ['tien_su_co_dia', 'tien_su_co_dia_ghi_ro'],
  ['tien_su_tuyen_giap', 'tien_su_tuyen_giap_ghi_ro'],
  ['tien_su_tu_mien', 'tien_su_tu_mien_ghi_ro'],
  ['tien_su_di_ung', 'tien_su_di_ung_ghi_ro'],
  ['tien_su_phan_ve', 'tien_su_phan_ve_ghi_ro'],
  ['tien_su_viem_nhiem_man', 'tien_su_viem_nhiem_man_ghi_ro'],
  ['tien_su_benh_khac', 'tien_su_benh_khac_ghi_ro'],
]);

const SELF_REPORT_RECORD_FIELDS = Object.freeze([
  'thoi_gian_khoi_phat_tuan',
  'tien_su_gia_dinh',
  'tien_su_gia_dinh_ghi_ro',
  'da_dieu_tri_truoc_kham',
]);

function assertConsultationPorts({ reads, uow } = {}) {
  if (!reads || typeof reads.listQueue !== 'function') {
    throw new Error('Consultation service requires a reads.listQueue port');
  }
  if (!uow || typeof uow.run !== 'function') {
    throw new Error('Consultation service requires a uow.run transaction port');
  }
}

module.exports = {
  PERSONAL_HISTORY_PAIRS,
  SELF_REPORT_RECORD_FIELDS,
  assertConsultationPorts,
};
