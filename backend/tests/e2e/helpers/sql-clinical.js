function ilikeMatch(value, pattern) {
  if (value == null) return false;
  const escaped = String(pattern)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\\([%_])/g, '$1')
    .replace(/%/g, '.*')
    .replace(/_/g, '.');
  return new RegExp(`^${escaped}$`, 'i').test(String(value));
}

function recordInScope(state, h, patientParam, staffParam) {
  if (!h) return false;
  if (patientParam != null && String(h.ma_benh_nhan) === String(patientParam)) return true;
  if (staffParam != null && state.phienkham.some((v) => String(v.ma_ho_so) === String(h.ma_ho_so) && String(v.ma_bac_si) === String(staffParam))) {
    return true;
  }
  return false;
}

function patientInScope(state, patientId, patientParam, staffParam) {
  if (patientParam != null && String(patientId) === String(patientParam)) return true;
  if (staffParam != null) {
    return state.hosobenhan.some((h) => String(h.ma_benh_nhan) === String(patientId)
      && state.phienkham.some((v) => String(v.ma_ho_so) === String(h.ma_ho_so) && String(v.ma_bac_si) === String(staffParam)));
  }
  return false;
}

function parseInsert(sql, params) {
  const m = /^INSERT INTO public\.([a-z_]+)\s*\(([^)]+)\)\s*VALUES/i.exec(sql);
  if (!m) return null;
  const table = m[1];
  const cols = m[2].split(',').map((c) => c.trim());
  const obj = {};
  let pIdx = 0;
  const valPart = /VALUES\s*\(([\s\S]+?)\)\s*(?:ON CONFLICT|RETURNING|$)/i.exec(sql);
  if (valPart) {
    const tokens = valPart[1].split(',').map((t) => t.trim());
    cols.forEach((col, i) => {
      const tok = tokens[i] || '';
      const pm = /^\$(\d+)/.exec(tok);
      if (pm) obj[col] = params[Number(pm[1]) - 1];
      else if (/^'(.*)'$/.test(tok)) obj[col] = tok.slice(1, -1);
      else if (tok.toLowerCase() === 'null') obj[col] = null;
      else if (tok.toLowerCase() === 'true') obj[col] = true;
      else if (tok.toLowerCase() === 'false') obj[col] = false;
      else obj[col] = params[pIdx++];
    });
  } else {
    cols.forEach((c, i) => { obj[c] = params[i]; });
  }
  return { table, obj };
}

function parseUpdate(sql, params) {
  const m = /^UPDATE public\.([a-z_]+)(?:\s+[a-z_]+)?\s+SET\s+([\s\S]+?)\s+WHERE\b/i.exec(sql);
  if (!m) return null;
  const table = m[1];
  const changes = {};
  for (const part of m[2].split(',')) {
    const pm = /^\s*([a-z_][a-z0-9_]*)\s*=\s*\$(\d+)/i.exec(part.trim());
    if (pm) changes[pm[1]] = params[Number(pm[2]) - 1];
  }
  return { table, changes };
}

function buildSheetRecord(state, h) {
  const visits = state.phienkham
    .filter((v) => String(v.ma_ho_so) === String(h.ma_ho_so))
    .sort((a, b) => a.lan_kham_thu - b.lan_kham_thu || Number(a.ma_phien_kham) - Number(b.ma_phien_kham));
  const firstVisit = visits[0] || null;
  const latestWithAdvice = [...visits].reverse().find((v) => v.dan_do != null) || null;
  const docPerson = firstVisit ? state.nguoi.find((n) => n.ma_nguoi === firstVisit.ma_bac_si) : null;
  const patPerson = state.nguoi.find((n) => n.ma_nguoi === h.ma_benh_nhan);
  const tpl = h.ma_mau_ban_dau ? state.maubieu.find((m) => m.ma_mau === h.ma_mau_ban_dau) : null;
  const status = h.trang_thai === 'draft'
    ? (visits.length ? 'in_progress' : 'pending')
    : h.trang_thai;
  const created_at = h.thoi_diem_kham_lan_dau || (firstVisit?.ngay_kham ? `${firstVisit.ngay_kham}T00:00:00.000Z` : null);
  return {
    medical_record_id: String(h.ma_ho_so),
    patient_id: String(h.ma_benh_nhan),
    assigned_doctor_id: firstVisit ? String(firstVisit.ma_bac_si) : null,
    assigned_doctor_name: docPerson?.ho_ten ?? null,
    status,
    record_type: h.loai_benh_an,
    template_id: h.ma_mau_ban_dau ? String(h.ma_mau_ban_dau) : null,
    template_name: tpl?.ten_mau ?? null,
    patient_name: patPerson?.ho_ten ?? null,
    instructions: latestWithAdvice?.dan_do ?? null,
    thoi_diem_kham_lan_dau: h.thoi_diem_kham_lan_dau ?? null,
    ngay_kham_lan_dau: visits.find((v) => v.lan_kham_thu === 1)?.ngay_kham ?? null,
    created_at,
  };
}

function buildTemplateTree(state, templateId, actorId) {
  const m = state.maubieu.find((x) => String(x.ma_mau) === String(templateId));
  if (!m) return null;
  if (m.loai_mau === 'BENH_AN') {
    const isAuthor = actorId && String(m.ma_nguoi_tao) === String(actorId);
    const isPublicActive = m.pham_vi_chia_se === 'CONG_KHAI' && m.trang_thai === 'DANG_DUNG';
    if (!isAuthor && !isPublicActive) return null;
  }
  const sections = state.phanmau
    .filter((p) => String(p.ma_mau) === String(m.ma_mau))
    .sort((a, b) => a.thu_tu - b.thu_tu || Number(a.ma_phan) - Number(b.ma_phan));
  const questions = state.cauhoi
    .filter((q) => String(q.ma_mau) === String(m.ma_mau))
    .sort((a, b) => a.thu_tu - b.thu_tu || Number(a.ma_cau_hoi) - Number(b.ma_cau_hoi));
  const codeById = new Map(questions.map((q) => [String(q.ma_cau_hoi), q.ma_code]));
  return {
    ma_mau: String(m.ma_mau),
    ma_code: m.ma_code,
    phien_ban: m.phien_ban,
    loai_mau: m.loai_mau,
    ten_mau: m.ten_mau,
    mo_ta: m.mo_ta ?? null,
    trang_thai: m.trang_thai,
    pham_vi_chia_se: m.pham_vi_chia_se ?? null,
    ma_nguoi_tao: m.ma_nguoi_tao ? String(m.ma_nguoi_tao) : null,
    phan: sections.map((sec) => ({
      ma_phan: String(sec.ma_phan),
      tieu_de: sec.tieu_de,
      mo_ta: sec.mo_ta ?? null,
      thu_tu: sec.thu_tu,
      cau_hoi: questions.filter((q) => String(q.ma_phan) === String(sec.ma_phan)).map((q) => ({
        ma_cau_hoi: String(q.ma_cau_hoi),
        ma_code: q.ma_code,
        noi_dung: q.noi_dung,
        loai: q.loai_cau_hoi,
        loai_cau_hoi: q.loai_cau_hoi,
        bat_buoc: q.bat_buoc,
        thu_tu: q.thu_tu,
        don_vi: q.don_vi ?? null,
        // Match real fn_cau_truc_mau emitting nho_nhat / lon_nhat and ma_code_cau_hoi_cha
        nho_nhat: q.gia_tri_nho_nhat ?? null,
        lon_nhat: q.gia_tri_lon_nhat ?? null,
        ma_code_cau_hoi_cha: q.ma_cau_hoi_cha ? (codeById.get(String(q.ma_cau_hoi_cha)) || null) : null,
        dieu_kien_hien_thi: q.dieu_kien_hien_thi ?? null,
        lua_chon: state.luachon
          .filter((o) => String(o.ma_cau_hoi) === String(q.ma_cau_hoi))
          .sort((a, b) => a.thu_tu - b.thu_tu || Number(a.ma_lua_chon) - Number(b.ma_lua_chon))
          .map((o) => ({ ma_lua_chon: String(o.ma_lua_chon), ma_code: o.ma_code, noi_dung: o.noi_dung, thu_tu: o.thu_tu })),
      })),
    })),
  };
}

function computeLabRequestStatus(state, req) {
  const items = state.chitietchidinhcanlamsang.filter((i) => String(i.ma_chi_dinh) === String(req.ma_chi_dinh));
  const activeItems = items.filter((i) => i.trang_thai !== 'HUY');
  if (!activeItems.length) {
    req.trang_thai = 'HUY';
    return;
  }
  const done = activeItems.filter((i) => i.trang_thai === 'CO_KET_QUA').length;
  if (done === 0) req.trang_thai = 'CHO_KET_QUA';
  else if (done < activeItems.length) req.trang_thai = 'MOT_PHAN';
  else req.trang_thai = 'HOAN_THANH';
}

function buildLabRequestOverview(state, req) {
  const pk = state.phienkham.find((v) => String(v.ma_phien_kham) === String(req.ma_phien_kham));
  const items = state.chitietchidinhcanlamsang.filter((i) => String(i.ma_chi_dinh) === String(req.ma_chi_dinh));
  const active = items.filter((i) => i.trang_thai !== 'HUY');
  const done = active.filter((i) => i.trang_thai === 'CO_KET_QUA');
  const pending = active.filter((i) => i.trang_thai === 'CHO_KET_QUA').map((i) => i.ma_can_lam_sang);
  const cancelPerson = req.ma_nguoi_huy ? state.nguoi.find((n) => n.ma_nguoi === req.ma_nguoi_huy) : null;
  return {
    id: String(req.ma_chi_dinh),
    visit_id: String(req.ma_phien_kham),
    record_id: pk ? String(pk.ma_ho_so) : null,
    doctor_id: String(req.ma_bac_si),
    priority: req.muc_do_uu_tien,
    status: req.trang_thai,
    ordered_at: req.thoi_diem_chi_dinh,
    item_count: active.length,
    completed_count: done.length,
    pending_codes: pending,
    reason: req.ly_do_chi_dinh ?? null,
    note: req.ghi_chu ?? null,
    cancelled_at: req.thoi_diem_huy ?? null,
    cancelled_by_name: cancelPerson?.ho_ten ?? null,
    cancel_reason: req.ly_do_huy ?? null,
  };
}

async function handleClinicalSql(sql, params, { state, guc, nextId, pgError, todayVn, assertValidPgTimestamp }) {
  // === RECORD ACCESS / LOCKS ===
  if (/SELECT h\.ma_ho_so::text AS id, h\.trang_thai AS status,\s*h\.loai_benh_an, h\.ma_benh_nhan::text AS patient_id FROM public\.hosobenhan h/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]));
    if (!h || !recordInScope(state, h, params[1], params[2])) return { rows: [] };
    return { rows: [{ id: String(h.ma_ho_so), status: h.trang_thai, loai_benh_an: h.loai_benh_an, patient_id: String(h.ma_benh_nhan) }] };
  }
  if (/SELECT h\.ma_ho_so::text AS id, h\.trang_thai AS status,\s*h\.loai_benh_an, h\.ma_mau_ban_dau::text AS initial_template_id, h\.ma_benh_nhan::text AS patient_id/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]));
    const assigned = h && state.phienkham.some((v) => String(v.ma_ho_so) === String(h.ma_ho_so) && String(v.ma_bac_si) === String(params[1]));
    if (!assigned) return { rows: [] };
    return { rows: [{ id: String(h.ma_ho_so), status: h.trang_thai, loai_benh_an: h.loai_benh_an, initial_template_id: h.ma_mau_ban_dau, patient_id: String(h.ma_benh_nhan) }] };
  }
  if (/UPDATE public\.hosobenhan h SET trang_thai = \$4/i.test(sql)) {
    const [recordId, staffId, prevStatus, nextStatus] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recordId) && x.trang_thai === prevStatus);
    const assigned = h && state.phienkham.some((v) => String(v.ma_ho_so) === String(h.ma_ho_so) && String(v.ma_bac_si) === String(staffId));
    if (!assigned) return { rows: [] };
    h.trang_thai = nextStatus;
    if (nextStatus === 'in_progress' && !h.thoi_diem_kham_lan_dau) h.thoi_diem_kham_lan_dau = new Date().toISOString();
    return { rows: [{ id: String(h.ma_ho_so), status: h.trang_thai }] };
  }

  // === ANALYTICS ===
  if (/\/\* analytics_records_summary \*\//i.test(sql)) {
    const staffId = String(params[0]);
    const map = new Map();
    for (const h of state.hosobenhan) {
      if (h.trang_thai === 'cancelled') continue;
      if (!state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === staffId)) continue;
      const key = `${h.loai_benh_an}|${h.trang_thai}`;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return { rows: [...map.entries()].map(([k, cnt]) => { const [loai_benh_an, trang_thai] = k.split('|'); return { loai_benh_an, trang_thai, cnt }; }) };
  }
  if (/\/\* analytics_chronic_subtypes \*\//i.test(sql)) {
    const staffId = String(params[0]);
    const map = new Map();
    for (const h of state.hosobenhan) {
      if (h.trang_thai === 'cancelled' || h.loai_benh_an !== 'MAN') continue;
      if (!state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === staffId)) continue;
      const m = state.benhanmaydayman.find((x) => x.ma_ho_so === h.ma_ho_so);
      if (!m) continue;
      const key = `${m.chan_doan_chinh ?? ''}|${m.phan_nhom_csu ?? ''}`;
      map.set(key, { chan_doan_chinh: m.chan_doan_chinh ?? null, phan_nhom_csu: m.phan_nhom_csu ?? null, cnt: (map.get(key)?.cnt || 0) + 1 });
    }
    return { rows: [...map.values()] };
  }
  if (/\/\* analytics_uas7_bands \*\//i.test(sql)) {
    const filterNullBeforeDistinct = /WHERE[\s\S]*COALESCE\([\s\S]*?\)\s*IS NOT NULL[\s\S]*ORDER BY/i.test(sql);
    const staffId = String(params[0]);
    const scores = [];
    for (const h of state.hosobenhan) {
      if (h.trang_thai === 'cancelled' || h.loai_benh_an !== 'MAN') continue;
      if (!state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === staffId)) continue;
      const visitIds = new Set(state.phienkham.filter((v) => v.ma_ho_so === h.ma_ho_so).map((v) => v.ma_phien_kham));
      let assessments = state.danhgiamucdohoatdongbenh.filter((d) => visitIds.has(d.ma_phien_kham_man));
      if (filterNullBeforeDistinct) {
        assessments = assessments.filter((d) => (d.uas7_tong_khong_dung_thuoc ?? d.uas7_tong_dung_thuoc_deu ?? d.uas7_tong_dung_thuoc_khong_deu ?? null) !== null);
      }
      assessments.sort((a, b) => Date.parse(b.thoi_diem_danh_gia) - Date.parse(a.thoi_diem_danh_gia) || Number(b.ma_danh_gia_hoat_dong) - Number(a.ma_danh_gia_hoat_dong));
      if (!assessments.length) continue;
      const latest = assessments[0];
      const sc = latest.uas7_tong_khong_dung_thuoc ?? latest.uas7_tong_dung_thuoc_deu ?? latest.uas7_tong_dung_thuoc_khong_deu ?? null;
      if (sc !== null) scores.push(Number(sc));
    }
    return {
      rows: [{
        band_0: scores.filter((s) => s === 0).length,
        band_1_6: scores.filter((s) => s >= 1 && s <= 6).length,
        band_7_15: scores.filter((s) => s >= 7 && s <= 15).length,
        band_16_27: scores.filter((s) => s >= 16 && s <= 27).length,
        band_28_42: scores.filter((s) => s >= 28 && s <= 42).length,
      }],
    };
  }
  if (/\/\* analytics_uct_control \*\//i.test(sql)) {
    const staffId = String(params[0]);
    const ucts = [];
    for (const h of state.hosobenhan) {
      if (h.trang_thai === 'cancelled' || h.loai_benh_an !== 'MAN') continue;
      if (!state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === staffId)) continue;
      const visits = state.phienkham.filter((v) => v.ma_ho_so === h.ma_ho_so);
      const visitMap = new Map(visits.map((v) => [v.ma_phien_kham, v]));
      const rows = state.ketquaproms
        .filter((kp) => visitMap.has(kp.ma_phien_kham_man) && kp.uct_diem != null)
        .sort((a, b) => (visitMap.get(b.ma_phien_kham_man).lan_kham_thu - visitMap.get(a.ma_phien_kham_man).lan_kham_thu) || (Number(b.ma_ket_qua_proms) - Number(a.ma_ket_qua_proms)));
      if (rows[0]) ucts.push(Number(rows[0].uct_diem));
    }
    return { rows: [{ controlled_gte_12: ucts.filter((x) => x >= 12).length, uncontrolled_lt_12: ucts.filter((x) => x < 12).length, total_assessed: ucts.length }] };
  }
  if (/\/\* analytics_treatment_ladder \*\//i.test(sql)) {
    const staffId = String(params[0]);
    const counts = new Map();
    for (const item of state.chitietdonthuoc) {
      if (!item.ma_ke_hoach_dieu_tri) continue;
      const d = state.donthuoc.find((x) => x.ma_don_thuoc === item.ma_don_thuoc);
      if (!d || d.trang_thai_don === 'HUY') continue;
      const h = state.hosobenhan.find((x) => x.ma_ho_so === d.ma_ho_so && x.trang_thai !== 'cancelled');
      if (!h || !state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === staffId)) continue;
      counts.set(item.ma_ke_hoach_dieu_tri, (counts.get(item.ma_ke_hoach_dieu_tri) || 0) + 1);
    }
    return { rows: [...counts.entries()].map(([step_code, item_count]) => ({ step_code, item_count })).sort((a, b) => b.item_count - a.item_count || a.step_code.localeCompare(b.step_code)) };
  }
  if (/\/\* analytics_diary_adherence \*\//i.test(sql)) {
    const staffId = String(params[0]);
    const validCounts = [];
    for (const c of state.chukytheodoiuas7) {
      for (const h of state.hosobenhan) {
        if (h.trang_thai === 'cancelled' || h.loai_benh_an !== 'MAN' || h.ma_benh_nhan !== c.ma_benh_nhan) continue;
        if (!state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === staffId)) continue;
        const entries = state.nhatkyuashangngay.filter((n) => n.ma_chu_ky === c.ma_chu_ky && n.ma_ho_so_man === h.ma_ho_so && n.ma_benh_nhan === h.ma_benh_nhan);
        if (!entries.length) continue;
        validCounts.push(entries.filter((n) => n.trang_thai_ngay === 'HOP_LE').length);
      }
    }
    const avg = validCounts.length ? (validCounts.reduce((a, b) => a + b, 0) / validCounts.length).toFixed(2) : null;
    return { rows: [{ total_cycles: validCounts.length, full_7_day_cycles: validCounts.filter((v) => v >= 7).length, partial_cycles: validCounts.filter((v) => v < 7).length, avg_valid_days: avg }] };
  }
  if (/\/\* analytics_red_flags \*\//i.test(sql)) {
    const staffId = String(params[0]);
    const pats = new Set();
    for (const h of state.hosobenhan) {
      if (h.trang_thai === 'cancelled') continue;
      if (!state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === staffId)) continue;
      if (state.sanglocbaodongdo.some((s) => s.ma_benh_nhan === h.ma_benh_nhan && s.co_nguy_co_phan_ve === true)) pats.add(h.ma_benh_nhan);
    }
    return { rows: [{ cnt: pats.size }] };
  }
  if (/\/\* analytics_branch_info \*\//i.test(sql)) {
    const nv = state.nhanvien.find((s) => String(s.ma_nhan_vien) === String(params[0]));
    const cn = nv ? state.chinhanh.find((c) => c.ma_chi_nhanh === nv.ma_chi_nhanh) : null;
    return { rows: cn ? [{ branch_id: String(cn.ma_chi_nhanh), branch_name: cn.ten_chi_nhanh }] : [] };
  }
  if (/\/\* analytics_branch_counts \*\//i.test(sql)) {
    const bId = String(params[0]);
    const depts = state.khoaphong.filter((d) => String(d.ma_chi_nhanh) === bId);
    const rooms = state.phongkham.filter((r) => String(r.ma_chi_nhanh) === bId);
    const staffIds = new Set(state.nhanvien.filter((s) => String(s.ma_chi_nhanh) === bId).map((s) => s.ma_nhan_vien));
    const activeStaff = state.nhanvien.filter((s) => String(s.ma_chi_nhanh) === bId && (state.taikhoan.find((a) => a.ma_nguoi === s.ma_nhan_vien)?.trang_thai_hoat_dong ?? true)).length;
    const activeRecords = state.hosobenhan.filter((h) => (h.trang_thai === 'draft' || h.trang_thai === 'in_progress') && state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && staffIds.has(v.ma_bac_si))).length;
    const pendingQueue = state.hosobenhan.filter((h) => h.trang_thai === 'draft' && !state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so)).length;
    return {
      rows: [{
        total_departments: depts.length,
        total_rooms: rooms.length,
        assigned_rooms_count: rooms.filter((r) => r.ma_khoa_phong != null).length,
        unassigned_rooms_count: rooms.filter((r) => r.ma_khoa_phong == null).length,
        active_staff_count: activeStaff,
        active_records_count: activeRecords,
        pending_queue_count: pendingQueue,
      }],
    };
  }
  if (/\/\* analytics_departments_workload \*\//i.test(sql)) {
    const bId = String(params[0]);
    return {
      rows: state.khoaphong.filter((d) => String(d.ma_chi_nhanh) === bId).map((d) => {
        const visitCount = state.phienkham.filter((v) => {
          const h = state.hosobenhan.find((x) => x.ma_ho_so === v.ma_ho_so && x.trang_thai !== 'cancelled');
          if (!h) return false;
          const nv = state.nhanvien.find((s) => s.ma_nhan_vien === v.ma_bac_si);
          if (!nv || String(nv.ma_chi_nhanh) !== bId) return false;
          const rm = state.phongkham.find((r) => r.ma_phong_kham === (v.ma_phong_kham || nv.ma_phong_kham));
          return String(rm?.ma_khoa_phong ?? nv.ma_khoa_phong) === String(d.ma_khoa_phong);
        }).length;
        return {
          department_id: String(d.ma_khoa_phong),
          department_name: d.ten_khoa_phong,
          department_type: d.loai_khoa,
          room_count: state.phongkham.filter((r) => String(r.ma_chi_nhanh) === bId && String(r.ma_khoa_phong) === String(d.ma_khoa_phong)).length,
          staff_count: state.nhanvien.filter((s) => String(s.ma_chi_nhanh) === bId && String(s.ma_khoa_phong) === String(d.ma_khoa_phong)).length,
          visit_count: visitCount,
        };
      }).sort((a, b) => b.visit_count - a.visit_count || Number(a.department_id) - Number(b.department_id)),
    };
  }
  if (/\/\* analytics_lab_turnaround \*\//i.test(sql)) {
    const bId = String(params[0]);
    const branchStaff = new Set(state.nhanvien.filter((s) => String(s.ma_chi_nhanh) === bId).map((s) => s.ma_nhan_vien));
    const reqs = state.chidinhcanlamsang.filter((c) => branchStaff.has(c.ma_bac_si));
    const hours = [];
    for (const r of reqs) {
      for (const i of state.chitietchidinhcanlamsang.filter((x) => x.ma_chi_dinh === r.ma_chi_dinh && x.trang_thai === 'CO_KET_QUA' && x.thoi_diem_co_ket_qua)) {
        hours.push((Date.parse(i.thoi_diem_co_ket_qua) - Date.parse(r.thoi_diem_chi_dinh)) / 3600000);
      }
    }
    return {
      rows: [{
        waiting_requests: reqs.filter((r) => r.trang_thai === 'CHO_KET_QUA').length,
        partial_requests: reqs.filter((r) => r.trang_thai === 'MOT_PHAN').length,
        completed_requests: reqs.filter((r) => r.trang_thai === 'HOAN_THANH').length,
        urgent_open_requests: reqs.filter((r) => r.muc_do_uu_tien === 'KHAN' && (r.trang_thai === 'CHO_KET_QUA' || r.trang_thai === 'MOT_PHAN')).length,
        avg_turnaround_hours: hours.length ? (hours.reduce((a, b) => a + b, 0) / hours.length).toFixed(2) : null,
      }],
    };
  }
  if (/\/\* analytics_classification_concordance \*\//i.test(sql)) {
    const bId = String(params[0]);
    const branchStaff = new Set(state.nhanvien.filter((s) => String(s.ma_chi_nhanh) === bId).map((s) => s.ma_nhan_vien));
    const confirmed = state.phieuphanloai.filter((k) => k.ma_nguoi_xac_nhan && branchStaff.has(String(k.ma_nguoi_xac_nhan)));
    return { rows: [{ total_confirmed: confirmed.length, matched_count: confirmed.filter((k) => k.ket_qua_goi_y === k.ket_qua_bac_si_chot).length }] };
  }

  // === WORKSTATION NAV ===
  if (/\/\* worklist_counts \*\//i.test(sql)) {
    const staffId = String(params[0]);
    const includePending = Boolean(params[1]);
    const active = state.hosobenhan.filter((h) => h.trang_thai !== 'cancelled');
    const hasVisit = (h) => state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so);
    const assigned = (h) => state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === staffId);
    return {
      rows: [{
        pending: includePending ? active.filter((h) => h.trang_thai === 'draft' && !hasVisit(h)).length : 0,
        draft: active.filter((h) => h.trang_thai === 'draft' && assigned(h)).length,
        in_progress: active.filter((h) => h.trang_thai === 'in_progress' && assigned(h)).length,
        completed: active.filter((h) => h.trang_thai === 'completed' && assigned(h)).length,
      }],
    };
  }
  if (/\/\* worklist_items \*\//i.test(sql)) {
    const staffId = String(params[0]);
    const includePending = Boolean(params[1]);
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    const hasVisit = (h) => state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so);
    const assigned = (h) => state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === staffId);
    let rows = state.hosobenhan.filter((h) => h.trang_thai !== 'cancelled' && (assigned(h) || (includePending && h.trang_thai === 'draft' && !hasVisit(h))));
    if (/h\.trang_thai = 'draft' AND NOT EXISTS/i.test(sql.split('WHERE')[1]) && !/h\.trang_thai = 'draft' AND EXISTS/i.test(sql.split('WHERE')[1])) {
      if (sql.includes('($2::boolean IS TRUE AND h.trang_thai = \'draft\' AND NOT EXISTS (SELECT 1 FROM public.phienkham pv WHERE pv.ma_ho_so = h.ma_ho_so))')) {
        // Distinguish status === 'pending' vs default
        const occ = sql.split("($2::boolean IS TRUE AND h.trang_thai = 'draft' AND NOT EXISTS (SELECT 1 FROM public.phienkham pv WHERE pv.ma_ho_so = h.ma_ho_so))").length - 1;
        if (occ >= 2) rows = rows.filter((h) => h.trang_thai === 'draft' && !hasVisit(h));
      }
    }
    if (sql.includes("(h.trang_thai = 'draft' AND EXISTS (SELECT 1 FROM public.phienkham av WHERE av.ma_ho_so = h.ma_ho_so AND av.ma_bac_si = $1::bigint))")) {
      rows = rows.filter((h) => h.trang_thai === 'draft' && assigned(h));
    }
    const statusParamM = /\(h\.trang_thai = \$(\d+) AND EXISTS/i.exec(sql);
    if (statusParamM) {
      const st = params[Number(statusParamM[1]) - 1];
      rows = rows.filter((h) => h.trang_thai === st && assigned(h));
    }
    const typeParamM = /h\.loai_benh_an = \$(\d+)/i.exec(sql);
    if (typeParamM) {
      const tp = params[Number(typeParamM[1]) - 1];
      rows = rows.filter((h) => h.loai_benh_an === tp);
    }
    const kwM = /n\.ho_ten ILIKE \$(\d+)/i.exec(sql);
    if (kwM) {
      const likePat = params[Number(kwM[1]) - 1];
      const exactId = String(params[Number(kwM[1])]);
      rows = rows.filter((h) => {
        const n = state.nguoi.find((x) => x.ma_nguoi === h.ma_benh_nhan);
        const b = state.benhnhan.find((x) => x.ma_benh_nhan === h.ma_benh_nhan);
        if (ilikeMatch(n?.ho_ten, likePat) || String(h.ma_ho_so) === exactId || String(h.ma_benh_nhan) === exactId) return true;
        if (assigned(h) && (ilikeMatch(n?.so_dien_thoai, likePat) || ilikeMatch(b?.ma_his, likePat) || ilikeMatch(b?.bhyt_so_the, likePat))) return true;
        return false;
      });
    }
    const total = rows.length;
    const mapped = rows.map((h) => {
      const n = state.nguoi.find((x) => x.ma_nguoi === h.ma_benh_nhan);
      const b = state.benhnhan.find((x) => x.ma_benh_nhan === h.ma_benh_nhan);
      const vs = state.phienkham.filter((v) => v.ma_ho_so === h.ma_ho_so).sort((a, b2) => b2.lan_kham_thu - a.lan_kham_thu);
      const lv = vs[0] || null;
      const bm = state.benhanmaydayman.find((x) => x.ma_ho_so === h.ma_ho_so);
      const bc = state.benhanmaydaycap.find((x) => x.ma_ho_so === h.ma_ho_so);
      let main_diagnosis = null;
      if (h.loai_benh_an === 'MAN') main_diagnosis = bm?.chan_doan_chinh ?? null;
      else if (h.loai_benh_an === 'CAP' && bc) {
        if (bc.cd_soc_phan_ve) main_diagnosis = 'Sốc phản vệ';
        else if (bc.cd_phan_ve) main_diagnosis = 'Phản vệ';
        else if (bc.cd_may_day_cap_nang) main_diagnosis = 'Mề đay cấp nặng';
        else if (bc.cd_may_day_cap_thong_thuong) main_diagnosis = 'Mề đay cấp thông thường';
      }
      const patAtts = state.tepdinhkem.filter((t) => t.ma_ho_so === h.ma_ho_so && state.taikhoan.find((a) => a.ma_tai_khoan === t.ma_tai_khoan)?.ma_nguoi === h.ma_benh_nhan).length;
      return {
        record_id: String(h.ma_ho_so), patient_id: String(h.ma_benh_nhan), full_name: n?.ho_ten ?? '', phone: n?.so_dien_thoai ?? null,
        gender: n?.gioi_tinh ?? null, birth_date: n?.ngay_sinh ?? null, ma_his: b?.ma_his ?? null, loai_benh_an: h.loai_benh_an,
        trang_thai: h.trang_thai, has_visit: vs.length > 0, visit_count: vs.length,
        latest_visit_id: lv ? String(lv.ma_phien_kham) : null, latest_visit_number: lv?.lan_kham_thu ?? null,
        latest_visit_date: lv?.ngay_kham ?? null, next_follow_up_date: lv?.ngay_hen_tai_kham ?? null,
        main_diagnosis, patient_attachment_count: patAtts, total_count: total,
      };
    });
    mapped.sort((a, b) => {
      const rank = (x) => (!x.has_visit ? 0 : x.trang_thai === 'in_progress' ? 1 : x.trang_thai === 'draft' ? 2 : 3);
      return rank(a) - rank(b) || (b.latest_visit_date || '').localeCompare(a.latest_visit_date || '') || Number(b.record_id) - Number(a.record_id);
    });
    return { rows: mapped.slice(offset, offset + limit) };
  }
  if (/\/\* pending_queue_count \*\//i.test(sql)) {
    const cnt = state.hosobenhan.filter((h) => h.trang_thai === 'draft' && !state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so)).length;
    return { rows: [{ cnt }] };
  }
  if (/\/\* staff_active_records \*\//i.test(sql)) {
    const staffId = String(params[0]);
    const cnt = state.hosobenhan.filter((h) => (h.trang_thai === 'draft' || h.trang_thai === 'in_progress') && state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === staffId)).length;
    return { rows: [{ cnt }] };
  }
  if (/\/\* patient_active_records \*\//i.test(sql)) {
    const cnt = state.hosobenhan.filter((h) => String(h.ma_benh_nhan) === String(params[0]) && (h.trang_thai === 'draft' || h.trang_thai === 'in_progress')).length;
    return { rows: [{ cnt }] };
  }
  if (/\/\* staff_assignment \*\//i.test(sql)) {
    const nv = state.nhanvien.find((s) => String(s.ma_nhan_vien) === String(params[0]));
    if (!nv) return { rows: [] };
    const cn = state.chinhanh.find((c) => c.ma_chi_nhanh === nv.ma_chi_nhanh);
    const kp = nv.ma_khoa_phong ? state.khoaphong.find((d) => d.ma_khoa_phong === nv.ma_khoa_phong) : null;
    const pk = nv.ma_phong_kham ? state.phongkham.find((r) => r.ma_phong_kham === nv.ma_phong_kham) : null;
    return { rows: [{ branch_id: String(nv.ma_chi_nhanh), branch_name: cn?.ten_chi_nhanh ?? null, department_id: nv.ma_khoa_phong, department_name: kp?.ten_khoa_phong ?? null, room_id: nv.ma_phong_kham, room_name: pk?.ten_phong_kham ?? null }] };
  }
  if (/\/\* search_patients \*\//i.test(sql)) {
    const [staffId, like, exactId] = params;
    const rows = state.benhnhan.filter((b) => {
      if (!state.hosobenhan.some((h) => h.ma_benh_nhan === b.ma_benh_nhan && state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === String(staffId)))) return false;
      const n = state.nguoi.find((x) => x.ma_nguoi === b.ma_benh_nhan);
      return ilikeMatch(n?.ho_ten, like) || ilikeMatch(n?.so_dien_thoai, like) || ilikeMatch(b.ma_his, like) || ilikeMatch(b.bhyt_so_the, like) || String(b.ma_benh_nhan) === String(exactId);
    }).sort((a, b) => Number(b.ma_benh_nhan) - Number(a.ma_benh_nhan)).slice(0, 8).map((b) => {
      const n = state.nguoi.find((x) => x.ma_nguoi === b.ma_benh_nhan);
      return { patient_id: String(b.ma_benh_nhan), full_name: n?.ho_ten ?? '', phone: n?.so_dien_thoai ?? null, ma_his: b.ma_his, gender: n?.gioi_tinh ?? null, birth_date: n?.ngay_sinh ?? null };
    });
    return { rows };
  }
  if (/\/\* search_records \*\//i.test(sql)) {
    const [staffId, like, exactId, includePending] = params;
    const rows = state.hosobenhan.filter((h) => {
      if (h.trang_thai === 'cancelled') return false;
      const assigned = state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === String(staffId));
      const pending = includePending && h.trang_thai === 'draft' && !state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so);
      if (!assigned && !pending) return false;
      const n = state.nguoi.find((x) => x.ma_nguoi === h.ma_benh_nhan);
      const b = state.benhnhan.find((x) => x.ma_benh_nhan === h.ma_benh_nhan);
      if (String(h.ma_ho_so) === String(exactId) || String(h.ma_benh_nhan) === String(exactId) || ilikeMatch(n?.ho_ten, like)) return true;
      if (assigned && (ilikeMatch(n?.so_dien_thoai, like) || ilikeMatch(b?.ma_his, like) || ilikeMatch(b?.bhyt_so_the, like))) return true;
      return false;
    }).sort((a, b) => Number(b.ma_ho_so) - Number(a.ma_ho_so)).slice(0, 8).map((h) => {
      const n = state.nguoi.find((x) => x.ma_nguoi === h.ma_benh_nhan);
      return { record_id: String(h.ma_ho_so), patient_id: String(h.ma_benh_nhan), full_name: n?.ho_ten ?? '', loai_benh_an: h.loai_benh_an, trang_thai: h.trang_thai, has_visit: state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so) };
    });
    return { rows };
  }
  if (/SELECT COUNT\(\*\)::int AS cnt\s+FROM public\.thongbao\s+WHERE ma_tai_khoan = \$1/i.test(sql)) {
    const cnt = state.thongbao.filter((t) => String(t.ma_tai_khoan) === String(params[0]) && t.thoi_diem_xoa === null && t.thoi_diem_doc === null).length;
    return { rows: [{ cnt }] };
  }

  // === PATIENT PORTAL DASHBOARD ===
  if (/SELECT ma_ho_so::text AS ma_ho_so\s+FROM public\.hosobenhan\s+WHERE ma_benh_nhan = \$1\s+AND loai_benh_an = 'MAN'/i.test(sql)) {
    const hit = state.hosobenhan.filter((h) => String(h.ma_benh_nhan) === String(params[0]) && h.loai_benh_an === 'MAN' && (h.trang_thai === 'draft' || h.trang_thai === 'in_progress'))
      .sort((a, b) => Number(b.ma_ho_so) - Number(a.ma_ho_so))[0];
    return { rows: hit ? [{ ma_ho_so: String(hit.ma_ho_so) }] : [] };
  }
  if (/AS latest_visit_date,[\s\S]+AS next_follow_up_date\s+FROM public\.hosobenhan h/i.test(sql)) {
    const [patId, today] = params;
    const rows = state.hosobenhan
      .filter((h) => String(h.ma_benh_nhan) === String(patId) && h.trang_thai !== 'cancelled')
      .sort((a, b) => Number(b.ma_ho_so) - Number(a.ma_ho_so))
      .slice(0, 20)
      .map((h) => {
        const vs = state.phienkham.filter((v) => v.ma_ho_so === h.ma_ho_so);
        const latest = vs.map((v) => v.ngay_kham).filter(Boolean).sort().pop() ?? null;
        const nextFu = vs.map((v) => v.ngay_hen_tai_kham).filter((d) => d && d >= today).sort()[0] ?? null;
        return { ma_ho_so: String(h.ma_ho_so), loai_benh_an: h.loai_benh_an, trang_thai: h.trang_thai, thoi_diem_tao: h.thoi_diem_kham_lan_dau, latest_visit_date: latest, next_follow_up_date: nextFu };
      });
    return { rows };
  }
  if (/FROM public\.nhatkyuashangngay\s+WHERE ma_benh_nhan = \$1 AND ngay_cham_diem = \$2::date/i.test(sql)) {
    const hit = state.nhatkyuashangngay.find((u) => String(u.ma_benh_nhan) === String(params[0]) && u.ngay_cham_diem === String(params[1]));
    return { rows: hit ? [{ id: String(hit.ma_nhat_ky_uas), ma_ho_so_man: hit.ma_ho_so_man, ma_chu_ky: hit.ma_chu_ky, diem_san_phu_hss: hit.diem_san_phu_hss, diem_ngua_iss: hit.diem_ngua_iss, diem_uas_ngay: hit.diem_uas_ngay, trang_thai_dung_thuoc: hit.trang_thai_dung_thuoc }] : [] };
  }
  if (/c\.so_ngay_hop_le AS days_recorded\s+FROM public\.v_chukytheodoiuas7 c/i.test(sql)) {
    const [patId, today] = params;
    const hit = state.chukytheodoiuas7
      .filter((c) => String(c.ma_benh_nhan) === String(patId) && c.trang_thai_chu_ky === 'DANG_THEO_DOI' && today >= c.ngay_bat_dau && today <= c.ngay_ket_thuc)
      .sort((a, b) => b.ngay_bat_dau.localeCompare(a.ngay_bat_dau) || Number(b.ma_chu_ky) - Number(a.ma_chu_ky))[0];
    if (!hit) return { rows: [] };
    const days = state.nhatkyuashangngay.filter((n) => n.ma_chu_ky === hit.ma_chu_ky && n.trang_thai_ngay === 'HOP_LE').length;
    return { rows: [{ cycle_id: String(hit.ma_chu_ky), ngay_bat_dau: hit.ngay_bat_dau, ngay_ket_thuc: hit.ngay_ket_thuc, trang_thai_chu_ky: hit.trang_thai_chu_ky, days_recorded: days }] };
  }
  if (/SELECT ngay_cham_diem::text AS ngay_cham_diem, diem_uas_ngay\s+FROM public\.nhatkyuashangngay/i.test(sql)) {
    const rows = state.nhatkyuashangngay
      .filter((n) => String(n.ma_benh_nhan) === String(params[0]) && String(n.ma_chu_ky) === String(params[1]) && n.trang_thai_ngay === 'HOP_LE')
      .sort((a, b) => a.ngay_cham_diem.localeCompare(b.ngay_cham_diem))
      .map((n) => ({ ngay_cham_diem: n.ngay_cham_diem, diem_uas_ngay: n.diem_uas_ngay }));
    return { rows };
  }
  if (/FROM public\.nhatkyaashangngay\s+WHERE ma_benh_nhan = \$1 AND ngay_theo_doi = \$2::date/i.test(sql)) {
    const hit = state.nhatkyaashangngay.find((a) => String(a.ma_benh_nhan) === String(params[0]) && a.ngay_theo_doi === String(params[1]));
    return { rows: hit ? [{ id: String(hit.ma_nhat_ky_aas), ma_ho_so_man: hit.ma_ho_so_man, co_dot_sung_phu: hit.co_dot_sung_phu, diem_aas_ngay: hit.diem_aas_ngay }] : [] };
  }
  if (/SELECT h\.ma_ho_so::text AS record_id,\s*v\.ma_phien_kham::text AS visit_id,[\s\S]+v\.ngay_hen_tai_kham >= \$2::date/i.test(sql)) {
    const [patId, today] = params;
    const rows = state.phienkham
      .filter((v) => v.ngay_hen_tai_kham && v.ngay_hen_tai_kham >= today)
      .map((v) => ({ v, h: state.hosobenhan.find((x) => x.ma_ho_so === v.ma_ho_so) }))
      .filter(({ h }) => h && String(h.ma_benh_nhan) === String(patId) && h.trang_thai !== 'cancelled')
      .sort((a, b) => a.v.ngay_hen_tai_kham.localeCompare(b.v.ngay_hen_tai_kham) || Number(b.v.ma_phien_kham) - Number(a.v.ma_phien_kham))
      .slice(0, 10)
      .map(({ v, h }) => ({
        record_id: String(h.ma_ho_so), visit_id: String(v.ma_phien_kham), loai_benh_an: h.loai_benh_an,
        ngay_hen_tai_kham: v.ngay_hen_tai_kham, doctor_name: state.nguoi.find((n) => n.ma_nguoi === v.ma_bac_si)?.ho_ten ?? null,
      }));
    return { rows };
  }
  if (/SELECT d\.ma_ho_so::text AS record_id,\s*c\.thuoc_can_ngung/i.test(sql)) {
    const set = new Set((params[0] || []).map(String));
    const rows = state.chidanngungthuoc
      .map((c) => ({ c, d: state.donthuoc.find((x) => x.ma_don_thuoc === c.ma_don_thuoc) }))
      .filter(({ d }) => d && set.has(String(d.ma_ho_so)) && d.trang_thai_don === 'DANG_DIEU_TRI')
      .map(({ c, d }) => ({ record_id: String(d.ma_ho_so), thuoc_can_ngung: c.thuoc_can_ngung, ngung_tu_ngay: c.ngung_tu_ngay, thoi_gian_ngung_ngay: c.thoi_gian_ngung_ngay, muc_dich: c.muc_dich, muc_dich_khac_ghi_ro: c.muc_dich_khac_ghi_ro }));
    return { rows };
  }
  if (/SELECT count\(\*\)::text AS unread_count\s+FROM public\.thongbao/i.test(sql)) {
    const cnt = state.thongbao.filter((t) => String(t.ma_tai_khoan) === String(params[0]) && t.thoi_diem_doc === null && t.thoi_diem_xoa === null).length;
    return { rows: [{ unread_count: String(cnt) }] };
  }

  // === CONSULTATIONS & QUEUE ===
  if (/FROM public\.hosobenhan h\s+JOIN public\.nguoi n ON n\.ma_nguoi = h\.ma_benh_nhan\s+WHERE h\.trang_thai = 'draft' AND NOT EXISTS/i.test(sql)) {
    const rows = state.hosobenhan
      .filter((h) => h.trang_thai === 'draft' && !state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so))
      .sort((a, b) => Number(a.ma_ho_so) - Number(b.ma_ho_so));
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(rows.length) }] };
    const [limit, offset] = params.map(Number);
    return {
      rows: rows.slice(offset, offset + limit).map((h) => {
        const n = state.nguoi.find((x) => x.ma_nguoi === h.ma_benh_nhan);
        return { record_id: String(h.ma_ho_so), patient_id: String(h.ma_benh_nhan), full_name: n?.ho_ten ?? '', phone: n?.so_dien_thoai ?? null, loai_benh_an: h.loai_benh_an, status: h.trang_thai, submitted_at: h.thoi_diem_kham_lan_dau };
      }),
    };
  }
  if (/SELECT h\.ma_ho_so::text AS id,\s*h\.ma_benh_nhan::text AS patient_id,\s*h\.loai_benh_an AS kind,\s*h\.trang_thai AS status,\s*h\.thoi_diem_kham_lan_dau\s+FROM public\.hosobenhan h\s+WHERE h\.ma_ho_so = \$1 AND h\.ma_benh_nhan = \$2/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]) && String(x.ma_benh_nhan) === String(params[1]));
    return { rows: h ? [{ id: String(h.ma_ho_so), patient_id: String(h.ma_benh_nhan), kind: h.loai_benh_an, status: h.trang_thai, thoi_diem_kham_lan_dau: h.thoi_diem_kham_lan_dau }] : [] };
  }
  if (/SELECT h\.ma_ho_so::text AS id,\s*h\.ma_benh_nhan::text AS patient_id,\s*h\.loai_benh_an AS kind,\s*h\.ma_mau_ban_dau::text AS initial_template_id,\s*h\.trang_thai AS status/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]));
    return { rows: h ? [{ id: String(h.ma_ho_so), patient_id: String(h.ma_benh_nhan), kind: h.loai_benh_an, initial_template_id: h.ma_mau_ban_dau, status: h.trang_thai, thoi_diem_kham_lan_dau: h.thoi_diem_kham_lan_dau }] : [] };
  }
  if (/SELECT 1 FROM public\.phienkham v WHERE v\.ma_ho_so = \$1 LIMIT 1/i.test(sql)) {
    return { rows: state.phienkham.some((v) => String(v.ma_ho_so) === String(params[0])) ? [{ '?column?': 1 }] : [] };
  }
  if (/UPDATE public\.hosobenhan SET trang_thai = 'in_progress'/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]));
    if (h) {
      h.trang_thai = 'in_progress';
      if (!h.thoi_diem_kham_lan_dau) h.thoi_diem_kham_lan_dau = new Date().toISOString();
    }
    return { rows: [], rowCount: h ? 1 : 0 };
  }

  // === FIRST CONTACT ===
  if (/FROM public\.benhnhan p\s+JOIN public\.nguoi n ON n\.ma_nguoi = p\.ma_benh_nhan\s+JOIN public\.taikhoan a ON a\.ma_nguoi = p\.ma_benh_nhan/i.test(sql)) {
    const isLock = /WHERE p\.ma_benh_nhan = \$1/i.test(sql);
    const [patId, uname, phone, roleId] = isLock ? params : [null, params[0], params[1], params[2]];
    const hit = state.benhnhan.find((p) => {
      if (patId && String(p.ma_benh_nhan) !== String(patId)) return false;
      const n = state.nguoi.find((x) => x.ma_nguoi === p.ma_benh_nhan);
      const a = state.taikhoan.find((x) => x.ma_nguoi === p.ma_benh_nhan);
      if (!n || !a) return false;
      if (a.ten_dang_nhap.toLowerCase() !== String(uname).toLowerCase()) return false;
      if (n.so_dien_thoai !== String(phone)) return false;
      if (String(a.ma_vai_tro) !== String(roleId) || !a.trang_thai_hoat_dong) return false;
      if (!isLock && state.hosobenhan.some((h) => h.ma_benh_nhan === p.ma_benh_nhan)) return false;
      return true;
    });
    if (!hit) return { rows: [] };
    const n = state.nguoi.find((x) => x.ma_nguoi === hit.ma_benh_nhan);
    return { rows: [{ patient_id: String(hit.ma_benh_nhan), full_name: n.ho_ten, birth_date: n.ngay_sinh, gender: n.gioi_tinh }] };
  }
  if (/SELECT EXISTS \(SELECT 1 FROM public\.hosobenhan WHERE ma_benh_nhan = \$1\) AS occupied/i.test(sql)) {
    return { rows: [{ occupied: state.hosobenhan.some((h) => String(h.ma_benh_nhan) === String(params[0])) }] };
  }

  // === STAFF ROOM CHECK & VISITS & RECORD INSERTS ===
  if (/SELECT ma_chi_nhanh::text AS branch_id FROM public\.nhanvien WHERE ma_nhan_vien = \$1 FOR SHARE/i.test(sql)) {
    const s = state.nhanvien.find((x) => String(x.ma_nhan_vien) === String(params[0]));
    return { rows: s ? [{ branch_id: String(s.ma_chi_nhanh) }] : [] };
  }
  if (/SELECT ma_phong_kham(?:::text)? FROM public\.phongkham WHERE ma_phong_kham = \$1 AND ma_chi_nhanh = \$2 FOR SHARE/i.test(sql)) {
    const r = state.phongkham.find((x) => String(x.ma_phong_kham) === String(params[0]) && String(x.ma_chi_nhanh) === String(params[1]));
    return { rows: r ? [{ ma_phong_kham: String(r.ma_phong_kham) }] : [] };
  }
  if (/SELECT v\.ma_phien_kham::text AS id, v\.loai_benh_an,\s*v\.ngay_kham::text AS ngay_kham/i.test(sql)) {
    const v = state.phienkham.find((x) => String(x.ma_ho_so) === String(params[0]) && String(x.ma_phien_kham) === String(params[1]) && String(x.ma_bac_si) === String(params[2]));
    return { rows: v ? [{ id: String(v.ma_phien_kham), loai_benh_an: v.loai_benh_an, ngay_kham: v.ngay_kham, ngay_hen_tai_kham: v.ngay_hen_tai_kham }] : [] };
  }
  if (/INSERT INTO public\.hosobenhan\s*\(/i.test(sql)) {
    const parsed = parseInsert(sql, params);
    const id = nextId('hosobenhan');
    const row = {
      ma_ho_so: id,
      ma_benh_nhan: String(parsed.obj.ma_benh_nhan),
      loai_benh_an: parsed.obj.loai_benh_an,
      trang_thai: 'draft',
      ma_mau_ban_dau: parsed.obj.ma_mau_ban_dau ? String(parsed.obj.ma_mau_ban_dau) : null,
      thoi_diem_kham_lan_dau: null,
      ngay_bat_dau_dieu_tri_ngoai_tru: null,
      ngay_ket_thuc_dieu_tri_ngoai_tru: null,
      thoi_gian_khoi_phat_tuan: parsed.obj.thoi_gian_khoi_phat_tuan ?? null,
      tien_su_gia_dinh: parsed.obj.tien_su_gia_dinh ?? null,
      tien_su_gia_dinh_ghi_ro: parsed.obj.tien_su_gia_dinh_ghi_ro ?? null,
      da_dieu_tri_truoc_kham: parsed.obj.da_dieu_tri_truoc_kham ?? null,
      thoi_diem_huy: null, ma_nguoi_huy: null, ly_do_huy: null,
      ...parsed.obj,
    };
    row.ma_ho_so = id;
    row.ma_benh_nhan = String(parsed.obj.ma_benh_nhan);
    state.hosobenhan.push(row);
    return { rows: [{ id, record_id: id, ma_benh_nhan: row.ma_benh_nhan, patient_id: row.ma_benh_nhan, kind: row.loai_benh_an, status: row.trang_thai, thoi_diem_kham_lan_dau: null }] };
  }
  if (/INSERT INTO public\.(benhanmaydaycap|benhanmaydayman)\s*\(ma_ho_so\)\s+VALUES\s*\(\$1\)/i.test(sql)) {
    const tbl = /public\.(benhanmaydaycap|benhanmaydayman)/i.exec(sql)[1];
    state[tbl].push({ ma_ho_so: String(params[0]) });
    return { rows: [], rowCount: 1 };
  }
  if (/INSERT INTO public\.phienkham\s*\(/i.test(sql)) {
    const hasTemplate = /ma_mau/i.test(sql);
    const isFixedOne = /VALUES\s*\(/i.test(sql);
    const id = nextId('phienkham');
    const recordId = String(params[0]);
    const existingMax = state.phienkham.filter((v) => String(v.ma_ho_so) === recordId).reduce((m, v) => Math.max(m, v.lan_kham_thu), 0);
    const visit = {
      ma_phien_kham: id,
      ma_ho_so: recordId,
      ma_bac_si: String(params[1]),
      ma_phong_kham: params[2] ? String(params[2]) : null,
      loai_benh_an: params[3],
      ma_mau: hasTemplate ? (params[4] ? String(params[4]) : null) : null,
      ngay_kham: hasTemplate ? params[5] : params[4],
      lan_kham_thu: isFixedOne ? 1 : existingMax + 1,
      ngay_hen_tai_kham: null,
      dan_do: null,
    };
    state.phienkham.push(visit);
    return { rows: [{ visit_id: id }] };
  }
  if (/INSERT INTO public\.(phienkhamcap|phienkhamman) \(ma_phien_kham\)/i.test(sql)) {
    const tbl = /public\.(phienkhamcap|phienkhamman)/i.exec(sql)[1];
    state[tbl].push({ ma_phien_kham: String(params[0]) });
    return { rows: [{ ma_phien_kham: String(params[0]) }] };
  }
  if (/INSERT INTO public\.phieutraloi \(ma_mau, loai_mau, ma_benh_nhan, ma_ho_so, ma_phien_kham, ma_nguoi_tra_loi\)\s+SELECT/i.test(sql)) {
    const [templateId, visitId, staffId, recordId] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recordId));
    const id = nextId('phieutraloi');
    state.phieutraloi.push({
      ma_phieu: id, ma_mau: String(templateId), loai_mau: 'BENH_AN', ma_benh_nhan: h?.ma_benh_nhan ?? null,
      ma_ho_so: String(recordId), ma_phien_kham: String(visitId), ma_nguoi_tra_loi: String(staffId),
      trang_thai: 'DANG_TRA_LOI', thoi_diem_tao: new Date().toISOString(), thoi_diem_nop: null, answers: {},
    });
    return { rows: [], rowCount: 1 };
  }

  // === PATIENT / RECORD LOCKS ===
  if (/SELECT p\.ma_benh_nhan FROM public\.benhnhan p[\s\S]+FOR UPDATE OF p$/i.test(sql)) {
    const ok = state.benhnhan.some((p) => String(p.ma_benh_nhan) === String(params[0])
      && state.hosobenhan.some((h) => h.ma_benh_nhan === p.ma_benh_nhan && state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === String(params[1]))));
    return { rows: ok ? [{ ma_benh_nhan: String(params[0]) }] : [] };
  }
  if (/SELECT p\.ma_benh_nhan FROM public\.benhnhan p[\s\S]+FOR NO KEY UPDATE OF p$/i.test(sql)) {
    const patId = String(params[0]);
    if (params.length === 3) {
      const ok = state.hosobenhan.some((h) => String(h.ma_ho_so) === String(params[1]) && String(h.ma_benh_nhan) === patId && state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === String(params[2])));
      return { rows: ok ? [{ ma_benh_nhan: patId }] : [] };
    }
    const ok = state.hosobenhan.some((h) => String(h.ma_benh_nhan) === patId && (h.trang_thai === 'draft' || h.trang_thai === 'in_progress') && state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === String(params[1])));
    return { rows: ok ? [{ ma_benh_nhan: patId }] : [] };
  }
  if (/SELECT h\.ma_ho_so::text AS id FROM public\.hosobenhan h\s+WHERE h\.ma_benh_nhan = \$1 AND h\.trang_thai IN/i.test(sql)) {
    const hit = state.hosobenhan.find((h) => String(h.ma_benh_nhan) === String(params[0]) && (h.trang_thai === 'draft' || h.trang_thai === 'in_progress') && state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === String(params[1])));
    return { rows: hit ? [{ id: String(hit.ma_ho_so) }] : [] };
  }
  if (/SELECT ma_benh_nhan::text AS patient_id FROM public\.hosobenhan\s+WHERE ma_ho_so = \$1/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]) && state.phienkham.some((v) => v.ma_ho_so === x.ma_ho_so && String(v.ma_bac_si) === String(params[1])));
    return { rows: h ? [{ patient_id: String(h.ma_benh_nhan) }] : [] };
  }

  // === GENERIC CLINICAL INSERT/UPDATE/HISTORY ===
  if (/SELECT (ma_tien_su_ban_than|ma_tien_su|ma_hoan_canh_khoi_phat|ma_tinh_trang_nhiem_trung)::text AS id FROM public\.([a-z_]+) WHERE ma_ho_so = \$1 FOR UPDATE/i.test(sql)) {
    const m = /SELECT ([a-z_]+)::text AS id FROM public\.([a-z_]+)/i.exec(sql);
    const hit = state[m[2]].find((r) => String(r.ma_ho_so) === String(params[0]));
    return { rows: hit ? [{ id: String(hit[m[1]]) }] : [] };
  }
  if (/^INSERT INTO public\.(tiensubanthan|benhsucacdotbenhtruoc|hoancanhkhoiphatdiung|tinhtrangnhiemtrung|dauhieusinhton|chitiettonthuongcaptinh|chitiettonthuongsanphu|ketquacanlamsang|ketquacanlamsangcap|ketquacanlamsangman)\s*\(/i.test(sql)) {
    const parsed = parseInsert(sql, params);
    const tbl = parsed.table;
    if (tbl === 'chitiettonthuongcaptinh' && parsed.obj.dang_ton_thuong === 'Khac' && !parsed.obj.dang_ton_thuong_khac) {
      throw pgError('23514', 'ck_dang_tonthuong_khac', { constraint: 'ck_dang_tonthuong_khac' });
    }
    const pkMap = {
      tiensubanthan: 'ma_tien_su_ban_than', benhsucacdotbenhtruoc: 'ma_tien_su',
      hoancanhkhoiphatdiung: 'ma_hoan_canh_khoi_phat', tinhtrangnhiemtrung: 'ma_tinh_trang_nhiem_trung',
      dauhieusinhton: 'ma_dau_hieu_sinh_ton', chitiettonthuongcaptinh: 'ma_chi_tiet_ton_thuong_cap_tinh',
      chitiettonthuongsanphu: 'ma_chi_tiet_ton_thuong', ketquacanlamsang: 'ma_ket_qua_can_lam_sang',
      ketquacanlamsangcap: 'ma_ket_qua_can_lam_sang', ketquacanlamsangman: 'ma_ket_qua_can_lam_sang',
    };
    const pk = pkMap[tbl];
    const row = { ...parsed.obj };
    if (!row[pk]) row[pk] = nextId(tbl);
    if (tbl === 'ketquacanlamsang') row.thoi_diem_thuc_hien = new Date().toISOString();
    state[tbl].push(row);
    return { rows: [row] };
  }
  if (/^UPDATE public\.(hosobenhan|benhanmaydaycap|benhanmaydayman|phienkham|phienkhamcap|phienkhamman|tiensubanthan|benhsucacdotbenhtruoc|hoancanhkhoiphatdiung|tinhtrangnhiemtrung|dauhieusinhton|ketquacanlamsang|ketquacanlamsangcap|ketquacanlamsangman|nguoi|benhnhan)\s+SET\s+/i.test(sql) && /WHERE [a-z_]+ = \$1 RETURNING/i.test(sql)) {
    const parsed = parseUpdate(sql, params);
    const tbl = parsed.table;
    const pkM = /WHERE ([a-z_]+) = \$1/i.exec(sql);
    const pk = pkM[1];
    const id = String(params[0]);
    const row = state[tbl].find((r) => String(r[pk]) === id);
    if (!row) return { rows: [] };
    if (tbl === 'nguoi' && parsed.changes.ngay_sinh && String(parsed.changes.ngay_sinh) > new Date().toISOString().slice(0, 10)) {
      throw pgError('23514', 'ck_nguoi_ngay_sinh');
    }
    Object.assign(row, parsed.changes);
    return { rows: [{ [pk]: row[pk] }] };
  }

  // === WORKSPACE WRITE HELPERS ===
  if (/SELECT ma_dau_hieu_sinh_ton::text AS id\s+FROM public\.dauhieusinhton/i.test(sql)) {
    const hit = state.dauhieusinhton.filter((v) => String(v.ma_phien_kham) === String(params[0]) && String(v.ma_bac_si) === String(params[1]))
      .sort((a, b) => Number(b.ma_dau_hieu_sinh_ton) - Number(a.ma_dau_hieu_sinh_ton))[0];
    return { rows: hit ? [{ id: String(hit.ma_dau_hieu_sinh_ton) }] : [] };
  }
  if (/^DELETE FROM public\.chitiettonthuongsanphu\s+WHERE ma_phien_kham = \$1/i.test(sql)) {
    state.chitiettonthuongsanphu = state.chitiettonthuongsanphu.filter((r) => !(String(r.ma_phien_kham) === String(params[0]) && (r.tinh_trang_dung_thuoc === 'KHONG_DUNG_THUOC' || r.tinh_trang_dung_thuoc === 'CO_DUNG_THUOC')));
    return { rows: [], rowCount: 1 };
  }
  if (/^DELETE FROM public\.chitiettonthuongcaptinh WHERE ma_phien_kham = \$1$/i.test(sql)) {
    state.chitiettonthuongcaptinh = state.chitiettonthuongcaptinh.filter((r) => String(r.ma_phien_kham) !== String(params[0]));
    return { rows: [], rowCount: 1 };
  }
  if (/SELECT ma_danh_gia_hoat_dong::text AS id\s+FROM public\.danhgiamucdohoatdongbenh/i.test(sql)) {
    const hit = state.danhgiamucdohoatdongbenh.filter((d) => String(d.ma_phien_kham_man) === String(params[0])).sort((a, b) => Number(b.ma_danh_gia_hoat_dong) - Number(a.ma_danh_gia_hoat_dong))[0];
    return { rows: hit ? [{ id: String(hit.ma_danh_gia_hoat_dong) }] : [] };
  }
  if (/^UPDATE public\.danhgiamucdohoatdongbenh\s+SET /i.test(sql)) {
    const d = state.danhgiamucdohoatdongbenh.find((x) => String(x.ma_danh_gia_hoat_dong) === String(params[0]));
    if (!d) return { rows: [] };
    Object.assign(d, {
      du_du_lieu_7_ngay: params[1], ma_nguoi_danh_gia: String(params[2]),
      hss7_san_phu_khong_dung_thuoc: params[3], hss7_san_phu_dung_thuoc_deu: params[4], hss7_san_phu_dung_thuoc_khong_deu: params[5],
      iss7_ngua_khong_dung_thuoc: params[6], iss7_ngua_dung_thuoc_deu: params[7], iss7_ngua_dung_thuoc_khong_deu: params[8],
      uas7_tong_khong_dung_thuoc: params[9], uas7_tong_dung_thuoc_deu: params[10], uas7_tong_dung_thuoc_khong_deu: params[11],
      ghi_chu: params[12], thoi_diem_danh_gia: new Date().toISOString(),
    });
    return { rows: [{ id: String(d.ma_danh_gia_hoat_dong) }] };
  }
  if (/^DELETE FROM public\.danhgiamucdohoatdongbenh WHERE ma_phien_kham_man = \$1$/i.test(sql)) {
    state.danhgiamucdohoatdongbenh = state.danhgiamucdohoatdongbenh.filter((d) => String(d.ma_phien_kham_man) !== String(params[0]));
    return { rows: [], rowCount: 1 };
  }
  if (/SELECT ma_ket_qua_proms::text AS id\s+FROM public\.ketquaproms/i.test(sql)) {
    const hit = state.ketquaproms.filter((k) => String(k.ma_phien_kham_man) === String(params[0])).sort((a, b) => Number(b.ma_ket_qua_proms) - Number(a.ma_ket_qua_proms))[0];
    return { rows: hit ? [{ id: String(hit.ma_ket_qua_proms) }] : [] };
  }
  if (/^UPDATE public\.ketquaproms\s+SET uct_diem = NULL/i.test(sql)) {
    for (const k of state.ketquaproms) {
      if (String(k.ma_phien_kham_man) === String(params[0]) && k.act_diem_legacy != null) {
        k.uct_diem = null; k.aect_diem = null; k.dlqi_diem = null; k.cu_q2ol_diem = null;
        k.thoi_diem_cap_nhat = new Date().toISOString();
      }
    }
    return { rows: [], rowCount: 1 };
  }
  if (/^UPDATE public\.ketquaproms\s+SET /i.test(sql)) {
    const k = state.ketquaproms.find((x) => String(x.ma_ket_qua_proms) === String(params[0]));
    if (!k) return { rows: [] };
    const preserveAct = /COALESCE\(\$4,\s*act_diem_legacy\)/i.test(sql);
    Object.assign(k, {
      uct_diem: params[1],
      aect_diem: params[2],
      act_diem_legacy: preserveAct ? (params[3] ?? k.act_diem_legacy) : params[3],
      dlqi_diem: params[4],
      cu_q2ol_diem: params[5],
      thoi_diem_cap_nhat: new Date().toISOString(),
    });
    return { rows: [{ id: String(k.ma_ket_qua_proms) }] };
  }
  if (/^DELETE FROM public\.ketquaproms WHERE ma_phien_kham_man = \$1/i.test(sql)) {
    const keepLegacy = /act_diem_legacy IS NULL/i.test(sql);
    state.ketquaproms = state.ketquaproms.filter((k) => {
      if (String(k.ma_phien_kham_man) !== String(params[0])) return true;
      return keepLegacy && k.act_diem_legacy != null;
    });
    return { rows: [], rowCount: 1 };
  }
  if (/SELECT ma_phien_nghiem_phap::text AS id\s+FROM public\.phiennghiemphapkichthich/i.test(sql)) {
    const hit = state.phiennghiemphapkichthich.find((p) => String(p.ma_phien_kham) === String(params[0]));
    return { rows: hit ? [{ id: String(hit.ma_phien_nghiem_phap) }] : [] };
  }
  if (/^DELETE FROM public\.chitietketquanghiemphap WHERE ma_phien_nghiem_phap = \$1$/i.test(sql)) {
    state.chitietketquanghiemphap = state.chitietketquanghiemphap.filter((i) => String(i.ma_phien_nghiem_phap) !== String(params[0]));
    return { rows: [], rowCount: 1 };
  }
  if (/^DELETE FROM public\.phiennghiemphapkichthich WHERE ma_phien_nghiem_phap = \$1$/i.test(sql)) {
    state.phiennghiemphapkichthich = state.phiennghiemphapkichthich.filter((p) => String(p.ma_phien_nghiem_phap) !== String(params[0]));
    return { rows: [], rowCount: 1 };
  }
  if (/^UPDATE public\.phiennghiemphapkichthich\s+SET /i.test(sql)) {
    const p = state.phiennghiemphapkichthich.find((x) => String(x.ma_phien_nghiem_phap) === String(params[0]));
    if (p) Object.assign(p, { ngung_khang_histamine: params[1], thoi_gian_ngung_histamine: params[2], ngung_corticoid: params[3], thoi_gian_ngung_corticoid: params[4], thoi_diem_cap_nhat: new Date().toISOString() });
    return { rows: [], rowCount: p ? 1 : 0 };
  }
  if (/SELECT ma_ket_qua_can_lam_sang::text AS id\s+FROM public\.ketquacanlamsang\s+WHERE ma_phien_kham = \$1/i.test(sql)) {
    const hit = state.ketquacanlamsang.filter((k) => String(k.ma_phien_kham) === String(params[0])).sort((a, b) => Number(b.ma_ket_qua_can_lam_sang) - Number(a.ma_ket_qua_can_lam_sang))[0];
    return { rows: hit ? [{ id: String(hit.ma_ket_qua_can_lam_sang) }] : [] };
  }
  if (/SELECT k\.\*, sub\.\*\s+FROM public\.ketquacanlamsang k/i.test(sql)) {
    const subTbl = /LEFT JOIN public\.(ketquacanlamsangcap|ketquacanlamsangman)/i.exec(sql)[1];
    const k = state.ketquacanlamsang.find((x) => String(x.ma_ket_qua_can_lam_sang) === String(params[0]));
    if (!k) return { rows: [] };
    const sub = state[subTbl].find((x) => String(x.ma_ket_qua_can_lam_sang) === String(params[0])) || {};
    return { rows: [{ ...k, ...sub }] };
  }
  if (/SELECT c\.ma_chi_dinh::text AS lab_request_id,\s*i\.ma_can_lam_sang AS code,\s*d\.cot_ket_qua AS result_columns/i.test(sql)) {
    const [recordId, visitId, staffId] = params.map(String);
    const rows = [];
    for (const c of state.chidinhcanlamsang) {
      if (String(c.ma_phien_kham) !== visitId || String(c.ma_bac_si) !== staffId) continue;
      if (c.trang_thai !== 'CHO_KET_QUA' && c.trang_thai !== 'MOT_PHAN') continue;
      const pk = state.phienkham.find((v) => String(v.ma_phien_kham) === visitId && String(v.ma_ho_so) === recordId);
      if (!pk) continue;
      for (const i of state.chitietchidinhcanlamsang.filter((x) => x.ma_chi_dinh === c.ma_chi_dinh && x.trang_thai === 'CHO_KET_QUA')) {
        const d = state.danhmuccanlamsang.find((x) => x.ma_can_lam_sang === i.ma_can_lam_sang);
        rows.push({ lab_request_id: String(c.ma_chi_dinh), code: i.ma_can_lam_sang, result_columns: d?.cot_ket_qua || [] });
      }
    }
    return { rows };
  }
  if (/SELECT c\.thuoc_can_ngung,[\s\S]+WHERE d\.ma_ho_so = \$1 AND d\.trang_thai_don = 'DANG_DIEU_TRI'/i.test(sql)) {
    const rows = state.chidanngungthuoc
      .filter((c) => state.donthuoc.some((d) => d.ma_don_thuoc === c.ma_don_thuoc && String(d.ma_ho_so) === String(params[0]) && d.trang_thai_don === 'DANG_DIEU_TRI'));
    return { rows };
  }
  if (/\/\* check_diary_reminder_today \*\//i.test(sql)) {
    const [patId, recId] = params.map(String);
    const today = todayVn();
    const accIds = new Set(state.taikhoan.filter((a) => String(a.ma_nguoi) === patId).map((a) => a.ma_tai_khoan));
    const hit = state.thongbao.find((t) => accIds.has(t.ma_tai_khoan) && t.ma_loai_thong_bao === 'NHAC_NHAT_KY'
      && String(t.du_lieu?.medical_record_id) === recId
      && new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(t.thoi_diem_tao)) === today);
    return { rows: hit ? [{ id: String(hit.ma_thong_bao) }] : [] };
  }

  // === PRESCRIPTIONS ===
  if (/^INSERT INTO public\.donthuoc\s*\(/i.test(sql)) {
    const parsed = parseInsert(sql, params);
    const id = nextId('donthuoc');
    const now = new Date().toISOString();
    state.donthuoc.push({
      ma_don_thuoc: id, ma_ho_so: String(parsed.obj.ma_ho_so), ma_phien_kham: String(parsed.obj.ma_phien_kham),
      ngay_ke_don: parsed.obj.ngay_ke_don, ghi_chu_dieu_tri: parsed.obj.ghi_chu_dieu_tri ?? null,
      trang_thai_don: 'DANG_DIEU_TRI',
      ngung_thuoc_lan_sau: parsed.obj.ngung_thuoc_lan_sau ?? false,
      thuoc_can_ngung_truoc_tai_kham: parsed.obj.thuoc_can_ngung_truoc_tai_kham ?? null,
      thoi_diem_tao: now, thoi_diem_cap_nhat: now,
    });
    return { rows: [{ id }] };
  }
  if (/^INSERT INTO public\.chitietdonthuoc\s*\(/i.test(sql)) {
    const parsed = parseInsert(sql, params);
    if (parsed.obj.ma_thuoc && !state.thuoc.some((t) => t.ma_thuoc === parsed.obj.ma_thuoc)) {
      throw pgError('23503', 'fk_chitietdonthuoc_thuoc');
    }
    const id = nextId('chitietdonthuoc');
    state.chitietdonthuoc.push({
      ma_chi_tiet_don_thuoc: id, ma_don_thuoc: String(parsed.obj.ma_don_thuoc),
      ma_thuoc: parsed.obj.ma_thuoc ?? null, ten_thuoc_bo_sung: parsed.obj.ten_thuoc_bo_sung ?? null,
      lieu_dung: parsed.obj.lieu_dung, thoi_gian_dung: parsed.obj.thoi_gian_dung,
      ma_ke_hoach_dieu_tri: parsed.obj.ma_ke_hoach_dieu_tri ?? null,
    });
    return { rows: [{ id }] };
  }
  if (/^INSERT INTO public\.chidanngungthuoc\s*\(/i.test(sql)) {
    const parsed = parseInsert(sql, params);
    const id = nextId('chidanngungthuoc');
    state.chidanngungthuoc.push({ ma_chi_dan_ngung: id, ...parsed.obj, ma_don_thuoc: String(parsed.obj.ma_don_thuoc) });
    return { rows: [{ id }] };
  }
  if (/SELECT d\.ma_don_thuoc::text AS id, d\.trang_thai_don AS status\s+FROM public\.donthuoc d/i.test(sql)) {
    const d = state.donthuoc.find((x) => String(x.ma_don_thuoc) === String(params[0]) && String(x.ma_ho_so) === String(params[1]) && String(x.ma_phien_kham) === String(params[2]));
    return { rows: d ? [{ id: String(d.ma_don_thuoc), status: d.trang_thai_don }] : [] };
  }
  if (/UPDATE public\.donthuoc d\s+SET trang_thai_don = 'HUY'/i.test(sql)) {
    const d = state.donthuoc.find((x) => String(x.ma_don_thuoc) === String(params[0]) && String(x.ma_ho_so) === String(params[1]) && String(x.ma_phien_kham) === String(params[2]) && x.trang_thai_don === 'DANG_DIEU_TRI');
    if (!d) return { rows: [] };
    d.trang_thai_don = 'HUY';
    d.thoi_diem_cap_nhat = new Date().toISOString();
    return { rows: [{ prescription_id: String(d.ma_don_thuoc), record_id: String(d.ma_ho_so), visit_id: String(d.ma_phien_kham), status: 'HUY' }] };
  }
  if (/SELECT d\.ma_don_thuoc::text AS prescription_id, d\.ma_ho_so::text AS medical_record_id/i.test(sql)) {
    const d = state.donthuoc.find((x) => String(x.ma_don_thuoc) === String(params[0]));
    if (!d) return { rows: [] };
    const v = state.phienkham.find((x) => x.ma_phien_kham === d.ma_phien_kham);
    return { rows: [{ prescription_id: String(d.ma_don_thuoc), medical_record_id: String(d.ma_ho_so), created_by: v ? String(v.ma_bac_si) : null, note: d.ghi_chu_dieu_tri, created_at: d.thoi_diem_tao }] };
  }
  if (/SELECT ma_chi_tiet_don_thuoc::text AS prescription_item_id, ten_thuoc_bo_sung AS medicine_name/i.test(sql)) {
    return {
      rows: state.chitietdonthuoc.filter((i) => String(i.ma_don_thuoc) === String(params[0]))
        .map((i) => ({ prescription_item_id: String(i.ma_chi_tiet_don_thuoc), medicine_name: i.ten_thuoc_bo_sung, dosage: i.lieu_dung, duration: i.thoi_gian_dung })),
    };
  }

  // === LAB REQUESTS (Slide 7) ===
  if (/FROM public\.danhmuccanlamsang\s+WHERE dang_su_dung = true/i.test(sql)) {
    let rows = state.danhmuccanlamsang.filter((d) => d.dang_su_dung);
    if (/pham_vi = 'CA_HAI'/i.test(sql)) rows = rows.filter((d) => d.pham_vi === 'CA_HAI');
    else if (/pham_vi IN \('CA_HAI', \$1\)/i.test(sql)) rows = rows.filter((d) => d.pham_vi === 'CA_HAI' || d.pham_vi === params[0]);
    return { rows: rows.map((d) => ({ code: d.ma_can_lam_sang, name: d.ten, group: d.nhom, scope: d.pham_vi, result_columns: d.cot_ket_qua, description: d.mo_ta })) };
  }
  if (/SELECT public\.fn_tao_chi_dinh_can_lam_sang\(/i.test(sql)) {
    const [visitId, staffId, codes, priority, reason, note] = params;
    const pk = state.phienkham.find((v) => String(v.ma_phien_kham) === String(visitId));
    if (!pk) throw pgError('P0001', 'Khong tim thay phien kham');
    for (const code of codes) {
      const cat = state.danhmuccanlamsang.find((d) => d.ma_can_lam_sang === code && d.dang_su_dung);
      if (!cat) throw pgError('P0001', `Khong ton tai ma can lam sang ${code}`);
      if (cat.pham_vi !== 'CA_HAI' && pk.loai_benh_an !== 'TUY_CHINH' && cat.pham_vi !== pk.loai_benh_an) {
        throw pgError('P0001', `Ma ${code} khong phu hop pham vi ${pk.loai_benh_an}`);
      }
      if (pk.loai_benh_an === 'TUY_CHINH' && cat.pham_vi !== 'CA_HAI') {
        throw pgError('P0001', `Ma ${code} khong phu hop pham vi TUY_CHINH`);
      }
    }
    const id = nextId('chidinhcanlamsang');
    state.chidinhcanlamsang.push({
      ma_chi_dinh: id, ma_phien_kham: String(visitId), ma_bac_si: String(staffId),
      muc_do_uu_tien: priority || 'THUONG', trang_thai: 'CHO_KET_QUA',
      ly_do_chi_dinh: reason ?? null, ghi_chu: note ?? null,
      thoi_diem_chi_dinh: new Date().toISOString(), thoi_diem_huy: null, ma_nguoi_huy: null, ly_do_huy: null,
    });
    for (const code of [...new Set(codes)]) {
      state.chitietchidinhcanlamsang.push({
        ma_chi_tiet: nextId('chitietchidinhcanlamsang'), ma_chi_dinh: id, ma_can_lam_sang: code,
        trang_thai: 'CHO_KET_QUA', ma_ket_qua_can_lam_sang: null, thoi_diem_co_ket_qua: null, ghi_chu: null,
      });
    }
    return { rows: [{ id }] };
  }
  if (/SELECT c\.ma_chi_dinh::text AS id, pk\.ma_ho_so::text AS record_id/i.test(sql)) {
    const c = state.chidinhcanlamsang.find((x) => String(x.ma_chi_dinh) === String(params[0]));
    if (!c) return { rows: [] };
    const pk = state.phienkham.find((v) => v.ma_phien_kham === c.ma_phien_kham);
    return { rows: [{ id: String(c.ma_chi_dinh), record_id: pk ? String(pk.ma_ho_so) : null, visit_id: String(c.ma_phien_kham), doctor_id: String(c.ma_bac_si), status: c.trang_thai, priority: c.muc_do_uu_tien, reason: c.ly_do_chi_dinh, note: c.ghi_chu, ordered_at: c.thoi_diem_chi_dinh }] };
  }
  if (/FROM public\.v_chidinhcanlamsang_tong_quan v\s+JOIN public\.chidinhcanlamsang c/i.test(sql)) {
    const recId = String(params[0]);
    const rows = state.chidinhcanlamsang
      .filter((c) => state.phienkham.some((v) => v.ma_phien_kham === c.ma_phien_kham && String(v.ma_ho_so) === recId))
      .sort((a, b) => Date.parse(b.thoi_diem_chi_dinh) - Date.parse(a.thoi_diem_chi_dinh) || Number(b.ma_chi_dinh) - Number(a.ma_chi_dinh))
      .map((c) => buildLabRequestOverview(state, c));
    return { rows };
  }
  if (/FROM public\.chitietchidinhcanlamsang i\s+JOIN public\.danhmuccanlamsang d/i.test(sql)) {
    const isAny = /ANY\(\$1/i.test(sql);
    const idSet = new Set(isAny ? (params[0] || []).map(String) : [String(params[0])]);
    const rows = state.chitietchidinhcanlamsang
      .filter((i) => idSet.has(String(i.ma_chi_dinh)))
      .sort((a, b) => Number(a.ma_chi_tiet) - Number(b.ma_chi_tiet))
      .map((i) => {
        const d = state.danhmuccanlamsang.find((x) => x.ma_can_lam_sang === i.ma_can_lam_sang);
        return { id: String(i.ma_chi_tiet), lab_request_id: String(i.ma_chi_dinh), code: i.ma_can_lam_sang, name: d?.ten ?? i.ma_can_lam_sang, status: i.trang_thai, result_id: i.ma_ket_qua_can_lam_sang, resulted_at: i.thoi_diem_co_ket_qua, note: i.ghi_chu };
      });
    return { rows };
  }
  if (/SELECT k\.ma_ket_qua_can_lam_sang::text AS id, k\.ma_phien_kham::text AS visit_id,[\s\S]+WHERE pk\.ma_ho_so = \$1/i.test(sql)) {
    const rows = state.ketquacanlamsang
      .map((k) => ({ k, pk: state.phienkham.find((v) => v.ma_phien_kham === k.ma_phien_kham) }))
      .filter(({ pk }) => pk && String(pk.ma_ho_so) === String(params[0]))
      .sort((a, b) => Number(b.k.ma_ket_qua_can_lam_sang) - Number(a.k.ma_ket_qua_can_lam_sang))
      .map(({ k, pk }) => ({ id: String(k.ma_ket_qua_can_lam_sang), visit_id: String(k.ma_phien_kham), record_id: String(pk.ma_ho_so), kind: k.loai_ket_qua_can_lam_sang, wbc: k.wbc ?? null, crp: k.crp ?? null, ige_toan_phan: k.ige_toan_phan ?? null, note: k.can_lam_sang_khac_ghi_chu ?? null, other_tests: k.xet_nghiem_khac ?? null, performed_at: k.thoi_diem_thuc_hien }));
    return { rows };
  }
  if (/SELECT k\.ma_ket_qua_can_lam_sang::text AS id, k\.ma_phien_kham::text AS visit_id, pk\.ma_ho_so::text AS record_id/i.test(sql)) {
    const k = state.ketquacanlamsang.find((x) => String(x.ma_ket_qua_can_lam_sang) === String(params[0]));
    const pk = k ? state.phienkham.find((v) => v.ma_phien_kham === k.ma_phien_kham && String(v.ma_ho_so) === String(params[1])) : null;
    return { rows: pk ? [{ id: String(k.ma_ket_qua_can_lam_sang), visit_id: String(k.ma_phien_kham), record_id: String(pk.ma_ho_so) }] : [] };
  }
  if (/SELECT public\.fn_huy_chi_dinh\(/i.test(sql)) {
    const [reqId, actorId, reason] = params;
    const r = state.chidinhcanlamsang.find((x) => String(x.ma_chi_dinh) === String(reqId));
    if (!r) return { rows: [{ cancelled: false }] };
    if (r.trang_thai === 'HUY' || r.trang_thai === 'HOAN_THANH') throw pgError('P0001', 'Phieu chi dinh da huy hoac da hoan thanh');
    r.trang_thai = 'HUY';
    r.thoi_diem_huy = new Date().toISOString();
    r.ma_nguoi_huy = String(actorId);
    r.ly_do_huy = reason ?? null;
    for (const i of state.chitietchidinhcanlamsang.filter((x) => x.ma_chi_dinh === r.ma_chi_dinh && x.trang_thai === 'CHO_KET_QUA')) {
      i.trang_thai = 'HUY';
    }
    return { rows: [{ cancelled: true }] };
  }
  if (/SELECT public\.fn_huy_muc_chi_dinh\(/i.test(sql)) {
    const [reqId, code] = params;
    const r = state.chidinhcanlamsang.find((x) => String(x.ma_chi_dinh) === String(reqId));
    const item = state.chitietchidinhcanlamsang.find((i) => String(i.ma_chi_dinh) === String(reqId) && i.ma_can_lam_sang === code);
    if (!r || !item) return { rows: [{ cancelled: false }] };
    if (item.trang_thai !== 'CHO_KET_QUA') throw pgError('P0001', 'Muc chi dinh da co ket qua hoac da huy');
    item.trang_thai = 'HUY';
    computeLabRequestStatus(state, r);
    return { rows: [{ cancelled: true }] };
  }
  if (/SELECT public\.fn_ghi_ket_qua_chi_dinh\(/i.test(sql)) {
    const [reqId, resultId, codes] = params;
    const r = state.chidinhcanlamsang.find((x) => String(x.ma_chi_dinh) === String(reqId));
    if (!r) throw pgError('P0001', 'Khong tim thay phieu chi dinh');
    if (r.trang_thai === 'HUY') throw pgError('P0001', 'Phieu chi dinh da huy');
    if (r.trang_thai === 'HOAN_THANH') throw pgError('P0001', 'Phieu chi dinh da hoan thanh');
    const codeSet = codes ? new Set(codes) : null;
    let linked = 0;
    const now = new Date().toISOString();
    for (const i of state.chitietchidinhcanlamsang.filter((x) => String(x.ma_chi_dinh) === String(reqId))) {
      if (i.trang_thai !== 'CHO_KET_QUA') continue;
      if (codeSet && !codeSet.has(i.ma_can_lam_sang)) continue;
      i.trang_thai = 'CO_KET_QUA';
      i.ma_ket_qua_can_lam_sang = String(resultId);
      i.thoi_diem_co_ket_qua = now;
      linked += 1;
    }
    computeLabRequestStatus(state, r);
    return { rows: [{ linked }] };
  }

  // === DYNAMIC FORMS & TEMPLATES (Slide 11 + medrec01/02/03/08/10) ===
  if (/FROM public\.danhmucloaimau ORDER BY ma_loai_mau/i.test(sql)) {
    return { rows: state.danhmucloaimau.map((t) => ({ code: t.ma_loai_mau, name: t.ten_loai, description: t.mo_ta })) };
  }
  if (/SELECT public\.fn_cau_truc_mau\(m\.ma_mau\) AS template/i.test(sql)) {
    const m = state.maubieu.find((x) => String(x.ma_mau) === String(params[0]));
    if (!m) return { rows: [] };
    return { rows: [{ template: buildTemplateTree(state, m.ma_mau, guc.ma_nguoi), type: m.loai_mau, status: m.trang_thai, visibility: m.pham_vi_chia_se, created_by: m.ma_nguoi_tao }] };
  }
  if (/FROM public\.maubieu WHERE ma_mau = \$1/i.test(sql)) {
    const m = state.maubieu.find((x) => String(x.ma_mau) === String(params[0]));
    if (!m) return { rows: [] };
    return {
      rows: [{
        id: String(m.ma_mau), code: m.ma_code, version: m.phien_ban, type: m.loai_mau, name: m.ten_mau,
        description: m.mo_ta, status: m.trang_thai, visibility: m.pham_vi_chia_se, created_by: m.ma_nguoi_tao,
        created_at: m.thoi_diem_tao, updated_at: m.thoi_diem_cap_nhat, published_at: m.thoi_diem_phat_hanh,
      }],
    };
  }
  if (/FROM public\.maubieu\s+WHERE ma_code = \$1 AND loai_mau = 'BENH_AN'/i.test(sql)) {
    const hit = state.maubieu.filter((m) => m.ma_code === params[0] && m.loai_mau === 'BENH_AN')
      .sort((a, b) => Number(b.trang_thai === 'DANG_DUNG') - Number(a.trang_thai === 'DANG_DUNG') || b.phien_ban - a.phien_ban)[0];
    return { rows: hit ? [{ id: String(hit.ma_mau), code: hit.ma_code, type: hit.loai_mau, name: hit.ten_mau, status: hit.trang_thai, visibility: hit.pham_vi_chia_se, created_by: hit.ma_nguoi_tao }] : [] };
  }
  if (/ORDER BY ma_code, phien_ban DESC/i.test(sql) && /FROM (public\.fn_danh_sach_mau_benh_an\(\)|public\.maubieu|\(\s*SELECT \* FROM public\.maubieu WHERE loai_mau <> 'BENH_AN')/i.test(sql)) {
    const actor = guc.ma_nguoi || null;
    const isVisibleBenhAn = (m) => m.loai_mau === 'BENH_AN' && ((m.pham_vi_chia_se === 'CONG_KHAI' && m.trang_thai === 'DANG_DUNG') || (actor && String(m.ma_nguoi_tao) === String(actor)));
    let rows;
    if (/FROM public\.fn_danh_sach_mau_benh_an\(\)/i.test(sql)) {
      rows = state.maubieu.filter(isVisibleBenhAn);
    } else if (/UNION ALL/i.test(sql)) {
      rows = state.maubieu.filter((m) => m.loai_mau !== 'BENH_AN' || isVisibleBenhAn(m));
    } else {
      rows = [...state.maubieu];
    }
    const typeM = /loai_mau = \$(\d+)/i.exec(sql);
    if (typeM) rows = rows.filter((m) => m.loai_mau === params[Number(typeM[1]) - 1]);
    const stM = /trang_thai = \$(\d+)/i.exec(sql);
    if (stM) rows = rows.filter((m) => m.trang_thai === params[Number(stM[1]) - 1]);
    rows.sort((a, b) => a.ma_code.localeCompare(b.ma_code) || b.phien_ban - a.phien_ban);
    return {
      rows: rows.map((m) => ({
        id: String(m.ma_mau), code: m.ma_code, version: m.phien_ban, type: m.loai_mau, name: m.ten_mau,
        description: m.mo_ta, status: m.trang_thai, visibility: m.pham_vi_chia_se, created_by: m.ma_nguoi_tao,
        created_at: m.thoi_diem_tao, updated_at: m.thoi_diem_cap_nhat, published_at: m.thoi_diem_phat_hanh,
      })),
    };
  }
  if (/^INSERT INTO public\.maubieu/i.test(sql)) {
    const [code, version, type, name, description, createdBy, visibility] = params;
    if (state.maubieu.some((m) => m.ma_code === code && m.phien_ban === Number(version))) {
      throw pgError('23505', 'uq_maubieu_code_ver');
    }
    const id = nextId('maubieu');
    const now = new Date().toISOString();
    state.maubieu.push({ ma_mau: id, ma_code: code, phien_ban: Number(version), loai_mau: type, ten_mau: name, mo_ta: description ?? null, trang_thai: 'NHAP', pham_vi_chia_se: visibility ?? null, ma_nguoi_tao: createdBy ? String(createdBy) : null, thoi_diem_tao: now, thoi_diem_cap_nhat: now, thoi_diem_phat_hanh: null });
    return { rows: [{ id, code, version: Number(version), type, name, description: description ?? null, status: 'NHAP', visibility: visibility ?? null, created_by: createdBy ? String(createdBy) : null, created_at: now }] };
  }
  if (/^UPDATE public\.maubieu SET trang_thai = 'NGUNG_DUNG' WHERE ma_mau = \$1$/i.test(sql)) {
    const m = state.maubieu.find((x) => String(x.ma_mau) === String(params[0]));
    if (m) { m.trang_thai = 'NGUNG_DUNG'; m.thoi_diem_cap_nhat = new Date().toISOString(); }
    return { rows: [], rowCount: m ? 1 : 0 };
  }
  if (/^UPDATE public\.maubieu SET /i.test(sql)) {
    const id = String(params[params.length - 1]);
    const m = state.maubieu.find((x) => String(x.ma_mau) === id);
    if (!m) return { rows: [] };
    const parsed = parseUpdate(sql, params);
    Object.assign(m, parsed.changes, { thoi_diem_cap_nhat: new Date().toISOString() });
    return { rows: [{ id: String(m.ma_mau), code: m.ma_code, version: m.phien_ban, type: m.loai_mau, name: m.ten_mau, description: m.mo_ta, status: m.trang_thai, visibility: m.pham_vi_chia_se, updated_at: m.thoi_diem_cap_nhat }] };
  }
  if (/^DELETE FROM public\.maubieu WHERE ma_mau = \$1/i.test(sql)) {
    const id = String(params[0]);
    if (state.phieutraloi.some((p) => String(p.ma_mau) === id) || state.hosobenhan.some((h) => String(h.ma_mau_ban_dau) === id)) {
      throw pgError('23503', 'template referenced by forms or records');
    }
    const idx = state.maubieu.findIndex((m) => String(m.ma_mau) === id);
    if (idx === -1) return { rows: [] };
    state.maubieu.splice(idx, 1);
    const qIds = new Set(state.cauhoi.filter((q) => String(q.ma_mau) === id).map((q) => q.ma_cau_hoi));
    state.luachon = state.luachon.filter((o) => !qIds.has(o.ma_cau_hoi));
    state.cauhoi = state.cauhoi.filter((q) => String(q.ma_mau) !== id);
    state.phanmau = state.phanmau.filter((p) => String(p.ma_mau) !== id);
    return { rows: [{ id }] };
  }
  if (/SELECT public\.fn_phat_hanh_mau\(/i.test(sql)) {
    const m = state.maubieu.find((x) => String(x.ma_mau) === String(params[0]));
    if (!m) throw pgError('P0001', 'Khong tim thay mau bieu');
    if (m.trang_thai !== 'NHAP') throw pgError('P0001', 'Mau bieu khong o trang thai NHAP');
    if (!state.cauhoi.some((q) => String(q.ma_mau) === String(m.ma_mau))) throw pgError('P0001', 'Mau bieu phai co it nhat 1 cau hoi');
    m.trang_thai = 'DANG_DUNG';
    m.thoi_diem_phat_hanh = new Date().toISOString();
    return { rows: [] };
  }
  if (/SELECT public\.fn_sao_chep_mau_benh_an\(/i.test(sql)) {
    const [srcId, newCode] = params;
    const src = state.maubieu.find((x) => String(x.ma_mau) === String(srcId));
    if (!src) throw pgError('P0001', 'Khong tim thay mau bieu');
    if (src.loai_mau !== 'BENH_AN') throw pgError('P0001', 'Chi sao chep mau BENH_AN');
    const isAuthor = guc.ma_nguoi && String(src.ma_nguoi_tao) === String(guc.ma_nguoi);
    if (!isAuthor && !(src.pham_vi_chia_se === 'CONG_KHAI' && src.trang_thai === 'DANG_DUNG')) {
      throw pgError('42501', 'Khong co quyen sao chep mau rieng tu');
    }
    const copyCode = newCode || `${src.ma_code}_COPY_${Date.now().toString().slice(-4)}`;
    if (state.maubieu.some((m) => m.ma_code === copyCode && m.phien_ban === 1)) throw pgError('23505', 'uq_maubieu_code_ver');
    const id = nextId('maubieu');
    const now = new Date().toISOString();
    state.maubieu.push({ ...src, ma_mau: id, ma_code: copyCode, phien_ban: 1, trang_thai: 'NHAP', pham_vi_chia_se: 'RIENG_TU', ma_nguoi_tao: guc.ma_nguoi || null, thoi_diem_tao: now, thoi_diem_cap_nhat: now, thoi_diem_phat_hanh: null });
    const secMap = new Map();
    for (const sec of state.phanmau.filter((p) => p.ma_mau === src.ma_mau)) {
      const nsid = nextId('phanmau');
      secMap.set(sec.ma_phan, nsid);
      state.phanmau.push({ ...sec, ma_phan: nsid, ma_mau: id });
    }
    const qMap = new Map();
    const srcQs = state.cauhoi.filter((q) => q.ma_mau === src.ma_mau);
    for (const q of srcQs) {
      const nqid = nextId('cauhoi');
      qMap.set(q.ma_cau_hoi, nqid);
      state.cauhoi.push({ ...q, ma_cau_hoi: nqid, ma_mau: id, ma_phan: secMap.get(q.ma_phan), ma_cau_hoi_cha: null });
    }
    for (const q of srcQs) {
      if (q.ma_cau_hoi_cha && qMap.has(q.ma_cau_hoi_cha)) {
        const cloned = state.cauhoi.find((x) => x.ma_cau_hoi === qMap.get(q.ma_cau_hoi));
        if (cloned) cloned.ma_cau_hoi_cha = qMap.get(q.ma_cau_hoi_cha);
      }
      for (const opt of state.luachon.filter((o) => o.ma_cau_hoi === q.ma_cau_hoi)) {
        state.luachon.push({ ...opt, ma_lua_chon: nextId('luachon'), ma_cau_hoi: qMap.get(q.ma_cau_hoi) });
      }
    }
    return { rows: [{ id }] };
  }
  if (/^INSERT INTO public\.phanmau/i.test(sql)) {
    const [templateId, title, description, order] = params;
    const id = nextId('phanmau');
    state.phanmau.push({ ma_phan: id, ma_mau: String(templateId), tieu_de: title, mo_ta: description ?? null, thu_tu: Number(order) });
    return { rows: [{ id, template_id: String(templateId), title, description: description ?? null, order: Number(order) }] };
  }
  if (/FROM public\.phanmau p JOIN public\.maubieu m ON m\.ma_mau = p\.ma_mau\s+WHERE p\.ma_phan = \$1/i.test(sql)) {
    const p = state.phanmau.find((x) => String(x.ma_phan) === String(params[0]));
    if (!p) return { rows: [] };
    const m = state.maubieu.find((x) => x.ma_mau === p.ma_mau);
    return { rows: [{ id: String(p.ma_phan), template_id: String(p.ma_mau), title: p.tieu_de, description: p.mo_ta, order: p.thu_tu, template_status: m?.trang_thai, template_type: m?.loai_mau, template_created_by: m?.ma_nguoi_tao }] };
  }
  if (/^UPDATE public\.phanmau SET /i.test(sql)) {
    const id = String(params[params.length - 1]);
    const p = state.phanmau.find((x) => String(x.ma_phan) === id);
    if (!p) return { rows: [] };
    Object.assign(p, parseUpdate(sql, params).changes);
    return { rows: [{ id: String(p.ma_phan), template_id: String(p.ma_mau), title: p.tieu_de, description: p.mo_ta, order: p.thu_tu }] };
  }
  if (/^DELETE FROM public\.phanmau WHERE ma_phan = \$1/i.test(sql)) {
    const id = String(params[0]);
    const idx = state.phanmau.findIndex((x) => String(x.ma_phan) === id);
    if (idx === -1) return { rows: [] };
    state.phanmau.splice(idx, 1);
    const qIds = new Set(state.cauhoi.filter((q) => String(q.ma_phan) === id).map((q) => q.ma_cau_hoi));
    state.luachon = state.luachon.filter((o) => !qIds.has(o.ma_cau_hoi));
    state.cauhoi = state.cauhoi.filter((q) => String(q.ma_phan) !== id);
    return { rows: [{ id }] };
  }
  if (/^INSERT INTO public\.cauhoi/i.test(sql)) {
    const [templateId, sectionId, code, content, type, required, order, unit, minValue, maxValue, parentQuestionId, displayCondition] = params;
    if (state.cauhoi.some((q) => String(q.ma_mau) === String(templateId) && q.ma_code === code)) throw pgError('23505', 'uq_cauhoi_code');
    const id = nextId('cauhoi');
    state.cauhoi.push({
      ma_cau_hoi: id, ma_mau: String(templateId), ma_phan: String(sectionId), ma_code: code, noi_dung: content,
      loai_cau_hoi: type, bat_buoc: Boolean(required), thu_tu: Number(order), don_vi: unit ?? null,
      gia_tri_nho_nhat: minValue ?? null, gia_tri_lon_nhat: maxValue ?? null,
      ma_cau_hoi_cha: parentQuestionId ? String(parentQuestionId) : null,
      dieu_kien_hien_thi: displayCondition ? JSON.parse(displayCondition) : null,
    });
    return { rows: [{ id, template_id: String(templateId), section_id: String(sectionId), code, content, type, required: Boolean(required), order: Number(order) }] };
  }
  if (/^INSERT INTO public\.luachon/i.test(sql)) {
    const [questionId, questionType, code, content, order] = params;
    const id = nextId('luachon');
    state.luachon.push({ ma_lua_chon: id, ma_cau_hoi: String(questionId), loai_cau_hoi: questionType, ma_code: code, noi_dung: content, thu_tu: Number(order) });
    return { rows: [{ id, code, content, order: Number(order) }] };
  }
  if (/^DELETE FROM public\.luachon WHERE ma_cau_hoi = \$1$/i.test(sql)) {
    state.luachon = state.luachon.filter((o) => String(o.ma_cau_hoi) !== String(params[0]));
    return { rows: [], rowCount: 1 };
  }
  if (/FROM public\.cauhoi q JOIN public\.maubieu m ON m\.ma_mau = q\.ma_mau\s+WHERE q\.ma_cau_hoi = \$1/i.test(sql)) {
    const q = state.cauhoi.find((x) => String(x.ma_cau_hoi) === String(params[0]));
    if (!q) return { rows: [] };
    const m = state.maubieu.find((x) => x.ma_mau === q.ma_mau);
    return { rows: [{ id: String(q.ma_cau_hoi), template_id: String(q.ma_mau), section_id: String(q.ma_phan), code: q.ma_code, content: q.noi_dung, type: q.loai_cau_hoi, required: q.bat_buoc, order: q.thu_tu, min_value: q.gia_tri_nho_nhat, max_value: q.gia_tri_lon_nhat, parent_question_id: q.ma_cau_hoi_cha, display_condition: q.dieu_kien_hien_thi, template_status: m?.trang_thai, template_type: m?.loai_mau, template_created_by: m?.ma_nguoi_tao }] };
  }
  if (/SELECT ma_cau_hoi::text AS id, ma_cau_hoi_cha::text AS parent_id FROM public\.cauhoi WHERE ma_mau = \$1/i.test(sql)) {
    return { rows: state.cauhoi.filter((q) => String(q.ma_mau) === String(params[0])).map((q) => ({ id: String(q.ma_cau_hoi), parent_id: q.ma_cau_hoi_cha })) };
  }
  if (/^UPDATE public\.cauhoi SET /i.test(sql)) {
    const id = String(params[params.length - 1]);
    const q = state.cauhoi.find((x) => String(x.ma_cau_hoi) === id);
    if (!q) return { rows: [] };
    const parsed = parseUpdate(sql, params);
    if (typeof parsed.changes.dieu_kien_hien_thi === 'string') parsed.changes.dieu_kien_hien_thi = JSON.parse(parsed.changes.dieu_kien_hien_thi);
    Object.assign(q, parsed.changes);
    return { rows: [{ id: String(q.ma_cau_hoi), template_id: String(q.ma_mau), section_id: String(q.ma_phan), code: q.ma_code, content: q.noi_dung, type: q.loai_cau_hoi, required: q.bat_buoc, order: q.thu_tu }] };
  }
  if (/^DELETE FROM public\.cauhoi WHERE ma_cau_hoi = \$1/i.test(sql)) {
    const id = String(params[0]);
    const idx = state.cauhoi.findIndex((q) => String(q.ma_cau_hoi) === id);
    if (idx === -1) return { rows: [] };
    state.cauhoi.splice(idx, 1);
    state.luachon = state.luachon.filter((o) => String(o.ma_cau_hoi) !== id);
    return { rows: [{ id }] };
  }
  if (/SELECT public\.fn_bo_cau_hoi_phan_loai\(\) AS template/i.test(sql)) {
    const active = state.maubieu.find((m) => m.loai_mau === 'PHAN_LOAI' && m.trang_thai === 'DANG_DUNG');
    return { rows: [{ template: active ? buildTemplateTree(state, active.ma_mau, null) : null }] };
  }
  if (/SELECT p\.ma_phieu::text AS form_id, p\.ma_mau::text AS template_id,[\s\S]+FROM public\.phieutraloi p\s+WHERE p\.ma_ho_so = \$1/i.test(sql)) {
    const rows = state.phieutraloi.filter((p) => String(p.ma_ho_so) === String(params[0]))
      .sort((a, b) => Date.parse(b.thoi_diem_tao) - Date.parse(a.thoi_diem_tao) || Number(b.ma_phieu) - Number(a.ma_phieu))
      .map((p) => ({ form_id: String(p.ma_phieu), template_id: String(p.ma_mau), type: p.loai_mau, visit_id: p.ma_phien_kham, status: p.trang_thai, created_at: p.thoi_diem_tao, submitted_at: p.thoi_diem_nop, answers: { ...(p.answers || {}) } }));
    return { rows };
  }
  if (/FROM public\.phanmau pm\s+JOIN public\.cauhoi ch ON ch\.ma_phan = pm\.ma_phan\s+WHERE pm\.ma_mau = ANY/i.test(sql)) {
    const set = new Set((params[0] || []).map(String));
    return { rows: state.cauhoi.filter((q) => set.has(String(q.ma_mau))).map((q) => ({ template_id: String(q.ma_mau), question_id: String(q.ma_cau_hoi), question_code: q.ma_code, question_label: q.noi_dung })) };
  }
  if (/FROM public\.luachon lc\s+WHERE lc\.ma_cau_hoi = ANY/i.test(sql)) {
    const set = new Set((params[0] || []).map(String));
    return { rows: state.luachon.filter((o) => set.has(String(o.ma_cau_hoi))).map((o) => ({ question_id: String(o.ma_cau_hoi), option_code: o.ma_code, option_label: o.noi_dung })) };
  }
  if (/FROM public\.phieutraloi WHERE ma_phieu = \$1 AND ma_ho_so = \$2/i.test(sql)) {
    const p = state.phieutraloi.find((x) => String(x.ma_phieu) === String(params[0]) && String(x.ma_ho_so) === String(params[1]));
    return { rows: p ? [{ id: String(p.ma_phieu), template_id: String(p.ma_mau), type: p.loai_mau, visit_id: p.ma_phien_kham, status: p.trang_thai }] : [] };
  }
  if (/FROM public\.phieutraloi\s+WHERE ma_ho_so = \$1 AND ma_mau = \$2 AND trang_thai = 'DANG_TRA_LOI'/i.test(sql)) {
    const nullVisit = /AND ma_phien_kham IS NULL/i.test(sql);
    const visitFilter = params.length >= 3 ? params[2] : null;
    const hit = state.phieutraloi
      .filter((p) => String(p.ma_ho_so) === String(params[0]) && String(p.ma_mau) === String(params[1]) && p.trang_thai === 'DANG_TRA_LOI'
        && (nullVisit ? p.ma_phien_kham == null : (visitFilter == null || String(p.ma_phien_kham) === String(visitFilter))))
      .sort((a, b) => Number(b.ma_phieu) - Number(a.ma_phieu))[0];
    return { rows: hit ? [{ id: String(hit.ma_phieu), template_id: String(hit.ma_mau), type: hit.loai_mau, visit_id: hit.ma_phien_kham, status: hit.trang_thai }] : [] };
  }
  if (/FROM public\.phieutraloi WHERE ma_ho_so = \$1 AND trang_thai = 'DANG_TRA_LOI'/i.test(sql)) {
    return {
      rows: state.phieutraloi.filter((p) => String(p.ma_ho_so) === String(params[0]) && p.trang_thai === 'DANG_TRA_LOI')
        .sort((a, b) => Number(b.ma_phieu) - Number(a.ma_phieu)).slice(0, 2)
        .map((p) => ({ id: String(p.ma_phieu), template_id: String(p.ma_mau), type: p.loai_mau, visit_id: p.ma_phien_kham, status: p.trang_thai })),
    };
  }
  if (/SELECT ma_phieu::text AS id FROM public\.phieutraloi WHERE ma_ho_so = \$1 AND ma_phien_kham = \$2/i.test(sql)) {
    const hit = state.phieutraloi.filter((p) => String(p.ma_ho_so) === String(params[0]) && String(p.ma_phien_kham) === String(params[1]))
      .sort((a, b) => Number(b.ma_phieu) - Number(a.ma_phieu))[0];
    return { rows: hit ? [{ id: String(hit.ma_phieu) }] : [] };
  }
  if (/^INSERT INTO public\.phieutraloi\s*\(/i.test(sql)) {
    const parsed = parseInsert(sql, params);
    const id = nextId('phieutraloi');
    const row = {
      ma_phieu: id, ma_mau: String(parsed.obj.ma_mau), loai_mau: parsed.obj.loai_mau,
      ma_benh_nhan: parsed.obj.ma_benh_nhan ? String(parsed.obj.ma_benh_nhan) : null,
      ma_ho_so: parsed.obj.ma_ho_so ? String(parsed.obj.ma_ho_so) : null,
      ma_phien_kham: parsed.obj.ma_phien_kham ? String(parsed.obj.ma_phien_kham) : null,
      ma_nguoi_tra_loi: parsed.obj.ma_nguoi_tra_loi ? String(parsed.obj.ma_nguoi_tra_loi) : null,
      trang_thai: 'DANG_TRA_LOI', thoi_diem_tao: new Date().toISOString(), thoi_diem_nop: null, answers: {},
    };
    state.phieutraloi.push(row);
    return { rows: [{ id, template_id: row.ma_mau, type: row.loai_mau, visit_id: row.ma_phien_kham, status: row.trang_thai }] };
  }
  if (/SELECT ma_cau_hoi::text AS id, ma_code AS code\s+FROM public\.cauhoi\s+WHERE ma_cau_hoi = ANY/i.test(sql)) {
    const set = new Set((params[0] || []).map(String));
    const tplId = params.length > 1 ? String(params[1]) : null;
    return { rows: state.cauhoi.filter((q) => set.has(String(q.ma_cau_hoi)) && (!tplId || String(q.ma_mau) === tplId)).map((q) => ({ id: String(q.ma_cau_hoi), code: q.ma_code })) };
  }
  if (/SELECT public\.fn_luu_cau_tra_loi\(/i.test(sql)) {
    const [formId, answersJson] = params;
    const form = state.phieutraloi.find((p) => String(p.ma_phieu) === String(formId));
    if (!form) throw pgError('P0001', 'Khong tim thay phieu tra loi');
    if (form.trang_thai !== 'DANG_TRA_LOI') throw pgError('P0001', 'Phieu da nop');
    const map = JSON.parse(answersJson);
    const qs = state.cauhoi.filter((q) => String(q.ma_mau) === String(form.ma_mau));
    let saved = 0;
    for (const [code, val] of Object.entries(map)) {
      const q = qs.find((x) => x.ma_code === code);
      if (!q) throw pgError('P0001', `Khong ton tai cau hoi ma ${code}`);
      if (q.loai_cau_hoi === 'CHU' && (typeof val !== 'string' || !val.trim())) {
        throw pgError('23514', 'ck_cautraloi_chu_khong_rong');
      }
      if (q.loai_cau_hoi === 'SO') {
        const num = Number(val);
        if (!Number.isFinite(num)) throw pgError('P0001', `Gia tri so khong hop le cho ${code}`);
        if (q.gia_tri_nho_nhat != null && num < Number(q.gia_tri_nho_nhat)) throw pgError('P0001', `Gia tri nho hon muc toi thieu cho ${code}`);
        if (q.gia_tri_lon_nhat != null && num > Number(q.gia_tri_lon_nhat)) throw pgError('P0001', `Gia tri lon hon muc toi da cho ${code}`);
      }
      form.answers[code] = val;
      saved += 1;
    }
    return { rows: [{ saved }] };
  }
  if (/SELECT public\.fn_doc_cau_tra_loi\(/i.test(sql)) {
    const form = state.phieutraloi.find((p) => String(p.ma_phieu) === String(params[0]));
    return { rows: [{ answers: { ...(form?.answers || {}) } }] };
  }
  if (/SELECT public\.fn_nop_phieu\(/i.test(sql)) {
    const form = state.phieutraloi.find((p) => String(p.ma_phieu) === String(params[0]));
    if (!form) throw pgError('P0001', 'Khong tim thay phieu');
    if (form.trang_thai !== 'DANG_TRA_LOI') throw pgError('P0001', 'Phieu da nop');
    const reqQs = state.cauhoi.filter((q) => String(q.ma_mau) === String(form.ma_mau) && q.bat_buoc && !q.ma_cau_hoi_cha);
    for (const q of reqQs) {
      if (form.answers[q.ma_code] === undefined || form.answers[q.ma_code] === null || form.answers[q.ma_code] === '') {
        throw pgError('P0001', `Thieu cau hoi bat buoc ${q.ma_code}`);
      }
    }
    form.trang_thai = 'DA_NOP';
    form.thoi_diem_nop = new Date().toISOString();
    return { rows: [] };
  }
  if (/SELECT public\.fn_tao_phieu_phan_loai\(/i.test(sql)) {
    const [patientId, responderId] = params;
    const tpl = state.maubieu.find((m) => m.loai_mau === 'PHAN_LOAI' && m.trang_thai === 'DANG_DUNG');
    if (!tpl) throw pgError('P0001', 'Chua co mau phan loai dang dung');
    if (patientId && !state.benhnhan.some((b) => String(b.ma_benh_nhan) === String(patientId))) {
      throw pgError('23503', 'fk_phieutraloi_benhnhan');
    }
    const id = nextId('phieutraloi');
    state.phieutraloi.push({
      ma_phieu: id, ma_mau: tpl.ma_mau, loai_mau: 'PHAN_LOAI', ma_benh_nhan: patientId ? String(patientId) : null,
      ma_ho_so: null, ma_phien_kham: null, ma_nguoi_tra_loi: responderId ? String(responderId) : null,
      trang_thai: 'DANG_TRA_LOI', thoi_diem_tao: new Date().toISOString(), thoi_diem_nop: null, answers: {},
    });
    return { rows: [{ form_id: id }] };
  }
  if (/SELECT public\.fn_nop_phieu_phan_loai\(/i.test(sql)) {
    const [formId, suggestedType, ruleVersion] = params;
    const form = state.phieutraloi.find((p) => String(p.ma_phieu) === String(formId));
    if (!form) throw pgError('P0001', 'Khong tim thay phieu phan loai');
    form.trang_thai = 'DA_NOP';
    form.thoi_diem_nop = new Date().toISOString();
    state.phieuphanloai.push({
      ma_phieu: String(formId), phien_ban_quy_tac: ruleVersion, ket_qua_goi_y: suggestedType,
      ket_qua_bac_si_chot: null, ma_nguoi_xac_nhan: null, thoi_diem_xac_nhan: null, thoi_diem_tao: form.thoi_diem_nop,
    });
    return { rows: [] };
  }
  if (/SELECT public\.fn_xac_nhan_phan_loai\(/i.test(sql)) {
    const [formId, recordId, staffId] = params;
    const k = state.phieuphanloai.find((x) => String(x.ma_phieu) === String(formId));
    const form = state.phieutraloi.find((x) => String(x.ma_phieu) === String(formId));
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recordId));
    if (!k || !form || !h) throw pgError('P0001', 'Khong tim thay phieu phan loai hoac ho so');
    if (k.ma_nguoi_xac_nhan) throw pgError('P0001', 'Phieu da xac nhan truoc do');
    form.ma_ho_so = String(recordId);
    k.ket_qua_bac_si_chot = h.loai_benh_an;
    k.ma_nguoi_xac_nhan = String(staffId);
    k.thoi_diem_xac_nhan = new Date().toISOString();
    return { rows: [] };
  }
  if (/FROM public\.v_doi_chieu_phan_loai\s+WHERE (ma_phieu|ma_ho_so) = \$1/i.test(sql)) {
    const byForm = /WHERE ma_phieu = \$1/i.test(sql);
    const rows = state.phieuphanloai
      .filter((k) => k.ma_nguoi_xac_nhan != null)
      .map((k) => {
        const p = state.phieutraloi.find((x) => x.ma_phieu === k.ma_phieu);
        const m = p ? state.maubieu.find((x) => x.ma_mau === p.ma_mau) : null;
        return {
          ma_phieu: String(k.ma_phieu), ma_ho_so: p?.ma_ho_so ? String(p.ma_ho_so) : null, ma_benh_nhan: p?.ma_benh_nhan ? String(p.ma_benh_nhan) : null,
          ma_code_mau: m?.ma_code ?? null, phien_ban_mau: m?.phien_ban ?? null, phien_ban_quy_tac: k.phien_ban_quy_tac,
          ket_qua_goi_y: k.ket_qua_goi_y, ket_qua_bac_si_chot: k.ket_qua_bac_si_chot,
          khop: k.ket_qua_goi_y === k.ket_qua_bac_si_chot, ma_nguoi_xac_nhan: String(k.ma_nguoi_xac_nhan), thoi_diem_xac_nhan: k.thoi_diem_xac_nhan,
        };
      })
      .filter((r) => (byForm ? r.ma_phieu === String(params[0]) : r.ma_ho_so === String(params[0])));
    return { rows };
  }
  if (/FROM public\.phieuphanloai k\s+JOIN public\.phieutraloi p ON p\.ma_phieu = k\.ma_phieu/i.test(sql)) {
    const [recId, patId] = params.map(String);
    const rows = state.phieuphanloai
      .filter((k) => k.ma_nguoi_xac_nhan == null)
      .map((k) => {
        const p = state.phieutraloi.find((x) => x.ma_phieu === k.ma_phieu);
        const m = p ? state.maubieu.find((x) => x.ma_mau === p.ma_mau) : null;
        return { k, p, m };
      })
      .filter(({ p }) => p && (String(p.ma_ho_so) === recId || (p.ma_ho_so == null && String(p.ma_benh_nhan) === patId)))
      .map(({ k, p, m }) => ({ form_id: String(p.ma_phieu), record_id: p.ma_ho_so, template_code: m?.ma_code ?? null, rule_version: k.phien_ban_quy_tac, suggested_type: k.ket_qua_goi_y, created_at: k.thoi_diem_tao }));
    return { rows };
  }

  // === SHEET RECORDS (Slide 5) ===
  if (/SELECT public\.fn_huy_ho_so\(/i.test(sql)) {
    const [recId, actorId, reason] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recId));
    if (!h || h.trang_thai === 'cancelled') return { rows: [{ cancelled: false }] };
    h.trang_thai = 'cancelled';
    h.thoi_diem_huy = new Date().toISOString();
    h.ma_nguoi_huy = String(actorId);
    h.ly_do_huy = reason ?? null;
    return { rows: [{ cancelled: true }] };
  }
  if (/SELECT n\.ma_nguoi::text AS user_id, n\.ma_nguoi::text AS patient_id, n\.ho_ten AS full_name/i.test(sql)) {
    const staffId = String(params[0]);
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    let pats = state.benhnhan.filter((p) => state.hosobenhan.some((h) => h.ma_benh_nhan === p.ma_benh_nhan && state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === staffId)));
    const wordM = /n\.ho_ten ILIKE \$(\d+)/i.exec(sql);
    if (wordM) {
      const pat = params[Number(wordM[1]) - 1];
      pats = pats.filter((p) => { const n = state.nguoi.find((x) => x.ma_nguoi === p.ma_benh_nhan); return ilikeMatch(n?.ho_ten, pat) || ilikeMatch(n?.so_dien_thoai, pat); });
    }
    if (/n\.gioi_tinh IS NULL/i.test(sql)) pats = pats.filter((p) => state.nguoi.find((x) => x.ma_nguoi === p.ma_benh_nhan)?.gioi_tinh == null);
    const genderM = /n\.gioi_tinh = \$(\d+)/i.exec(sql);
    if (genderM) {
      const g = params[Number(genderM[1]) - 1];
      pats = pats.filter((p) => state.nguoi.find((x) => x.ma_nguoi === p.ma_benh_nhan)?.gioi_tinh === g);
    }
    const minY = /n\.ngay_sinh >= make_date\(\$(\d+)/i.exec(sql);
    if (minY) { const y = Number(params[Number(minY[1]) - 1]); pats = pats.filter((p) => { const bd = state.nguoi.find((x) => x.ma_nguoi === p.ma_benh_nhan)?.ngay_sinh; return bd && Number(bd.slice(0, 4)) >= y; }); }
    const maxY = /n\.ngay_sinh < make_date\(\$(\d+)/i.exec(sql);
    if (maxY) { const y = Number(params[Number(maxY[1]) - 1]); pats = pats.filter((p) => { const bd = state.nguoi.find((x) => x.ma_nguoi === p.ma_benh_nhan)?.ngay_sinh; return bd && Number(bd.slice(0, 4)) <= y; }); }
    pats.sort((a, b) => Number(a.ma_benh_nhan) - Number(b.ma_benh_nhan));
    const total = String(pats.length);
    return {
      rows: pats.slice(offset, offset + limit).map((p) => {
        const n = state.nguoi.find((x) => x.ma_nguoi === p.ma_benh_nhan);
        return { user_id: String(n.ma_nguoi), patient_id: String(n.ma_nguoi), full_name: n.ho_ten, phone: n.so_dien_thoai, gender: n.gioi_tinh, year_of_birth: n.ngay_sinh ? Number(n.ngay_sinh.slice(0, 4)) : null, total_records: total };
      }),
    };
  }
  if (/SELECT r\.\* FROM \(SELECT h\.ma_ho_so::text AS medical_record_id/i.test(sql)) {
    const isListAll = /ORDER BY r\.medical_record_id::bigint DESC LIMIT/i.test(sql);
    if (isListAll) {
      const staffId = String(params[0]);
      const limit = Number(params[params.length - 2]);
      const offset = Number(params[params.length - 1]);
      let rows = state.hosobenhan
        .filter((h) => state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === staffId))
        .map((h) => buildSheetRecord(state, h));
      const stM = /r\.status = \$(\d+)/i.exec(sql);
      if (stM) rows = rows.filter((r) => r.status === params[Number(stM[1]) - 1]);
      else rows = rows.filter((r) => r.status !== 'cancelled');
      const patM = /r\.patient_id = \$(\d+)/i.exec(sql);
      if (patM) rows = rows.filter((r) => r.patient_id === String(params[Number(patM[1]) - 1]));
      rows.sort((a, b) => Number(b.medical_record_id) - Number(a.medical_record_id));
      return { rows: rows.slice(offset, offset + limit) };
    }
    const patId = String(params[0]);
    const staffId = params.length > 1 ? String(params[1]) : null;
    const rows = state.hosobenhan
      .filter((h) => String(h.ma_benh_nhan) === patId && (!staffId || state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === staffId)))
      .map((h) => buildSheetRecord(state, h))
      .filter((r) => r.status !== 'cancelled')
      .sort((a, b) => Number(b.medical_record_id) - Number(a.medical_record_id));
    return { rows };
  }
  if (/^SELECT h\.ma_ho_so::text AS medical_record_id,[\s\S]+WHERE h\.ma_ho_so = \$1$/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]));
    return { rows: h ? [buildSheetRecord(state, h)] : [] };
  }
  if (/SELECT h\.ma_ho_so::text AS id, h\.ma_benh_nhan::text AS patient_id, h\.loai_benh_an AS kind,[\s\S]+WHERE h\.ma_ho_so = \$1/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]));
    return { rows: h ? [{ id: String(h.ma_ho_so), patient_id: String(h.ma_benh_nhan), kind: h.loai_benh_an, initial_template_id: h.ma_mau_ban_dau, status: h.trang_thai }] : [] };
  }
  if (/SELECT h\.ma_ho_so::text AS id, h\.ma_benh_nhan::text AS patient_id, h\.trang_thai AS status\s+FROM public\.hosobenhan h WHERE h\.ma_ho_so = \$1/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]));
    return { rows: h ? [{ id: String(h.ma_ho_so), patient_id: String(h.ma_benh_nhan), status: h.trang_thai }] : [] };
  }
  if (/SELECT h\.ma_ho_so::text AS id, h\.trang_thai AS status FROM public\.hosobenhan h WHERE h\.ma_ho_so = \$1/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]));
    return { rows: h ? [{ id: String(h.ma_ho_so), status: h.trang_thai }] : [] };
  }
  if (/SELECT h\.trang_thai AS status FROM public\.hosobenhan h WHERE h\.ma_ho_so = \$1 FOR UPDATE OF h$/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]));
    return { rows: h ? [{ status: h.trang_thai }] : [] };
  }
  if (/SELECT ma_benh_nhan::text AS id FROM public\.benhnhan WHERE ma_benh_nhan = \$1$/i.test(sql)) {
    const b = state.benhnhan.find((x) => String(x.ma_benh_nhan) === String(params[0]));
    return { rows: b ? [{ id: String(b.ma_benh_nhan) }] : [] };
  }
  if (/SELECT 1 FROM public\.phienkham WHERE ma_ho_so = \$1 AND ma_bac_si = \$2 LIMIT 1/i.test(sql)) {
    return { rows: state.phienkham.some((v) => String(v.ma_ho_so) === String(params[0]) && String(v.ma_bac_si) === String(params[1])) ? [{ '?column?': 1 }] : [] };
  }
  if (/SELECT 1 FROM public\.hosobenhan h JOIN public\.phienkham pk ON pk\.ma_ho_so = h\.ma_ho_so WHERE h\.ma_benh_nhan = \$1 AND pk\.ma_bac_si = \$2/i.test(sql)) {
    const ok = state.hosobenhan.some((h) => String(h.ma_benh_nhan) === String(params[0]) && state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && String(v.ma_bac_si) === String(params[1])));
    return { rows: ok ? [{ '?column?': 1 }] : [] };
  }
  if (/SELECT ma_phien_kham::text AS (visit_id|id)\s+FROM public\.phienkham\s+WHERE ma_ho_so = \$1 AND ma_bac_si = \$2/i.test(sql)) {
    const v = params.length === 3
      ? state.phienkham.find((x) => String(x.ma_ho_so) === String(params[0]) && String(x.ma_bac_si) === String(params[1]) && String(x.ma_phien_kham) === String(params[2]))
      : state.phienkham.filter((x) => String(x.ma_ho_so) === String(params[0]) && String(x.ma_bac_si) === String(params[1])).sort((a, b) => b.lan_kham_thu - a.lan_kham_thu || Number(b.ma_phien_kham) - Number(a.ma_phien_kham))[0];
    return { rows: v ? [{ id: String(v.ma_phien_kham), visit_id: String(v.ma_phien_kham), doctor_id: String(v.ma_bac_si) }] : [] };
  }
  if (/SELECT v\.ma_phien_kham::text AS id, v\.ma_bac_si::text AS doctor_id FROM public\.phienkham v/i.test(sql)) {
    const v = state.phienkham.filter((x) => String(x.ma_ho_so) === String(params[0]) && String(x.ma_bac_si) === String(params[1]))
      .sort((a, b) => b.lan_kham_thu - a.lan_kham_thu || Number(b.ma_phien_kham) - Number(a.ma_phien_kham))[0];
    return { rows: v ? [{ id: String(v.ma_phien_kham), doctor_id: String(v.ma_bac_si) }] : [] };
  }
  if (/SELECT ma_phien_kham::text AS visit_id\s+FROM public\.phienkham\s+WHERE ma_phien_kham = \$1 AND ma_ho_so = \$2 AND ma_bac_si = \$3/i.test(sql)) {
    const v = state.phienkham.find((x) => String(x.ma_phien_kham) === String(params[0]) && String(x.ma_ho_so) === String(params[1]) && String(x.ma_bac_si) === String(params[2]));
    return { rows: v ? [{ visit_id: String(v.ma_phien_kham) }] : [] };
  }
  if (/UPDATE public\.hosobenhan SET trang_thai = \$2, thoi_diem_kham_lan_dau = CASE/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]));
    if (h) {
      if (h.trang_thai === 'draft' && !h.thoi_diem_kham_lan_dau) h.thoi_diem_kham_lan_dau = new Date().toISOString();
      h.trang_thai = params[1];
    }
    return { rows: [], rowCount: h ? 1 : 0 };
  }
  if (/UPDATE public\.phienkham SET dan_do = \$3 WHERE ma_phien_kham =/i.test(sql)) {
    const v = state.phienkham.filter((x) => String(x.ma_ho_so) === String(params[0]) && String(x.ma_bac_si) === String(params[1]))
      .sort((a, b) => b.lan_kham_thu - a.lan_kham_thu || Number(b.ma_phien_kham) - Number(a.ma_phien_kham))[0];
    if (v) v.dan_do = params[2];
    return { rows: [], rowCount: v ? 1 : 0 };
  }

  // === UAS7, CYCLES, ASSESSMENTS, AAS, PROMS, PROVOCATION, RED-FLAG ===
  if (/SELECT h\.trang_thai AS status FROM public\.hosobenhan h\s+WHERE h\.ma_ho_so = \$1 AND h\.ma_benh_nhan = \$2 AND h\.loai_benh_an = 'MAN'/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]) && String(x.ma_benh_nhan) === String(params[1]) && x.loai_benh_an === 'MAN');
    return { rows: h ? [{ status: h.trang_thai }] : [] };
  }
  if (/SELECT p\.ma_benh_nhan::text AS patient_id\s+FROM public\.benhnhan p\s+WHERE p\.ma_benh_nhan = \$1\s+FOR NO KEY UPDATE/i.test(sql)) {
    const b = state.benhnhan.find((x) => String(x.ma_benh_nhan) === String(params[0]));
    return { rows: b ? [{ patient_id: String(b.ma_benh_nhan) }] : [] };
  }
  if (/FROM public\.chukytheodoiuas7 c\s+WHERE c\.ma_benh_nhan = \$1\s+AND c\.ngay_bat_dau <= \$3::date/i.test(sql)) {
    const [patId, start, end] = params;
    const rows = state.chukytheodoiuas7.filter((c) => String(c.ma_benh_nhan) === String(patId) && c.ngay_bat_dau <= end && c.ngay_ket_thuc >= start)
      .map((c) => ({ cycle_id: String(c.ma_chu_ky), ngay_bat_dau: c.ngay_bat_dau, ngay_ket_thuc: c.ngay_ket_thuc, trang_thai_chu_ky: c.trang_thai_chu_ky }));
    return { rows };
  }
  if (/^INSERT INTO public\.chukytheodoiuas7/i.test(sql)) {
    const [patId, start, end] = params;
    const id = nextId('chukytheodoiuas7');
    const now = new Date().toISOString();
    state.chukytheodoiuas7.push({ ma_chu_ky: id, ma_benh_nhan: String(patId), ngay_bat_dau: start, ngay_ket_thuc: end, trang_thai_chu_ky: 'DANG_THEO_DOI', thoi_diem_tao: now, thoi_diem_cap_nhat: now });
    return { rows: [{ cycle_id: id, ngay_bat_dau: start, ngay_ket_thuc: end, trang_thai_chu_ky: 'DANG_THEO_DOI' }] };
  }
  if (/FROM public\.chukytheodoiuas7 c\s+WHERE c\.ma_chu_ky = \$1 AND c\.ma_benh_nhan = \$2/i.test(sql)) {
    const c = state.chukytheodoiuas7.find((x) => String(x.ma_chu_ky) === String(params[0]) && String(x.ma_benh_nhan) === String(params[1]));
    return { rows: c ? [{ cycle_id: String(c.ma_chu_ky), ngay_bat_dau: c.ngay_bat_dau, ngay_ket_thuc: c.ngay_ket_thuc, trang_thai_chu_ky: c.trang_thai_chu_ky }] : [] };
  }
  if (/SELECT ma_ho_so_man::text AS record_id\s+FROM public\.nhatkyuashangngay\s+WHERE ma_chu_ky = \$1/i.test(sql)) {
    const hit = state.nhatkyuashangngay.find((n) => String(n.ma_chu_ky) === String(params[0]) && String(n.ma_benh_nhan) === String(params[1]) && n.ma_ho_so_man != null);
    return { rows: hit ? [{ record_id: String(hit.ma_ho_so_man) }] : [] };
  }
  if (/^INSERT INTO public\.nhatkyuashangngay\s*\(/i.test(sql)) {
    const parsed = parseInsert(sql, params);
    const { ma_ho_so_man, ma_benh_nhan, ngay_cham_diem, diem_san_phu_hss, diem_ngua_iss, ma_chu_ky = null, ngay_thu_may_trong_chu_ky = null, trang_thai_dung_thuoc = null } = parsed.obj;
    if (state.nhatkyuashangngay.some((u) => String(u.ma_benh_nhan) === String(ma_benh_nhan) && u.ngay_cham_diem === ngay_cham_diem)) {
      throw pgError('23505', 'uq_nhatky_uas_benhnhan_ngay', { constraint: 'uq_nhatky_uas_benhnhan_ngay' });
    }
    const id = nextId('nhatkyuashangngay');
    const diem_uas_ngay = Number(diem_san_phu_hss) + Number(diem_ngua_iss);
    const row = {
      ma_nhat_ky_uas: id, ma_ho_so_man: String(ma_ho_so_man), ma_benh_nhan: String(ma_benh_nhan), ngay_cham_diem,
      diem_san_phu_hss: Number(diem_san_phu_hss), diem_ngua_iss: Number(diem_ngua_iss), diem_uas_ngay,
      ma_chu_ky: ma_chu_ky ? String(ma_chu_ky) : null, ngay_thu_may_trong_chu_ky, trang_thai_dung_thuoc,
      trang_thai_ngay: 'HOP_LE', thoi_diem_cap_nhat: new Date().toISOString(),
    };
    state.nhatkyuashangngay.push(row);
    return { rows: [{ id, ngay_cham_diem, diem_san_phu_hss: row.diem_san_phu_hss, diem_ngua_iss: row.diem_ngua_iss, diem_uas_ngay, ma_chu_ky: row.ma_chu_ky, ngay_thu_may_trong_chu_ky, trang_thai_dung_thuoc }] };
  }
  if (/SELECT h\.ma_ho_so::text AS id FROM public\.hosobenhan h\s+WHERE h\.ma_benh_nhan = \$1 AND h\.loai_benh_an = 'MAN' AND h\.trang_thai IN \('draft', 'in_progress'\)/i.test(sql)) {
    const hit = state.hosobenhan.filter((h) => String(h.ma_benh_nhan) === String(params[0]) && h.loai_benh_an === 'MAN' && (h.trang_thai === 'draft' || h.trang_thai === 'in_progress'))
      .sort((a, b) => Number(b.ma_ho_so) - Number(a.ma_ho_so))[0];
    return { rows: hit ? [{ id: String(hit.ma_ho_so) }] : [] };
  }
  if (/SELECT h\.ma_benh_nhan::text AS patient_id, h\.loai_benh_an AS kind, h\.trang_thai AS status\s+FROM public\.hosobenhan h WHERE h\.ma_ho_so = \$1/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]));
    return { rows: h ? [{ patient_id: String(h.ma_benh_nhan), kind: h.loai_benh_an, status: h.trang_thai }] : [] };
  }
  if (/FROM public\.nhatkyuashangngay WHERE ma_nhat_ky_uas = \$1/i.test(sql)) {
    const u = state.nhatkyuashangngay.find((x) => String(x.ma_nhat_ky_uas) === String(params[0]));
    return { rows: u ? [{ patient_id: String(u.ma_benh_nhan), medical_record_id: u.ma_ho_so_man, score_date: u.ngay_cham_diem, diem_ngua_iss: u.diem_ngua_iss, diem_san_phu_hss: u.diem_san_phu_hss, diem_uas_ngay: u.diem_uas_ngay, updated_at: u.thoi_diem_cap_nhat }] : [] };
  }
  if (/FROM public\.nhatkyuashangngay(?: u)? WHERE (?:u\.)?ma_benh_nhan = \$1[\s\S]+LIMIT 1000/i.test(sql)) {
    const staffId = params.length > 1 ? String(params[1]) : null;
    const rows = state.nhatkyuashangngay
      .filter((u) => String(u.ma_benh_nhan) === String(params[0]) && (!staffId || state.phienkham.some((v) => v.ma_ho_so === u.ma_ho_so_man && String(v.ma_bac_si) === staffId)))
      .sort((a, b) => b.ngay_cham_diem.localeCompare(a.ngay_cham_diem) || Number(b.ma_nhat_ky_uas) - Number(a.ma_nhat_ky_uas))
      .map((u) => ({ patient_id: String(u.ma_benh_nhan), medical_record_id: u.ma_ho_so_man, score_date: u.ngay_cham_diem, diem_ngua_iss: u.diem_ngua_iss, diem_san_phu_hss: u.diem_san_phu_hss, diem_uas_ngay: u.diem_uas_ngay, updated_at: u.thoi_diem_cap_nhat }));
    return { rows };
  }
  if (/ngay_cham_diem >= \$2::date AND (?:u\.)?ngay_cham_diem <= \$3::date/i.test(sql)) {
    const [patId, start, end, staffId] = params;
    const rows = state.nhatkyuashangngay
      .filter((u) => String(u.ma_benh_nhan) === String(patId) && u.ngay_cham_diem >= start && u.ngay_cham_diem <= end && u.trang_thai_ngay === 'HOP_LE'
        && (!staffId || state.phienkham.some((v) => v.ma_ho_so === u.ma_ho_so_man && String(v.ma_bac_si) === String(staffId))))
      .sort((a, b) => a.ngay_cham_diem.localeCompare(b.ngay_cham_diem))
      .map((u) => ({ score_date: u.ngay_cham_diem, diem_uas_ngay: u.diem_uas_ngay }));
    return { rows };
  }
  if (/SELECT EXISTS \(SELECT 1 FROM public\.danhgiamucdohoatdongbenh WHERE ma_phien_kham_man = \$1\)/i.test(sql)) {
    return { rows: [{ exists: state.danhgiamucdohoatdongbenh.some((d) => String(d.ma_phien_kham_man) === String(params[0])) }] };
  }
  if (/^INSERT INTO public\.danhgiamucdohoatdongbenh/i.test(sql)) {
    const id = nextId('danhgiamucdohoatdongbenh');
    state.danhgiamucdohoatdongbenh.push({
      ma_danh_gia_hoat_dong: id, ma_phien_kham_man: String(params[0]), du_du_lieu_7_ngay: params[1], ma_nguoi_danh_gia: String(params[2]),
      hss7_san_phu_khong_dung_thuoc: params[3], hss7_san_phu_dung_thuoc_deu: params[4], hss7_san_phu_dung_thuoc_khong_deu: params[5],
      iss7_ngua_khong_dung_thuoc: params[6], iss7_ngua_dung_thuoc_deu: params[7], iss7_ngua_dung_thuoc_khong_deu: params[8],
      uas7_tong_khong_dung_thuoc: params[9], uas7_tong_dung_thuoc_deu: params[10], uas7_tong_dung_thuoc_khong_deu: params[11],
      ghi_chu: params[12], thoi_diem_danh_gia: new Date().toISOString(),
    });
    return { rows: [{ assessment_id: id, visit_id: String(params[0]) }] };
  }
  if (/^INSERT INTO public\.ketquaproms/i.test(sql)) {
    const id = nextId('ketquaproms');
    state.ketquaproms.push({ ma_ket_qua_proms: id, ma_phien_kham_man: String(params[0]), uct_diem: params[1], aect_diem: params[2], act_diem_legacy: params[3], dlqi_diem: params[4], cu_q2ol_diem: params[5], thoi_diem_cap_nhat: new Date().toISOString() });
    return { rows: [{ prom_id: id, visit_id: String(params[0]) }] };
  }
  if (/^INSERT INTO public\.nhatkyaashangngay/i.test(sql)) {
    const [recId, patId, date, hasSwelling, onset, m1, m2, m3, m4] = params;
    assertValidPgTimestamp(onset);
    if (state.nhatkyaashangngay.some((a) => String(a.ma_benh_nhan) === String(patId) && a.ngay_theo_doi === date)) {
      throw pgError('23505', 'uq_nhatky_aas_benhnhan_ngay');
    }
    const id = nextId('nhatkyaashangngay');
    const score = hasSwelling ? Number(m1) + Number(m2) + Number(m3) + Number(m4) : 0;
    state.nhatkyaashangngay.push({ ma_nhat_ky_aas: id, ma_ho_so_man: String(recId), ma_benh_nhan: String(patId), ngay_theo_doi: date, co_dot_sung_phu: hasSwelling, thoi_diem_xuat_hien: onset, muc_kho_chiu: m1, han_che_hoat_dong: m2, anh_huong_ngoai_hinh: m3, do_nang_tong_the: m4, diem_aas_ngay: score, thoi_diem_cap_nhat: new Date().toISOString() });
    return { rows: [{ id, ngay_theo_doi: date, co_dot_sung_phu: hasSwelling, diem_aas_ngay: score }] };
  }
  if (/^SELECT count\(\*\)::text AS total FROM public\.loainghiemphap$/i.test(sql)) return { rows: [{ total: String(state.loainghiemphap.length) }] };
  if (/FROM public\.loainghiemphap l\s+ORDER BY l\.ma_nghiem_phap ASC/i.test(sql)) {
    const [limit, offset] = params.map(Number);
    return { rows: state.loainghiemphap.slice(offset, offset + limit) };
  }
  if (/FROM public\.loainghiemphap\s+ORDER BY la_can_nguyen_khac ASC/i.test(sql)) {
    return { rows: [...state.loainghiemphap].sort((a, b) => Number(a.la_can_nguyen_khac) - Number(b.la_can_nguyen_khac) || Number(a.ma_nghiem_phap) - Number(b.ma_nghiem_phap)) };
  }
  if (/FROM public\.loainghiemphap l\s+WHERE l\.ma_nghiem_phap = ANY/i.test(sql)) {
    const set = new Set((params[0] || []).map(String));
    return { rows: state.loainghiemphap.filter((l) => set.has(String(l.ma_nghiem_phap))).map((l) => ({ id: String(l.ma_nghiem_phap), la_can_nguyen_khac: l.la_can_nguyen_khac })) };
  }
  if (/^INSERT INTO public\.phiennghiemphapkichthich/i.test(sql)) {
    if (state.phiennghiemphapkichthich.some((p) => String(p.ma_phien_kham) === String(params[0]))) {
      throw pgError('23505', 'uq_phien_nghiem_phap_phien_kham');
    }
    const id = nextId('phiennghiemphapkichthich');
    state.phiennghiemphapkichthich.push({ ma_phien_nghiem_phap: id, ma_phien_kham: String(params[0]), ngung_khang_histamine: params[1], thoi_gian_ngung_histamine: params[2], ngung_corticoid: params[3], thoi_gian_ngung_corticoid: params[4], thoi_diem_cap_nhat: new Date().toISOString() });
    return { rows: [{ provocation_id: id }] };
  }
  if (/^INSERT INTO public\.chitietketquanghiemphap/i.test(sql)) {
    const id = nextId('chitietketquanghiemphap');
    state.chitietketquanghiemphap.push({
      ma_chi_tiet_ket_qua_nghiem_phap: id, ma_phien_nghiem_phap: String(params[0]), loai_nghiem_phap: String(params[1]),
      ket_qua: params[2], nguong_gia_tri_so: params[3], nguong_gia_tri_chu: params[4], don_vi_do: params[5],
      diem_ngua_nrs: params[6], diem_bong_rat_nrs: params[7], diem_dau_nrs: params[8], can_nguyen_khac_ten: params[9], la_can_nguyen_khac: params[10],
    });
    return { rows: [{ id }] };
  }
  if (/^INSERT INTO public\.sanglocbaodongdo/i.test(sql)) {
    const parsed = parseInsert(sql, params);
    const o = parsed.obj;
    assertValidPgTimestamp(o.thoi_diem_nhan_nut_goi);
    const danger = Boolean(o.co_kho_tho_kho_khe_nghen_hong || o.co_chong_mat_tuc_nguc_sap_ngat || o.co_sung_moi_luoi_co_hong || o.co_dau_bung_non_lien_tuc);
    if (o.xac_nhan_muon_goi_cap_cuu === true && !danger) throw pgError('23514', 'ck_sanglocbaodongdo_xac_nhan');
    if (o.da_nhan_nut_goi_cap_cuu === true && o.xac_nhan_muon_goi_cap_cuu !== true) throw pgError('23514', 'ck_sanglocbaodongdo_goi_cap_cuu');
    if (o.ma_phien_ung_dung && state.sanglocbaodongdo.some((s) => s.ma_phien_ung_dung === o.ma_phien_ung_dung)) {
      if (/ON CONFLICT/i.test(sql)) return { rows: [] };
      throw pgError('23505', 'uq_sangloc_phien');
    }
    const id = nextId('sanglocbaodongdo');
    const row = {
      ma_luot_sang_loc: id, ma_benh_nhan: String(o.ma_benh_nhan), ma_phien_ung_dung: o.ma_phien_ung_dung ?? null,
      phien_ban_bo_cau_hoi: o.phien_ban_bo_cau_hoi || 'APP_GD1_V1',
      co_kho_tho_kho_khe_nghen_hong: Boolean(o.co_kho_tho_kho_khe_nghen_hong),
      co_chong_mat_tuc_nguc_sap_ngat: Boolean(o.co_chong_mat_tuc_nguc_sap_ngat),
      co_sung_moi_luoi_co_hong: Boolean(o.co_sung_moi_luoi_co_hong),
      co_dau_bung_non_lien_tuc: Boolean(o.co_dau_bung_non_lien_tuc),
      co_nguy_co_phan_ve: danger,
      ket_qua_dieu_huong: danger ? 'NGUY_CO_PHAN_VE' : 'CHUYEN_BUOC_1',
      xac_nhan_muon_goi_cap_cuu: o.xac_nhan_muon_goi_cap_cuu ?? null,
      da_nhan_nut_goi_cap_cuu: o.da_nhan_nut_goi_cap_cuu ?? null,
      so_dien_thoai_cap_cuu: o.so_dien_thoai_cap_cuu ?? null,
      thoi_diem_nhan_nut_goi: o.thoi_diem_nhan_nut_goi ?? null,
      thoi_diem_hoan_tat: new Date().toISOString(),
    };
    state.sanglocbaodongdo.push(row);
    return { rows: [{ id, ma_phien_ung_dung: row.ma_phien_ung_dung, phien_ban_bo_cau_hoi: row.phien_ban_bo_cau_hoi, co_nguy_co_phan_ve: row.co_nguy_co_phan_ve, ket_qua_dieu_huong: row.ket_qua_dieu_huong, thoi_diem_hoan_tat: row.thoi_diem_hoan_tat }] };
  }
  if (/FROM public\.sanglocbaodongdo\s+WHERE ma_benh_nhan = \$1 AND ma_phien_ung_dung = \$2/i.test(sql)) {
    const r = state.sanglocbaodongdo.find((s) => String(s.ma_benh_nhan) === String(params[0]) && s.ma_phien_ung_dung === params[1]);
    return {
      rows: r ? [{
        id: String(r.ma_luot_sang_loc),
        ma_phien_ung_dung: r.ma_phien_ung_dung,
        phien_ban_bo_cau_hoi: r.phien_ban_bo_cau_hoi,
        co_kho_tho_kho_khe_nghen_hong: r.co_kho_tho_kho_khe_nghen_hong,
        co_chong_mat_tuc_nguc_sap_ngat: r.co_chong_mat_tuc_nguc_sap_ngat,
        co_sung_moi_luoi_co_hong: r.co_sung_moi_luoi_co_hong,
        co_dau_bung_non_lien_tuc: r.co_dau_bung_non_lien_tuc,
        xac_nhan_muon_goi_cap_cuu: r.xac_nhan_muon_goi_cap_cuu,
        da_nhan_nut_goi_cap_cuu: r.da_nhan_nut_goi_cap_cuu,
        co_nguy_co_phan_ve: r.co_nguy_co_phan_ve,
        ket_qua_dieu_huong: r.ket_qua_dieu_huong,
        thoi_diem_hoan_tat: r.thoi_diem_hoan_tat,
      }] : [],
    };
  }
  if (/FROM public\.sanglocbaodongdo s\s+WHERE s\.ma_benh_nhan = \$1/i.test(sql)) {
    let rows = state.sanglocbaodongdo.filter((s) => String(s.ma_benh_nhan) === String(params[0]));
    if (/scope_h/i.test(sql)) {
      if (!patientInScope(state, params[0], params[1], params[2])) rows = [];
    }
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(rows.length) }] };
    rows.sort((a, b) => Date.parse(b.thoi_diem_hoan_tat) - Date.parse(a.thoi_diem_hoan_tat) || Number(b.ma_luot_sang_loc) - Number(a.ma_luot_sang_loc));
    if (/LIMIT 10$/i.test(sql)) return { rows: rows.slice(0, 10) };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return { rows: rows.slice(offset, offset + limit) };
  }

  // === LESION TRACKING (Legacy + Sheet) ===
  if (/^INSERT INTO public\.(dottonthuongda|vitritonthuong|anhchuptonthuong)\s*\(/i.test(sql)) {
    const parsed = parseInsert(sql, params);
    const tbl = parsed.table;
    assertValidPgTimestamp(parsed.obj.thoi_diem_xuat_hien);
    assertValidPgTimestamp(parsed.obj.thoi_diem_chup);
    const pkMap = { dottonthuongda: 'ma_dot_ton_thuong_da', vitritonthuong: 'ma_vi_tri_ton_thuong', anhchuptonthuong: 'ma_anh' };
    const id = nextId(tbl);
    const now = new Date().toISOString();
    const row = { [pkMap[tbl]]: id, ...parsed.obj, thoi_diem_tao: now, thoi_diem_cap_nhat: now };
    state[tbl].push(row);
    return { rows: [{ id }] };
  }
  if (/SELECT ma_dot_ton_thuong_da FROM public\.dottonthuongda WHERE ma_ho_so_man = \$1 AND ma_dot_ton_thuong_da = \$2/i.test(sql)) {
    const e = state.dottonthuongda.find((x) => String(x.ma_ho_so_man) === String(params[0]) && String(x.ma_dot_ton_thuong_da) === String(params[1]));
    return { rows: e ? [{ ma_dot_ton_thuong_da: e.ma_dot_ton_thuong_da }] : [] };
  }
  if (/SELECT ma_vi_tri_ton_thuong FROM public\.vitritonthuong WHERE ma_dot_ton_thuong_da = \$1 AND ma_vi_tri_ton_thuong = \$2/i.test(sql)) {
    const l = state.vitritonthuong.find((x) => String(x.ma_dot_ton_thuong_da) === String(params[0]) && String(x.ma_vi_tri_ton_thuong) === String(params[1]));
    return { rows: l ? [{ ma_vi_tri_ton_thuong: l.ma_vi_tri_ton_thuong }] : [] };
  }
  if (/SELECT ma_tep_dinh_kem FROM public\.tepdinhkem WHERE ma_ho_so = \$1\s+AND ma_tep_dinh_kem = \$2/i.test(sql)) {
    const t = state.tepdinhkem.find((x) => String(x.ma_ho_so) === String(params[0]) && String(x.ma_tep_dinh_kem) === String(params[1]) && x.loai_phuong_tien === 'image');
    return { rows: t ? [{ ma_tep_dinh_kem: t.ma_tep_dinh_kem }] : [] };
  }
  if (/UPDATE public\.anhchuptonthuong a SET /i.test(sql)) {
    const [epId, photoId, recId] = params.slice(0, 3).map(String);
    const a = state.anhchuptonthuong.find((x) => String(x.ma_dot_ton_thuong_da) === epId && String(x.ma_anh) === photoId);
    if (!a || !state.tepdinhkem.some((t) => String(t.ma_tep_dinh_kem) === String(a.ma_tep_dinh_kem) && String(t.ma_ho_so) === recId)) return { rows: [] };
    Object.assign(a, parseUpdate(sql, params).changes, { thoi_diem_cap_nhat: new Date().toISOString() });
    return { rows: [{ id: String(a.ma_anh) }] };
  }
  if (/SELECT e\.ma_dot_ton_thuong_da::text AS episode_id, e\.ma_benh_nhan::text AS patient_id, e\.ma_ho_so_man::text AS record_id/i.test(sql)) {
    const e = state.dottonthuongda.find((x) => String(x.ma_dot_ton_thuong_da) === String(params[0]));
    return { rows: e ? [{ episode_id: String(e.ma_dot_ton_thuong_da), patient_id: String(e.ma_benh_nhan), record_id: e.ma_ho_so_man }] : [] };
  }
  if (/SELECT l\.ma_vi_tri_ton_thuong::text AS location_id, l\.ma_dot_ton_thuong_da::text AS episode_id/i.test(sql)) {
    const l = state.vitritonthuong.find((x) => String(x.ma_vi_tri_ton_thuong) === String(params[0]));
    const e = l ? state.dottonthuongda.find((x) => x.ma_dot_ton_thuong_da === l.ma_dot_ton_thuong_da) : null;
    return { rows: e ? [{ location_id: String(l.ma_vi_tri_ton_thuong), episode_id: String(e.ma_dot_ton_thuong_da), patient_id: String(e.ma_benh_nhan), record_id: e.ma_ho_so_man }] : [] };
  }
  if (/SELECT a\.ma_anh::text AS photo_id, a\.ma_dot_ton_thuong_da::text AS episode_id, h\.ma_benh_nhan::text AS patient_id/i.test(sql)) {
    const a = state.anhchuptonthuong.find((x) => String(x.ma_anh) === String(params[0]));
    const t = a ? state.tepdinhkem.find((x) => String(x.ma_tep_dinh_kem) === String(a.ma_tep_dinh_kem)) : null;
    const h = t ? state.hosobenhan.find((x) => String(x.ma_ho_so) === String(t.ma_ho_so)) : null;
    return { rows: h ? [{ photo_id: String(a.ma_anh), episode_id: a.ma_dot_ton_thuong_da, patient_id: String(h.ma_benh_nhan), record_id: String(h.ma_ho_so) }] : [] };
  }
  if (/SELECT h\.ma_ho_so::text AS id FROM public\.hosobenhan h\s+WHERE h\.ma_benh_nhan = \$1 AND h\.loai_benh_an = 'MAN' AND h\.trang_thai IN \('draft', 'in_progress', 'completed'\)/i.test(sql)) {
    const hit = state.hosobenhan.find((h) => String(h.ma_benh_nhan) === String(params[0]) && h.loai_benh_an === 'MAN' && h.trang_thai !== 'cancelled');
    return { rows: hit ? [{ id: String(hit.ma_ho_so) }] : [] };
  }
  if (/SELECT e\.ma_dot_ton_thuong_da::text AS episode_id, e\.ma_ho_so_man::text AS medical_record_id/i.test(sql)) {
    let rows = [...state.dottonthuongda];
    if (/WHERE e\.ma_dot_ton_thuong_da = \$1/i.test(sql)) rows = rows.filter((e) => String(e.ma_dot_ton_thuong_da) === String(params[0]));
    else if (/WHERE e\.ma_ho_so_man = \$1/i.test(sql)) rows = rows.filter((e) => String(e.ma_ho_so_man) === String(params[0]));
    else if (/WHERE e\.ma_benh_nhan = \$1/i.test(sql)) {
      rows = rows.filter((e) => String(e.ma_benh_nhan) === String(params[0]) && (params.length < 2 || String(e.ma_ho_so_man) === String(params[1])));
    }
    rows.sort((a, b) => Number(b.ma_dot_ton_thuong_da) - Number(a.ma_dot_ton_thuong_da));
    return { rows: rows.map((e) => ({ episode_id: String(e.ma_dot_ton_thuong_da), medical_record_id: e.ma_ho_so_man, patient_id: String(e.ma_benh_nhan), name: e.ten_dot_ton_thuong_da, occurred_at: e.thoi_diem_xuat_hien ?? null, medication_name: e.ten_thuoc_dung_gan_thoi_diem_xuat_hien ?? null, medication_taken_ago: e.thoi_gian_dung_thuoc_truoc_khi_xuat_hien ?? null, medication_unit: e.don_vi_thoi_gian ?? null, description: e.chi_tiet_dot_ton_thuong ?? null, created_at: e.thoi_diem_tao, updated_at: e.thoi_diem_cap_nhat })) };
  }
  if (/SELECT l\.ma_vi_tri_ton_thuong::text AS lesion_location_id/i.test(sql)) {
    const byId = /WHERE l\.ma_vi_tri_ton_thuong = \$1/i.test(sql);
    const rows = state.vitritonthuong.filter((l) => (byId ? String(l.ma_vi_tri_ton_thuong) === String(params[0]) : String(l.ma_dot_ton_thuong_da) === String(params[0])))
      .sort((a, b) => Number(a.ma_vi_tri_ton_thuong) - Number(b.ma_vi_tri_ton_thuong));
    return { rows: rows.map((l) => ({ lesion_location_id: String(l.ma_vi_tri_ton_thuong), episode_id: String(l.ma_dot_ton_thuong_da), body_part: l.vi_tri_co_the, occurred_at: l.thoi_diem_xuat_hien ?? null, medication_name: l.ten_thuoc_lien_quan ?? null, medication_taken_ago: l.thoi_gian_dung_thuoc_truoc_khi_xuat_hien ?? null, medication_unit: l.don_vi_thoi_gian ?? null, created_at: l.thoi_diem_tao, updated_at: l.thoi_diem_cap_nhat })) };
  }
  if (/SELECT a\.ma_anh::text AS photo_id, a\.ma_dot_ton_thuong_da::text AS episode_id, a\.ma_vi_tri_ton_thuong::text AS location_id/i.test(sql)) {
    const byId = /WHERE a\.ma_anh = \$1/i.test(sql);
    const rows = state.anhchuptonthuong.filter((a) => (byId ? String(a.ma_anh) === String(params[0]) : String(a.ma_vi_tri_ton_thuong) === String(params[0])))
      .map((a) => {
        const t = state.tepdinhkem.find((x) => String(x.ma_tep_dinh_kem) === String(a.ma_tep_dinh_kem));
        return { photo_id: String(a.ma_anh), episode_id: a.ma_dot_ton_thuong_da, location_id: a.ma_vi_tri_ton_thuong ?? null, attachment_id: String(a.ma_tep_dinh_kem), taken_at: a.thoi_diem_chup, milestone: a.moc_tien_trien, itch_score: a.diem_ngua_nrs ?? null, pain_score: a.diem_dau_nrs ?? null, burn_score: a.diem_bong_rat_nrs ?? null, hives_count: a.so_luong_not_san ?? null, local_auas: a.chi_so_auas_cuc_bo ?? null, created_at: a.thoi_diem_tao, updated_at: a.thoi_diem_cap_nhat, record_id: t ? String(t.ma_ho_so) : null };
      });
    return { rows };
  }
  if (/^UPDATE public\.(dottonthuongda|vitritonthuong|anhchuptonthuong) SET /i.test(sql)) {
    const parsed = parseUpdate(sql, params);
    assertValidPgTimestamp(parsed.changes.thoi_diem_xuat_hien);
    assertValidPgTimestamp(parsed.changes.thoi_diem_chup);
    const pkMap = { dottonthuongda: 'ma_dot_ton_thuong_da', vitritonthuong: 'ma_vi_tri_ton_thuong', anhchuptonthuong: 'ma_anh' };
    const id = String(params[params.length - 1]);
    const row = state[parsed.table].find((r) => String(r[pkMap[parsed.table]]) === id);
    if (!row) return { rows: [], rowCount: 0 };
    Object.assign(row, parsed.changes, { thoi_diem_cap_nhat: new Date().toISOString() });
    return { rows: [], rowCount: 1 };
  }
  if (/^DELETE FROM public\.(dottonthuongda|vitritonthuong|anhchuptonthuong) WHERE /i.test(sql)) {
    const tbl = /public\.(dottonthuongda|vitritonthuong|anhchuptonthuong)/i.exec(sql)[1];
    const pkMap = { dottonthuongda: 'ma_dot_ton_thuong_da', vitritonthuong: 'ma_vi_tri_ton_thuong', anhchuptonthuong: 'ma_anh' };
    const id = String(params[0]);
    const idx = state[tbl].findIndex((r) => String(r[pkMap[tbl]]) === id);
    if (idx === -1) return { rows: [], rowCount: 0 };
    if (tbl === 'dottonthuongda' && (state.vitritonthuong.some((l) => String(l.ma_dot_ton_thuong_da) === id) || state.anhchuptonthuong.some((a) => String(a.ma_dot_ton_thuong_da) === id))) {
      throw pgError('23503', 'episode referenced by locations or photos');
    }
    if (tbl === 'vitritonthuong' && state.anhchuptonthuong.some((a) => String(a.ma_vi_tri_ton_thuong) === id)) {
      throw pgError('23503', 'location referenced by photos');
    }
    state[tbl].splice(idx, 1);
    return { rows: [], rowCount: 1 };
  }

  // === MEDIA / ATTACHMENTS ===
  if (/^INSERT INTO public\.tepdinhkem/i.test(sql)) {
    const parsed = parseInsert(sql, params);
    const id = nextId('tepdinhkem');
    state.tepdinhkem.push({
      ma_tep_dinh_kem: id, ma_ho_so: String(parsed.obj.ma_ho_so), ma_tai_khoan: String(parsed.obj.ma_tai_khoan),
      ten_tep_goc: parsed.obj.ten_tep_goc, duong_dan_luu_tru: parsed.obj.duong_dan_luu_tru,
      dinh_dang_tep: parsed.obj.dinh_dang_tep, loai_phuong_tien: 'image',
      dung_luong_byte: String(parsed.obj.dung_luong_byte),
      phan_loai_muc_dich: parsed.obj.phan_loai_muc_dich ?? null,
      mo_ta_tep: parsed.obj.mo_ta_tep ?? null,
      diem_do_mo: parsed.obj.diem_do_mo ?? null,
      thoi_diem_tao: new Date().toISOString(),
    });
    return { rows: [{ id }] };
  }
  if (/SELECT ma_tep_dinh_kem::text AS id FROM public\.tepdinhkem\s+WHERE ma_ho_so = \$1 AND ma_tai_khoan = \$2/i.test(sql)) {
    return { rows: state.tepdinhkem.filter((t) => String(t.ma_ho_so) === String(params[0]) && String(t.ma_tai_khoan) === String(params[1]) && t.duong_dan_luu_tru === params[2]).map((t) => ({ id: String(t.ma_tep_dinh_kem) })) };
  }
  if (/FROM public\.tepdinhkem t JOIN public\.hosobenhan h ON h\.ma_ho_so = t\.ma_ho_so LEFT JOIN public\.taikhoan tk/i.test(sql)) {
    const [recId, patParam, staffParam] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recId));
    const list = (h && recordInScope(state, h, patParam, staffParam))
      ? state.tepdinhkem.filter((t) => String(t.ma_ho_so) === String(recId)).sort((a, b) => Number(b.ma_tep_dinh_kem) - Number(a.ma_tep_dinh_kem))
      : [];
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return {
      rows: list.slice(offset, offset + limit).map((t) => {
        const tk = state.taikhoan.find((a) => a.ma_tai_khoan === t.ma_tai_khoan);
        const vt = tk ? state.vaitro.find((r) => r.ma_vai_tro === tk.ma_vai_tro) : null;
        return { id: String(t.ma_tep_dinh_kem), ten_tep_goc: t.ten_tep_goc, dinh_dang_tep: t.dinh_dang_tep, loai_phuong_tien: t.loai_phuong_tien, dung_luong_byte: t.dung_luong_byte, phan_loai_muc_dich: t.phan_loai_muc_dich, mo_ta_tep: t.mo_ta_tep, diem_do_mo: t.diem_do_mo, thoi_diem_tao: t.thoi_diem_tao, uploaded_by_role: vt?.ten_vai_tro ?? null };
      }),
    };
  }
  if (/SELECT t\.duong_dan_luu_tru AS locator FROM public\.tepdinhkem t/i.test(sql)) {
    const [recId, attId, patParam, staffParam] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recId));
    if (!h || !recordInScope(state, h, patParam, staffParam)) return { rows: [] };
    const t = state.tepdinhkem.find((x) => String(x.ma_ho_so) === String(recId) && String(x.ma_tep_dinh_kem) === String(attId));
    return { rows: t ? [{ locator: t.duong_dan_luu_tru }] : [] };
  }
  if (/WHERE t\.ma_tai_khoan = \$1 AND \(h\.ma_benh_nhan/i.test(sql)) {
    const [accId, patParam, staffParam] = params;
    const rows = state.tepdinhkem
      .filter((t) => String(t.ma_tai_khoan) === String(accId) && recordInScope(state, state.hosobenhan.find((h) => h.ma_ho_so === t.ma_ho_so), patParam, staffParam))
      .sort((a, b) => Number(b.ma_tep_dinh_kem) - Number(a.ma_tep_dinh_kem))
      .map((t) => ({ id: String(t.ma_tep_dinh_kem), medical_record_id: String(t.ma_ho_so), file_type: t.dinh_dang_tep, category: t.phan_loai_muc_dich, description: t.mo_ta_tep, created_at: t.thoi_diem_tao }));
    return { rows };
  }
  if (/SELECT t\.ma_tep_dinh_kem::text AS id, t\.ma_tai_khoan::text AS uploader_id, t\.duong_dan_luu_tru AS locator, h\.trang_thai AS record_status/i.test(sql)) {
    const t = state.tepdinhkem.find((x) => String(x.ma_tep_dinh_kem) === String(params[0]));
    const h = t ? state.hosobenhan.find((x) => x.ma_ho_so === t.ma_ho_so) : null;
    return { rows: h ? [{ id: String(t.ma_tep_dinh_kem), uploader_id: String(t.ma_tai_khoan), locator: t.duong_dan_luu_tru, record_status: h.trang_thai }] : [] };
  }
  if (/^DELETE FROM public\.tepdinhkem WHERE ma_tep_dinh_kem = \$1$/i.test(sql)) {
    const id = String(params[0]);
    if (state.anhchuptonthuong.some((a) => String(a.ma_tep_dinh_kem) === id)) {
      throw pgError('23503', 'attachment referenced by anhchuptonthuong');
    }
    const before = state.tepdinhkem.length;
    state.tepdinhkem = state.tepdinhkem.filter((t) => String(t.ma_tep_dinh_kem) !== id);
    return { rows: [], rowCount: before - state.tepdinhkem.length };
  }
  if (/SELECT t\.ma_tep_dinh_kem::text AS id, t\.ma_tai_khoan::text AS user_id, t\.ma_ho_so::text AS medical_record_id/i.test(sql)) {
    const t = state.tepdinhkem.find((x) => String(x.ma_tep_dinh_kem) === String(params[0]));
    return { rows: t ? [{ id: String(t.ma_tep_dinh_kem), user_id: String(t.ma_tai_khoan), medical_record_id: String(t.ma_ho_so), file_name: t.ten_tep_goc, file_type: t.dinh_dang_tep, category: t.phan_loai_muc_dich, description: t.mo_ta_tep, created_at: t.thoi_diem_tao }] : [] };
  }
  if (/SELECT t\.ma_tep_dinh_kem::text AS id, t\.ma_ho_so::text AS record_id,\s*h\.ma_benh_nhan::text AS patient_id, t\.duong_dan_luu_tru AS locator/i.test(sql)) {
    const t = state.tepdinhkem.find((x) => String(x.ma_tep_dinh_kem) === String(params[0]));
    const h = t ? state.hosobenhan.find((x) => x.ma_ho_so === t.ma_ho_so) : null;
    return { rows: h ? [{ id: String(t.ma_tep_dinh_kem), record_id: String(t.ma_ho_so), patient_id: String(h.ma_benh_nhan), locator: t.duong_dan_luu_tru }] : [] };
  }

  // === WORKSPACE SNAPSHOT SPECIFIC QUERIES ===
  if (/^SELECT ho_ten FROM public\.nguoi WHERE ma_nguoi = \$1 LIMIT 1$/i.test(sql)) {
    const n = state.nguoi.find((x) => String(x.ma_nguoi) === String(params[0]));
    return { rows: n ? [{ ho_ten: n.ho_ten }] : [] };
  }
  if (/\/\* snapshot_visits \*\//i.test(sql)) {
    const rows = state.phienkham
      .filter((v) => String(v.ma_ho_so) === String(params[0]))
      .sort((a, b) => a.lan_kham_thu - b.lan_kham_thu || Number(a.ma_phien_kham) - Number(b.ma_phien_kham))
      .map((v) => ({
        ...v,
        doctor_name: state.nguoi.find((n) => n.ma_nguoi === v.ma_bac_si)?.ho_ten ?? null,
        room_name: v.ma_phong_kham ? (state.phongkham.find((r) => r.ma_phong_kham === v.ma_phong_kham)?.ten_phong_kham ?? null) : null,
      }));
    return { rows };
  }
  if (/^SELECT \* FROM public\.(phienkhamcap|phienkhamman|dauhieusinhton|chitiettonthuongcaptinh|chitiettonthuongsanphu)\s+WHERE ma_phien_kham = ANY/i.test(sql)) {
    const tbl = /public\.([a-z_]+)/i.exec(sql)[1];
    const set = new Set((params[0] || []).map(String));
    const rows = state[tbl].filter((r) => set.has(String(r.ma_phien_kham)));
    if (tbl === 'dauhieusinhton') rows.sort((a, b) => Number(b.ma_dau_hieu_sinh_ton) - Number(a.ma_dau_hieu_sinh_ton));
    return { rows };
  }
  if (/^SELECT \* FROM public\.(tiensubanthan|hoancanhkhoiphatdiung|benhsucacdotbenhtruoc|tinhtrangnhiemtrung) WHERE ma_ho_so = \$1/i.test(sql)) {
    const tbl = /public\.([a-z_]+)/i.exec(sql)[1];
    const rows = state[tbl].filter((r) => String(r.ma_ho_so) === String(params[0]));
    return { rows: rows.length ? [rows[rows.length - 1]] : [] };
  }
  if (/SELECT d\.\*, d\.ngay_ke_don::text AS ngay_ke_don, v\.ma_bac_si::text AS ma_bac_si\s+FROM public\.donthuoc d\s+LEFT JOIN public\.phienkham v/i.test(sql)) {
    const rows = state.donthuoc.filter((d) => String(d.ma_ho_so) === String(params[0]))
      .sort((a, b) => b.ngay_ke_don.localeCompare(a.ngay_ke_don) || Number(b.ma_don_thuoc) - Number(a.ma_don_thuoc))
      .map((d) => ({ ...d, ma_bac_si: state.phienkham.find((v) => v.ma_phien_kham === d.ma_phien_kham)?.ma_bac_si ?? null }));
    return { rows };
  }
  if (/SELECT item\.\*, COALESCE\(drug\.ten_thuoc, item\.ten_thuoc_bo_sung\) AS ten_thuoc\s+FROM public\.chitietdonthuoc item/i.test(sql)) {
    const set = new Set((params[params.length - 1] || []).map(String));
    return {
      rows: state.chitietdonthuoc.filter((i) => set.has(String(i.ma_don_thuoc))).map((i) => ({
        ...i, ten_thuoc: (i.ma_thuoc && state.thuoc.find((t) => t.ma_thuoc === i.ma_thuoc)?.ten_thuoc) || i.ten_thuoc_bo_sung,
      })),
    };
  }
  if (/SELECT instruction\.\*, instruction\.ngung_tu_ngay::text AS ngung_tu_ngay\s+FROM public\.chidanngungthuoc instruction/i.test(sql)) {
    const set = new Set((params[params.length - 1] || []).map(String));
    return { rows: state.chidanngungthuoc.filter((c) => set.has(String(c.ma_don_thuoc))) };
  }
  if (/SELECT k\.\*\s+FROM public\.ketquacanlamsang k\s+JOIN public\.phienkham v ON v\.ma_phien_kham = k\.ma_phien_kham\s+WHERE v\.ma_ho_so = \$1/i.test(sql)) {
    const rows = state.ketquacanlamsang.filter((k) => state.phienkham.some((v) => v.ma_phien_kham === k.ma_phien_kham && String(v.ma_ho_so) === String(params[0])))
      .sort((a, b) => Number(b.ma_ket_qua_can_lam_sang) - Number(a.ma_ket_qua_can_lam_sang));
    return { rows };
  }
  if (/^SELECT \* FROM public\.(ketquacanlamsangcap|ketquacanlamsangman)\s+WHERE ma_ket_qua_can_lam_sang = ANY/i.test(sql)) {
    const tbl = /public\.([a-z_]+)/i.exec(sql)[1];
    const set = new Set((params[0] || []).map(String));
    return { rows: state[tbl].filter((r) => set.has(String(r.ma_ket_qua_can_lam_sang))) };
  }
  if (/SELECT kp\.ma_ket_qua_proms[\s\S]+WHERE v\.ma_ho_so = \$1/i.test(sql)) {
    const rows = state.ketquaproms.map((kp) => ({ kp, v: state.phienkham.find((x) => x.ma_phien_kham === kp.ma_phien_kham_man) }))
      .filter(({ v }) => v && String(v.ma_ho_so) === String(params[0]))
      .map(({ kp, v }) => ({ ...kp, ngay_kham: v.ngay_kham, lan_kham_thu: v.lan_kham_thu }));
    return { rows };
  }
  if (/SELECT pnp\.ma_phien_nghiem_phap[\s\S]+WHERE v\.ma_ho_so = \$1/i.test(sql)) {
    const rows = state.phiennghiemphapkichthich.map((pnp) => ({ pnp, v: state.phienkham.find((x) => x.ma_phien_kham === pnp.ma_phien_kham) }))
      .filter(({ v }) => v && String(v.ma_ho_so) === String(params[0]))
      .map(({ pnp, v }) => ({ ...pnp, ngay_kham: v.ngay_kham, lan_kham_thu: v.lan_kham_thu }));
    return { rows };
  }
  if (/FROM public\.chitietketquanghiemphap ct\s+JOIN public\.loainghiemphap l/i.test(sql)) {
    const set = new Set((params[params.length - 1] || []).map(String));
    return {
      rows: state.chitietketquanghiemphap.filter((ct) => set.has(String(ct.ma_phien_nghiem_phap)))
        .map((ct) => ({ ...ct, ten_nghiem_phap: state.loainghiemphap.find((l) => String(l.ma_nghiem_phap) === String(ct.loai_nghiem_phap))?.ten_nghiem_phap ?? '' })),
    };
  }
  if (/FROM public\.nhatkyaashangngay a\s+WHERE a\.ma_ho_so_man = \$1/i.test(sql)) {
    return { rows: state.nhatkyaashangngay.filter((a) => String(a.ma_ho_so_man) === String(params[0])).slice(0, 14) };
  }
  if (/^SELECT \* FROM public\.dottonthuongda\s+WHERE ma_ho_so_man = \$1/i.test(sql)) {
    return { rows: state.dottonthuongda.filter((e) => String(e.ma_ho_so_man) === String(params[0])).slice(0, 20) };
  }
  if (/FROM public\.vitritonthuong\s+WHERE ma_dot_ton_thuong_da = ANY/i.test(sql)) {
    const set = new Set((params[0] || []).map(String));
    return { rows: state.vitritonthuong.filter((l) => set.has(String(l.ma_dot_ton_thuong_da))) };
  }
  if (/FROM public\.anhchuptonthuong\s+WHERE ma_dot_ton_thuong_da = ANY/i.test(sql)) {
    const set = new Set((params[0] || []).map(String));
    return { rows: state.anhchuptonthuong.filter((p) => set.has(String(p.ma_dot_ton_thuong_da))) };
  }
  if (/FROM public\.danhgiamucdohoatdongbenh d\s+JOIN public\.phienkham v ON v\.ma_phien_kham = d\.ma_phien_kham_man\s+WHERE v\.ma_ho_so = \$1/i.test(sql)) {
    const rows = state.danhgiamucdohoatdongbenh.map((d) => ({ d, v: state.phienkham.find((x) => x.ma_phien_kham === d.ma_phien_kham_man) }))
      .filter(({ v }) => v && String(v.ma_ho_so) === String(params[0]))
      .map(({ d, v }) => ({ ...d, ngay_kham: v.ngay_kham, lan_kham_thu: v.lan_kham_thu }));
    return { rows };
  }
  if (/SELECT c\.ma_chu_ky::text AS cycle_id\s+FROM public\.chukytheodoiuas7 c\s+JOIN public\.hosobenhan h/i.test(sql)) {
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]));
    if (!h) return { rows: [] };
    const hit = state.chukytheodoiuas7.filter((c) => c.ma_benh_nhan === h.ma_benh_nhan && state.nhatkyuashangngay.some((n) => n.ma_chu_ky === c.ma_chu_ky && n.ma_ho_so_man === h.ma_ho_so))
      .sort((a, b) => b.ngay_bat_dau.localeCompare(a.ngay_bat_dau))[0];
    return { rows: hit ? [{ cycle_id: String(hit.ma_chu_ky) }] : [] };
  }
  if (/SELECT m\.ma_mau::text AS ma_mau, m\.ma_code, m\.ten_mau/i.test(sql)) {
    const m = state.maubieu.find((x) => String(x.ma_mau) === String(params[0]));
    return { rows: m ? [m] : [] };
  }
  if (/SELECT p\.ma_phan::text AS ma_phan, p\.tieu_de/i.test(sql)) {
    return { rows: state.phanmau.filter((p) => String(p.ma_mau) === String(params[0])).sort((a, b) => a.thu_tu - b.thu_tu) };
  }
  if (/SELECT q\.ma_cau_hoi::text AS ma_cau_hoi, q\.ma_phan::text AS ma_phan/i.test(sql)) {
    return { rows: state.cauhoi.filter((q) => String(q.ma_mau) === String(params[0])).sort((a, b) => a.thu_tu - b.thu_tu) };
  }
  if (/SELECT o\.ma_lua_chon::text AS ma_lua_chon, o\.ma_cau_hoi::text AS ma_cau_hoi/i.test(sql)) {
    const set = new Set((params[0] || []).map(String));
    return { rows: state.luachon.filter((o) => set.has(String(o.ma_cau_hoi))).sort((a, b) => a.thu_tu - b.thu_tu) };
  }
  if (/\/\* snapshot_attachments \*\//i.test(sql)) {
    return {
      rows: state.tepdinhkem.filter((t) => String(t.ma_ho_so) === String(params[0]))
        .sort((a, b) => Number(b.ma_tep_dinh_kem) - Number(a.ma_tep_dinh_kem)).slice(0, 50)
        .map((t) => {
          const tk = state.taikhoan.find((a) => a.ma_tai_khoan === t.ma_tai_khoan);
          return {
            id: String(t.ma_tep_dinh_kem), ten_tep_goc: t.ten_tep_goc, dinh_dang_tep: t.dinh_dang_tep,
            loai_phuong_tien: t.loai_phuong_tien, dung_luong_byte: t.dung_luong_byte, phan_loai_muc_dich: t.phan_loai_muc_dich,
            mo_ta_tep: t.mo_ta_tep, diem_do_mo: t.diem_do_mo, thoi_diem_tao: t.thoi_diem_tao,
            uploader_person_id: tk?.ma_nguoi ?? null, is_uploader_staff: Boolean(tk && state.nhanvien.some((s) => s.ma_nhan_vien === tk.ma_nguoi)),
          };
        }),
    };
  }

  // === CLINICAL REPOSITORY READS (Patients, Facilities, Records, Visits, Sections, UAS, Scales, Prescriptions, Labs, Drugs, Wheals, Lesions) ===
  if (/FROM public\.benhnhan p\s+JOIN public\.nguoi n ON n\.ma_nguoi = p\.ma_benh_nhan\s+WHERE p\.ma_benh_nhan = \$1/i.test(sql)) {
    const patId = String(params[0]);
    const p = state.benhnhan.find((x) => String(x.ma_benh_nhan) === patId);
    if (!p) return { rows: [] };
    if (params.length >= 3 && !patientInScope(state, patId, params[1], params[2])) return { rows: [] };
    const n = state.nguoi.find((x) => x.ma_nguoi === patId);
    return { rows: [{ ...p, ho_ten: n.ho_ten, ngay_sinh: n.ngay_sinh, gioi_tinh: n.gioi_tinh, so_dien_thoai: n.so_dien_thoai, dia_chi_tinh_tp: n.dia_chi_tinh_tp, dia_chi_xa_phuong: n.dia_chi_xa_phuong, dia_chi_so_nha_thon_pho: n.dia_chi_so_nha_thon_pho }] };
  }
  if (/FROM public\.benhnhan p\s+JOIN public\.nguoi n ON n\.ma_nguoi = p\.ma_benh_nhan\s+WHERE \(p\.ma_benh_nhan/i.test(sql)) {
    const [patParam, staffParam] = params;
    let list = state.benhnhan.filter((p) => patientInScope(state, p.ma_benh_nhan, patParam, staffParam));
    if (/n\.ho_ten ILIKE \$3/i.test(sql)) {
      list = list.filter((p) => { const n = state.nguoi.find((x) => x.ma_nguoi === p.ma_benh_nhan); return ilikeMatch(n?.ho_ten, params[2]) || ilikeMatch(n?.so_dien_thoai, params[2]); });
    }
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return {
      rows: list.sort((a, b) => Number(a.ma_benh_nhan) - Number(b.ma_benh_nhan)).slice(offset, offset + limit).map((p) => {
        const n = state.nguoi.find((x) => x.ma_nguoi === p.ma_benh_nhan);
        return { ...p, ho_ten: n.ho_ten, ngay_sinh: n.ngay_sinh, gioi_tinh: n.gioi_tinh, so_dien_thoai: n.so_dien_thoai, dia_chi_tinh_tp: n.dia_chi_tinh_tp, dia_chi_xa_phuong: n.dia_chi_xa_phuong, dia_chi_so_nha_thon_pho: n.dia_chi_so_nha_thon_pho };
      }),
    };
  }
  if (/FROM public\.(chinhanh|khoaphong|phongkham) f/i.test(sql)) {
    const tbl = /public\.(chinhanh|khoaphong|phongkham)/i.exec(sql)[1];
    const staff = state.nhanvien.find((s) => String(s.ma_nhan_vien) === String(params[0]));
    let list = state[tbl].filter((r) => staff && String(r.ma_chi_nhanh) === String(staff.ma_chi_nhanh));
    if (tbl === 'phongkham' && /AND f\.ma_khoa_phong = \$2/i.test(sql)) {
      list = list.filter((r) => String(r.ma_khoa_phong) === String(params[1]));
    }
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return {
      rows: list.slice(offset, offset + limit).map((r) => {
        if (tbl !== 'phongkham') return { ...r };
        const kp = r.ma_khoa_phong ? state.khoaphong.find((d) => d.ma_khoa_phong === r.ma_khoa_phong) : null;
        return { ...r, department_id: r.ma_khoa_phong, ten_khoa_phong: kp?.ten_khoa_phong ?? null, department_name: kp?.ten_khoa_phong ?? null };
      }),
    };
  }
  if (/FROM public\.hosobenhan h WHERE h\.ma_ho_so = \$1 AND \(h\.ma_benh_nhan/i.test(sql)) {
    const [recId, patParam, staffParam] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recId));
    if (!h || !recordInScope(state, h, patParam, staffParam)) return { rows: [] };
    const vs = state.phienkham.filter((v) => v.ma_ho_so === h.ma_ho_so);
    return {
      rows: [{
        ...h,
        has_visit: vs.length > 0,
        assigned_to_current_doctor: staffParam != null && vs.some((v) => String(v.ma_bac_si) === String(staffParam)),
        ngay_kham_lan_dau: vs.find((v) => v.lan_kham_thu === 1)?.ngay_kham ?? null,
      }],
    };
  }
  if (/FROM public\.(benhanmaydaycap|benhanmaydayman) detail JOIN public\.hosobenhan h/i.test(sql)) {
    const tbl = /public\.(benhanmaydaycap|benhanmaydayman)/i.exec(sql)[1];
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(params[0]));
    if (!h || !recordInScope(state, h, params[1], params[2])) return { rows: [] };
    const d = state[tbl].find((x) => String(x.ma_ho_so) === String(params[0]));
    return { rows: d ? [d] : [] };
  }
  if (/FROM public\.hosobenhan h WHERE (?:h\.ma_benh_nhan = \$1 AND )?h\.trang_thai <> 'cancelled'/i.test(sql)) {
    const byPatient = /h\.ma_benh_nhan = \$1/i.test(sql);
    const patFilter = byPatient ? String(params[0]) : null;
    const patParam = byPatient ? params[1] : params[0];
    const staffParam = byPatient ? params[2] : params[1];
    const list = state.hosobenhan.filter((h) => h.trang_thai !== 'cancelled' && (!patFilter || String(h.ma_benh_nhan) === patFilter) && recordInScope(state, h, patParam, staffParam))
      .sort((a, b) => Number(b.ma_ho_so) - Number(a.ma_ho_so));
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return {
      rows: list.slice(offset, offset + limit).map((h) => {
        const vs = state.phienkham.filter((v) => v.ma_ho_so === h.ma_ho_so);
        return { ...h, has_visit: vs.length > 0, ngay_kham_lan_dau: vs.find((v) => v.lan_kham_thu === 1)?.ngay_kham ?? null };
      }),
    };
  }
  if (/FROM public\.phienkham v JOIN public\.hosobenhan h ON h\.ma_ho_so = v\.ma_ho_so WHERE h\.ma_ho_so = \$1 AND v\.ma_phien_kham = \$2/i.test(sql)) {
    const [recId, visitId, patParam, staffParam] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recId));
    if (!h || !recordInScope(state, h, patParam, staffParam)) return { rows: [] };
    const v = state.phienkham.find((x) => String(x.ma_ho_so) === String(recId) && String(x.ma_phien_kham) === String(visitId));
    return { rows: v ? [v] : [] };
  }
  if (/FROM public\.(phienkhamcap|phienkhamman) detail/i.test(sql)) {
    const tbl = /public\.(phienkhamcap|phienkhamman)/i.exec(sql)[1];
    const d = state[tbl].find((x) => String(x.ma_phien_kham) === String(params[1]));
    return { rows: d ? [d] : [] };
  }
  if (/FROM public\.phienkham v JOIN public\.hosobenhan h ON h\.ma_ho_so = v\.ma_ho_so WHERE h\.ma_ho_so = \$1 AND \(h\.ma_benh_nhan/i.test(sql)) {
    const [recId, patParam, staffParam] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recId));
    const list = (h && recordInScope(state, h, patParam, staffParam))
      ? state.phienkham.filter((v) => String(v.ma_ho_so) === String(recId)).sort((a, b) => b.lan_kham_thu - a.lan_kham_thu || Number(b.ma_phien_kham) - Number(a.ma_phien_kham))
      : [];
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return { rows: list.slice(offset, offset + limit) };
  }
  if (/FROM public\.(tiensubanthan|benhsucacdotbenhtruoc|hoancanhkhoiphatdiung|tinhtrangnhiemtrung|dauhieusinhton|chitiettonthuongcaptinh|chitiettonthuongsanphu) detail/i.test(sql)) {
    const tbl = /public\.([a-z_]+) detail/i.exec(sql)[1];
    const [recId, patParam, staffParam] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recId));
    const ok = h && recordInScope(state, h, patParam, staffParam);
    const visitIds = new Set(state.phienkham.filter((v) => String(v.ma_ho_so) === String(recId)).map((v) => v.ma_phien_kham));
    const byRecord = ['tiensubanthan', 'benhsucacdotbenhtruoc', 'hoancanhkhoiphatdiung', 'tinhtrangnhiemtrung'].includes(tbl);
    const list = ok ? state[tbl].filter((r) => (byRecord ? String(r.ma_ho_so) === String(recId) : visitIds.has(String(r.ma_phien_kham)))) : [];
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return { rows: list.slice(offset, offset + limit) };
  }
  if (/FROM public\.nhatkyuashangngay u LEFT JOIN public\.hosobenhan h/i.test(sql)) {
    const [patId, patParam, staffParam] = params;
    const list = state.nhatkyuashangngay.filter((u) => {
      if (String(u.ma_benh_nhan) !== String(patId)) return false;
      if (patParam != null && String(u.ma_benh_nhan) === String(patParam)) return true;
      const h = state.hosobenhan.find((x) => x.ma_ho_so === u.ma_ho_so_man && x.ma_benh_nhan === u.ma_benh_nhan);
      return Boolean(h && recordInScope(state, h, patParam, staffParam));
    }).sort((a, b) => b.ngay_cham_diem.localeCompare(a.ngay_cham_diem) || Number(b.ma_nhat_ky_uas) - Number(a.ma_nhat_ky_uas));
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return { rows: list.slice(offset, offset + limit) };
  }
  if (/FROM public\.v_chukytheodoiuas7 c WHERE c\.ma_benh_nhan = \$1/i.test(sql)) {
    const [patId, patParam, staffParam] = params;
    const list = state.chukytheodoiuas7.filter((c) => {
      if (String(c.ma_benh_nhan) !== String(patId)) return false;
      if (patParam != null && String(c.ma_benh_nhan) === String(patParam)) return true;
      return state.nhatkyuashangngay.some((n) => n.ma_chu_ky === c.ma_chu_ky && n.ma_benh_nhan === c.ma_benh_nhan
        && state.phienkham.some((v) => v.ma_ho_so === n.ma_ho_so_man && String(v.ma_bac_si) === String(staffParam)));
    }).sort((a, b) => b.ngay_bat_dau.localeCompare(a.ngay_bat_dau));
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return {
      rows: list.slice(offset, offset + limit).map((c) => {
        const valid = state.nhatkyuashangngay.filter((n) => n.ma_chu_ky === c.ma_chu_ky && n.trang_thai_ngay === 'HOP_LE'
          && (patParam != null && String(c.ma_benh_nhan) === String(patParam)
            ? true
            : state.phienkham.some((v) => v.ma_ho_so === n.ma_ho_so_man && String(v.ma_bac_si) === String(staffParam)))).length;
        return { ...c, so_ngay_hop_le: valid };
      }),
    };
  }
  if (/FROM public\.v_chukytheodoiuas7 c WHERE EXISTS/i.test(sql)) {
    const [recId, patParam, staffParam] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recId) && x.loai_benh_an === 'MAN');
    const ok = h && recordInScope(state, h, patParam, staffParam);
    const list = ok ? state.chukytheodoiuas7.filter((c) => state.nhatkyuashangngay.some((n) => n.ma_chu_ky === c.ma_chu_ky && n.ma_ho_so_man === h.ma_ho_so && n.ma_benh_nhan === h.ma_benh_nhan)) : [];
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return {
      rows: list.slice(offset, offset + limit).map((c) => ({
        ...c,
        so_ngay_hop_le: state.nhatkyuashangngay.filter((n) => n.ma_chu_ky === c.ma_chu_ky && n.ma_ho_so_man === h.ma_ho_so && n.trang_thai_ngay === 'HOP_LE').length,
      })),
    };
  }
  if (/AS so_ngay_ghi_nhan_trong_ho_so[\s\S]+FROM public\.chukytheodoiuas7 c/i.test(sql)) {
    const [recId, cycleId, patParam, staffParam, ownerParam] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recId) && x.loai_benh_an === 'MAN');
    const c = state.chukytheodoiuas7.find((x) => String(x.ma_chu_ky) === String(cycleId) && h && x.ma_benh_nhan === h.ma_benh_nhan);
    if (!h || !c || !recordInScope(state, h, patParam, staffParam)) return { rows: [] };
    const entries = state.nhatkyuashangngay.filter((n) => n.ma_chu_ky === c.ma_chu_ky && n.ma_ho_so_man === h.ma_ho_so && n.ma_benh_nhan === h.ma_benh_nhan);
    if (String(h.ma_benh_nhan) !== String(ownerParam) && !entries.length) return { rows: [] };
    return {
      rows: [{
        cycle_id: String(c.ma_chu_ky), record_id: String(h.ma_ho_so), ngay_bat_dau: c.ngay_bat_dau, ngay_ket_thuc: c.ngay_ket_thuc, trang_thai_chu_ky: c.trang_thai_chu_ky,
        so_ngay_ghi_nhan_trong_ho_so: entries.length,
        so_ngay_hop_le_trong_ho_so: entries.filter((e) => e.trang_thai_ngay === 'HOP_LE').length,
        so_ngay_khong_hop_le_trong_ho_so: entries.filter((e) => e.trang_thai_ngay === 'KHONG_HOP_LE').length,
      }],
    };
  }
  if (/SELECT n\.ma_nhat_ky_uas::text AS ma_nhat_ky_uas,[\s\S]+WHERE h\.ma_ho_so = \$1 AND n\.ma_chu_ky = \$2/i.test(sql)) {
    const [recId, cycleId, patParam, staffParam] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recId) && x.loai_benh_an === 'MAN');
    if (!h || !recordInScope(state, h, patParam, staffParam)) return { rows: [] };
    return {
      rows: state.nhatkyuashangngay
        .filter((n) => n.ma_ho_so_man === h.ma_ho_so && String(n.ma_chu_ky) === String(cycleId))
        .sort((a, b) => a.ngay_cham_diem.localeCompare(b.ngay_cham_diem)),
    };
  }
  if (/FROM public\.(danhgiamucdohoatdongbenh|ketquaproms|phiennghiemphapkichthich|nhatkyaashangngay|donthuoc|ketquacanlamsang|dottonthuongda)/i.test(sql) && /WHERE h\.ma_ho_so = \$1/i.test(sql)) {
    const tbl = /FROM public\.([a-z_]+)/i.exec(sql)[1];
    const [recId, patParam, staffParam] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recId));
    const ok = h && recordInScope(state, h, patParam, staffParam) && (!/h\.loai_benh_an = 'MAN'/i.test(sql) || h.loai_benh_an === 'MAN');
    const visitMap = new Map(state.phienkham.filter((v) => String(v.ma_ho_so) === String(recId)).map((v) => [v.ma_phien_kham, v]));
    let list = [];
    if (ok) {
      if (tbl === 'danhgiamucdohoatdongbenh') list = state.danhgiamucdohoatdongbenh.filter((r) => visitMap.has(r.ma_phien_kham_man)).map((r) => ({ ...r, ngay_kham: visitMap.get(r.ma_phien_kham_man).ngay_kham, lan_kham_thu: visitMap.get(r.ma_phien_kham_man).lan_kham_thu }));
      else if (tbl === 'ketquaproms') list = state.ketquaproms.filter((r) => visitMap.has(r.ma_phien_kham_man)).map((r) => ({ ...r, ngay_kham: visitMap.get(r.ma_phien_kham_man).ngay_kham, lan_kham_thu: visitMap.get(r.ma_phien_kham_man).lan_kham_thu }));
      else if (tbl === 'phiennghiemphapkichthich') list = state.phiennghiemphapkichthich.filter((r) => visitMap.has(r.ma_phien_kham)).map((r) => ({ ...r, ngay_kham: visitMap.get(r.ma_phien_kham).ngay_kham, lan_kham_thu: visitMap.get(r.ma_phien_kham).lan_kham_thu }));
      else if (tbl === 'nhatkyaashangngay') list = state.nhatkyaashangngay.filter((r) => String(r.ma_ho_so_man) === String(recId));
      else if (tbl === 'donthuoc') list = state.donthuoc.filter((r) => String(r.ma_ho_so) === String(recId)).map((r) => ({ ...r, ma_bac_si: visitMap.get(r.ma_phien_kham)?.ma_bac_si ?? null }));
      else if (tbl === 'ketquacanlamsang') list = state.ketquacanlamsang.filter((r) => visitMap.has(r.ma_phien_kham));
      else if (tbl === 'dottonthuongda') {
        if (/AND e\.ma_dot_ton_thuong_da = \$2/i.test(sql)) {
          const hit = state.dottonthuongda.find((e) => String(e.ma_ho_so_man) === String(recId) && String(e.ma_dot_ton_thuong_da) === String(params[1]));
          return { rows: hit ? [{ id: String(hit.ma_dot_ton_thuong_da) }] : [] };
        }
        list = state.dottonthuongda.filter((e) => String(e.ma_ho_so_man) === String(recId));
      }
    }
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return { rows: list.slice(offset, offset + limit) };
  }
  if (/FROM public\.(ketquacanlamsangcap|ketquacanlamsangman) detail JOIN public\.ketquacanlamsang k/i.test(sql)) {
    const tbl = /public\.([a-z_]+) detail/i.exec(sql)[1];
    const set = new Set((params[params.length - 1] || []).map(String));
    return { rows: state[tbl].filter((d) => set.has(String(d.ma_ket_qua_can_lam_sang))) };
  }
  if (/FROM public\.(anhchuptonthuong|vitritonthuong) a JOIN public\.dottonthuongda e/i.test(sql)) {
    const tbl = /public\.([a-z_]+) a/i.exec(sql)[1];
    const [recId, epId, patParam, staffParam] = params;
    const h = state.hosobenhan.find((x) => String(x.ma_ho_so) === String(recId));
    const ok = h && recordInScope(state, h, patParam, staffParam);
    const list = ok ? state[tbl].filter((r) => String(r.ma_dot_ton_thuong_da) === String(epId)) : [];
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return { rows: list.slice(offset, offset + limit) };
  }
  if (/FROM public\.thuoc t WHERE/i.test(sql)) {
    let list = [...state.thuoc];
    if (/ILIKE \$1/i.test(sql)) list = list.filter((t) => ilikeMatch(t.ten_thuoc, params[0]) || ilikeMatch(t.ma_thuoc, params[0]));
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return { rows: list.sort((a, b) => a.ma_thuoc.localeCompare(b.ma_thuoc)).slice(offset, offset + limit) };
  }
  if (/FROM public\.dacdiemsanphu d WHERE/i.test(sql)) {
    const list = [...state.dacdiemsanphu].sort((a, b) => Number(a.ma_dac_diem_san_phu) - Number(b.ma_dac_diem_san_phu));
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return { rows: list.slice(offset, offset + limit) };
  }

  return undefined;
}

module.exports = { handleClinicalSql };
