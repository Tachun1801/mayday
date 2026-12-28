const { nameMatchSql } = require('../../shared/name-search');

function escapeLike(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function normalizeExactId(value) {
  const match = /^#?(\d+)$/.exec(value.trim());
  return match ? match[1] : value;
}

function createWorkstationNavRepository(pool) {
  return {
    async countWorklistStates(staffId, includePending) {
      const { rows } = await pool.query(
        `/* worklist_counts */
         SELECT
           COUNT(*) FILTER (
             WHERE $2::boolean IS TRUE
               AND h.trang_thai = 'draft'
               AND NOT EXISTS (SELECT 1 FROM public.phienkham pv WHERE pv.ma_ho_so = h.ma_ho_so)
           )::int AS pending,
           COUNT(*) FILTER (
             WHERE h.trang_thai = 'draft'
               AND EXISTS (SELECT 1 FROM public.phienkham pv WHERE pv.ma_ho_so = h.ma_ho_so AND pv.ma_bac_si = $1::bigint)
           )::int AS draft,
           COUNT(*) FILTER (
             WHERE h.trang_thai = 'in_progress'
               AND EXISTS (SELECT 1 FROM public.phienkham pv WHERE pv.ma_ho_so = h.ma_ho_so AND pv.ma_bac_si = $1::bigint)
           )::int AS in_progress,
           COUNT(*) FILTER (
             WHERE h.trang_thai = 'completed'
               AND EXISTS (SELECT 1 FROM public.phienkham pv WHERE pv.ma_ho_so = h.ma_ho_so AND pv.ma_bac_si = $1::bigint)
           )::int AS completed
         FROM public.hosobenhan h
         WHERE h.trang_thai <> 'cancelled'`,
        [staffId, Boolean(includePending)],
      );
      const row = rows[0] || {};
      return {
        pending: Number(row.pending || 0),
        draft: Number(row.draft || 0),
        in_progress: Number(row.in_progress || 0),
        completed: Number(row.completed || 0),
      };
    },

    async listWorklistItems(staffId, { includePending, status, type, keyword, limit, offset }) {
      const values = [staffId, Boolean(includePending)];
      const conditions = [
        `h.trang_thai <> 'cancelled'`,
        `(
          EXISTS (SELECT 1 FROM public.phienkham av WHERE av.ma_ho_so = h.ma_ho_so AND av.ma_bac_si = $1::bigint)
          OR ($2::boolean IS TRUE AND h.trang_thai = 'draft' AND NOT EXISTS (SELECT 1 FROM public.phienkham pv WHERE pv.ma_ho_so = h.ma_ho_so))
        )`,
      ];
      if (status === 'pending') {
        conditions.push(`($2::boolean IS TRUE AND h.trang_thai = 'draft' AND NOT EXISTS (SELECT 1 FROM public.phienkham pv WHERE pv.ma_ho_so = h.ma_ho_so))`);
      } else if (status === 'draft') {
        conditions.push(`(h.trang_thai = 'draft' AND EXISTS (SELECT 1 FROM public.phienkham av WHERE av.ma_ho_so = h.ma_ho_so AND av.ma_bac_si = $1::bigint))`);
      } else if (status === 'in_progress' || status === 'completed') {
        values.push(status);
        conditions.push(`(h.trang_thai = $${values.length} AND EXISTS (SELECT 1 FROM public.phienkham av WHERE av.ma_ho_so = h.ma_ho_so AND av.ma_bac_si = $1::bigint))`);
      }
      if (type) {
        values.push(type);
        conditions.push(`h.loai_benh_an = $${values.length}`);
      }
      if (keyword) {
        const cleanKeyword = normalizeExactId(keyword);
        values.push(`%${escapeLike(keyword)}%`);
        const kwIdx = values.length;
        values.push(cleanKeyword);
        // Name words match in any order; the whole keyword still drives phone, HIS and insurance matches.
        const nameSql = nameMatchSql('n.ho_ten', keyword, values);
        conditions.push(`(
          (n.ho_ten ILIKE $${kwIdx} ESCAPE '\\'${nameSql ? ` OR ${nameSql}` : ''})
          OR h.ma_ho_so::text = $${kwIdx + 1}
          OR h.ma_benh_nhan::text = $${kwIdx + 1}
          OR (
            EXISTS (SELECT 1 FROM public.phienkham av2 WHERE av2.ma_ho_so = h.ma_ho_so AND av2.ma_bac_si = $1::bigint)
            AND (
              COALESCE(n.so_dien_thoai, '') ILIKE $${kwIdx} ESCAPE '\\'
              OR COALESCE(b.ma_his, '') ILIKE $${kwIdx} ESCAPE '\\'
              OR COALESCE(b.bhyt_so_the, '') ILIKE $${kwIdx} ESCAPE '\\'
            )
          )
        )`);
      }
      values.push(limit, offset);
      const limitIdx = values.length - 1;
      const offsetIdx = values.length;

      const { rows } = await pool.query(
        `/* worklist_items */
         SELECT
           h.ma_ho_so::text AS record_id,
           h.ma_benh_nhan::text AS patient_id,
           n.ho_ten AS full_name,
           n.so_dien_thoai AS phone,
           n.gioi_tinh AS gender,
           n.ngay_sinh::text AS birth_date,
           b.ma_his,
           h.loai_benh_an,
           h.trang_thai,
           EXISTS (SELECT 1 FROM public.phienkham pv WHERE pv.ma_ho_so = h.ma_ho_so) AS has_visit,
           COALESCE(vs.visit_count, 0)::int AS visit_count,
           lv.ma_phien_kham::text AS latest_visit_id,
           lv.lan_kham_thu AS latest_visit_number,
           lv.ngay_kham::text AS latest_visit_date,
           lv.ngay_hen_tai_kham::text AS next_follow_up_date,
           CASE
             WHEN h.loai_benh_an = 'MAN' THEN bm.chan_doan_chinh
             WHEN h.loai_benh_an = 'CAP' THEN
               CASE
                 WHEN bc.cd_soc_phan_ve IS TRUE THEN 'Sốc phản vệ'
                 WHEN bc.cd_phan_ve IS TRUE THEN 'Phản vệ'
                 WHEN bc.cd_may_day_cap_nang IS TRUE THEN 'Mề đay cấp nặng'
                 WHEN bc.cd_may_day_cap_thong_thuong IS TRUE THEN 'Mề đay cấp thông thường'
                 ELSE NULL
               END
             ELSE NULL
           END AS main_diagnosis,
           (SELECT COUNT(*)::int FROM public.tepdinhkem t JOIN public.taikhoan tk ON tk.ma_tai_khoan = t.ma_tai_khoan WHERE t.ma_ho_so = h.ma_ho_so AND tk.ma_nguoi = h.ma_benh_nhan) AS patient_attachment_count,
           COUNT(*) OVER()::int AS total_count
         FROM public.hosobenhan h
         JOIN public.nguoi n ON n.ma_nguoi = h.ma_benh_nhan
         JOIN public.benhnhan b ON b.ma_benh_nhan = h.ma_benh_nhan
         LEFT JOIN public.benhanmaydayman bm ON bm.ma_ho_so = h.ma_ho_so
         LEFT JOIN public.benhanmaydaycap bc ON bc.ma_ho_so = h.ma_ho_so
         LEFT JOIN LATERAL (
           SELECT COUNT(*)::int AS visit_count
           FROM public.phienkham v_cnt
           WHERE v_cnt.ma_ho_so = h.ma_ho_so
         ) vs ON TRUE
         LEFT JOIN LATERAL (
           SELECT v_last.ma_phien_kham, v_last.lan_kham_thu, v_last.ngay_kham, v_last.ngay_hen_tai_kham
           FROM public.phienkham v_last
           WHERE v_last.ma_ho_so = h.ma_ho_so
           ORDER BY v_last.lan_kham_thu DESC
           LIMIT 1
         ) lv ON TRUE
         WHERE ${conditions.join(' AND ')}
         ORDER BY
           CASE
             WHEN NOT EXISTS (SELECT 1 FROM public.phienkham pv WHERE pv.ma_ho_so = h.ma_ho_so) THEN 0
             WHEN h.trang_thai = 'in_progress' THEN 1
             WHEN h.trang_thai = 'draft' THEN 2
             ELSE 3
           END ASC,
           COALESCE(lv.ngay_kham::text, '') DESC,
           h.ma_ho_so DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        values,
      );
      return rows;
    },

    async countUnreadNotifications(accountId) {
      if (!accountId) return 0;
      const { rows } = await pool.query(
        `SELECT COUNT(*)::int AS cnt
         FROM public.thongbao
         WHERE ma_tai_khoan = $1 AND thoi_diem_xoa IS NULL AND thoi_diem_doc IS NULL`,
        [accountId],
      );
      return Number(rows[0]?.cnt || 0);
    },

    async countPendingQueue() {
      const { rows } = await pool.query(
        `/* pending_queue_count */
         SELECT COUNT(*)::int AS cnt
         FROM public.hosobenhan h
         WHERE h.trang_thai = 'draft'
           AND NOT EXISTS (SELECT 1 FROM public.phienkham v WHERE v.ma_ho_so = h.ma_ho_so)`,
      );
      return Number(rows[0]?.cnt || 0);
    },

    async countStaffActiveRecords(staffId) {
      const { rows } = await pool.query(
        `/* staff_active_records */
         SELECT COUNT(*)::int AS cnt
         FROM public.hosobenhan h
         WHERE h.trang_thai IN ('draft', 'in_progress')
           AND EXISTS (SELECT 1 FROM public.phienkham v WHERE v.ma_ho_so = h.ma_ho_so AND v.ma_bac_si = $1::bigint)`,
        [staffId],
      );
      return Number(rows[0]?.cnt || 0);
    },

    async countPatientActiveRecords(patientId) {
      const { rows } = await pool.query(
        `/* patient_active_records */
         SELECT COUNT(*)::int AS cnt
         FROM public.hosobenhan h
         WHERE h.ma_benh_nhan = $1::bigint
           AND h.trang_thai IN ('draft', 'in_progress')`,
        [patientId],
      );
      return Number(rows[0]?.cnt || 0);
    },

    async findStaffAssignment(staffId) {
      const { rows } = await pool.query(
        `/* staff_assignment */
         SELECT
           nv.ma_chi_nhanh::text AS branch_id,
           c.ten_chi_nhanh AS branch_name,
           nv.ma_khoa_phong::text AS department_id,
           k.ten_khoa_phong AS department_name,
           nv.ma_phong_kham::text AS room_id,
           p.ten_phong_kham AS room_name
         FROM public.nhanvien nv
         LEFT JOIN public.chinhanh c ON c.ma_chi_nhanh = nv.ma_chi_nhanh
         LEFT JOIN public.khoaphong k ON k.ma_khoa_phong = nv.ma_khoa_phong
         LEFT JOIN public.phongkham p ON p.ma_phong_kham = nv.ma_phong_kham
         WHERE nv.ma_nhan_vien = $1::bigint
         LIMIT 1`,
        [staffId],
      );
      return rows[0] || null;
    },

    async searchAssignedPatients(staffId, q) {
      const like = `%${escapeLike(q)}%`;
      const exactId = normalizeExactId(q);
      const params = [staffId, like, exactId];
      const nameSql = nameMatchSql('n.ho_ten', q, params);
      const { rows } = await pool.query(
        `/* search_patients */
         SELECT
           b.ma_benh_nhan::text AS patient_id,
           n.ho_ten AS full_name,
           n.so_dien_thoai AS phone,
           b.ma_his,
           n.gioi_tinh AS gender,
           n.ngay_sinh::text AS birth_date
         FROM public.benhnhan b
         JOIN public.nguoi n ON n.ma_nguoi = b.ma_benh_nhan
         WHERE EXISTS (
           SELECT 1
           FROM public.hosobenhan h
           JOIN public.phienkham v ON v.ma_ho_so = h.ma_ho_so
           WHERE h.ma_benh_nhan = b.ma_benh_nhan AND v.ma_bac_si = $1::bigint
         )
         AND (
           n.ho_ten ILIKE $2 ESCAPE '\\'${nameSql ? ` OR ${nameSql}` : ''}
           OR COALESCE(n.so_dien_thoai, '') ILIKE $2 ESCAPE '\\'
           OR COALESCE(b.ma_his, '') ILIKE $2 ESCAPE '\\'
           OR COALESCE(b.bhyt_so_the, '') ILIKE $2 ESCAPE '\\'
           OR b.ma_benh_nhan::text = $3
         )
         ORDER BY b.ma_benh_nhan DESC
         LIMIT 8`,
        params,
      );
      return rows;
    },

    async searchAccessibleRecords(staffId, q, includePending) {
      const like = `%${escapeLike(q)}%`;
      const exactId = normalizeExactId(q);
      const params = [staffId, like, exactId, Boolean(includePending)];
      const nameSql = nameMatchSql('n.ho_ten', q, params);
      const { rows } = await pool.query(
        `/* search_records */
         SELECT
           h.ma_ho_so::text AS record_id,
           h.ma_benh_nhan::text AS patient_id,
           n.ho_ten AS full_name,
           h.loai_benh_an,
           h.trang_thai,
           EXISTS (SELECT 1 FROM public.phienkham pv WHERE pv.ma_ho_so = h.ma_ho_so) AS has_visit
         FROM public.hosobenhan h
         JOIN public.nguoi n ON n.ma_nguoi = h.ma_benh_nhan
         JOIN public.benhnhan b ON b.ma_benh_nhan = h.ma_benh_nhan
         WHERE h.trang_thai <> 'cancelled'
           AND (
             EXISTS (SELECT 1 FROM public.phienkham v WHERE v.ma_ho_so = h.ma_ho_so AND v.ma_bac_si = $1::bigint)
             OR ($4::boolean IS TRUE AND h.trang_thai = 'draft' AND NOT EXISTS (SELECT 1 FROM public.phienkham pv WHERE pv.ma_ho_so = h.ma_ho_so))
           )
           AND (
             h.ma_ho_so::text = $3
             OR h.ma_benh_nhan::text = $3
             OR n.ho_ten ILIKE $2 ESCAPE '\\'${nameSql ? ` OR ${nameSql}` : ''}
             OR (
               EXISTS (SELECT 1 FROM public.phienkham av WHERE av.ma_ho_so = h.ma_ho_so AND av.ma_bac_si = $1::bigint)
               AND (
                 COALESCE(n.so_dien_thoai, '') ILIKE $2 ESCAPE '\\'
                 OR COALESCE(b.ma_his, '') ILIKE $2 ESCAPE '\\'
                 OR COALESCE(b.bhyt_so_the, '') ILIKE $2 ESCAPE '\\'
               )
             )
           )
         ORDER BY h.ma_ho_so DESC
         LIMIT 8`,
        params,
      );
      return rows;
    },
  };
}

module.exports = { createWorkstationNavRepository };
