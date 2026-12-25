const { serialize } = require('./clinical.service');

function toDomainRecord(row) {
  if (!row) return null;
  const id = row.id ?? row.record_id ?? row.ma_ho_so;
  const patientId = row.patientId ?? row.patient_id ?? row.ma_benh_nhan;
  const kind = row.kind ?? row.loai_benh_an;
  const status = row.status ?? row.trang_thai;
  const firstExamRaw = row.firstExamAt ?? row.thoi_diem_kham_lan_dau ?? null;
  const firstExamAt = firstExamRaw instanceof Date
    ? firstExamRaw.toISOString()
    : firstExamRaw == null
      ? null
      : String(firstExamRaw);
  const domain = {
    id: String(id),
    patientId: String(patientId),
    kind: String(kind),
    status: String(status),
    firstExamAt,
  };
  if (row.has_visit !== undefined || row.hasVisit !== undefined) {
    domain.hasVisit = Boolean(row.has_visit ?? row.hasVisit);
  }
  const initialTemplateRaw = row.initial_template_id ?? row.ma_mau_ban_dau ?? row.initialTemplateId ?? null;
  if (initialTemplateRaw != null) {
    domain.initialTemplateId = String(initialTemplateRaw);
  }
  return domain;
}

function toCreatedConsultationDto(record) {
  const domain = toDomainRecord(record);
  return {
    record_id: domain.id,
    status: domain.status,
  };
}

function toPatchedConsultationDto(recordId) {
  return {
    record_id: String(recordId),
  };
}

function maskPhone(raw) {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\s+/g, '');
  if (!digits) return null;
  if (digits.length <= 6) return `${digits.slice(0, 2)}***`;
  return `${digits.slice(0, 3)}***${digits.slice(-4)}`;
}

function toQueueItemDto(row) {
  const masked = maskPhone(row.phone ?? row.so_dien_thoai ?? null);
  const submittedAt = row.submitted_at instanceof Date
    ? row.submitted_at.toISOString()
    : (row.submitted_at ?? null);
  return {
    record_id: String(row.record_id ?? row.ma_ho_so),
    patient_id: String(row.patient_id ?? row.ma_benh_nhan),
    full_name: String(row.full_name ?? row.ho_ten ?? ''),
    loai_benh_an: String(row.loai_benh_an ?? row.kind),
    status: String(row.status ?? row.trang_thai),
    ...(masked !== null ? { phone_masked: masked } : {}),
    ...(submittedAt !== null ? { submitted_at: submittedAt } : {}),
  };
}

function toQueuePageDto(pageResult) {
  return serialize({
    items: Array.isArray(pageResult?.items) ? pageResult.items.map(toQueueItemDto) : [],
    total: Number(pageResult?.total || 0),
    page: Number(pageResult?.page || 1),
    limit: Number(pageResult?.limit || 20),
  });
}

function toAcceptedConsultationDto({ patientId, recordId, visitId, status = 'draft' }) {
  return {
    patient_id: String(patientId),
    record_id: String(recordId),
    visit_id: String(visitId),
    status: String(status),
  };
}

module.exports = {
  toDomainRecord,
  toCreatedConsultationDto,
  toPatchedConsultationDto,
  toQueueItemDto,
  toQueuePageDto,
  toAcceptedConsultationDto,
};
