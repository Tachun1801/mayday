const { HttpError } = require('../../shared/errors');
const { DEFAULT_ACTION_PERMISSIONS, isActionAllowed } = require('../../config/auth');
const { identifier } = require('./clinical.validation');
const { parseWorklistQuery, parseOmnisearchQuery } = require('./workstation-nav.validation');
const { assertTreatingDoctorRole } = require('./record-access');
const { createWorkstationNavRepository } = require('./workstation-nav.repository');

function hasCapability(principal, action, actionPermissions = DEFAULT_ACTION_PERMISSIONS) {
  if (!principal) return false;
  if (Array.isArray(principal.allowed_actions)) {
    return principal.allowed_actions.includes(action);
  }
  const mapping = Object.hasOwn(actionPermissions, action) ? actionPermissions[action] : null;
  return isActionAllowed(principal.permissions, mapping);
}

function sanitizeWorklistRow(row) {
  const hasVisit = row.has_visit === true;
  if (!hasVisit) {
    // Pending unassigned consultation: enforce strict pre-acceptance privacy projection
    return {
      record_id: String(row.record_id),
      patient_id: String(row.patient_id),
      full_name: row.full_name ?? null,
      phone: null,
      gender: null,
      birth_date: null,
      ma_his: null,
      loai_benh_an: row.loai_benh_an,
      trang_thai: row.trang_thai,
      worklist_state: 'pending',
      has_visit: false,
      visit_count: 0,
      latest_visit_id: null,
      latest_visit_number: null,
      latest_visit_date: null,
      next_follow_up_date: null,
      main_diagnosis: null,
      patient_attachment_count: 0,
    };
  }
  return {
    record_id: String(row.record_id),
    patient_id: String(row.patient_id),
    full_name: row.full_name ?? null,
    phone: row.phone ?? null,
    gender: row.gender ?? null,
    birth_date: row.birth_date ?? null,
    ma_his: row.ma_his ?? null,
    loai_benh_an: row.loai_benh_an,
    trang_thai: row.trang_thai,
    worklist_state: row.trang_thai,
    has_visit: true,
    visit_count: Number(row.visit_count || 0),
    latest_visit_id: row.latest_visit_id == null ? null : String(row.latest_visit_id),
    latest_visit_number: row.latest_visit_number == null ? null : Number(row.latest_visit_number),
    latest_visit_date: row.latest_visit_date ?? null,
    next_follow_up_date: row.next_follow_up_date ?? null,
    main_diagnosis: row.main_diagnosis ?? null,
    patient_attachment_count: Number(row.patient_attachment_count || 0),
  };
}

function createWorkstationNavService({ pool, actionPermissions = DEFAULT_ACTION_PERMISSIONS }) {
  const repository = createWorkstationNavRepository(pool);

  return {
    hasCapability: (principal, action) => hasCapability(principal, action, actionPermissions),

    async worklist(principal, rawQuery) {
      if (!principal?.staff_id) {
        throw new HttpError(403, '3101', 'Permission denied');
      }
      assertTreatingDoctorRole(principal);
      const staffId = identifier(String(principal.staff_id));
      const filters = parseWorklistQuery(rawQuery);
      const canQueue = hasCapability(principal, 'patients.write', actionPermissions)
        && hasCapability(principal, 'records.write', actionPermissions);
      const counts = await repository.countWorklistStates(staffId, canQueue);
      if (filters.status === 'pending' && !canQueue) {
        return { items: [], total: 0, page: filters.page, limit: filters.limit, counts };
      }
      const rows = await repository.listWorklistItems(staffId, {
        ...filters,
        includePending: canQueue,
      });
      const total = rows.length > 0 ? Number(rows[0].total_count || rows.length) : 0;
      return {
        items: rows.map(sanitizeWorklistRow),
        total,
        page: filters.page,
        limit: filters.limit,
        counts,
      };
    },

    async counters(principal) {
      if (!principal?.account_id && !principal?.staff_id && !principal?.patient_id) {
        throw new HttpError(401, '3003', 'User not authenticated');
      }
      const accountId = principal.account_id ? identifier(String(principal.account_id)) : null;
      const unread = await repository.countUnreadNotifications(accountId);

      if (principal.staff_id) {
        const staffId = identifier(String(principal.staff_id));
        const dualPatientId = principal.patient_id ? identifier(String(principal.patient_id)) : null;
        const canQueue = hasCapability(principal, 'patients.write', actionPermissions)
          && hasCapability(principal, 'records.write', actionPermissions);
        const canRecords = hasCapability(principal, 'records.read', actionPermissions);
        const [pendingQueueCount, activeRecordsCount, assignment, patientActiveRecordsCount] = await Promise.all([
          canQueue ? repository.countPendingQueue() : Promise.resolve(null),
          canRecords ? repository.countStaffActiveRecords(staffId) : Promise.resolve(0),
          repository.findStaffAssignment(staffId),
          dualPatientId
            ? (canRecords ? repository.countPatientActiveRecords(dualPatientId) : Promise.resolve(0))
            : Promise.resolve(undefined),
        ]);
        return {
          unread_notifications: unread,
          pending_queue_count: pendingQueueCount,
          active_records_count: activeRecordsCount,
          ...(patientActiveRecordsCount !== undefined ? { patient_active_records_count: patientActiveRecordsCount } : {}),
          staff_assignment: assignment
            ? {
                branch_id: assignment.branch_id ?? null,
                branch_name: assignment.branch_name ?? null,
                department_id: assignment.department_id ?? null,
                department_name: assignment.department_name ?? null,
                room_id: assignment.room_id ?? null,
                room_name: assignment.room_name ?? null,
              }
            : null,
        };
      }

      const patientId = principal.patient_id ? identifier(String(principal.patient_id)) : null;
      const canOwnRecords = patientId && hasCapability(principal, 'records.read', actionPermissions);
      const activeOwn = canOwnRecords ? await repository.countPatientActiveRecords(patientId) : 0;
      return {
        unread_notifications: unread,
        pending_queue_count: null,
        active_records_count: activeOwn,
        staff_assignment: null,
      };
    },

    async search(principal, rawQuery) {
      if (!principal?.staff_id) {
        throw new HttpError(403, '3101', 'Permission denied');
      }
      const staffId = identifier(String(principal.staff_id));
      const q = parseOmnisearchQuery(rawQuery);
      const canPatients = hasCapability(principal, 'patients.read', actionPermissions);
      const canRecords = hasCapability(principal, 'records.read', actionPermissions);
      if (!canPatients && !canRecords) {
        throw new HttpError(403, '3101', 'Permission denied');
      }
      const canQueue = hasCapability(principal, 'patients.write', actionPermissions)
        && hasCapability(principal, 'records.write', actionPermissions);
      const [patients, records] = await Promise.all([
        canPatients ? repository.searchAssignedPatients(staffId, q) : Promise.resolve([]),
        canRecords ? repository.searchAccessibleRecords(staffId, q, canQueue) : Promise.resolve([]),
      ]);
      return {
        patients,
        records: records.map((r) => ({
          record_id: String(r.record_id),
          patient_id: String(r.patient_id),
          full_name: r.full_name ?? null,
          loai_benh_an: r.loai_benh_an,
          trang_thai: r.trang_thai,
          has_visit: r.has_visit === true,
          worklist_state: r.has_visit === true ? r.trang_thai : 'pending',
        })),
      };
    },
  };
}

module.exports = {
  hasCapability,
  createWorkstationNavService,
};
