const { HttpError } = require('../../shared/errors');
const { withReadOnlyTransaction } = require('../../database/transaction');
const { identifier } = require('./clinical.validation');
const { scoreDate } = require('./uas.service');
const { serialize } = require('./clinical.service');
const repo = require('./patient-dashboard.repository');

async function withReadOnlySnapshot(pool, operation) {
  if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
  return serialize(await withReadOnlyTransaction(pool, operation));
}

function createPatientDashboardService({ pool, today = scoreDate } = {}) {
  return {
    async readDashboard(principal) {
      if (!principal?.patient_id) {
        throw new HttpError(403, '3101', 'Permission denied');
      }
      const patientId = identifier(String(principal.patient_id));
      const todayDate = today();

      return withReadOnlySnapshot(pool, async (client) => {
        const records = await repo.listPatientRecordsSummary(client, patientId, todayDate);
        const activeMan = records.find(
          (row) => row.loai_benh_an === 'MAN' && ['draft', 'in_progress'].includes(row.trang_thai),
        );
        const uasEntry = await repo.readTodayUasEntry(client, patientId, todayDate);
        const activeCycle = await repo.readActiveUasCycle(client, patientId, todayDate);
        const aasEntry = await repo.readTodayAasEntry(client, patientId, todayDate);
        const upcomingFollowUps = await repo.listUpcomingFollowUps(client, patientId, todayDate);
        const unreadCount = await repo.countUnreadNotifications(client, principal.account_id || null);

        return {
          today: todayDate,
          active_man_record_id: activeMan ? String(activeMan.ma_ho_so) : null,
          records_summary: records,
          uas_today: {
            scored_today: Boolean(uasEntry),
            entry: uasEntry,
            active_cycle: activeCycle,
          },
          aas_today: {
            scored_today: Boolean(aasEntry),
            entry: aasEntry,
          },
          upcoming_follow_ups: upcomingFollowUps,
          unread_notifications_count: unreadCount,
        };
      });
    },
  };
}

module.exports = { createPatientDashboardService };
