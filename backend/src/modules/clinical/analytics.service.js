const { HttpError } = require('../../shared/errors');
const { withReadOnlyTransaction } = require('../../database/transaction');
const { DEFAULT_ACTION_PERMISSIONS } = require('../../config/auth');
const { identifier } = require('./clinical.validation');
const { hasCapability } = require('./workstation-nav.service');
const { createAnalyticsRepository } = require('./analytics.repository');

function summarizeRecords(rows) {
  const byType = { CAP: 0, MAN: 0, TUY_CHINH: 0 };
  const byStatus = { draft: 0, in_progress: 0, completed: 0 };
  let total = 0;
  for (const row of rows) {
    const count = Number(row.cnt || 0);
    total += count;
    if (Object.hasOwn(byType, row.loai_benh_an)) {
      byType[row.loai_benh_an] += count;
    }
    if (Object.hasOwn(byStatus, row.trang_thai)) {
      byStatus[row.trang_thai] += count;
    }
  }
  return { total, byType, byStatus };
}

function summarizeChronicSubtypes(rows) {
  const byMainDiagnosis = {};
  const byCsuSubgroup = {};
  for (const row of rows) {
    const count = Number(row.cnt || 0);
    const diagKey = row.chan_doan_chinh || 'Chưa phân loại';
    byMainDiagnosis[diagKey] = (byMainDiagnosis[diagKey] || 0) + count;
    if (row.phan_nhom_csu && ['CSU', 'CSU + CIndU'].includes(row.chan_doan_chinh)) {
      byCsuSubgroup[row.phan_nhom_csu] = (byCsuSubgroup[row.phan_nhom_csu] || 0) + count;
    }
  }
  return {
    by_main_diagnosis: byMainDiagnosis,
    by_csu_subgroup: byCsuSubgroup,
  };
}

function createAnalyticsService({ pool, actionPermissions = DEFAULT_ACTION_PERMISSIONS } = {}) {
  return {
    async overview(principal) {
      if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
      if (!principal?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
      if (!['bac_si', 'admin'].includes(principal?.role_name)) {
        throw new HttpError(403, '3103', 'Analytics access requires doctor or admin role');
      }

      const staffId = identifier(String(principal.staff_id));
      const canRecords = hasCapability(principal, 'records.read', actionPermissions);
      const canUas = hasCapability(principal, 'uas.read', actionPermissions);
      const canRx = hasCapability(principal, 'prescriptions.read', actionPermissions);
      const canLabs = hasCapability(principal, 'labs.read', actionPermissions);
      const canBranchOps = hasCapability(principal, 'facilities.read', actionPermissions)
        || hasCapability(principal, 'accounts.read', actionPermissions);
      const canQueue = hasCapability(principal, 'patients.write', actionPermissions)
        && hasCapability(principal, 'records.write', actionPermissions);

      if (!canRecords && !canBranchOps) {
        throw new HttpError(403, '3101', 'Permission denied');
      }

      return withReadOnlyTransaction(pool, async (client) => {
        const repo = createAnalyticsRepository(client);

        let clinicalCohort = null;
        if (canRecords && principal.role_name !== 'admin') {
          const summaryRows = await repo.readRecordsSummary(staffId);
          const { total, byType, byStatus } = summarizeRecords(summaryRows);
          const subtypeRows = await repo.readChronicSubtypes(staffId);
          const uasBandsRaw = canUas ? await repo.readUas7Bands(staffId) : null;
          const uctControlRaw = await repo.readUctControl(staffId);
          const treatmentLadder = canRx ? await repo.readTreatmentLadder(staffId) : null;
          const diaryAdherence = canUas ? await repo.readDiaryAdherence(staffId) : null;
          const redFlagCount = await repo.readRedFlagAlertsCount(staffId);

          clinicalCohort = {
            total_assigned_records: total,
            records_by_type: byType,
            records_by_status: byStatus,
            chronic_subtypes: summarizeChronicSubtypes(subtypeRows),
            disease_control: {
              uas7_bands: uasBandsRaw
                ? {
                    band_0: Number(uasBandsRaw.band_0 || 0),
                    band_1_6: Number(uasBandsRaw.band_1_6 || 0),
                    band_7_15: Number(uasBandsRaw.band_7_15 || 0),
                    band_16_27: Number(uasBandsRaw.band_16_27 || 0),
                    band_28_42: Number(uasBandsRaw.band_28_42 || 0),
                    note: 'Dải điểm tham chiếu mô tả theo đánh giá bác sĩ gần nhất (P07)',
                  }
                : null,
              uct_control: {
                controlled_gte_12: Number(uctControlRaw.controlled_gte_12 || 0),
                uncontrolled_lt_12: Number(uctControlRaw.uncontrolled_lt_12 || 0),
                total_assessed: Number(uctControlRaw.total_assessed || 0),
              },
            },
            treatment_ladder: treatmentLadder,
            diary_adherence: diaryAdherence,
            red_flag_alerts_count: redFlagCount,
          };
        }

        let branchOperations = null;
        if (canBranchOps) {
          const branchInfo = await repo.readStaffBranch(staffId);
          if (branchInfo?.branch_id) {
            const branchId = String(branchInfo.branch_id);
            const counts = await repo.readBranchCounts(branchId);
            const departmentsWorkload = await repo.readDepartmentsWorkload(branchId);
            const labTurnaround = canLabs ? await repo.readLabTurnaround(branchId) : null;
            const classificationConcordance = await repo.readClassificationConcordance(branchId);

            const totalRooms = Number(counts.total_rooms || 0);
            const assignedRooms = counts.assigned_rooms_count != null
              ? Number(counts.assigned_rooms_count)
              : departmentsWorkload.reduce((sum, d) => sum + Number(d.room_count || 0), 0);
            const unassignedRooms = counts.unassigned_rooms_count != null
              ? Number(counts.unassigned_rooms_count)
              : Math.max(0, totalRooms - assignedRooms);

            branchOperations = {
              branch_summary: {
                branch_id: branchId,
                branch_name: branchInfo.branch_name,
                total_departments: Number(counts.total_departments || 0),
                total_rooms: totalRooms,
                assigned_rooms_count: assignedRooms,
                unassigned_rooms_count: unassignedRooms,
                active_staff_count: Number(counts.active_staff_count || 0),
                active_records_count: Number(counts.active_records_count || 0),
                pending_queue_count: canQueue ? Number(counts.pending_queue_count || 0) : null,
                pending_queue_scope: canQueue ? 'system' : null,
              },
              departments_workload: departmentsWorkload,
              lab_turnaround: labTurnaround,
              classification_concordance: classificationConcordance,
            };
          }
        }

        return {
          generated_at: new Date().toISOString(),
          clinical_cohort: clinicalCohort,
          branch_operations: branchOperations,
        };
      });
    },
  };
}

module.exports = { createAnalyticsService };
