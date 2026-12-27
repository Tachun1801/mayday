const crypto = require('node:crypto');

function bufHex(val) {
  if (Buffer.isBuffer(val)) return val.toString('hex');
  if (val instanceof Uint8Array) return Buffer.from(val).toString('hex');
  return String(val || '');
}

function buildAccountRow(state, a) {
  const n = state.nguoi.find((x) => x.ma_nguoi === a.ma_nguoi);
  if (!n) return null;
  const vt = state.vaitro.find((x) => x.ma_vai_tro === a.ma_vai_tro);
  const nv = state.nhanvien.find((x) => x.ma_nhan_vien === a.ma_nguoi);
  const bn = state.benhnhan.find((x) => x.ma_benh_nhan === a.ma_nguoi);
  const perms = state.vaitroquyenhan
    .filter((vq) => vq.ma_vai_tro === a.ma_vai_tro)
    .map((vq) => state.quyenhan.find((q) => q.ma_quyen_han === vq.ma_quyen_han)?.ten_quyen_han)
    .filter(Boolean)
    .sort();
  return {
    account_id: String(a.ma_tai_khoan),
    person_id: String(a.ma_nguoi),
    username: a.ten_dang_nhap,
    password_hash: a.mat_khau_ma_hoa,
    is_active: a.trang_thai_hoat_dong,
    role_id: String(a.ma_vai_tro),
    role_name: vt?.ten_vai_tro ?? null,
    role_display_name: vt?.ten_hien_thi ?? null,
    full_name: n.ho_ten,
    phone: n.so_dien_thoai,
    birth_date: n.ngay_sinh ?? null,
    gender: n.gioi_tinh ?? null,
    avatar_path: n.duong_dan_anh_dai_dien ?? null,
    staff_id: nv ? String(nv.ma_nhan_vien) : null,
    branch_id: nv ? String(nv.ma_chi_nhanh) : null,
    department_id: nv?.ma_khoa_phong ? String(nv.ma_khoa_phong) : null,
    room_id: nv?.ma_phong_kham ? String(nv.ma_phong_kham) : null,
    patient_id: bn ? String(bn.ma_benh_nhan) : null,
    permissions: perms,
  };
}

function activeSessions(state, accountId) {
  const now = Date.now();
  return state.phiendangnhap
    .filter((s) => String(s.ma_tai_khoan) === String(accountId) && s.thoi_diem_thu_hoi === null && Date.parse(s.thoi_diem_het_han) > now)
    .sort((a, b) => Date.parse(b.thoi_diem_hoat_dong_cuoi) - Date.parse(a.thoi_diem_hoat_dong_cuoi) || Number(b.ma_phien_dang_nhap) - Number(a.ma_phien_dang_nhap));
}

function revokeAllSessions(state, accountId, reason, revokerPersonId, keepSessionId = null) {
  const now = new Date().toISOString();
  let count = 0;
  for (const s of state.phiendangnhap) {
    if (String(s.ma_tai_khoan) === String(accountId)
      && s.thoi_diem_thu_hoi === null
      && (keepSessionId == null || String(s.ma_phien_dang_nhap) !== String(keepSessionId))) {
      s.thoi_diem_thu_hoi = now;
      s.ly_do_thu_hoi = reason;
      s.ma_nguoi_thu_hoi = revokerPersonId ? String(revokerPersonId) : null;
      count += 1;
    }
  }
  return count;
}

function actorHasRevokePermission(state, targetAccountId, revokerPersonId) {
  const target = state.taikhoan.find((a) => String(a.ma_tai_khoan) === String(targetAccountId));
  if (target && String(target.ma_nguoi) === String(revokerPersonId)) return true;
  const revokerAccounts = state.taikhoan.filter((a) => String(a.ma_nguoi) === String(revokerPersonId) && a.trang_thai_hoat_dong);
  for (const ra of revokerAccounts) {
    const perms = state.vaitroquyenhan
      .filter((vq) => vq.ma_vai_tro === ra.ma_vai_tro)
      .map((vq) => state.quyenhan.find((q) => q.ma_quyen_han === vq.ma_quyen_han)?.ten_quyen_han);
    if (perms.includes('THU_HOI_PHIEN_DANG_NHAP')) return true;
  }
  return false;
}

function parseDurationMs(intervalStr) {
  const s = String(intervalStr || '7 days').trim();
  const d = /^(\d+)\s+days?$/i.exec(s);
  if (d) return Number(d[1]) * 86400000;
  const h = /^(\d+)\s+hours?$/i.exec(s);
  if (h) return Number(h[1]) * 3600000;
  return 7 * 86400000;
}

function parseSetAssignments(sql, params) {
  const m = /\bSET\s+([\s\S]+?)\s+WHERE\b/i.exec(sql);
  if (!m) return {};
  const out = {};
  for (const part of m[1].split(',')) {
    const pm = /^\s*([a-z_][a-z0-9_]*)\s*=\s*\$(\d+)/i.exec(part.trim());
    if (pm) out[pm[1]] = params[Number(pm[2]) - 1];
  }
  return out;
}

async function handleAuthAdminSql(sql, params, { state, nextId, pgError }) {
  // === AUTH REPOSITORY ===
  if (/FROM public\.taikhoan a[\s\S]+WHERE lower\(a\.ten_dang_nhap\) = lower\(\$1\) LIMIT 1/i.test(sql) && /a\.mat_khau_ma_hoa AS password_hash/i.test(sql)) {
    const uname = String(params[0]).toLowerCase();
    const acc = state.taikhoan.find((a) => a.ten_dang_nhap.toLowerCase() === uname);
    return { rows: acc ? [buildAccountRow(state, acc)].filter(Boolean) : [] };
  }
  if (/FROM public\.taikhoan a[\s\S]+WHERE n\.so_dien_thoai = \$1 AND a\.trang_thai_hoat_dong = true LIMIT 2/i.test(sql) && /a\.mat_khau_ma_hoa AS password_hash/i.test(sql)) {
    const phone = String(params[0]);
    const rows = state.taikhoan
      .filter((a) => a.trang_thai_hoat_dong)
      .map((a) => buildAccountRow(state, a))
      .filter((r) => r && r.phone === phone)
      .slice(0, 2);
    return { rows };
  }
  if (/FROM public\.taikhoan a[\s\S]+WHERE a\.ma_tai_khoan = \$1 LIMIT 1/i.test(sql) && /a\.mat_khau_ma_hoa AS password_hash/i.test(sql)) {
    const acc = state.taikhoan.find((a) => String(a.ma_tai_khoan) === String(params[0]));
    return { rows: acc ? [buildAccountRow(state, acc)].filter(Boolean) : [] };
  }
  if (/SELECT trang_thai_hoat_dong AS is_active, mat_khau_ma_hoa AS password_hash FROM public\.taikhoan WHERE ma_tai_khoan = \$1 FOR UPDATE/i.test(sql)) {
    const acc = state.taikhoan.find((a) => String(a.ma_tai_khoan) === String(params[0]));
    return { rows: acc ? [{ is_active: acc.trang_thai_hoat_dong, password_hash: acc.mat_khau_ma_hoa }] : [] };
  }
  if (/FROM public\.fn_tao_phien_dang_nhap\(/i.test(sql)) {
    const [accountId, tokenHash, platform, deviceName, ip, personId] = params;
    const acc = state.taikhoan.find((a) => String(a.ma_tai_khoan) === String(accountId));
    const role = state.vaitro.find((r) => r.ma_vai_tro === acc?.ma_vai_tro);
    const sid = nextId('phiendangnhap');
    const now = new Date();
    const absMs = parseDurationMs(role?.han_tuyet_doi_phien || '30 days');
    const refMs = parseDurationMs(role?.thoi_han_refresh_token || '7 days');
    state.phiendangnhap.push({
      ma_phien_dang_nhap: sid,
      ma_tai_khoan: String(accountId),
      nen_tang: platform || 'WEB',
      ten_thiet_bi: deviceName ?? null,
      dia_chi_ip_cuoi: ip ?? '127.0.0.1',
      thoi_diem_tao: now.toISOString(),
      thoi_diem_hoat_dong_cuoi: now.toISOString(),
      thoi_diem_het_han: new Date(now.getTime() + absMs).toISOString(),
      thoi_diem_thu_hoi: null,
      ly_do_thu_hoi: null,
      ma_nguoi_thu_hoi: null,
    });
    state.refreshtoken.push({
      ma_refresh_token: nextId('refreshtoken'),
      ma_phien_dang_nhap: sid,
      token_hash: bufHex(tokenHash),
      thoi_diem_tao: now.toISOString(),
      thoi_diem_het_han: new Date(now.getTime() + refMs).toISOString(),
      thoi_diem_su_dung: null,
      bi_thu_hoi: false,
    });
    const revokedOthers = revokeAllSessions(state, accountId, 'DANG_XUAT', personId, sid);
    return { rows: [{ session_id: sid, revoked_others: revokedOthers }] };
  }
  if (/SELECT public\.fn_lam_moi_refresh_token\(/i.test(sql)) {
    const [oldHashRaw, newHashRaw, ip, graceStr] = params;
    const oldHex = bufHex(oldHashRaw);
    const newHex = bufHex(newHashRaw);
    const rt = state.refreshtoken.find((r) => r.token_hash === oldHex);
    if (!rt) return { rows: [{ status: 'KHONG_HOP_LE' }] };
    const sess = state.phiendangnhap.find((s) => s.ma_phien_dang_nhap === rt.ma_phien_dang_nhap);
    if (!sess) return { rows: [{ status: 'KHONG_HOP_LE' }] };
    if (sess.thoi_diem_thu_hoi !== null) return { rows: [{ status: 'DA_THU_HOI' }] };
    const now = Date.now();
    if (Date.parse(sess.thoi_diem_het_han) <= now || Date.parse(rt.thoi_diem_het_han) <= now) {
      return { rows: [{ status: 'HET_HAN' }] };
    }
    if (rt.thoi_diem_su_dung !== null) {
      const graceMatch = /^(-?\d+)\s+seconds?$/i.exec(String(graceStr || '-1 second'));
      const graceMs = graceMatch ? Number(graceMatch[1]) * 1000 : -1000;
      const usedAge = now - Date.parse(rt.thoi_diem_su_dung);
      if (graceMs >= 0 && usedAge <= graceMs) {
        return { rows: [{ status: 'OK' }] };
      }
      sess.thoi_diem_thu_hoi = new Date(now).toISOString();
      sess.ly_do_thu_hoi = 'TAI_SU_DUNG';
      return { rows: [{ status: 'TAI_SU_DUNG' }] };
    }
    rt.thoi_diem_su_dung = new Date(now).toISOString();
    sess.thoi_diem_hoat_dong_cuoi = new Date(now).toISOString();
    if (ip) sess.dia_chi_ip_cuoi = ip;
    const acc = state.taikhoan.find((a) => String(a.ma_tai_khoan) === String(sess.ma_tai_khoan));
    const role = state.vaitro.find((r) => r.ma_vai_tro === acc?.ma_vai_tro);
    const refMs = parseDurationMs(role?.thoi_han_refresh_token || '7 days');
    state.refreshtoken.push({
      ma_refresh_token: nextId('refreshtoken'),
      ma_phien_dang_nhap: sess.ma_phien_dang_nhap,
      token_hash: newHex,
      thoi_diem_tao: new Date(now).toISOString(),
      thoi_diem_het_han: new Date(now + refMs).toISOString(),
      thoi_diem_su_dung: null,
      bi_thu_hoi: false,
    });
    return { rows: [{ status: 'OK' }] };
  }
  if (/FROM public\.refreshtoken r JOIN public\.phiendangnhap p[\s\S]+WHERE r\.token_hash = \$1/i.test(sql)) {
    const hex = bufHex(params[0]);
    const rt = state.refreshtoken.find((r) => r.token_hash === hex);
    if (!rt) return { rows: [] };
    const sess = state.phiendangnhap.find((s) => s.ma_phien_dang_nhap === rt.ma_phien_dang_nhap);
    if (!sess) return { rows: [] };
    return { rows: [{ session_id: String(sess.ma_phien_dang_nhap), account_id: String(sess.ma_tai_khoan) }] };
  }
  if (/SELECT public\.fn_phien_con_hieu_luc\(/i.test(sql)) {
    const sess = state.phiendangnhap.find((s) => String(s.ma_phien_dang_nhap) === String(params[0]));
    const active = Boolean(sess && sess.thoi_diem_thu_hoi === null && Date.parse(sess.thoi_diem_het_han) > Date.now());
    return { rows: [{ active }] };
  }
  if (/SELECT public\.fn_thu_hoi_phien\(/i.test(sql)) {
    const [sid, accountId, reason, revokerPersonId] = params.length === 3
      ? [params[0], params[1], 'DANG_XUAT', params[2]]
      : params;
    if (!actorHasRevokePermission(state, accountId, revokerPersonId)) {
      throw pgError('P0001', 'Khong co quyen thu hoi phien');
    }
    const sess = state.phiendangnhap.find((s) => String(s.ma_phien_dang_nhap) === String(sid)
      && String(s.ma_tai_khoan) === String(accountId) && s.thoi_diem_thu_hoi === null);
    if (!sess) return { rows: [{ revoked: false }] };
    sess.thoi_diem_thu_hoi = new Date().toISOString();
    sess.ly_do_thu_hoi = reason;
    sess.ma_nguoi_thu_hoi = String(revokerPersonId);
    return { rows: [{ revoked: true }] };
  }
  if (/SELECT public\.fn_thu_hoi_moi_phien\(/i.test(sql)) {
    const [accountId, reason, revokerPersonId] = params;
    if (!actorHasRevokePermission(state, accountId, revokerPersonId)) {
      throw pgError('P0001', 'Khong co quyen thu hoi phien');
    }
    const revoked = revokeAllSessions(state, accountId, reason, revokerPersonId, null);
    return { rows: [{ revoked }] };
  }
  if (/FROM public\.v_phiendangnhap_hieu_luc\s+WHERE ma_tai_khoan = \$1/i.test(sql)) {
    const rows = activeSessions(state, params[0]).map((s) => ({
      session_id: String(s.ma_phien_dang_nhap),
      platform: s.nen_tang,
      device_name: s.ten_thiet_bi,
      last_ip: s.dia_chi_ip_cuoi,
      created_at: s.thoi_diem_tao,
      last_active_at: s.thoi_diem_hoat_dong_cuoi,
      expires_at: s.thoi_diem_het_han,
    }));
    return { rows };
  }
  if (/UPDATE public\.nguoi SET[\s\S]+EXISTS \(SELECT 1 FROM public\.taikhoan a WHERE a\.ma_tai_khoan/i.test(sql)) {
    const accountId = String(params[params.length - 1]);
    const personId = String(params[params.length - 2]);
    const acc = state.taikhoan.find((a) => String(a.ma_tai_khoan) === accountId && String(a.ma_nguoi) === personId && a.trang_thai_hoat_dong);
    if (!acc) return { rows: [] };
    const person = state.nguoi.find((n) => String(n.ma_nguoi) === personId);
    const changes = parseSetAssignments(sql, params);
    if (changes.ngay_sinh && String(changes.ngay_sinh) > new Date().toISOString().slice(0, 10)) {
      throw pgError('23514', 'new row for relation "nguoi" violates check constraint "ck_nguoi_ngay_sinh"', { constraint: 'ck_nguoi_ngay_sinh' });
    }
    Object.assign(person, changes);
    return { rows: [{ person_id: personId }] };
  }
  if (/UPDATE public\.taikhoan SET mat_khau_ma_hoa = \$1[\s\S]+WHERE ma_tai_khoan = \$2 AND mat_khau_ma_hoa = \$3/i.test(sql)) {
    const [newHash, accountId, oldHash] = params;
    const acc = state.taikhoan.find((a) => String(a.ma_tai_khoan) === String(accountId) && a.mat_khau_ma_hoa === oldHash && a.trang_thai_hoat_dong);
    if (!acc) return { rows: [] };
    acc.mat_khau_ma_hoa = newHash;
    revokeAllSessions(state, accountId, 'DOI_MAT_KHAU', acc.ma_nguoi, null);
    return { rows: [{ account_id: String(acc.ma_tai_khoan) }] };
  }

  // === SIGNUP ===
  if (/SELECT ma_vai_tro::text AS id FROM public\.vaitro WHERE ma_vai_tro = \$1 FOR SHARE/i.test(sql)) {
    const r = state.vaitro.find((v) => String(v.ma_vai_tro) === String(params[0]));
    return { rows: r ? [{ id: String(r.ma_vai_tro) }] : [] };
  }
  if (/INSERT INTO public\.nguoi \(ho_ten, so_dien_thoai, ngay_sinh, gioi_tinh\)/i.test(sql)) {
    const [ho_ten, so_dien_thoai, ngay_sinh, gioi_tinh] = params;
    if (ngay_sinh && String(ngay_sinh) > new Date().toISOString().slice(0, 10)) {
      throw pgError('23514', 'ck_nguoi_ngay_sinh', { constraint: 'ck_nguoi_ngay_sinh' });
    }
    const id = nextId('nguoi');
    state.nguoi.push({ ma_nguoi: id, ho_ten, so_dien_thoai, ngay_sinh: ngay_sinh ?? null, gioi_tinh: gioi_tinh ?? null, dia_chi_so_nha_thon_pho: null, dia_chi_xa_phuong: null, dia_chi_tinh_tp: null, duong_dan_anh_dai_dien: null });
    return { rows: [{ id, patient_id: id }] };
  }
  if (/INSERT INTO public\.nguoi \(ho_ten, so_dien_thoai, gioi_tinh\)/i.test(sql)) {
    const [ho_ten, so_dien_thoai, gioi_tinh] = params;
    const id = nextId('nguoi');
    state.nguoi.push({ ma_nguoi: id, ho_ten, so_dien_thoai, ngay_sinh: null, gioi_tinh: gioi_tinh ?? null, dia_chi_so_nha_thon_pho: null, dia_chi_xa_phuong: null, dia_chi_tinh_tp: null, duong_dan_anh_dai_dien: null });
    return { rows: [{ id }] };
  }
  if (/INSERT INTO public\.benhnhan \(ma_benh_nhan\) VALUES \(\$1\)/i.test(sql)) {
    const pid = String(params[0]);
    if (!state.benhnhan.some((b) => b.ma_benh_nhan === pid)) {
      state.benhnhan.push({ ma_benh_nhan: pid, ma_his: null, nghe_nghiep: null, dan_toc: null, bhyt_so_the: null, bhyt_gia_tri_den: null, nguoi_nha_ho_ten_dia_chi: null, nguoi_nha_so_dien_thoai: null });
    }
    return { rows: [], rowCount: 1 };
  }
  if (/INSERT INTO public\.taikhoan \(ma_nguoi, ma_vai_tro, ten_dang_nhap, mat_khau_ma_hoa, trang_thai_hoat_dong\)/i.test(sql)) {
    const [ma_nguoi, ma_vai_tro, ten_dang_nhap, mat_khau_ma_hoa, trang_thai_hoat_dong] = params;
    if (state.taikhoan.some((a) => a.ten_dang_nhap.toLowerCase() === String(ten_dang_nhap).toLowerCase())) {
      throw pgError('23505', 'duplicate key value violates unique constraint "taikhoan_ten_dang_nhap_key"', { constraint: 'taikhoan_ten_dang_nhap_key' });
    }
    const id = nextId('taikhoan');
    const created_at = new Date().toISOString();
    state.taikhoan.push({ ma_tai_khoan: id, ma_nguoi: String(ma_nguoi), ma_vai_tro: String(ma_vai_tro), ten_dang_nhap, mat_khau_ma_hoa, trang_thai_hoat_dong: Boolean(trang_thai_hoat_dong), thoi_diem_tao: created_at });
    return { rows: [{ id, account_id: id, created_at }] };
  }

  // === OTP RECOVERY ===
  if (/SELECT a\.ma_tai_khoan::text AS account_id, a\.ten_dang_nhap AS username, n\.so_dien_thoai AS phone[\s\S]+WHERE lower\(a\.ten_dang_nhap\) = lower\(\$1\)/i.test(sql)) {
    const u = String(params[0]).toLowerCase();
    const acc = state.taikhoan.find((a) => a.ten_dang_nhap.toLowerCase() === u && a.trang_thai_hoat_dong);
    if (!acc) return { rows: [] };
    const n = state.nguoi.find((x) => x.ma_nguoi === acc.ma_nguoi);
    return { rows: [{ account_id: String(acc.ma_tai_khoan), username: acc.ten_dang_nhap, phone: n?.so_dien_thoai ?? null }] };
  }
  if (/SELECT a\.ma_tai_khoan::text AS account_id, a\.ten_dang_nhap AS username, n\.so_dien_thoai AS phone[\s\S]+WHERE n\.so_dien_thoai = \$1/i.test(sql)) {
    const phone = String(params[0]);
    const rows = state.taikhoan
      .filter((a) => a.trang_thai_hoat_dong)
      .map((a) => {
        const n = state.nguoi.find((x) => x.ma_nguoi === a.ma_nguoi);
        return { account_id: String(a.ma_tai_khoan), username: a.ten_dang_nhap, phone: n?.so_dien_thoai ?? null };
      })
      .filter((r) => r.phone === phone)
      .sort((a, b) => Number(a.account_id) - Number(b.account_id))
      .slice(0, 2);
    return { rows };
  }
  if (/FROM public\.fn_tao_ma_khoi_phuc\(/i.test(sql)) {
    const [username, hashBuf] = params;
    const acc = state.taikhoan.find((a) => a.ten_dang_nhap.toLowerCase() === String(username).toLowerCase() && a.trang_thai_hoat_dong);
    if (!acc) return { rows: [{ ket_qua: 'KHONG_TIM_THAY', recovery_id: null, kenh: null, dia_chi_gui: null }] };
    const n = state.nguoi.find((x) => x.ma_nguoi === acc.ma_nguoi);
    const now = Date.now();
    const recent = state.makhoiphuc.filter((m) => m.ma_tai_khoan === acc.ma_tai_khoan && now - m.created_ms < 60000);
    if (recent.length > 0) return { rows: [{ ket_qua: 'CHO_GUI_LAI', recovery_id: null, kenh: null, dia_chi_gui: null }] };
    const lastHour = state.makhoiphuc.filter((m) => m.ma_tai_khoan === acc.ma_tai_khoan && now - m.created_ms < 3600000);
    if (lastHour.length >= 5) return { rows: [{ ket_qua: 'QUA_GIOI_HAN', recovery_id: null, kenh: null, dia_chi_gui: null }] };
    for (const prev of state.makhoiphuc) {
      if (prev.ma_tai_khoan === acc.ma_tai_khoan && prev.trang_thai === 'CHUA_DUNG') prev.trang_thai = 'DA_THAY_THE';
    }
    const id = nextId('makhoiphuc');
    state.makhoiphuc.push({
      ma_khoi_phuc: id,
      ma_tai_khoan: acc.ma_tai_khoan,
      ma_hash: bufHex(hashBuf),
      created_ms: now,
      expires_ms: now + 300000,
      so_lan_nhap_sai: 0,
      trang_thai: 'CHUA_DUNG',
    });
    return { rows: [{ ket_qua: 'OK', recovery_id: id, kenh: 'SMS', dia_chi_gui: n?.so_dien_thoai ?? '' }] };
  }
  if (/SELECT public\.fn_kiem_tra_ma_khoi_phuc\(/i.test(sql)) {
    const [username, hashBuf] = params;
    const acc = state.taikhoan.find((a) => a.ten_dang_nhap.toLowerCase() === String(username).toLowerCase() && a.trang_thai_hoat_dong);
    if (!acc) return { rows: [{ status: 'KHONG_HOP_LE' }] };
    const rec = [...state.makhoiphuc].reverse().find((m) => m.ma_tai_khoan === acc.ma_tai_khoan && m.trang_thai === 'CHUA_DUNG');
    if (!rec) return { rows: [{ status: 'KHONG_HOP_LE' }] };
    if (Date.now() > rec.expires_ms) { rec.trang_thai = 'HET_HAN'; return { rows: [{ status: 'HET_HAN' }] }; }
    if (rec.ma_hash === bufHex(hashBuf)) return { rows: [{ status: 'OK' }] };
    rec.so_lan_nhap_sai += 1;
    if (rec.so_lan_nhap_sai >= 5) { rec.trang_thai = 'NHAP_SAI_QUA_SO_LAN'; return { rows: [{ status: 'HET_LUOT' }] }; }
    return { rows: [{ status: 'SAI_MA' }] };
  }
  if (/SELECT public\.fn_dat_lai_mat_khau\(/i.test(sql)) {
    const [username, hashBuf, newPassHash] = params;
    const acc = state.taikhoan.find((a) => a.ten_dang_nhap.toLowerCase() === String(username).toLowerCase() && a.trang_thai_hoat_dong);
    if (!acc) return { rows: [{ status: 'KHONG_HOP_LE' }] };
    const rec = [...state.makhoiphuc].reverse().find((m) => m.ma_tai_khoan === acc.ma_tai_khoan && m.trang_thai === 'CHUA_DUNG');
    if (!rec) return { rows: [{ status: 'KHONG_HOP_LE' }] };
    if (Date.now() > rec.expires_ms) { rec.trang_thai = 'HET_HAN'; return { rows: [{ status: 'HET_HAN' }] }; }
    if (rec.ma_hash !== bufHex(hashBuf)) {
      rec.so_lan_nhap_sai += 1;
      if (rec.so_lan_nhap_sai >= 5) { rec.trang_thai = 'NHAP_SAI_QUA_SO_LAN'; return { rows: [{ status: 'HET_LUOT' }] }; }
      return { rows: [{ status: 'SAI_MA' }] };
    }
    rec.trang_thai = 'DA_DUNG';
    acc.mat_khau_ma_hoa = newPassHash;
    revokeAllSessions(state, acc.ma_tai_khoan, 'DAT_LAI_MAT_KHAU', acc.ma_nguoi, null);
    return { rows: [{ status: 'OK' }] };
  }

  // === PROFILE & AVATAR ===
  if (/bn\.nghe_nghiep AS career[\s\S]+FROM public\.nguoi n[\s\S]+WHERE n\.ma_nguoi = \$1/i.test(sql)) {
    const personId = String(params[0]);
    const n = state.nguoi.find((x) => x.ma_nguoi === personId);
    if (!n) return { rows: [] };
    const a = state.taikhoan.find((x) => x.ma_nguoi === personId);
    const vt = a ? state.vaitro.find((x) => x.ma_vai_tro === a.ma_vai_tro) : null;
    const bn = state.benhnhan.find((x) => x.ma_benh_nhan === personId);
    const nv = state.nhanvien.find((x) => x.ma_nhan_vien === personId);
    const cn = nv ? state.chinhanh.find((x) => x.ma_chi_nhanh === nv.ma_chi_nhanh) : null;
    const kp = nv?.ma_khoa_phong ? state.khoaphong.find((x) => x.ma_khoa_phong === nv.ma_khoa_phong) : null;
    const pk = nv?.ma_phong_kham ? state.phongkham.find((x) => x.ma_phong_kham === nv.ma_phong_kham) : null;
    const filterCancelledFirst = /first_visit[\s\S]*trang_thai <> 'cancelled'|trang_thai <> 'cancelled'[\s\S]*AS first_visit/i.test(sql);
    const allRecs = state.hosobenhan.filter((h) => h.ma_benh_nhan === personId && (!filterCancelledFirst || h.trang_thai !== 'cancelled'));
    const firstVisits = allRecs.map((h) => h.thoi_diem_kham_lan_dau).filter(Boolean).sort();
    const firstVisitDates = bn
      ? state.phienkham.filter((v) => v.lan_kham_thu === 1 && allRecs.some((h) => h.ma_ho_so === v.ma_ho_so)).map((v) => v.ngay_kham).filter(Boolean).sort()
      : [];
    const activeRecs = allRecs.filter((h) => h.trang_thai !== 'cancelled').sort((x, y) => Number(y.ma_ho_so) - Number(x.ma_ho_so));
    return {
      rows: [{
        full_name: n.ho_ten,
        phone: n.so_dien_thoai,
        gender: n.gioi_tinh,
        birth_date: n.ngay_sinh,
        hamlet_address: n.dia_chi_so_nha_thon_pho,
        commune_address: n.dia_chi_xa_phuong,
        city_address: n.dia_chi_tinh_tp,
        avatar_path: n.duong_dan_anh_dai_dien,
        is_active: a?.trang_thai_hoat_dong ?? null,
        role_name: vt?.ten_vai_tro ?? null,
        role_display_name: vt?.ten_hien_thi ?? null,
        career: bn?.nghe_nghiep ?? null,
        ethnic: bn?.dan_toc ?? null,
        health_insurance_number: bn?.bhyt_so_the ?? null,
        health_insurance_validate: bn?.bhyt_gia_tri_den ?? null,
        next_of_kin_name: bn?.nguoi_nha_ho_ten_dia_chi ?? null,
        next_of_kin_phone: bn?.nguoi_nha_so_dien_thoai ?? null,
        first_visit: firstVisits[0] ?? null,
        first_visit_date: firstVisitDates[0] ?? null,
        outpatient_start_date: activeRecs[0]?.ngay_bat_dau_dieu_tri_ngoai_tru ?? null,
        outpatient_end_date: activeRecs[0]?.ngay_ket_thuc_dieu_tri_ngoai_tru ?? null,
        branch_id: nv?.ma_chi_nhanh ?? null,
        branch_name: cn?.ten_chi_nhanh ?? null,
        department_id: nv?.ma_khoa_phong ?? null,
        department_name: kp?.ten_khoa_phong ?? null,
        room_id: nv?.ma_phong_kham ?? null,
        room_name: pk?.ten_phong_kham ?? null,
      }],
    };
  }
  if (/^SELECT duong_dan_anh_dai_dien AS avatar_path FROM public\.nguoi WHERE ma_nguoi = \$1/i.test(sql)) {
    const n = state.nguoi.find((x) => x.ma_nguoi === String(params[0]));
    return { rows: n ? [{ avatar_path: n.duong_dan_anh_dai_dien }] : [] };
  }
  if (/^UPDATE public\.nguoi SET duong_dan_anh_dai_dien = \$1 WHERE ma_nguoi = \$2$/i.test(sql)) {
    const n = state.nguoi.find((x) => x.ma_nguoi === String(params[1]));
    if (n) n.duong_dan_anh_dai_dien = params[0];
    return { rows: [], rowCount: n ? 1 : 0 };
  }
  if (/SELECT a\.ma_tai_khoan::text AS account_id, n\.duong_dan_anh_dai_dien AS avatar_path/i.test(sql)) {
    const targetAccId = String(params[0]);
    const a = state.taikhoan.find((x) => String(x.ma_tai_khoan) === targetAccId);
    if (!a) return { rows: [] };
    const n = state.nguoi.find((x) => x.ma_nguoi === a.ma_nguoi);
    if (params.length === 1) {
      return { rows: [{ account_id: targetAccId, avatar_path: n?.duong_dan_anh_dai_dien ?? null }] };
    }
    const actorStaffId = String(params[1]);
    const actorStaff = state.nhanvien.find((s) => s.ma_nhan_vien === actorStaffId);
    const targetStaff = state.nhanvien.find((s) => s.ma_nhan_vien === a.ma_nguoi);
    const sameBranch = Boolean(targetStaff && actorStaff && targetStaff.ma_chi_nhanh === actorStaff.ma_chi_nhanh);
    const assignedPatient = state.hosobenhan.some((h) => h.ma_benh_nhan === a.ma_nguoi
      && state.phienkham.some((v) => v.ma_ho_so === h.ma_ho_so && v.ma_bac_si === actorStaffId));
    const allowAllPatients = /nv\.ma_nhan_vien IS NULL/i.test(sql);
    const patientMatch = allowAllPatients ? (!targetStaff || assignedPatient) : assignedPatient;
    if (!sameBranch && !patientMatch) return { rows: [] };
    return { rows: [{ account_id: targetAccId, avatar_path: n?.duong_dan_anh_dai_dien ?? null }] };
  }

  // === ADMINISTRATION READ ===
  if (/FROM public\.taikhoan a JOIN public\.nguoi n ON n\.ma_nguoi = a\.ma_nguoi\s+LEFT JOIN public\.vaitro vt[\s\S]+WHERE \(\(s\.ma_nhan_vien IS NOT NULL/i.test(sql)) {
    const actorStaffId = String(params[0]);
    const actorStaff = state.nhanvien.find((s) => s.ma_nhan_vien === actorStaffId);
    const actorBranch = actorStaff?.ma_chi_nhanh;
    const isSingle = /AND a\.ma_tai_khoan = \$2/i.test(sql);
    let list = state.taikhoan
      .map((a) => {
        const n = state.nguoi.find((x) => x.ma_nguoi === a.ma_nguoi);
        const vt = state.vaitro.find((x) => x.ma_vai_tro === a.ma_vai_tro);
        const s = state.nhanvien.find((x) => x.ma_nhan_vien === a.ma_nguoi);
        const b = state.benhnhan.find((x) => x.ma_benh_nhan === a.ma_nguoi);
        const cn = s ? state.chinhanh.find((x) => x.ma_chi_nhanh === s.ma_chi_nhanh) : null;
        const kp = s?.ma_khoa_phong ? state.khoaphong.find((x) => x.ma_khoa_phong === s.ma_khoa_phong) : null;
        const pk = s?.ma_phong_kham ? state.phongkham.find((x) => x.ma_phong_kham === s.ma_phong_kham) : null;
        return { a, n, vt, s, b, cn, kp, pk };
      })
      .filter(({ s, b }) => (s && s.ma_chi_nhanh === actorBranch) || (!s && b));
    if (isSingle) {
      const hit = list.find(({ a }) => String(a.ma_tai_khoan) === String(params[1]));
      if (!hit) return { rows: [] };
      const { a, n, vt, s, cn, kp, pk } = hit;
      return {
        rows: [{
          user_id: String(a.ma_tai_khoan),
          username: a.ten_dang_nhap,
          full_name: n.ho_ten,
          phone: n.so_dien_thoai,
          role_id: String(a.ma_vai_tro),
          role_name: vt?.ten_vai_tro ?? null,
          role_display_name: vt?.ten_hien_thi ?? null,
          is_active: a.trang_thai_hoat_dong,
          gender: n.gioi_tinh,
          birth_date: n.ngay_sinh,
          avatar_path: n.duong_dan_anh_dai_dien,
          branch_id: s?.ma_chi_nhanh ?? null,
          branch_name: cn?.ten_chi_nhanh ?? null,
          department_id: s?.ma_khoa_phong ?? null,
          department_name: kp?.ten_khoa_phong ?? null,
          room_id: s?.ma_phong_kham ?? null,
          room_name: pk?.ten_phong_kham ?? null,
          person_id: String(a.ma_nguoi),
          is_patient: !s,
        }],
      };
    }
    if (/AND a\.ma_vai_tro = \$2/i.test(sql)) {
      list = list.filter(({ a }) => String(a.ma_vai_tro) === String(params[1]));
    }
    if (/AND s\.ma_nhan_vien IS NULL\b/i.test(sql) && !/OR \(s\.ma_nhan_vien IS NULL AND b\.ma_benh_nhan IS NOT NULL\)\s*(ORDER|LIMIT|$)/i.test(sql.split('WHERE')[1])) {
      if (sql.includes(') AND s.ma_nhan_vien IS NULL') || sql.includes('AND s.ma_nhan_vien IS NULL ORDER') || /AND s\.ma_nhan_vien IS NULL\s*$/i.test(sql)) {
        list = list.filter(({ s }) => !s);
      }
    }
    if (/AND s\.ma_nhan_vien IS NOT NULL\s*(ORDER|$)/i.test(sql)) {
      list = list.filter(({ s }) => Boolean(s));
    }
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) {
      return { rows: [{ total: String(list.length) }] };
    }
    list.sort((x, y) => Number(x.a.ma_tai_khoan) - Number(y.a.ma_tai_khoan));
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return {
      rows: list.slice(offset, offset + limit).map(({ a, n, vt, s, kp, pk }) => ({
        user_id: String(a.ma_tai_khoan),
        full_name: n.ho_ten,
        phone: n.so_dien_thoai,
        role_id: String(a.ma_vai_tro),
        role_name: vt?.ten_vai_tro ?? null,
        role_display_name: vt?.ten_hien_thi ?? null,
        is_active: a.trang_thai_hoat_dong,
        user_type: s ? 'staff' : 'patient',
        department_id: s?.ma_khoa_phong ?? null,
        department_name: kp?.ten_khoa_phong ?? null,
        room_id: s?.ma_phong_kham ?? null,
        room_name: pk?.ten_phong_kham ?? null,
      })),
    };
  }
  if (/FROM public\.taikhoan a JOIN public\.nguoi n ON n\.ma_nguoi = a\.ma_nguoi JOIN public\.nhanvien s ON s\.ma_nhan_vien = a\.ma_nguoi/i.test(sql)) {
    const actorStaff = state.nhanvien.find((s) => s.ma_nhan_vien === String(params[0]));
    const list = state.taikhoan
      .map((a) => ({ a, n: state.nguoi.find((x) => x.ma_nguoi === a.ma_nguoi), s: state.nhanvien.find((x) => x.ma_nhan_vien === a.ma_nguoi) }))
      .filter(({ s }) => s && s.ma_chi_nhanh === actorStaff?.ma_chi_nhanh)
      .sort((x, y) => Number(x.a.ma_tai_khoan) - Number(y.a.ma_tai_khoan));
    if (/^SELECT count\(\*\)::text AS total/i.test(sql)) return { rows: [{ total: String(list.length) }] };
    const limit = Number(params[1]);
    const offset = Number(params[2]);
    return {
      rows: list.slice(offset, offset + limit).map(({ a, n, s }) => {
        const vt = state.vaitro.find((x) => x.ma_vai_tro === a.ma_vai_tro);
        const cn = state.chinhanh.find((x) => x.ma_chi_nhanh === s.ma_chi_nhanh);
        const kp = state.khoaphong.find((x) => x.ma_khoa_phong === s.ma_khoa_phong);
        const pk = state.phongkham.find((x) => x.ma_phong_kham === s.ma_phong_kham);
        return {
          account_id: String(a.ma_tai_khoan),
          person_id: String(a.ma_nguoi),
          username: a.ten_dang_nhap,
          full_name: n.ho_ten,
          role_id: String(a.ma_vai_tro),
          role_name: vt?.ten_vai_tro ?? null,
          role_display_name: vt?.ten_hien_thi ?? null,
          is_active: a.trang_thai_hoat_dong,
          branch_id: String(s.ma_chi_nhanh),
          branch_name: cn?.ten_chi_nhanh ?? null,
          department_id: s.ma_khoa_phong ? String(s.ma_khoa_phong) : null,
          department_name: kp?.ten_khoa_phong ?? null,
          room_id: s.ma_phong_kham ? String(s.ma_phong_kham) : null,
          room_name: pk?.ten_phong_kham ?? null,
        };
      }),
    };
  }
  if (/SELECT ma_vai_tro::text AS id, ten_vai_tro AS name, ten_hien_thi AS display_name,\s*mo_ta_vai_tro AS description FROM public\.vaitro/i.test(sql)) {
    return {
      rows: [...state.vaitro].sort((a, b) => Number(a.ma_vai_tro) - Number(b.ma_vai_tro)).slice(0, 1001).map((r) => ({
        id: String(r.ma_vai_tro), name: r.ten_vai_tro, display_name: r.ten_hien_thi, description: r.mo_ta_vai_tro,
      })),
    };
  }
  if (/SELECT ma_quyen_han::text AS id, ten_quyen_han AS name, mo_ta AS description/i.test(sql)) {
    if (/WHERE ma_quyen_han = \$1/i.test(sql)) {
      const q = state.quyenhan.find((x) => String(x.ma_quyen_han) === String(params[0]));
      return { rows: q ? [{ id: String(q.ma_quyen_han), name: q.ten_quyen_han, description: q.mo_ta }] : [] };
    }
    return {
      rows: [...state.quyenhan].sort((a, b) => Number(a.ma_quyen_han) - Number(b.ma_quyen_han)).slice(0, 1001).map((q) => ({
        id: String(q.ma_quyen_han), name: q.ten_quyen_han, description: q.mo_ta, created_at: q.thoi_diem_tao, updated_at: q.thoi_diem_cap_nhat,
      })),
    };
  }
  if (/^SELECT count\(\*\)::text AS total FROM public\.vaitro$/i.test(sql)) return { rows: [{ total: String(state.vaitro.length) }] };
  if (/FROM public\.vaitro ORDER BY public\.vaitro\.ma_vai_tro/i.test(sql)) {
    const [limit, offset] = params.map(Number);
    return {
      rows: [...state.vaitro].sort((a, b) => Number(a.ma_vai_tro) - Number(b.ma_vai_tro)).slice(offset, offset + limit).map((r) => ({
        ma_vai_tro: String(r.ma_vai_tro), ten_vai_tro: r.ten_vai_tro, ten_hien_thi: r.ten_hien_thi,
        thoi_han_refresh_token: r.thoi_han_refresh_token, han_tuyet_doi_phien: r.han_tuyet_doi_phien,
        refresh_ttl_seconds: String(r.refresh_ttl_seconds), absolute_ttl_seconds: String(r.absolute_ttl_seconds),
      })),
    };
  }
  if (/^SELECT count\(\*\)::text AS total FROM public\.quyenhan$/i.test(sql)) return { rows: [{ total: String(state.quyenhan.length) }] };
  if (/FROM public\.quyenhan ORDER BY public\.quyenhan\.ma_quyen_han/i.test(sql)) {
    const [limit, offset] = params.map(Number);
    return {
      rows: [...state.quyenhan].sort((a, b) => Number(a.ma_quyen_han) - Number(b.ma_quyen_han)).slice(offset, offset + limit).map((q) => ({
        ma_quyen_han: String(q.ma_quyen_han), ten_quyen_han: q.ten_quyen_han, nhom_quyen: q.nhom_quyen,
      })),
    };
  }
  if (/^SELECT 1 FROM public\.vaitro WHERE ma_vai_tro = \$1$/i.test(sql)) {
    return { rows: state.vaitro.some((r) => String(r.ma_vai_tro) === String(params[0])) ? [{ '?column?': 1 }] : [] };
  }
  if (/FROM public\.vaitroquyenhan vq JOIN public\.quyenhan q ON q\.ma_quyen_han = vq\.ma_quyen_han\s+WHERE vq\.ma_vai_tro = \$1/i.test(sql)) {
    const rows = state.vaitroquyenhan
      .filter((vq) => String(vq.ma_vai_tro) === String(params[0]))
      .map((vq) => ({ vq, q: state.quyenhan.find((x) => x.ma_quyen_han === vq.ma_quyen_han) }))
      .filter(({ q }) => Boolean(q))
      .sort((a, b) => Number(a.q.ma_quyen_han) - Number(b.q.ma_quyen_han));
    if (/permission_id/i.test(sql)) {
      return { rows: rows.map(({ vq, q }) => ({ permission_id: String(q.ma_quyen_han), name: q.ten_quyen_han, description: q.mo_ta, assigned_at: vq.thoi_diem_gan })) };
    }
    if (/AS id, q\.ten_quyen_han AS name/i.test(sql)) {
      return { rows: rows.map(({ q }) => ({ id: String(q.ma_quyen_han), name: q.ten_quyen_han })) };
    }
    return { rows: rows.map(({ q }) => ({ ma_quyen_han: String(q.ma_quyen_han), ten_quyen_han: q.ten_quyen_han, nhom_quyen: q.nhom_quyen })) };
  }

  // === ADMINISTRATION WRITE ===
  if (/FROM public\.taikhoan a JOIN public\.nhanvien nv ON nv\.ma_nhan_vien = a\.ma_nguoi[\s\S]+WHERE a\.ma_tai_khoan = \$1 AND a\.trang_thai_hoat_dong = true FOR SHARE/i.test(sql)) {
    const a = state.taikhoan.find((x) => String(x.ma_tai_khoan) === String(params[0]) && x.trang_thai_hoat_dong);
    if (!a) return { rows: [] };
    const nv = state.nhanvien.find((x) => x.ma_nhan_vien === a.ma_nguoi);
    if (!nv) return { rows: [] };
    const vt = state.vaitro.find((x) => x.ma_vai_tro === a.ma_vai_tro);
    return { rows: [{ account_id: String(a.ma_tai_khoan), person_id: String(a.ma_nguoi), role_id: String(a.ma_vai_tro), role_name: vt?.ten_vai_tro ?? null, branch_id: String(nv.ma_chi_nhanh) }] };
  }
  if (/SELECT ma_vai_tro::text AS id, ten_vai_tro AS name FROM public\.vaitro WHERE ma_vai_tro = \$1 FOR /i.test(sql)) {
    const r = state.vaitro.find((x) => String(x.ma_vai_tro) === String(params[0]));
    return { rows: r ? [{ id: String(r.ma_vai_tro), name: r.ten_vai_tro }] : [] };
  }
  if (/SELECT ma_quyen_han::text AS id, ten_quyen_han AS name FROM public\.quyenhan WHERE ma_quyen_han = ANY\(\$1::bigint\[\]\)/i.test(sql)) {
    const set = new Set((params[0] || []).map(String));
    return { rows: state.quyenhan.filter((q) => set.has(String(q.ma_quyen_han))).map((q) => ({ id: String(q.ma_quyen_han), name: q.ten_quyen_han })) };
  }
  if (/FROM public\.taikhoan a LEFT JOIN public\.nhanvien nv[\s\S]+WHERE a\.ma_tai_khoan = \$1 AND \(nv\.ma_chi_nhanh = \$2/i.test(sql)) {
    const a = state.taikhoan.find((x) => String(x.ma_tai_khoan) === String(params[0]));
    if (!a) return { rows: [] };
    const nv = state.nhanvien.find((x) => x.ma_nhan_vien === a.ma_nguoi);
    const bn = state.benhnhan.find((x) => x.ma_benh_nhan === a.ma_nguoi);
    const branchId = String(params[1]);
    if (!((nv && String(nv.ma_chi_nhanh) === branchId) || (!nv && bn))) return { rows: [] };
    return { rows: [{ account_id: String(a.ma_tai_khoan), person_id: String(a.ma_nguoi), role_id: String(a.ma_vai_tro), branch_id: nv?.ma_chi_nhanh ?? null, is_patient: !nv, has_patient_row: Boolean(bn) }] };
  }
  if (/AS outside_scope$/i.test(sql)) {
    const [roleId, branchId] = params.map(String);
    const outside = state.taikhoan.some((a) => {
      if (String(a.ma_vai_tro) !== roleId) return false;
      const nv = state.nhanvien.find((x) => x.ma_nhan_vien === a.ma_nguoi);
      return Boolean(nv && String(nv.ma_chi_nhanh) !== branchId);
    });
    return { rows: [{ outside_scope: outside }] };
  }
  if (/SELECT ma_phong_kham::text AS id, ma_khoa_phong::text AS department_id FROM public\.phongkham WHERE ma_phong_kham = \$1 AND ma_chi_nhanh = \$2/i.test(sql)) {
    const r = state.phongkham.find((x) => String(x.ma_phong_kham) === String(params[0]) && String(x.ma_chi_nhanh) === String(params[1]));
    return { rows: r ? [{ id: String(r.ma_phong_kham), department_id: r.ma_khoa_phong ? String(r.ma_khoa_phong) : null }] : [] };
  }
  if (/SELECT ma_khoa_phong::text AS id FROM public\.khoaphong WHERE ma_khoa_phong = \$1 AND ma_chi_nhanh = \$2/i.test(sql)) {
    const d = state.khoaphong.find((x) => String(x.ma_khoa_phong) === String(params[0]) && String(x.ma_chi_nhanh) === String(params[1]));
    return { rows: d ? [{ id: String(d.ma_khoa_phong) }] : [] };
  }
  if (/INSERT INTO public\.nhanvien \(ma_nhan_vien, ma_chi_nhanh(?:, ma_khoa_phong, ma_phong_kham)?\)/i.test(sql)) {
    const [ma_nhan_vien, ma_chi_nhanh, ma_khoa_phong = null, ma_phong_kham = null] = params;
    state.nhanvien.push({ ma_nhan_vien: String(ma_nhan_vien), ma_chi_nhanh: String(ma_chi_nhanh), ma_khoa_phong: ma_khoa_phong ? String(ma_khoa_phong) : null, ma_phong_kham: ma_phong_kham ? String(ma_phong_kham) : null });
    return { rows: [], rowCount: 1 };
  }
  if (/UPDATE public\.nhanvien SET ma_khoa_phong = \$1, ma_phong_kham = \$2 WHERE ma_nhan_vien = \$3 AND ma_chi_nhanh = \$4/i.test(sql)) {
    const [deptId, roomId, personId, branchId] = params;
    const nv = state.nhanvien.find((x) => String(x.ma_nhan_vien) === String(personId) && String(x.ma_chi_nhanh) === String(branchId));
    if (!nv) return { rows: [], rowCount: 0 };
    nv.ma_khoa_phong = deptId == null ? null : String(deptId);
    nv.ma_phong_kham = roomId == null ? null : String(roomId);
    return { rows: [{ ma_nhan_vien: nv.ma_nhan_vien }], rowCount: 1 };
  }
  if (/^UPDATE public\.nguoi SET ho_ten = \$2 WHERE ma_nguoi = \$1$/i.test(sql)) {
    const n = state.nguoi.find((x) => String(x.ma_nguoi) === String(params[0]));
    if (n) n.ho_ten = params[1];
    return { rows: [], rowCount: n ? 1 : 0 };
  }
  if (/^UPDATE public\.nguoi SET gioi_tinh = \$2 WHERE ma_nguoi = \$1$/i.test(sql)) {
    const n = state.nguoi.find((x) => String(x.ma_nguoi) === String(params[0]));
    if (n) n.gioi_tinh = params[1];
    return { rows: [], rowCount: n ? 1 : 0 };
  }
  if (/^UPDATE public\.taikhoan SET ma_vai_tro = \$2 WHERE ma_tai_khoan = \$1$/i.test(sql)) {
    const a = state.taikhoan.find((x) => String(x.ma_tai_khoan) === String(params[0]));
    if (a) a.ma_vai_tro = String(params[1]);
    return { rows: [], rowCount: a ? 1 : 0 };
  }
  if (/^UPDATE public\.taikhoan SET trang_thai_hoat_dong = \$2 WHERE ma_tai_khoan = \$1$/i.test(sql)) {
    const a = state.taikhoan.find((x) => String(x.ma_tai_khoan) === String(params[0]));
    if (a) {
      a.trang_thai_hoat_dong = Boolean(params[1]);
      if (!a.trang_thai_hoat_dong) revokeAllSessions(state, a.ma_tai_khoan, 'KHOA_TAI_KHOAN', a.ma_nguoi, null);
    }
    return { rows: [], rowCount: a ? 1 : 0 };
  }
  if (/^INSERT INTO public\.vaitro \(ten_vai_tro, ten_hien_thi, mo_ta_vai_tro\)/i.test(sql)) {
    const [name, display, desc] = params;
    if (state.vaitro.some((r) => r.ten_vai_tro.toLowerCase() === String(name).toLowerCase())) {
      throw pgError('23505', 'duplicate role name', { constraint: 'vaitro_ten_vai_tro_key' });
    }
    const id = nextId('vaitro');
    const now = new Date().toISOString();
    state.vaitro.push({ ma_vai_tro: id, ten_vai_tro: name, ten_hien_thi: display, mo_ta_vai_tro: desc ?? null, thoi_han_refresh_token: '7 days', han_tuyet_doi_phien: '30 days', refresh_ttl_seconds: 604800, absolute_ttl_seconds: 2592000, thoi_diem_tao: now, thoi_diem_cap_nhat: now });
    return { rows: [{ role_id: id }] };
  }
  if (/SELECT EXISTS \(SELECT 1 FROM public\.taikhoan WHERE ma_vai_tro = \$1\) AS used/i.test(sql)) {
    return { rows: [{ used: state.taikhoan.some((a) => String(a.ma_vai_tro) === String(params[0])) }] };
  }
  if (/^DELETE FROM public\.vaitroquyenhan WHERE ma_vai_tro = \$1$/i.test(sql)) {
    const before = state.vaitroquyenhan.length;
    state.vaitroquyenhan = state.vaitroquyenhan.filter((x) => String(x.ma_vai_tro) !== String(params[0]));
    return { rows: [], rowCount: before - state.vaitroquyenhan.length };
  }
  if (/^DELETE FROM public\.vaitroquyenhan WHERE ma_vai_tro = \$1 AND ma_quyen_han = \$2$/i.test(sql)) {
    const before = state.vaitroquyenhan.length;
    state.vaitroquyenhan = state.vaitroquyenhan.filter((x) => !(String(x.ma_vai_tro) === String(params[0]) && String(x.ma_quyen_han) === String(params[1])));
    return { rows: [], rowCount: before - state.vaitroquyenhan.length };
  }
  if (/^DELETE FROM public\.vaitro WHERE ma_vai_tro = \$1$/i.test(sql)) {
    if (state.taikhoan.some((a) => String(a.ma_vai_tro) === String(params[0]))) {
      throw pgError('23503', 'role is still referenced by taikhoan');
    }
    const before = state.vaitro.length;
    state.vaitro = state.vaitro.filter((x) => String(x.ma_vai_tro) !== String(params[0]));
    return { rows: [], rowCount: before - state.vaitro.length };
  }
  if (/^DELETE FROM public\.taikhoan WHERE ma_tai_khoan = \$1$/i.test(sql)) {
    const id = String(params[0]);
    if (state.phiendangnhap.some((s) => String(s.ma_tai_khoan) === id)
      || state.tepdinhkem.some((t) => String(t.ma_tai_khoan) === id)
      || state.thongbao.some((t) => String(t.ma_tai_khoan) === id)) {
      throw pgError('23503', 'account referenced by sessions/attachments/notifications');
    }
    const before = state.taikhoan.length;
    state.taikhoan = state.taikhoan.filter((a) => String(a.ma_tai_khoan) !== id);
    return { rows: [], rowCount: before - state.taikhoan.length };
  }
  if (/^DELETE FROM public\.nhanvien WHERE ma_nhan_vien = \$1$/i.test(sql)) {
    const id = String(params[0]);
    if (state.phienkham.some((v) => String(v.ma_bac_si) === id)) {
      throw pgError('23503', 'staff referenced by phienkham');
    }
    const before = state.nhanvien.length;
    state.nhanvien = state.nhanvien.filter((x) => String(x.ma_nhan_vien) !== id);
    return { rows: [], rowCount: before - state.nhanvien.length };
  }
  if (/^DELETE FROM public\.benhnhan WHERE ma_benh_nhan = \$1$/i.test(sql)) {
    const id = String(params[0]);
    if (state.hosobenhan.some((h) => String(h.ma_benh_nhan) === id)) {
      throw pgError('23503', 'patient referenced by hosobenhan');
    }
    const before = state.benhnhan.length;
    state.benhnhan = state.benhnhan.filter((x) => String(x.ma_benh_nhan) !== id);
    return { rows: [], rowCount: before - state.benhnhan.length };
  }
  if (/^DELETE FROM public\.nguoi WHERE ma_nguoi = \$1$/i.test(sql)) {
    const id = String(params[0]);
    if (state.vaitroquyenhan.some((vq) => String(vq.ma_nguoi_gan) === id)) {
      throw pgError('23503', 'person referenced by vaitroquyenhan');
    }
    const before = state.nguoi.length;
    state.nguoi = state.nguoi.filter((x) => String(x.ma_nguoi) !== id);
    return { rows: [], rowCount: before - state.nguoi.length };
  }
  if (/^INSERT INTO public\.quyenhan \(ten_quyen_han, mo_ta\)/i.test(sql)) {
    const [name, desc] = params;
    if (state.quyenhan.some((q) => q.ten_quyen_han.toLowerCase() === String(name).toLowerCase())) {
      throw pgError('23505', 'duplicate permission name');
    }
    const id = nextId('quyenhan');
    const now = new Date().toISOString();
    state.quyenhan.push({ ma_quyen_han: id, ten_quyen_han: name, nhom_quyen: 'custom', mo_ta: desc ?? null, thoi_diem_tao: now, thoi_diem_cap_nhat: now });
    return { rows: [{ id, name, description: desc ?? null }] };
  }
  if (/^UPDATE public\.quyenhan SET /i.test(sql)) {
    const id = String(params[params.length - 1]);
    const q = state.quyenhan.find((x) => String(x.ma_quyen_han) === id);
    if (!q) return { rows: [] };
    const changes = parseSetAssignments(sql, params);
    if (changes.ten_quyen_han && state.quyenhan.some((x) => x.ma_quyen_han !== id && x.ten_quyen_han.toLowerCase() === String(changes.ten_quyen_han).toLowerCase())) {
      throw pgError('23505', 'duplicate permission name');
    }
    Object.assign(q, changes, { thoi_diem_cap_nhat: new Date().toISOString() });
    return { rows: [{ id: String(q.ma_quyen_han), name: q.ten_quyen_han, description: q.mo_ta, created_at: q.thoi_diem_tao, updated_at: q.thoi_diem_cap_nhat }] };
  }
  if (/SELECT ma_vai_tro::text AS role_id FROM public\.vaitroquyenhan WHERE ma_quyen_han = \$1/i.test(sql)) {
    return {
      rows: state.vaitroquyenhan
        .filter((x) => String(x.ma_quyen_han) === String(params[0]))
        .map((x) => ({ role_id: String(x.ma_vai_tro) })),
    };
  }
  if (/^DELETE FROM public\.quyenhan WHERE ma_quyen_han = \$1$/i.test(sql)) {
    const id = String(params[0]);
    // Real DDL fk_vtqh_quyen_han ON DELETE CASCADE strips permission across ALL roles!
    state.vaitroquyenhan = state.vaitroquyenhan.filter((vq) => String(vq.ma_quyen_han) !== id);
    const before = state.quyenhan.length;
    state.quyenhan = state.quyenhan.filter((q) => String(q.ma_quyen_han) !== id);
    return { rows: [], rowCount: before - state.quyenhan.length };
  }
  if (/^INSERT INTO public\.vaitroquyenhan \(ma_vai_tro, ma_quyen_han, ma_nguoi_gan\)/i.test(sql)) {
    const [roleId, permId, grantor] = params.map(String);
    const exists = state.vaitroquyenhan.some((vq) => String(vq.ma_vai_tro) === roleId && String(vq.ma_quyen_han) === permId);
    if (!exists) {
      state.vaitroquyenhan.push({ ma_vai_tro: roleId, ma_quyen_han: permId, ma_nguoi_gan: grantor, thoi_diem_gan: new Date().toISOString() });
    } else if (!/ON CONFLICT/i.test(sql)) {
      throw pgError('23505', 'duplicate role permission');
    }
    return { rows: [], rowCount: exists ? 0 : 1 };
  }
  if (/^UPDATE public\.vaitro\s+SET thoi_han_refresh_token = make_interval\((days|hours) => \$2/i.test(sql)) {
    const unit = /hours =>/i.test(sql) ? 'hours' : 'days';
    const [roleId, refVal, absVal] = params;
    const r = state.vaitro.find((x) => String(x.ma_vai_tro) === String(roleId));
    if (!r) return { rows: [], rowCount: 0 };
    const mul = unit === 'hours' ? 3600 : 86400;
    r.thoi_han_refresh_token = `${refVal} ${unit}`;
    r.han_tuyet_doi_phien = `${absVal} ${unit}`;
    r.refresh_ttl_seconds = Number(refVal) * mul;
    r.absolute_ttl_seconds = Number(absVal) * mul;
    r.thoi_diem_cap_nhat = new Date().toISOString();
    return { rows: [], rowCount: 1 };
  }

  // === PROFILE WRITE (nguoi / benhnhan dynamic UPDATE) ===
  if (/^UPDATE public\.(nguoi|benhnhan) SET /i.test(sql) && /WHERE (ma_nguoi|ma_benh_nhan) = \$\d+$/i.test(sql)) {
    const tbl = /public\.nguoi/i.test(sql) ? 'nguoi' : 'benhnhan';
    const pk = tbl === 'nguoi' ? 'ma_nguoi' : 'ma_benh_nhan';
    const id = String(params[params.length - 1]);
    const row = state[tbl].find((x) => String(x[pk]) === id);
    if (row) Object.assign(row, parseSetAssignments(sql, params));
    return { rows: [], rowCount: row ? 1 : 0 };
  }

  // === FACILITIES (Slide 4) ===
  if (/SELECT ma_chi_nhanh::text AS branch_id FROM public\.khoaphong WHERE ma_khoa_phong = \$1/i.test(sql)) {
    const d = state.khoaphong.find((x) => String(x.ma_khoa_phong) === String(params[0]));
    return { rows: d ? [{ branch_id: String(d.ma_chi_nhanh) }] : [] };
  }
  if (/SELECT 1 FROM public\.(chinhanh|khoaphong|phongkham) WHERE lower\(/i.test(sql)) {
    const tbl = /public\.(chinhanh|khoaphong|phongkham)/i.exec(sql)[1];
    const col = tbl === 'chinhanh' ? 'ten_chi_nhanh' : tbl === 'khoaphong' ? 'ten_khoa_phong' : 'ten_phong_kham';
    const pk = tbl === 'chinhanh' ? 'ma_chi_nhanh' : tbl === 'khoaphong' ? 'ma_khoa_phong' : 'ma_phong_kham';
    const target = String(params[0]).toLowerCase();
    const exceptId = params.length > 1 ? String(params[1]) : null;
    const hit = state[tbl].some((r) => String(r[col]).toLowerCase() === target && (exceptId === null || String(r[pk]) !== exceptId));
    return { rows: hit ? [{ '?column?': 1 }] : [] };
  }
  if (/SELECT ma_chi_nhanh::text AS id, ten_chi_nhanh AS name, dia_chi AS address/i.test(sql)) {
    let rows = [...state.chinhanh];
    if (/WHERE ma_chi_nhanh = \$1/i.test(sql)) rows = rows.filter((r) => String(r.ma_chi_nhanh) === String(params[0]));
    rows.sort((a, b) => Number(a.ma_chi_nhanh) - Number(b.ma_chi_nhanh));
    return { rows: rows.map((r) => ({ id: String(r.ma_chi_nhanh), name: r.ten_chi_nhanh, address: r.dia_chi, phone: r.so_dien_thoai, is_active: r.trang_thai })) };
  }
  if (/SELECT ma_khoa_phong::text AS id, ten_khoa_phong AS name, ma_chi_nhanh::text AS branch_id/i.test(sql)) {
    let rows = [...state.khoaphong];
    if (/WHERE ma_khoa_phong = \$1/i.test(sql)) rows = rows.filter((r) => String(r.ma_khoa_phong) === String(params[0]));
    else if (/WHERE ma_chi_nhanh = \$1/i.test(sql)) rows = rows.filter((r) => String(r.ma_chi_nhanh) === String(params[0]));
    rows.sort((a, b) => Number(a.ma_khoa_phong) - Number(b.ma_khoa_phong));
    return { rows: rows.map((r) => ({ id: String(r.ma_khoa_phong), name: r.ten_khoa_phong, branch_id: String(r.ma_chi_nhanh), description: r.mo_ta, department_type: r.loai_khoa })) };
  }
  if (/SELECT phongkham\.ma_phong_kham::text AS id, phongkham\.ten_phong_kham AS name/i.test(sql)) {
    let rows = [...state.phongkham];
    if (/WHERE phongkham\.ma_phong_kham = \$1/i.test(sql)) {
      rows = rows.filter((r) => String(r.ma_phong_kham) === String(params[0]));
    } else {
      let idx = 0;
      if (/phongkham\.ma_chi_nhanh = \$/i.test(sql)) { const b = String(params[idx]); idx += 1; rows = rows.filter((r) => String(r.ma_chi_nhanh) === b); }
      if (/phongkham\.ma_khoa_phong = \$/i.test(sql)) { const d = String(params[idx]); rows = rows.filter((r) => String(r.ma_khoa_phong) === d); }
    }
    rows.sort((a, b) => Number(a.ma_phong_kham) - Number(b.ma_phong_kham));
    return {
      rows: rows.map((r) => {
        const kp = r.ma_khoa_phong ? state.khoaphong.find((d) => d.ma_khoa_phong === r.ma_khoa_phong) : null;
        return { id: String(r.ma_phong_kham), name: r.ten_phong_kham, branch_id: String(r.ma_chi_nhanh), department_id: r.ma_khoa_phong ? String(r.ma_khoa_phong) : null, department_name: kp?.ten_khoa_phong ?? null };
      }),
    };
  }
  if (/^SELECT 1 FROM public\.khoaphong WHERE ma_khoa_phong = \$1 FOR UPDATE$/i.test(sql)) {
    const hit = state.khoaphong.some((d) => String(d.ma_khoa_phong) === String(params[0]));
    return { rows: hit ? [{ '?column?': 1 }] : [] };
  }
  if (/^INSERT INTO public\.(chinhanh|khoaphong|phongkham|thuoc|dacdiemsanphu)\s*\(([^)]+)\)/i.test(sql)) {
    const m = /^INSERT INTO public\.(chinhanh|khoaphong|phongkham|thuoc|dacdiemsanphu)\s*\(([^)]+)\)/i.exec(sql);
    const tbl = m[1];
    const cols = m[2].split(',').map((s) => s.trim());
    const obj = {};
    cols.forEach((c, i) => { obj[c] = params[i]; });
    if (tbl === 'chinhanh') {
      const id = nextId('chinhanh');
      state.chinhanh.push({ ma_chi_nhanh: id, ten_chi_nhanh: obj.ten_chi_nhanh, dia_chi: obj.dia_chi, so_dien_thoai: obj.so_dien_thoai, trang_thai: obj.trang_thai ?? true });
      return { rows: [{ id }] };
    }
    if (tbl === 'khoaphong') {
      if (!state.chinhanh.some((c) => String(c.ma_chi_nhanh) === String(obj.ma_chi_nhanh))) throw pgError('23503', 'fk_khoa_phong_chi_nhanh');
      if (state.khoaphong.some((d) => String(d.ma_chi_nhanh) === String(obj.ma_chi_nhanh) && d.ten_khoa_phong === obj.ten_khoa_phong)) {
        throw pgError('23505', 'uq_khoa_phong_chi_nhanh_ten');
      }
      const id = nextId('khoaphong');
      state.khoaphong.push({ ma_khoa_phong: id, ma_chi_nhanh: String(obj.ma_chi_nhanh), ten_khoa_phong: obj.ten_khoa_phong, loai_khoa: obj.loai_khoa ?? 'Chuyen khoa', mo_ta: obj.mo_ta ?? null });
      return { rows: [{ id }] };
    }
    if (tbl === 'phongkham') {
      if (!state.chinhanh.some((c) => String(c.ma_chi_nhanh) === String(obj.ma_chi_nhanh))) throw pgError('23503', 'fk_phongkham_chi_nhanh');
      if (obj.ma_khoa_phong != null && !state.khoaphong.some((d) => String(d.ma_khoa_phong) === String(obj.ma_khoa_phong) && String(d.ma_chi_nhanh) === String(obj.ma_chi_nhanh))) {
        throw pgError('23503', 'fk_phong_khoa_cn');
      }
      if (state.phongkham.some((r) => String(r.ma_chi_nhanh) === String(obj.ma_chi_nhanh) && r.ten_phong_kham === obj.ten_phong_kham)) {
        throw pgError('23505', 'uq_phongkham_chi_nhanh_ten');
      }
      const id = nextId('phongkham');
      state.phongkham.push({ ma_phong_kham: id, ma_chi_nhanh: String(obj.ma_chi_nhanh), ma_khoa_phong: obj.ma_khoa_phong != null ? String(obj.ma_khoa_phong) : null, ten_phong_kham: obj.ten_phong_kham });
      return { rows: [{ id }] };
    }
    if (tbl === 'thuoc') {
      if (state.thuoc.some((t) => t.ma_thuoc === obj.ma_thuoc)) throw pgError('23505', 'pk_thuoc', { constraint: 'pk_thuoc' });
      state.thuoc.push({ ma_thuoc: obj.ma_thuoc, ten_thuoc: obj.ten_thuoc, hoat_chat: obj.hoat_chat ?? null, nhom_dieu_tri: obj.nhom_dieu_tri ?? null });
      return { rows: [{ id: obj.ma_thuoc }] };
    }
    if (tbl === 'dacdiemsanphu') {
      if (state.dacdiemsanphu.some((d) => d.ten_dac_diem === obj.ten_dac_diem)) throw pgError('23505', 'dacdiemsanphu_ten_dac_diem_key');
      const id = nextId('dacdiemsanphu');
      state.dacdiemsanphu.push({ ma_dac_diem_san_phu: id, ten_dac_diem: obj.ten_dac_diem, mo_ta: obj.mo_ta ?? null });
      return { rows: [{ id }] };
    }
  }
  if (/^UPDATE public\.(chinhanh|khoaphong|phongkham|thuoc|dacdiemsanphu) SET /i.test(sql)) {
    const tbl = /public\.(chinhanh|khoaphong|phongkham|thuoc|dacdiemsanphu)/i.exec(sql)[1];
    const pkMap = { chinhanh: 'ma_chi_nhanh', khoaphong: 'ma_khoa_phong', phongkham: 'ma_phong_kham', thuoc: 'ma_thuoc', dacdiemsanphu: 'ma_dac_diem_san_phu' };
    const pk = pkMap[tbl];
    const hasWhereBranch = /AND ma_chi_nhanh = \$\d+/i.test(sql);
    const isCatalogWrite = new RegExp(`WHERE ${pk} = \\$1\\b`, 'i').test(sql);
    const id = isCatalogWrite ? String(params[0]) : String(params[params.length - 1]);
    const branchFilter = hasWhereBranch ? String(params[params.length - 1]) : null;
    const row = state[tbl].find((r) => String(r[pk]) === id && (!branchFilter || String(r.ma_chi_nhanh) === branchFilter));
    if (!row) return { rows: [], rowCount: 0 };
    const changes = parseSetAssignments(sql, params);
    if (tbl === 'khoaphong' && changes.ma_chi_nhanh !== undefined && String(changes.ma_chi_nhanh) !== String(row.ma_chi_nhanh)) {
      if (!state.chinhanh.some((c) => String(c.ma_chi_nhanh) === String(changes.ma_chi_nhanh))) throw pgError('23503', 'fk_khoa_phong_chi_nhanh');
      if (state.phongkham.some((p) => String(p.ma_khoa_phong) === id) || state.nhanvien.some((s) => String(s.ma_khoa_phong) === id)) {
        throw pgError('23503', 'fk_phong_khoa_cn', { detail: 'Key (ma_khoa_phong, ma_chi_nhanh) is still referenced from table "phongkham".' });
      }
    }
    if (tbl === 'phongkham' && Object.hasOwn(changes, 'ma_khoa_phong')) {
      const nextDept = changes.ma_khoa_phong == null ? null : String(changes.ma_khoa_phong);
      if (nextDept && !state.khoaphong.some((d) => String(d.ma_khoa_phong) === nextDept && String(d.ma_chi_nhanh) === String(row.ma_chi_nhanh))) {
        throw pgError('23503', 'fk_phong_khoa_cn');
      }
      changes.ma_khoa_phong = nextDept;
    }
    if (tbl === 'khoaphong' && changes.ten_khoa_phong) {
      const bId = changes.ma_chi_nhanh ? String(changes.ma_chi_nhanh) : String(row.ma_chi_nhanh);
      if (state.khoaphong.some((d) => d.ma_khoa_phong !== id && String(d.ma_chi_nhanh) === bId && d.ten_khoa_phong === changes.ten_khoa_phong)) {
        throw pgError('23505', 'uq_khoa_phong_chi_nhanh_ten');
      }
    }
    if (tbl === 'phongkham' && changes.ten_phong_kham) {
      if (state.phongkham.some((p) => p.ma_phong_kham !== id && String(p.ma_chi_nhanh) === String(row.ma_chi_nhanh) && p.ten_phong_kham === changes.ten_phong_kham)) {
        throw pgError('23505', 'uq_phongkham_chi_nhanh_ten');
      }
    }
    if (tbl === 'dacdiemsanphu' && changes.ten_dac_diem) {
      if (state.dacdiemsanphu.some((d) => d.ma_dac_diem_san_phu !== id && d.ten_dac_diem === changes.ten_dac_diem)) {
        throw pgError('23505', 'dacdiemsanphu_ten_dac_diem_key');
      }
    }
    Object.assign(row, changes);
    return { rows: [{ id: String(row[pk]) }], rowCount: 1 };
  }
  if (/^DELETE FROM public\.(chinhanh|khoaphong|phongkham|thuoc|dacdiemsanphu) WHERE /i.test(sql)) {
    const tbl = /public\.(chinhanh|khoaphong|phongkham|thuoc|dacdiemsanphu)/i.exec(sql)[1];
    const pkMap = { chinhanh: 'ma_chi_nhanh', khoaphong: 'ma_khoa_phong', phongkham: 'ma_phong_kham', thuoc: 'ma_thuoc', dacdiemsanphu: 'ma_dac_diem_san_phu' };
    const pk = pkMap[tbl];
    const id = String(params[0]);
    const idx = state[tbl].findIndex((r) => String(r[pk]) === id);
    if (idx === -1) return { rows: [], rowCount: 0 };
    if (tbl === 'chinhanh' && (state.khoaphong.some((d) => String(d.ma_chi_nhanh) === id) || state.phongkham.some((p) => String(p.ma_chi_nhanh) === id) || state.nhanvien.some((s) => String(s.ma_chi_nhanh) === id))) {
      throw pgError('23503', 'branch still referenced');
    }
    if (tbl === 'khoaphong' && (state.phongkham.some((p) => String(p.ma_khoa_phong) === id) || state.nhanvien.some((s) => String(s.ma_khoa_phong) === id))) {
      throw pgError('23503', 'department still referenced by rooms or staff');
    }
    if (tbl === 'phongkham' && (state.nhanvien.some((s) => String(s.ma_phong_kham) === id) || state.phienkham.some((v) => String(v.ma_phong_kham) === id))) {
      throw pgError('23503', 'room still referenced by staff or visits');
    }
    if (tbl === 'thuoc' && state.chitietdonthuoc.some((i) => String(i.ma_thuoc) === id)) {
      throw pgError('23503', 'drug still referenced by prescription items');
    }
    if (tbl === 'dacdiemsanphu' && state.chitiettonthuongsanphu.some((c) => String(c.ma_dac_diem_san_phu) === id)) {
      throw pgError('23503', 'wheal characteristic still referenced');
    }
    state[tbl].splice(idx, 1);
    return { rows: [{ id }], rowCount: 1 };
  }
  if (/SELECT ma_chi_nhanh::text AS id FROM public\.nhanvien WHERE ma_nhan_vien = \$1 FOR SHARE/i.test(sql)) {
    const s = state.nhanvien.find((x) => String(x.ma_nhan_vien) === String(params[0]));
    return { rows: s ? [{ id: String(s.ma_chi_nhanh) }] : [] };
  }
  if (/SELECT 1 FROM public\.khoaphong WHERE ma_khoa_phong = \$1 AND ma_chi_nhanh = \$2/i.test(sql)) {
    const ok = state.khoaphong.some((d) => String(d.ma_khoa_phong) === String(params[0]) && String(d.ma_chi_nhanh) === String(params[1]));
    return { rows: ok ? [{ '?column?': 1 }] : [] };
  }

  // === NOTIFICATIONS & DEVICES ===
  if (/SELECT public\.fn_dang_ky_thiet_bi\(/i.test(sql)) {
    const [accountId, appCode, provider, token, platform, sessionId, metaStr] = params;
    const now = new Date().toISOString();
    let existing = state.thietbinhanthongbao.find((d) => d.token === token && d.ma_ung_dung === appCode);
    if (existing) {
      existing.ma_tai_khoan = String(accountId);
      existing.nha_cung_cap = provider;
      existing.nen_tang = platform;
      existing.ma_phien_dang_nhap = sessionId ? String(sessionId) : null;
      existing.du_lieu_bo_sung = metaStr ? JSON.parse(metaStr) : null;
      existing.thoi_diem_vo_hieu = null;
      existing.ly_do_vo_hieu = null;
      existing.thoi_diem_cap_nhat = now;
      return { rows: [{ device_id: String(existing.ma_thiet_bi) }] };
    }
    const id = nextId('thietbinhanthongbao');
    state.thietbinhanthongbao.push({
      ma_thiet_bi: id,
      ma_tai_khoan: String(accountId),
      ma_ung_dung: appCode,
      nha_cung_cap: provider,
      token,
      nen_tang: platform,
      ma_phien_dang_nhap: sessionId ? String(sessionId) : null,
      du_lieu_bo_sung: metaStr ? JSON.parse(metaStr) : null,
      thoi_diem_tao: now,
      thoi_diem_cap_nhat: now,
      thoi_diem_vo_hieu: null,
      ly_do_vo_hieu: null,
    });
    return { rows: [{ device_id: id }] };
  }
  if (/FROM public\.thietbinhanthongbao WHERE ma_thiet_bi = \$1::bigint$/i.test(sql)) {
    const d = state.thietbinhanthongbao.find((x) => String(x.ma_thiet_bi) === String(params[0]));
    return { rows: d ? [{ created_at: d.thoi_diem_tao, updated_at: d.thoi_diem_cap_nhat }] : [] };
  }
  if (/FROM public\.v_thietbinhanthongbao_hieu_luc\s+WHERE ma_tai_khoan = \$1/i.test(sql)) {
    const rows = state.thietbinhanthongbao
      .filter((d) => String(d.ma_tai_khoan) === String(params[0]) && d.thoi_diem_vo_hieu === null)
      .sort((a, b) => Number(b.ma_thiet_bi) - Number(a.ma_thiet_bi))
      .map((d) => ({
        device_id: String(d.ma_thiet_bi), app_code: d.ma_ung_dung, provider: d.nha_cung_cap,
        platform: d.nen_tang, session_id: d.ma_phien_dang_nhap, token: d.token, metadata: d.du_lieu_bo_sung,
      }));
    return { rows };
  }
  if (/FROM public\.thietbinhanthongbao\s+WHERE ma_thiet_bi = \$1::bigint AND thoi_diem_vo_hieu IS NULL/i.test(sql)) {
    const d = state.thietbinhanthongbao.find((x) => String(x.ma_thiet_bi) === String(params[0]) && x.thoi_diem_vo_hieu === null);
    return { rows: d ? [{ account_id: String(d.ma_tai_khoan) }] : [] };
  }
  if (/UPDATE public\.thietbinhanthongbao\s+SET thoi_diem_vo_hieu/i.test(sql)) {
    const d = state.thietbinhanthongbao.find((x) => String(x.ma_thiet_bi) === String(params[0]) && String(x.ma_tai_khoan) === String(params[1]) && x.thoi_diem_vo_hieu === null);
    if (!d) return { rows: [], rowCount: 0 };
    d.thoi_diem_vo_hieu = new Date().toISOString();
    d.ly_do_vo_hieu = 'NGUOI_DUNG_TAT';
    d.thoi_diem_cap_nhat = d.thoi_diem_vo_hieu;
    return { rows: [], rowCount: 1 };
  }
  if (/FROM public\.thongbao WHERE ma_tai_khoan = \$1 AND thoi_diem_xoa IS NULL/i.test(sql) && /AS unread_count/i.test(sql)) {
    const accId = String(params[0]);
    const base = state.thongbao.filter((t) => String(t.ma_tai_khoan) === accId && t.thoi_diem_xoa === null);
    let filtered = base;
    if (/thoi_diem_doc IS NULL/i.test(sql.split('AS total')[0])) filtered = filtered.filter((t) => t.thoi_diem_doc === null);
    if (/ma_loai_thong_bao = \$2/i.test(sql)) filtered = filtered.filter((t) => t.ma_loai_thong_bao === params[1]);
    return { rows: [{ total: String(filtered.length), unread_count: String(base.filter((t) => t.thoi_diem_doc === null).length) }] };
  }
  if (/SELECT ma_thong_bao::text AS id, ma_loai_thong_bao AS type/i.test(sql)) {
    const accId = String(params[0]);
    let list = state.thongbao.filter((t) => String(t.ma_tai_khoan) === accId && t.thoi_diem_xoa === null);
    if (/AND thoi_diem_doc IS NULL/i.test(sql)) list = list.filter((t) => t.thoi_diem_doc === null);
    if (/AND ma_loai_thong_bao = \$2/i.test(sql)) list = list.filter((t) => t.ma_loai_thong_bao === params[1]);
    list.sort((a, b) => Date.parse(b.thoi_diem_tao) - Date.parse(a.thoi_diem_tao) || Number(b.ma_thong_bao) - Number(a.ma_thong_bao));
    const limit = Number(params[params.length - 2]);
    const offset = Number(params[params.length - 1]);
    return {
      rows: list.slice(offset, offset + limit).map((t) => ({
        id: String(t.ma_thong_bao), type: t.ma_loai_thong_bao, app_code: t.ma_ung_dung,
        title: t.tieu_de, content: t.noi_dung, data: t.du_lieu, read_at: t.thoi_diem_doc, created_at: t.thoi_diem_tao,
      })),
    };
  }
  if (/SELECT ma_tai_khoan::text AS account_id, thoi_diem_doc AS read_at FROM public\.thongbao WHERE ma_thong_bao = \$1/i.test(sql)) {
    const t = state.thongbao.find((x) => String(x.ma_thong_bao) === String(params[0]) && x.thoi_diem_xoa === null);
    return { rows: t ? [{ account_id: String(t.ma_tai_khoan), read_at: t.thoi_diem_doc }] : [] };
  }
  if (/SELECT public\.fn_danh_dau_da_doc\(/i.test(sql)) {
    const t = state.thongbao.find((x) => String(x.ma_thong_bao) === String(params[0]) && String(x.ma_tai_khoan) === String(params[1]) && x.thoi_diem_xoa === null && x.thoi_diem_doc === null);
    if (!t) return { rows: [{ updated: false }] };
    t.thoi_diem_doc = new Date().toISOString();
    return { rows: [{ updated: true }] };
  }
  if (/SELECT public\.fn_danh_dau_doc_tat_ca\(/i.test(sql)) {
    const [accountId, appCode] = params;
    let marked = 0;
    const now = new Date().toISOString();
    for (const t of state.thongbao) {
      if (String(t.ma_tai_khoan) === String(accountId) && t.thoi_diem_xoa === null && t.thoi_diem_doc === null && (!appCode || t.ma_ung_dung === appCode)) {
        t.thoi_diem_doc = now;
        marked += 1;
      }
    }
    return { rows: [{ marked }] };
  }
  if (/SELECT public\.fn_xoa_thong_bao\(/i.test(sql)) {
    const t = state.thongbao.find((x) => String(x.ma_thong_bao) === String(params[0]) && String(x.ma_tai_khoan) === String(params[1]) && x.thoi_diem_xoa === null);
    if (!t) return { rows: [{ deleted: false }] };
    t.thoi_diem_xoa = new Date().toISOString();
    return { rows: [{ deleted: true }] };
  }
  if (/SELECT ma_tai_khoan::text AS id\s+FROM public\.taikhoan\s+WHERE ma_nguoi = \$1 AND trang_thai_hoat_dong = true/i.test(sql)) {
    return { rows: state.taikhoan.filter((a) => String(a.ma_nguoi) === String(params[0]) && a.trang_thai_hoat_dong).map((a) => ({ id: String(a.ma_tai_khoan) })) };
  }
  if (/^INSERT INTO public\.thongbao\s*\(/i.test(sql)) {
    const [ma_tai_khoan, ma_loai_thong_bao, ma_ung_dung, tieu_de, noi_dung, du_lieu_str] = params;
    const id = nextId('thongbao');
    state.thongbao.push({
      ma_thong_bao: id,
      ma_tai_khoan: String(ma_tai_khoan),
      ma_loai_thong_bao,
      ma_ung_dung: ma_ung_dung ?? null,
      tieu_de,
      noi_dung: noi_dung ?? null,
      du_lieu: du_lieu_str ? JSON.parse(du_lieu_str) : null,
      thoi_diem_doc: null,
      thoi_diem_xoa: null,
      thoi_diem_tao: new Date().toISOString(),
    });
    return { rows: [{ id }] };
  }
  if (/SELECT 1 FROM public\.taikhoan WHERE ma_tai_khoan = \$1$/i.test(sql)) {
    return { rows: state.taikhoan.some((a) => String(a.ma_tai_khoan) === String(params[0])) ? [{ '?column?': 1 }] : [] };
  }

  return undefined;
}

module.exports = { handleAuthAdminSql, buildAccountRow, crypto };
