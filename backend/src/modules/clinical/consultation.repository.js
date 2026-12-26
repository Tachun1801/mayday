const { toDomainRecord } = require('./consultation.mapper');
const { publishPatientNotificationSafely } = require('../notifications/notifications.publisher');
const { checkStaffRoom, historyRow, insertFields, insertVisit, updateFields } = require('./clinical-write.repository');
const { setActorContext } = require('../forms/forms.repository');

const QUEUE_PREDICATE = `h.trang_thai = 'draft' AND NOT EXISTS (
  SELECT 1 FROM public.phienkham v WHERE v.ma_ho_so = h.ma_ho_so
)`;

function createConsultationReadsRepository(pool) {
  return {
    async listQueue(paging) {
      const countRes = await pool.query(
        `SELECT count(*)::text AS total
         FROM public.hosobenhan h
         JOIN public.nguoi n ON n.ma_nguoi = h.ma_benh_nhan
         WHERE ${QUEUE_PREDICATE}`,
      );
      const listRes = await pool.query(
        `SELECT h.ma_ho_so::text AS record_id,
                h.ma_benh_nhan::text AS patient_id,
                n.ho_ten AS full_name,
                n.so_dien_thoai AS phone,
                h.loai_benh_an,
                h.trang_thai AS status,
                COALESCE(
                  h.thoi_diem_kham_lan_dau,
                  (SELECT MIN(p.thoi_diem_tao) FROM public.phieutraloi p WHERE p.ma_ho_so = h.ma_ho_so),
                  (SELECT MIN(t.thoi_diem_tao) FROM public.tepdinhkem t WHERE t.ma_ho_so = h.ma_ho_so)
                ) AS submitted_at
         FROM public.hosobenhan h
         JOIN public.nguoi n ON n.ma_nguoi = h.ma_benh_nhan
         WHERE ${QUEUE_PREDICATE}
         ORDER BY h.ma_ho_so ASC
         LIMIT $1 OFFSET $2`,
        [paging.limit, paging.offset],
      );
      return {
        items: listRes.rows,
        total: Number(countRes.rows[0]?.total || 0),
        page: paging.page,
        limit: paging.limit,
      };
    },
  };
}

function createConsultationTxRepositories(client) {
  return {
    records: {
      async createDraft({ patientId, kind, recordFields = {} }) {
        const entries = Object.entries(recordFields);
        const cols = ['ma_benh_nhan', 'loai_benh_an', ...entries.map(([key]) => key)];
        const vals = [patientId, kind, ...entries.map(([, value]) => value)];
        const placeholders = vals.map((_, index) => `$${index + 1}`).join(', ');
        const { rows } = await client.query(
          `INSERT INTO public.hosobenhan (${cols.join(', ')})
           VALUES (${placeholders})
           RETURNING ma_ho_so::text AS id, ma_benh_nhan::text AS patient_id, loai_benh_an AS kind, trang_thai AS status, thoi_diem_kham_lan_dau`,
          vals,
        );
        const created = toDomainRecord(rows[0]);
        const subtypeTable = kind === 'CAP' ? 'benhanmaydaycap' : 'benhanmaydayman';
        await client.query(`INSERT INTO public.${subtypeTable} (ma_ho_so) VALUES ($1)`, [created.id]);
        return created;
      },

      async lockOwned(recordId, patientId) {
        const { rows } = await client.query(
          `SELECT h.ma_ho_so::text AS id,
                  h.ma_benh_nhan::text AS patient_id,
                  h.loai_benh_an AS kind,
                  h.trang_thai AS status,
                  h.thoi_diem_kham_lan_dau
           FROM public.hosobenhan h
           WHERE h.ma_ho_so = $1 AND h.ma_benh_nhan = $2
           FOR UPDATE OF h`,
          [recordId, patientId],
        );
        return toDomainRecord(rows[0] || null);
      },

      async lockUnassigned(recordId) {
        const { rows } = await client.query(
          `SELECT h.ma_ho_so::text AS id,
                  h.ma_benh_nhan::text AS patient_id,
                  h.loai_benh_an AS kind,
                  h.ma_mau_ban_dau::text AS initial_template_id,
                  h.trang_thai AS status,
                  h.thoi_diem_kham_lan_dau
           FROM public.hosobenhan h
           WHERE h.ma_ho_so = $1
           FOR UPDATE OF h`,
          [recordId],
        );
        return toDomainRecord(rows[0] || null);
      },

      async hasAnyVisit(recordId) {
        const { rows } = await client.query(
          'SELECT 1 FROM public.phienkham v WHERE v.ma_ho_so = $1 LIMIT 1',
          [recordId],
        );
        return Boolean(rows[0]);
      },

      async markInProgress(recordId) {
        await client.query(
          `UPDATE public.hosobenhan SET trang_thai = 'in_progress',
            thoi_diem_kham_lan_dau = COALESCE(thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP)
           WHERE ma_ho_so = $1`,
          [recordId],
        );
      },

      async patchSelfReport(recordId, recordFields = {}) {
        if (!Object.keys(recordFields).length) return;
        await updateFields(client, 'hosobenhan', 'ma_ho_so', recordId, recordFields);
      },
    },

    histories: {
      async patchPersonal(recordId, fields = {}) {
        if (!Object.keys(fields).length) return;
        const existing = await historyRow(client, 'tiensubanthan', 'ma_tien_su_ban_than', recordId);
        if (existing) {
          await updateFields(client, 'tiensubanthan', 'ma_tien_su_ban_than', existing.id, fields);
        } else {
          await insertFields(client, 'tiensubanthan', { ma_ho_so: recordId }, fields);
        }
      },
    },

    staff: {
      async assertOwnBranchRoom(staffId, roomId) {
        await checkStaffRoom(client, staffId, roomId);
      },
    },

    visits: {
      async createInitial({ recordId, staffId, kind, templateId = null, date, roomId }) {
        if (kind === 'TUY_CHINH') {
          await setActorContext(client, { staff_id: staffId });
        }
        const created = await insertVisit(client, recordId, staffId, kind, {
          ngay_kham: date,
          ma_phong_kham: roomId ?? null,
          ma_mau: templateId,
        });
        return { visitId: String(created.visit_id) };
      },
    },

    notifications: {
      async publishAccepted({ patientId, recordId, staffId }) {
        await publishPatientNotificationSafely(client, {
          patientId,
          type: 'HE_THONG',
          title: 'Hồ sơ bệnh án đã được bác sĩ tiếp nhận',
          content: `Hồ sơ #${recordId} đã chuyển sang trạng thái đang khám.`,
          data: { medical_record_id: recordId, assigned_doctor_id: staffId, status: 'in_progress' },
        });
      },
    },
  };
}

module.exports = {
  QUEUE_PREDICATE,
  createConsultationReadsRepository,
  createConsultationTxRepositories,
};
