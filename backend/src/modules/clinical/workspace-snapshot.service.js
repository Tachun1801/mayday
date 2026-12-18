const { HttpError } = require('../../shared/errors');
const { DEFAULT_ACTION_PERMISSIONS } = require('../../config/auth');
const { identifier } = require('./clinical.validation');
const { serialize } = require('./clinical.service');
const { hasCapability } = require('./workstation-nav.service');
const { createWorkspaceSnapshotRepository } = require('./workspace-snapshot.repository');

function toFiniteNum(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function buildLongitudinalTimeline({ visits = [], uasAssessments = [], proms = [], prescriptions = [] }) {
  const uasByVisit = new Map();
  for (const item of uasAssessments || []) {
    const key = String(item.ma_phien_kham_man);
    if (!uasByVisit.has(key)) uasByVisit.set(key, item);
  }
  const promsByVisit = new Map();
  for (const item of proms || []) {
    const key = String(item.ma_phien_kham_man);
    if (!promsByVisit.has(key)) promsByVisit.set(key, item);
  }
  const rxByVisit = new Map();
  const stepsByVisit = new Map();
  for (const rx of prescriptions || []) {
    if (!rx.ma_phien_kham || rx.trang_thai_don === 'HUY') continue;
    const key = String(rx.ma_phien_kham);
    const medNames = (rx.items || []).map((m) => m.ten_thuoc || m.ten_thuoc_bo_sung || m.ma_thuoc).filter(Boolean);
    if (medNames.length) {
      const prev = rxByVisit.get(key) || [];
      rxByVisit.set(key, [...prev, ...medNames]);
    }
    const planSteps = (rx.items || []).map((m) => m.ma_ke_hoach_dieu_tri).filter(Boolean);
    if (planSteps.length) {
      const prevSteps = stepsByVisit.get(key) || [];
      stepsByVisit.set(key, [...prevSteps, ...planSteps]);
    }
  }

  let prevUas = null;
  let prevUct = null;
  return visits.map((v) => {
    const vKey = String(v.ma_phien_kham);
    const uas = uasByVisit.get(vKey) || null;
    const pr = promsByVisit.get(vKey) || null;
    const uasNoMed = toFiniteNum(uas?.uas7_tong_khong_dung_thuoc);
    const uasRegMed = toFiniteNum(uas?.uas7_tong_dung_thuoc_deu);
    const primaryUas = uasNoMed ?? uasRegMed;
    const uct = toFiniteNum(pr?.uct_diem);
    const aect = toFiniteNum(pr?.aect_diem);
    const dlqi = toFiniteNum(pr?.dlqi_diem);

    const uasDelta = primaryUas !== null && prevUas !== null ? primaryUas - prevUas : null;
    const uctDelta = uct !== null && prevUct !== null ? uct - prevUct : null;
    if (primaryUas !== null) prevUas = primaryUas;
    if (uct !== null) prevUct = uct;

    const meds = rxByVisit.get(vKey) || [];
    const steps = stepsByVisit.get(vKey) || [];
    return {
      visit_id: vKey,
      lan_kham_thu: Number(v.lan_kham_thu || 1),
      ngay_kham: v.ngay_kham ?? null,
      ngay_hen_tai_kham: v.ngay_hen_tai_kham ?? null,
      doctor_id: v.ma_bac_si == null ? null : String(v.ma_bac_si),
      doctor_name: v.doctor_name ?? null,
      room_name: v.room_name ?? null,
      uas7_khong_dung_thuoc: uasNoMed,
      uas7_dung_thuoc_deu: uasRegMed,
      uas7_primary: primaryUas,
      uas7_delta: uasDelta,
      uct_diem: uct,
      uct_delta: uctDelta,
      aect_diem: aect,
      dlqi_diem: dlqi,
      treatment_summary: meds.length ? [...new Set(meds)].join(' + ') : null,
      treatment_steps: [...new Set(steps)],
    };
  });
}

function resolveBoundTemplateId(record, visits, forms) {
  if (record?.ma_mau_ban_dau != null) return String(record.ma_mau_ban_dau);
  for (let i = visits.length - 1; i >= 0; i -= 1) {
    if (visits[i]?.ma_mau != null) return String(visits[i].ma_mau);
  }
  const benhAnForm = (forms?.items || []).find((f) => f.type === 'BENH_AN' && f.template_id != null);
  if (benhAnForm) return String(benhAnForm.template_id);
  const anyForm = (forms?.items || []).find((f) => f.template_id != null);
  return anyForm ? String(anyForm.template_id) : null;
}

function createWorkspaceSnapshotService({ pool, actionPermissions = DEFAULT_ACTION_PERMISSIONS }) {
  return {
    async readWorkspace(principal, rawRecordId) {
      if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
      const recordId = identifier(rawRecordId);
      const client = await pool.connect();
      let txOpened = false;
      try {
        await client.query('BEGIN TRANSACTION READ ONLY');
        txOpened = true;
        const repo = createWorkspaceSnapshotRepository(client);
        const record = await repo.readRecord(principal, recordId);
        if (!record) {
          throw new HttpError(404, '4001', 'Medical record not found');
        }

        const canRx = hasCapability(principal, 'prescriptions.read', actionPermissions);
        const canLabs = hasCapability(principal, 'labs.read', actionPermissions);
        const canUas = hasCapability(principal, 'uas.read', actionPermissions);
        const canMedia = hasCapability(principal, 'media.read', actionPermissions);

        const patientId = String(record.ma_benh_nhan);
        const recordType = record.loai_benh_an;

        const patient = await repo.readPatientById(patientId);
        const cancellationInfo = await repo.readCancellationInfo(record);
        const redFlagScreenings = await repo.readRedFlagScreenings(patientId);
        const provocationCatalog = recordType === 'MAN' ? await repo.readProvocationCatalog() : [];
        const visits = await repo.readVisitsWithDetails(recordId, recordType);
        const history = await repo.readHistory(recordId, recordType);
        const prescriptions = canRx ? await repo.readPrescriptions(recordId) : null;
        const labRequests = canLabs ? await repo.readLabRequests(recordId) : null;
        const labCatalog = canLabs ? await repo.readLabCatalog(recordType) : null;
        const labs = canLabs ? await repo.readLabs(recordId, recordType) : null;
        const chronic = recordType === 'MAN' ? await repo.readChronicData(principal, recordId, canUas) : null;
        const forms = await repo.readFormsAndClassifications(recordId, patientId);
        const attachments = canMedia ? await repo.readAttachments(recordId, patientId) : null;

        const boundTemplateId = resolveBoundTemplateId(record, visits, forms);
        const activeTemplateStructure = boundTemplateId
          ? await repo.readBoundTemplateStructure(boundTemplateId)
          : null;

        const timeline = buildLongitudinalTimeline({
          visits,
          uasAssessments: chronic?.uas_assessments || [],
          proms: chronic?.proms || [],
          prescriptions: prescriptions || [],
        });

        return serialize({
          record,
          cancellation_info: cancellationInfo,
          patient,
          red_flag_screenings: redFlagScreenings,
          provocation_catalog: provocationCatalog,
          visits,
          history,
          prescriptions,
          lab_requests: labRequests,
          lab_catalog: labCatalog,
          labs,
          chronic,
          forms,
          active_template_structure: activeTemplateStructure,
          attachments,
          timeline,
        });
      } finally {
        if (txOpened) {
          try { await client.query('ROLLBACK'); } catch { /* ignore rollback error on cleanup */ }
        }
        client.release();
      }
    },
  };
}

module.exports = {
  buildLongitudinalTimeline,
  createWorkspaceSnapshotService,
};
