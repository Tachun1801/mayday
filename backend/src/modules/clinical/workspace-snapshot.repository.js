const { createClinicalRepository } = require('./clinical.repository');
const { listCatalog, listLabRequestsByRecord } = require('./sheet-labs.repository');

function createWorkspaceSnapshotRepository(client) {
  const clinical = createClinicalRepository(client);

  return {
    async readRecord(principal, recordId) {
      return clinical.record(principal, recordId);
    },

    async readCancellationInfo(record) {
      if (!record || (record.trang_thai !== 'cancelled' && record.thoi_diem_huy == null)) {
        return null;
      }
      let cancelledByName = null;
      if (record.ma_nguoi_huy != null) {
        const { rows } = await client.query(
          'SELECT ho_ten FROM public.nguoi WHERE ma_nguoi = $1 LIMIT 1',
          [String(record.ma_nguoi_huy)],
        );
        cancelledByName = rows[0]?.ho_ten ?? null;
      }
      return {
        cancelled_at: record.thoi_diem_huy ?? null,
        cancelled_by_id: record.ma_nguoi_huy == null ? null : String(record.ma_nguoi_huy),
        cancelled_by_name: cancelledByName,
        cancel_reason: record.ly_do_huy ?? null,
      };
    },

    async readRedFlagScreenings(patientId) {
      const { rows } = await client.query(
        `SELECT s.ma_luot_sang_loc::text AS ma_luot_sang_loc,
           s.co_kho_tho_kho_khe_nghen_hong,
           s.co_chong_mat_tuc_nguc_sap_ngat,
           s.co_sung_moi_luoi_co_hong,
           s.co_dau_bung_non_lien_tuc,
           s.co_nguy_co_phan_ve,
           s.ket_qua_dieu_huong,
           s.da_nhan_nut_goi_cap_cuu,
           s.thoi_diem_nhan_nut_goi,
           s.thoi_diem_hoan_tat
         FROM public.sanglocbaodongdo s
         WHERE s.ma_benh_nhan = $1
         ORDER BY s.thoi_diem_hoan_tat DESC NULLS LAST, s.ma_luot_sang_loc DESC
         LIMIT 10`,
        [patientId],
      );
      return rows;
    },

    async readProvocationCatalog() {
      const { rows } = await client.query(
        `SELECT ma_nghiem_phap::text AS ma_nghiem_phap,
           ten_nghiem_phap,
           phuong_phap_thuc_hien,
           thoi_gian_chuan::text AS thoi_gian_chuan,
           la_can_nguyen_khac
         FROM public.loainghiemphap
         ORDER BY la_can_nguyen_khac ASC, ma_nghiem_phap ASC`,
      );
      return rows;
    },

    async readLabCatalog(recordType) {
      const scope = recordType === 'CAP' || recordType === 'MAN' ? recordType : null;
      return listCatalog(client, scope);
    },

    async readPatientById(patientId) {
      const { rows } = await client.query(
        `SELECT p.*, n.ho_ten, n.ngay_sinh::text AS ngay_sinh, n.gioi_tinh,
           n.so_dien_thoai, n.dia_chi_tinh_tp, n.dia_chi_xa_phuong,
           n.dia_chi_so_nha_thon_pho, p.bhyt_gia_tri_den::text AS bhyt_gia_tri_den
         FROM public.benhnhan p JOIN public.nguoi n ON n.ma_nguoi = p.ma_benh_nhan
         WHERE p.ma_benh_nhan = $1
         LIMIT 1`,
        [patientId],
      );
      return rows[0] || null;
    },

    async readVisitsWithDetails(recordId, recordType) {
      const { rows: visitRows } = await client.query(
        `/* snapshot_visits */
         SELECT v.*, v.ngay_kham::text AS ngay_kham,
           v.ngay_hen_tai_kham::text AS ngay_hen_tai_kham,
           doc_n.ho_ten AS doctor_name,
           rm.ten_phong_kham AS room_name
         FROM public.phienkham v
         LEFT JOIN public.nguoi doc_n ON doc_n.ma_nguoi = v.ma_bac_si
         LEFT JOIN public.phongkham rm ON rm.ma_phong_kham = v.ma_phong_kham
         WHERE v.ma_ho_so = $1
         ORDER BY v.lan_kham_thu ASC, v.ma_phien_kham ASC`,
        [recordId],
      );
      if (!visitRows.length) return [];

      const visitIds = visitRows.map((v) => v.ma_phien_kham);
      let detailMap = new Map();
      if (recordType === 'CAP' || recordType === 'MAN') {
        const subtypeTable = recordType === 'CAP' ? 'phienkhamcap' : 'phienkhamman';
        const { rows: details } = await client.query(
          `SELECT * FROM public.${subtypeTable} WHERE ma_phien_kham = ANY($1::bigint[])`,
          [visitIds],
        );
        detailMap = new Map(details.map((d) => [String(d.ma_phien_kham), d]));
      }

      const { rows: vitalsRows } = await client.query(
        `SELECT * FROM public.dauhieusinhton
         WHERE ma_phien_kham = ANY($1::bigint[])
         ORDER BY ma_dau_hieu_sinh_ton DESC`,
        [visitIds],
      );
      const vitalsByVisit = new Map();
      for (const row of vitalsRows) {
        const key = String(row.ma_phien_kham);
        if (!vitalsByVisit.has(key)) vitalsByVisit.set(key, []);
        vitalsByVisit.get(key).push(row);
      }

      let lesionsByVisit = new Map();
      if (recordType === 'CAP' || recordType === 'MAN') {
        const lesionTable = recordType === 'CAP' ? 'chitiettonthuongcaptinh' : 'chitiettonthuongsanphu';
        const pk = recordType === 'CAP' ? 'ma_chi_tiet_ton_thuong_cap_tinh' : 'ma_chi_tiet_ton_thuong';
        const { rows: lesionRows } = await client.query(
          `SELECT * FROM public.${lesionTable}
           WHERE ma_phien_kham = ANY($1::bigint[])
           ORDER BY ${pk} ASC`,
          [visitIds],
        );
        for (const row of lesionRows) {
          const key = String(row.ma_phien_kham);
          if (!lesionsByVisit.has(key)) lesionsByVisit.set(key, []);
          lesionsByVisit.get(key).push(row);
        }
      }

      return visitRows.map((v) => {
        const key = String(v.ma_phien_kham);
        const vitalsList = vitalsByVisit.get(key) || [];
        return {
          ...v,
          chi_tiet: detailMap.get(key) || null,
          latest_vitals: vitalsList[0] || null,
          vitals_history: vitalsList,
          lesion_details: lesionsByVisit.get(key) || [],
        };
      });
    },

    async readHistory(recordId, recordType) {
      const one = async (table, pk) => {
        const { rows } = await client.query(
          `SELECT * FROM public.${table} WHERE ma_ho_so = $1 ORDER BY ${pk} DESC LIMIT 1`,
          [recordId],
        );
        return rows[0] || null;
      };
      const personalHistory = await one('tiensubanthan', 'ma_tien_su_ban_than');
      const allergyContext = await one('hoancanhkhoiphatdiung', 'ma_hoan_canh_khoi_phat');
      const previousEpisodes = recordType === 'MAN' ? await one('benhsucacdotbenhtruoc', 'ma_tien_su') : null;
      const infections = recordType === 'CAP' ? await one('tinhtrangnhiemtrung', 'ma_tinh_trang_nhiem_trung') : null;
      return {
        personal_history: personalHistory,
        allergy_context: allergyContext,
        previous_episodes: previousEpisodes,
        infections,
      };
    },

    async readPrescriptions(recordId) {
      const { rows: headers } = await client.query(
        `SELECT d.*, d.ngay_ke_don::text AS ngay_ke_don, v.ma_bac_si::text AS ma_bac_si
         FROM public.donthuoc d
         LEFT JOIN public.phienkham v ON v.ma_phien_kham = d.ma_phien_kham
         WHERE d.ma_ho_so = $1
         ORDER BY d.ngay_ke_don DESC, d.ma_don_thuoc DESC
         LIMIT 100`,
        [recordId],
      );
      if (!headers.length) return [];
      const rxIds = headers.map((r) => r.ma_don_thuoc);
      const { rows: items } = await client.query(
        `SELECT item.*, COALESCE(drug.ten_thuoc, item.ten_thuoc_bo_sung) AS ten_thuoc
         FROM public.chitietdonthuoc item
         LEFT JOIN public.thuoc drug ON drug.ma_thuoc = item.ma_thuoc
         WHERE item.ma_don_thuoc = ANY($1::bigint[])
         ORDER BY item.ma_chi_tiet_don_thuoc ASC`,
        [rxIds],
      );
      const { rows: stops } = await client.query(
        `SELECT instruction.*, instruction.ngung_tu_ngay::text AS ngung_tu_ngay
         FROM public.chidanngungthuoc instruction
         WHERE instruction.ma_don_thuoc = ANY($1::bigint[])
         ORDER BY instruction.ma_chi_dan_ngung ASC`,
        [rxIds],
      );
      return headers.map((rx) => ({
        ...rx,
        items: items.filter((i) => String(i.ma_don_thuoc) === String(rx.ma_don_thuoc)),
        stop_instructions: stops.filter((s) => String(s.ma_don_thuoc) === String(rx.ma_don_thuoc)),
      }));
    },

    async readLabRequests(recordId) {
      return listLabRequestsByRecord(client, recordId);
    },

    async readLabs(recordId, recordType) {
      const { rows: headers } = await client.query(
        `SELECT k.*
         FROM public.ketquacanlamsang k
         JOIN public.phienkham v ON v.ma_phien_kham = k.ma_phien_kham
         WHERE v.ma_ho_so = $1
         ORDER BY k.ma_ket_qua_can_lam_sang DESC
         LIMIT 100`,
        [recordId],
      );
      if (!headers.length) return [];
      const ids = headers.map((r) => r.ma_ket_qua_can_lam_sang);
      let details = [];
      if (recordType === 'CAP' || recordType === 'MAN') {
        const subTable = recordType === 'CAP' ? 'ketquacanlamsangcap' : 'ketquacanlamsangman';
        const res = await client.query(
          `SELECT * FROM public.${subTable} WHERE ma_ket_qua_can_lam_sang = ANY($1::bigint[])`,
          [ids],
        );
        details = res.rows;
      }
      const byId = new Map(details.map((d) => [String(d.ma_ket_qua_can_lam_sang), d]));
      return headers.map((h) => ({
        ...h,
        chi_tiet: byId.get(String(h.ma_ket_qua_can_lam_sang)) || null,
      }));
    },

    async readChronicData(principal, recordId, canUas) {
      const { rows: promsRows } = await client.query(
        `SELECT kp.ma_ket_qua_proms, kp.ma_phien_kham_man, v.ngay_kham::text AS ngay_kham, v.lan_kham_thu,
           kp.uct_diem, kp.aect_diem, kp.act_diem_legacy, kp.dlqi_diem,
           kp.cu_q2ol_diem::text AS cu_q2ol_diem, kp.thoi_diem_cap_nhat
         FROM public.ketquaproms kp
         JOIN public.phienkham v ON v.ma_phien_kham = kp.ma_phien_kham_man
         WHERE v.ma_ho_so = $1
         ORDER BY v.lan_kham_thu DESC, kp.ma_ket_qua_proms DESC
         LIMIT 100`,
        [recordId],
      );

      const { rows: provHeaders } = await client.query(
        `SELECT pnp.ma_phien_nghiem_phap, pnp.ma_phien_kham, v.ngay_kham::text AS ngay_kham, v.lan_kham_thu,
           pnp.ngung_khang_histamine, pnp.thoi_gian_ngung_histamine::text AS thoi_gian_ngung_histamine,
           pnp.ngung_corticoid, pnp.thoi_gian_ngung_corticoid::text AS thoi_gian_ngung_corticoid, pnp.thoi_diem_cap_nhat
         FROM public.phiennghiemphapkichthich pnp
         JOIN public.phienkham v ON v.ma_phien_kham = pnp.ma_phien_kham
         WHERE v.ma_ho_so = $1
         ORDER BY v.lan_kham_thu DESC, pnp.ma_phien_nghiem_phap DESC
         LIMIT 100`,
        [recordId],
      );
      let provItems = [];
      if (provHeaders.length > 0) {
        const provIds = provHeaders.map((p) => p.ma_phien_nghiem_phap);
        const res = await client.query(
          `SELECT ct.ma_chi_tiet_ket_qua_nghiem_phap, ct.ma_phien_nghiem_phap, ct.loai_nghiem_phap,
             l.ten_nghiem_phap, ct.ket_qua, ct.nguong_gia_tri_so::text AS nguong_gia_tri_so,
             ct.nguong_gia_tri_chu, ct.don_vi_do, ct.diem_ngua_nrs, ct.diem_bong_rat_nrs, ct.diem_dau_nrs,
             ct.la_can_nguyen_khac, ct.can_nguyen_khac_ten
           FROM public.chitietketquanghiemphap ct
           JOIN public.loainghiemphap l ON l.ma_nghiem_phap = ct.loai_nghiem_phap
           WHERE ct.ma_phien_nghiem_phap = ANY($1::bigint[])
           ORDER BY ct.ma_chi_tiet_ket_qua_nghiem_phap ASC`,
          [provIds],
        );
        provItems = res.rows;
      }
      const provocationTests = provHeaders.map((h) => ({
        ...h,
        items: provItems.filter((item) => String(item.ma_phien_nghiem_phap) === String(h.ma_phien_nghiem_phap)),
      }));

      const { rows: aasRows } = await client.query(
        `SELECT a.ma_nhat_ky_aas, a.ma_ho_so_man, a.ma_benh_nhan, a.ngay_theo_doi::text AS ngay_theo_doi,
           a.co_dot_sung_phu, a.thoi_diem_xuat_hien, a.muc_kho_chiu, a.han_che_hoat_dong,
           a.anh_huong_ngoai_hinh, a.do_nang_tong_the, a.diem_aas_ngay, a.thoi_diem_cap_nhat
         FROM public.nhatkyaashangngay a
         WHERE a.ma_ho_so_man = $1
         ORDER BY a.ngay_theo_doi DESC, a.ma_nhat_ky_aas DESC
         LIMIT 14`,
        [recordId],
      );

      const { rows: episodeRows } = await client.query(
        `SELECT * FROM public.dottonthuongda
         WHERE ma_ho_so_man = $1
         ORDER BY thoi_diem_xuat_hien DESC, ma_dot_ton_thuong_da DESC
         LIMIT 20`,
        [recordId],
      );
      let locationsRows = [];
      let photosRows = [];
      if (episodeRows.length > 0) {
        const epIds = episodeRows.map((e) => e.ma_dot_ton_thuong_da);
        const locRes = await client.query(
          `SELECT ma_vi_tri_ton_thuong, ma_dot_ton_thuong_da, vi_tri_co_the, thoi_diem_xuat_hien, ten_thuoc_lien_quan
           FROM public.vitritonthuong
           WHERE ma_dot_ton_thuong_da = ANY($1::bigint[])
           ORDER BY ma_vi_tri_ton_thuong ASC`,
          [epIds],
        );
        locationsRows = locRes.rows;
        const photoRes = await client.query(
          `SELECT ma_anh, ma_dot_ton_thuong_da, ma_tep_dinh_kem, ma_vi_tri_ton_thuong,
             thoi_diem_chup, moc_tien_trien, diem_ngua_nrs, diem_dau_nrs, diem_bong_rat_nrs,
             so_luong_not_san, chi_so_auas_cuc_bo
           FROM public.anhchuptonthuong
           WHERE ma_dot_ton_thuong_da = ANY($1::bigint[])
           ORDER BY thoi_diem_chup DESC, ma_anh DESC`,
          [epIds],
        );
        photosRows = photoRes.rows;
      }
      const lesionEpisodes = episodeRows.map((ep) => ({
        ...ep,
        locations: locationsRows.filter((l) => String(l.ma_dot_ton_thuong_da) === String(ep.ma_dot_ton_thuong_da)),
        photos: photosRows.filter((p) => String(p.ma_dot_ton_thuong_da) === String(ep.ma_dot_ton_thuong_da)),
      }));

      let uasAssessments = null;
      let latestCycleSummary = null;
      if (canUas) {
        const assessRes = await client.query(
          `SELECT d.ma_danh_gia_hoat_dong, d.ma_phien_kham_man, d.du_du_lieu_7_ngay, d.ma_nguoi_danh_gia,
             d.thoi_diem_danh_gia, d.hss7_san_phu_khong_dung_thuoc, d.hss7_san_phu_dung_thuoc_deu,
             d.hss7_san_phu_dung_thuoc_khong_deu, d.iss7_ngua_khong_dung_thuoc, d.iss7_ngua_dung_thuoc_deu,
             d.iss7_ngua_dung_thuoc_khong_deu, d.uas7_tong_khong_dung_thuoc, d.uas7_tong_dung_thuoc_deu,
             d.uas7_tong_dung_thuoc_khong_deu, d.ghi_chu, v.ngay_kham::text AS ngay_kham, v.lan_kham_thu
           FROM public.danhgiamucdohoatdongbenh d
           JOIN public.phienkham v ON v.ma_phien_kham = d.ma_phien_kham_man
           WHERE v.ma_ho_so = $1
           ORDER BY d.thoi_diem_danh_gia DESC, d.ma_danh_gia_hoat_dong DESC
           LIMIT 100`,
          [recordId],
        );
        uasAssessments = assessRes.rows;

        const latestCycleRes = await client.query(
          `SELECT c.ma_chu_ky::text AS cycle_id
           FROM public.chukytheodoiuas7 c
           JOIN public.hosobenhan h ON h.ma_benh_nhan = c.ma_benh_nhan
           WHERE h.ma_ho_so = $1
             AND EXISTS (
               SELECT 1 FROM public.nhatkyuashangngay n
               WHERE n.ma_chu_ky = c.ma_chu_ky AND n.ma_ho_so_man = h.ma_ho_so AND n.ma_benh_nhan = h.ma_benh_nhan
             )
           ORDER BY c.ngay_bat_dau DESC, c.ma_chu_ky DESC
           LIMIT 1`,
          [recordId],
        );
        if (latestCycleRes.rows[0]?.cycle_id) {
          latestCycleSummary = await clinical.recordUasCycleSummary(
            principal,
            recordId,
            String(latestCycleRes.rows[0].cycle_id),
          );
        }
      }

      return {
        proms: promsRows,
        provocation_tests: provocationTests,
        aas_recent: aasRows,
        lesion_episodes: lesionEpisodes,
        uas_assessments: uasAssessments,
        latest_uas_cycle_summary: latestCycleSummary,
      };
    },

    async readFormsAndClassifications(recordId, patientId) {
      const formsRes = await client.query(
        `SELECT p.ma_phieu::text AS form_id, p.ma_mau::text AS template_id, p.loai_mau AS type,
           p.ma_phien_kham::text AS visit_id, p.trang_thai AS status,
           p.thoi_diem_tao AS created_at, p.thoi_diem_nop AS submitted_at,
           public.fn_doc_cau_tra_loi(p.ma_phieu) AS answers
         FROM public.phieutraloi p
         WHERE p.ma_ho_so = $1
         ORDER BY p.thoi_diem_tao DESC, p.ma_phieu DESC`,
        [recordId],
      );
      const classRes = await client.query(
        `SELECT ma_phieu::text AS ma_phieu, ma_ho_so::text AS ma_ho_so, ma_benh_nhan::text AS ma_benh_nhan,
           ma_code_mau, phien_ban_mau, phien_ban_quy_tac, ket_qua_goi_y, ket_qua_bac_si_chot,
           khop, ma_nguoi_xac_nhan::text AS ma_nguoi_xac_nhan, thoi_diem_xac_nhan
         FROM public.v_doi_chieu_phan_loai
         WHERE ma_ho_so = $1
         ORDER BY thoi_diem_xac_nhan DESC, ma_phieu DESC`,
        [recordId],
      );
      const pendingRes = await client.query(
        `SELECT p.ma_phieu::text AS form_id,
           p.ma_ho_so::text AS record_id,
           m.ma_code AS template_code,
           k.phien_ban_quy_tac AS rule_version,
           k.ket_qua_goi_y AS suggested_type,
           k.thoi_diem_tao AS created_at
         FROM public.phieuphanloai k
         JOIN public.phieutraloi p ON p.ma_phieu = k.ma_phieu
         JOIN public.maubieu m ON m.ma_mau = p.ma_mau
         WHERE k.ma_nguoi_xac_nhan IS NULL
           AND (p.ma_ho_so = $1 OR (p.ma_ho_so IS NULL AND p.ma_benh_nhan = $2))
         ORDER BY k.thoi_diem_tao DESC, p.ma_phieu DESC`,
        [recordId, patientId],
      );
      return {
        items: formsRes.rows,
        classifications: classRes.rows,
        pending_classifications: pendingRes.rows,
      };
    },

    async readBoundTemplateStructure(templateId, actorStaffId = null) {
      if (!templateId) return null;
      const { rows: tplRows } = await client.query(
        `SELECT m.ma_mau::text AS ma_mau, m.ma_code, m.ten_mau, m.mo_ta,
           m.loai_mau, m.phien_ban, m.trang_thai, m.pham_vi_chia_se, m.ma_nguoi_tao::text AS ma_nguoi_tao
         FROM public.maubieu m WHERE m.ma_mau = $1 LIMIT 1`,
        [templateId],
      );
      const tpl = tplRows[0];
      if (!tpl) return null;
      if (tpl.loai_mau === 'BENH_AN' && ((tpl.pham_vi_chia_se !== undefined && tpl.pham_vi_chia_se !== 'CONG_KHAI') || tpl.trang_thai === 'NHAP')) {
        const isAuthor = actorStaffId && tpl.ma_nguoi_tao && String(tpl.ma_nguoi_tao) === String(actorStaffId);
        if (!isAuthor) return null;
      }

      const { rows: sectionRows } = await client.query(
        `SELECT p.ma_phan::text AS ma_phan, p.tieu_de, p.mo_ta, p.thu_tu
         FROM public.phanmau p WHERE p.ma_mau = $1 ORDER BY p.thu_tu ASC, p.ma_phan ASC`,
        [templateId],
      );
      const { rows: questionRows } = await client.query(
        `SELECT q.ma_cau_hoi::text AS ma_cau_hoi, q.ma_phan::text AS ma_phan,
           q.ma_code, q.noi_dung, q.loai_cau_hoi, q.bat_buoc, q.thu_tu,
           q.don_vi, q.gia_tri_nho_nhat, q.gia_tri_lon_nhat,
           q.ma_cau_hoi_cha::text AS ma_cau_hoi_cha, q.dieu_kien_hien_thi
         FROM public.cauhoi q WHERE q.ma_mau = $1 ORDER BY q.thu_tu ASC, q.ma_cau_hoi ASC`,
        [templateId],
      );
      const questionIds = questionRows.map((q) => q.ma_cau_hoi);
      let optionRows = [];
      if (questionIds.length > 0) {
        const res = await client.query(
          `SELECT o.ma_lua_chon::text AS ma_lua_chon, o.ma_cau_hoi::text AS ma_cau_hoi,
             o.ma_code, o.noi_dung, o.thu_tu
           FROM public.luachon o
           WHERE o.ma_cau_hoi = ANY($1::bigint[])
           ORDER BY o.thu_tu ASC, o.ma_lua_chon ASC`,
          [questionIds],
        );
        optionRows = res.rows;
      }

      const codeById = new Map(questionRows.map((q) => [String(q.ma_cau_hoi), q.ma_code]));
      const optionsByQ = new Map();
      for (const opt of optionRows) {
        const k = String(opt.ma_cau_hoi);
        if (!optionsByQ.has(k)) optionsByQ.set(k, []);
        optionsByQ.get(k).push({
          ma_lua_chon: String(opt.ma_lua_chon),
          ma_code: opt.ma_code,
          noi_dung: opt.noi_dung,
          thu_tu: opt.thu_tu,
        });
      }

      const questionsBySec = new Map();
      for (const q of questionRows) {
        const sk = String(q.ma_phan);
        if (!questionsBySec.has(sk)) questionsBySec.set(sk, []);
        questionsBySec.get(sk).push({
          ma_cau_hoi: String(q.ma_cau_hoi),
          ma_code: q.ma_code,
          noi_dung: q.noi_dung,
          loai: q.loai_cau_hoi,
          loai_cau_hoi: q.loai_cau_hoi,
          bat_buoc: q.bat_buoc,
          thu_tu: q.thu_tu,
          don_vi: q.don_vi ?? null,
          gia_tri_nho_nhat: q.gia_tri_nho_nhat ?? null,
          gia_tri_lon_nhat: q.gia_tri_lon_nhat ?? null,
          ma_cau_hoi_cha: q.ma_cau_hoi_cha ? String(q.ma_cau_hoi_cha) : null,
          ma_code_cau_hoi_cha: q.ma_cau_hoi_cha ? (codeById.get(String(q.ma_cau_hoi_cha)) || null) : null,
          dieu_kien_hien_thi: q.dieu_kien_hien_thi ?? null,
          lua_chon: optionsByQ.get(String(q.ma_cau_hoi)) || [],
        });
      }

      return {
        ma_mau: String(tpl.ma_mau),
        ma_code: tpl.ma_code,
        ten_mau: tpl.ten_mau,
        mo_ta: tpl.mo_ta ?? null,
        loai_mau: tpl.loai_mau,
        phien_ban: tpl.phien_ban,
        trang_thai: tpl.trang_thai,
        pham_vi_chia_se: tpl.pham_vi_chia_se ?? null,
        phan: sectionRows.map((sec) => ({
          ma_phan: String(sec.ma_phan),
          tieu_de: sec.tieu_de,
          mo_ta: sec.mo_ta ?? null,
          thu_tu: sec.thu_tu,
          cau_hoi: questionsBySec.get(String(sec.ma_phan)) || [],
        })),
      };
    },

    async readAttachments(recordId, patientId) {
      const { rows } = await client.query(
        `/* snapshot_attachments */
         SELECT
           t.ma_tep_dinh_kem::text AS id,
           t.ten_tep_goc,
           t.dinh_dang_tep,
           t.loai_phuong_tien,
           t.dung_luong_byte::text AS dung_luong_byte,
           t.phan_loai_muc_dich,
           t.mo_ta_tep,
           t.diem_do_mo::text AS diem_do_mo,
           t.thoi_diem_tao,
           tk.ma_nguoi::text AS uploader_person_id,
           EXISTS (SELECT 1 FROM public.nhanvien nv WHERE nv.ma_nhan_vien = tk.ma_nguoi) AS is_uploader_staff
         FROM public.tepdinhkem t
         LEFT JOIN public.taikhoan tk ON tk.ma_tai_khoan = t.ma_tai_khoan
         WHERE t.ma_ho_so = $1
         ORDER BY t.ma_tep_dinh_kem DESC
         LIMIT 50`,
        [recordId],
      );
      return rows.map((row) => {
        let uploadedByRole = 'unknown';
        if (row.uploader_person_id && String(row.uploader_person_id) === String(patientId)) {
          uploadedByRole = 'patient';
        } else if (row.is_uploader_staff === true) {
          uploadedByRole = 'staff';
        }
        return {
          id: String(row.id),
          ten_tep_goc: row.ten_tep_goc,
          dinh_dang_tep: row.dinh_dang_tep,
          loai_phuong_tien: row.loai_phuong_tien,
          dung_luong_byte: row.dung_luong_byte,
          phan_loai_muc_dich: row.phan_loai_muc_dich ?? null,
          mo_ta_tep: row.mo_ta_tep ?? null,
          diem_do_mo: row.diem_do_mo ?? null,
          thoi_diem_tao: row.thoi_diem_tao,
          uploaded_by_role: uploadedByRole,
        };
      });
    },
  };
}

module.exports = { createWorkspaceSnapshotRepository };
