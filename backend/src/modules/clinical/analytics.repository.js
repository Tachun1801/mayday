function createAnalyticsRepository(client) {
  return {
    async readRecordsSummary(staffId) {
      const { rows } = await client.query(
        `/* analytics_records_summary */
         SELECT h.loai_benh_an, h.trang_thai, count(*)::int AS cnt
         FROM public.v_hosobenhan_hieu_luc h
         WHERE EXISTS (
           SELECT 1 FROM public.phienkham pk
           WHERE pk.ma_ho_so = h.ma_ho_so AND pk.ma_bac_si = $1
         )
         GROUP BY h.loai_benh_an, h.trang_thai`,
        [staffId],
      );
      return rows;
    },

    async readChronicSubtypes(staffId) {
      const { rows } = await client.query(
        `/* analytics_chronic_subtypes */
         SELECT m.chan_doan_chinh, m.phan_nhom_csu, count(*)::int AS cnt
         FROM public.v_hosobenhan_hieu_luc h
         JOIN public.benhanmaydayman m ON m.ma_ho_so = h.ma_ho_so
         WHERE h.loai_benh_an = 'MAN'
           AND EXISTS (
             SELECT 1 FROM public.phienkham pk
             WHERE pk.ma_ho_so = h.ma_ho_so AND pk.ma_bac_si = $1
           )
         GROUP BY m.chan_doan_chinh, m.phan_nhom_csu`,
        [staffId],
      );
      return rows;
    },

    async readUas7Bands(staffId) {
      const { rows } = await client.query(
        `/* analytics_uas7_bands */
         WITH latest_uas AS (
           SELECT DISTINCT ON (h.ma_ho_so)
             h.ma_ho_so,
             COALESCE(
               d.uas7_tong_khong_dung_thuoc,
               d.uas7_tong_dung_thuoc_deu,
               d.uas7_tong_dung_thuoc_khong_deu
             ) AS uas7_score
           FROM public.v_hosobenhan_hieu_luc h
           JOIN public.phienkham pk ON pk.ma_ho_so = h.ma_ho_so
           JOIN public.danhgiamucdohoatdongbenh d ON d.ma_phien_kham_man = pk.ma_phien_kham
           WHERE h.loai_benh_an = 'MAN'
             AND COALESCE(
               d.uas7_tong_khong_dung_thuoc,
               d.uas7_tong_dung_thuoc_deu,
               d.uas7_tong_dung_thuoc_khong_deu
             ) IS NOT NULL
             AND EXISTS (
               SELECT 1 FROM public.phienkham own_pk
               WHERE own_pk.ma_ho_so = h.ma_ho_so AND own_pk.ma_bac_si = $1
             )
           ORDER BY h.ma_ho_so, d.thoi_diem_danh_gia DESC, d.ma_danh_gia_hoat_dong DESC
         )
         SELECT
           count(*) FILTER (WHERE uas7_score = 0)::int AS band_0,
           count(*) FILTER (WHERE uas7_score BETWEEN 1 AND 6)::int AS band_1_6,
           count(*) FILTER (WHERE uas7_score BETWEEN 7 AND 15)::int AS band_7_15,
           count(*) FILTER (WHERE uas7_score BETWEEN 16 AND 27)::int AS band_16_27,
           count(*) FILTER (WHERE uas7_score BETWEEN 28 AND 42)::int AS band_28_42
         FROM latest_uas
         WHERE uas7_score IS NOT NULL`,
        [staffId],
      );
      return rows[0] || { band_0: 0, band_1_6: 0, band_7_15: 0, band_16_27: 0, band_28_42: 0 };
    },

    async readUctControl(staffId) {
      const { rows } = await client.query(
        `/* analytics_uct_control */
         WITH latest_uct AS (
           SELECT DISTINCT ON (h.ma_ho_so)
             h.ma_ho_so,
             kp.uct_diem
           FROM public.v_hosobenhan_hieu_luc h
           JOIN public.phienkham pk ON pk.ma_ho_so = h.ma_ho_so
           JOIN public.ketquaproms kp ON kp.ma_phien_kham_man = pk.ma_phien_kham
           WHERE h.loai_benh_an = 'MAN'
             AND kp.uct_diem IS NOT NULL
             AND EXISTS (
               SELECT 1 FROM public.phienkham own_pk
               WHERE own_pk.ma_ho_so = h.ma_ho_so AND own_pk.ma_bac_si = $1
             )
           ORDER BY h.ma_ho_so, pk.lan_kham_thu DESC, kp.ma_ket_qua_proms DESC
         )
         SELECT
           count(*) FILTER (WHERE uct_diem >= 12)::int AS controlled_gte_12,
           count(*) FILTER (WHERE uct_diem < 12)::int AS uncontrolled_lt_12,
           count(*)::int AS total_assessed
         FROM latest_uct`,
        [staffId],
      );
      return rows[0] || { controlled_gte_12: 0, uncontrolled_lt_12: 0, total_assessed: 0 };
    },

    async readTreatmentLadder(staffId) {
      const { rows } = await client.query(
        `/* analytics_treatment_ladder */
         SELECT item.ma_ke_hoach_dieu_tri AS step_code, count(*)::int AS item_count
         FROM public.chitietdonthuoc item
         JOIN public.donthuoc d ON d.ma_don_thuoc = item.ma_don_thuoc
         JOIN public.v_hosobenhan_hieu_luc h ON h.ma_ho_so = d.ma_ho_so
         WHERE d.trang_thai_don <> 'HUY'
           AND item.ma_ke_hoach_dieu_tri IS NOT NULL
           AND EXISTS (
             SELECT 1 FROM public.phienkham pk
             WHERE pk.ma_ho_so = h.ma_ho_so AND pk.ma_bac_si = $1
           )
         GROUP BY item.ma_ke_hoach_dieu_tri
         ORDER BY count(*) DESC, item.ma_ke_hoach_dieu_tri ASC`,
        [staffId],
      );
      return rows.map((row) => ({
        step_code: row.step_code,
        item_count: Number(row.item_count || 0),
      }));
    },

    async readDiaryAdherence(staffId) {
      const { rows } = await client.query(
        `/* analytics_diary_adherence */
         WITH scoped_cycles AS (
           SELECT
             c.ma_chu_ky,
             h.ma_ho_so,
             (
               SELECT count(*)::int
               FROM public.nhatkyuashangngay n
               WHERE n.ma_chu_ky = c.ma_chu_ky
                 AND n.ma_ho_so_man = h.ma_ho_so
                 AND n.ma_benh_nhan = h.ma_benh_nhan
                 AND n.trang_thai_ngay = 'HOP_LE'
             ) AS valid_days_in_record
           FROM public.v_chukytheodoiuas7 c
           JOIN public.v_hosobenhan_hieu_luc h ON h.ma_benh_nhan = c.ma_benh_nhan
           WHERE h.loai_benh_an = 'MAN'
             AND EXISTS (
               SELECT 1 FROM public.phienkham pk
               WHERE pk.ma_ho_so = h.ma_ho_so AND pk.ma_bac_si = $1
             )
             AND EXISTS (
               SELECT 1 FROM public.nhatkyuashangngay n0
               WHERE n0.ma_chu_ky = c.ma_chu_ky
                 AND n0.ma_ho_so_man = h.ma_ho_so
                 AND n0.ma_benh_nhan = h.ma_benh_nhan
             )
         )
         SELECT
           count(*)::int AS total_cycles,
           count(*) FILTER (WHERE valid_days_in_record >= 7)::int AS full_7_day_cycles,
           count(*) FILTER (WHERE valid_days_in_record < 7)::int AS partial_cycles,
           ROUND(AVG(valid_days_in_record)::numeric, 2)::text AS avg_valid_days
         FROM scoped_cycles`,
        [staffId],
      );
      const row = rows[0] || {};
      return {
        total_cycles: Number(row.total_cycles || 0),
        full_7_day_cycles: Number(row.full_7_day_cycles || 0),
        partial_cycles: Number(row.partial_cycles || 0),
        avg_valid_days: row.avg_valid_days == null ? null : Number(row.avg_valid_days),
      };
    },

    async readRedFlagAlertsCount(staffId) {
      const { rows } = await client.query(
        `/* analytics_red_flags */
         SELECT count(DISTINCT h.ma_benh_nhan)::int AS cnt
         FROM public.v_hosobenhan_hieu_luc h
         WHERE EXISTS (
           SELECT 1 FROM public.phienkham pk
           WHERE pk.ma_ho_so = h.ma_ho_so AND pk.ma_bac_si = $1
         )
         AND EXISTS (
           SELECT 1 FROM public.sanglocbaodongdo s
           WHERE s.ma_benh_nhan = h.ma_benh_nhan AND s.co_nguy_co_phan_ve = true
         )`,
        [staffId],
      );
      return Number(rows[0]?.cnt || 0);
    },

    async readStaffBranch(staffId) {
      const { rows } = await client.query(
        `/* analytics_branch_info */
         SELECT cn.ma_chi_nhanh::text AS branch_id, cn.ten_chi_nhanh AS branch_name
         FROM public.nhanvien nv
         JOIN public.chinhanh cn ON cn.ma_chi_nhanh = nv.ma_chi_nhanh
         WHERE nv.ma_nhan_vien = $1
         LIMIT 1`,
        [staffId],
      );
      return rows[0] || null;
    },

    async readBranchCounts(branchId) {
      const { rows } = await client.query(
        `/* analytics_branch_counts */
         SELECT
           (SELECT count(*)::int FROM public.khoaphong kp WHERE kp.ma_chi_nhanh = $1) AS total_departments,
           (SELECT count(*)::int FROM public.phongkham rm WHERE rm.ma_chi_nhanh = $1) AS total_rooms,
           (SELECT count(*)::int FROM public.phongkham rm WHERE rm.ma_chi_nhanh = $1 AND rm.ma_khoa_phong IS NOT NULL) AS assigned_rooms_count,
           (SELECT count(*)::int FROM public.phongkham rm WHERE rm.ma_chi_nhanh = $1 AND rm.ma_khoa_phong IS NULL) AS unassigned_rooms_count,
           (
             SELECT count(*)::int
             FROM public.nhanvien nv
             LEFT JOIN public.taikhoan tk ON tk.ma_nguoi = nv.ma_nhan_vien
             WHERE nv.ma_chi_nhanh = $1
               AND COALESCE(tk.trang_thai_hoat_dong, true) = true
           ) AS active_staff_count,
           (
             SELECT count(*)::int
             FROM public.v_hosobenhan_hieu_luc h
             WHERE h.trang_thai IN ('draft', 'in_progress')
               AND EXISTS (
                 SELECT 1 FROM public.phienkham pk
                 JOIN public.nhanvien nv ON nv.ma_nhan_vien = pk.ma_bac_si
                 WHERE pk.ma_ho_so = h.ma_ho_so AND nv.ma_chi_nhanh = $1
               )
           ) AS active_records_count,
           (
             SELECT count(*)::int
             FROM public.v_hosobenhan_hieu_luc h
             WHERE h.trang_thai = 'draft'
               AND NOT EXISTS (SELECT 1 FROM public.phienkham pk WHERE pk.ma_ho_so = h.ma_ho_so)
           ) AS pending_queue_count`,
        [branchId],
      );
      return rows[0] || {};
    },

    async readDepartmentsWorkload(branchId) {
      const { rows } = await client.query(
        `/* analytics_departments_workload */
         SELECT
           kp.ma_khoa_phong::text AS department_id,
           kp.ten_khoa_phong AS department_name,
           kp.loai_khoa AS department_type,
           (SELECT count(*)::int FROM public.phongkham r WHERE r.ma_khoa_phong = kp.ma_khoa_phong AND r.ma_chi_nhanh = $1) AS room_count,
           (SELECT count(*)::int FROM public.nhanvien s WHERE s.ma_khoa_phong = kp.ma_khoa_phong AND s.ma_chi_nhanh = $1) AS staff_count,
           (
             SELECT count(*)::int
             FROM public.phienkham pk
             JOIN public.v_hosobenhan_hieu_luc h ON h.ma_ho_so = pk.ma_ho_so
             JOIN public.nhanvien nv ON nv.ma_nhan_vien = pk.ma_bac_si
             LEFT JOIN public.phongkham rm ON rm.ma_phong_kham = COALESCE(pk.ma_phong_kham, nv.ma_phong_kham)
             WHERE nv.ma_chi_nhanh = $1
               AND COALESCE(rm.ma_khoa_phong, nv.ma_khoa_phong) = kp.ma_khoa_phong
           ) AS visit_count
         FROM public.khoaphong kp
         WHERE kp.ma_chi_nhanh = $1
         ORDER BY visit_count DESC, kp.ma_khoa_phong ASC`,
        [branchId],
      );
      return rows.map((row) => ({
        department_id: String(row.department_id),
        department_name: row.department_name,
        department_type: row.department_type,
        room_count: Number(row.room_count || 0),
        staff_count: Number(row.staff_count || 0),
        visit_count: Number(row.visit_count || 0),
      }));
    },

    async readLabTurnaround(branchId) {
      const { rows } = await client.query(
        `/* analytics_lab_turnaround */
         SELECT
           count(*) FILTER (WHERE v.trang_thai = 'CHO_KET_QUA')::int AS waiting_requests,
           count(*) FILTER (WHERE v.trang_thai = 'MOT_PHAN')::int AS partial_requests,
           count(*) FILTER (WHERE v.trang_thai = 'HOAN_THANH')::int AS completed_requests,
           count(*) FILTER (WHERE v.muc_do_uu_tien = 'KHAN' AND v.trang_thai IN ('CHO_KET_QUA', 'MOT_PHAN'))::int AS urgent_open_requests,
           (
             SELECT ROUND(AVG(EXTRACT(EPOCH FROM (i.thoi_diem_co_ket_qua - v2.thoi_diem_chi_dinh)) / 3600.0)::numeric, 2)::text
             FROM public.v_chidinhcanlamsang_tong_quan v2
             JOIN public.nhanvien nv2 ON nv2.ma_nhan_vien = v2.ma_bac_si
             JOIN public.chitietchidinhcanlamsang i ON i.ma_chi_dinh = v2.ma_chi_dinh
             WHERE nv2.ma_chi_nhanh = $1
               AND i.trang_thai = 'CO_KET_QUA'
               AND i.thoi_diem_co_ket_qua IS NOT NULL
           ) AS avg_turnaround_hours
         FROM public.v_chidinhcanlamsang_tong_quan v
         JOIN public.nhanvien nv ON nv.ma_nhan_vien = v.ma_bac_si
         WHERE nv.ma_chi_nhanh = $1`,
        [branchId],
      );
      const row = rows[0] || {};
      return {
        waiting_requests: Number(row.waiting_requests || 0),
        partial_requests: Number(row.partial_requests || 0),
        completed_requests: Number(row.completed_requests || 0),
        urgent_open_requests: Number(row.urgent_open_requests || 0),
        avg_turnaround_hours: row.avg_turnaround_hours == null ? null : Number(row.avg_turnaround_hours),
      };
    },

    async readClassificationConcordance(branchId) {
      const { rows } = await client.query(
        `/* analytics_classification_concordance */
         SELECT
           count(*)::int AS total_confirmed,
           count(*) FILTER (WHERE v.khop = true)::int AS matched_count
         FROM public.v_doi_chieu_phan_loai v
         JOIN public.nhanvien nv ON nv.ma_nhan_vien = v.ma_nguoi_xac_nhan
         WHERE nv.ma_chi_nhanh = $1`,
        [branchId],
      );
      const totalConfirmed = Number(rows[0]?.total_confirmed || 0);
      const matchedCount = Number(rows[0]?.matched_count || 0);
      const mismatchedCount = Math.max(0, totalConfirmed - matchedCount);
      return {
        total_confirmed: totalConfirmed,
        matched_count: matchedCount,
        mismatched_count: mismatchedCount,
        concordance_rate_pct: totalConfirmed > 0
          ? Number(((matchedCount / totalConfirmed) * 100).toFixed(1))
          : null,
      };
    },
  };
}

module.exports = { createAnalyticsRepository };
