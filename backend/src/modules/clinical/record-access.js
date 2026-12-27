// Public SQL scope contract for read/media resource queries. Assignment-only
// clinical writes keep the stricter record-workflow repository lock.
const { HttpError } = require('../../shared/errors');

// Nurses (dieu_duong) are read-only observers of their branch: a record or patient belongs to a branch once a doctor of that
// branch has a visit on it. Pass { forWrite: true } to keep the strict own-visit scope; every write lookup must do so.
function isNurse(principal) {
  return principal?.role_name === 'dieu_duong' && Boolean(principal?.staff_id);
}

// SQL predicate: a visit on `recordAlias` whose doctor works in the same branch as the staff id bound at `staffParam`.
function branchVisitExists(recordAlias, staffParam) {
  return `EXISTS (SELECT 1 FROM public.phienkham branch_v JOIN public.nhanvien branch_d ON branch_d.ma_nhan_vien = branch_v.ma_bac_si
    WHERE branch_v.ma_ho_so = ${recordAlias}.ma_ho_so AND branch_d.ma_chi_nhanh = (
      SELECT me.ma_chi_nhanh FROM public.nhanvien me WHERE me.ma_nhan_vien = ${staffParam}::bigint))`;
}

function recordScope(principal, values, alias = 'h', { forWrite = false } = {}) {
  if (!principal?.patient_id && !principal?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
  values.push(principal.patient_id || null, principal.staff_id || null);
  const staffParam = `$${values.length}`;
  const nurseRead = !forWrite && isNurse(principal) ? ` OR ${branchVisitExists(alias, staffParam)}` : '';
  return `(${alias}.ma_benh_nhan = $${values.length - 1}::bigint OR EXISTS (
    SELECT 1 FROM public.phienkham scope_v WHERE scope_v.ma_ho_so = ${alias}.ma_ho_so
    AND scope_v.ma_bac_si = ${staffParam}::bigint)${nurseRead})`;
}

async function findAccessibleRecord(db, recordId, principal, lock = false) {
  const values = [recordId], where = recordScope(principal, values, 'h', { forWrite: true });
  const { rows } = await db.query(`SELECT h.ma_ho_so::text AS id, h.trang_thai AS status,
    h.loai_benh_an, h.ma_benh_nhan::text AS patient_id FROM public.hosobenhan h
    WHERE h.ma_ho_so = $1 AND ${where}${lock ? ' FOR UPDATE OF h' : ''}`, values);
  return rows[0] || null;
}
function assertTreatingDoctorRole(principal) {
  if (principal?.role_name !== 'bac_si') {
    throw new HttpError(403, '3103', 'Doctor role required');
  }
}

// Patient administration (create account, edit profile) is open to doctors and nurses; clinical writes stay doctor-only.
function assertPatientManagerRole(principal) {
  if (principal?.role_name !== 'bac_si' && principal?.role_name !== 'dieu_duong') {
    throw new HttpError(403, '3103', 'Doctor or nurse role required');
  }
}

module.exports = { assertPatientManagerRole, isNurse, branchVisitExists, recordScope, findAccessibleRecord, assertTreatingDoctorRole };
