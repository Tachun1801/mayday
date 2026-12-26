async function listCatalog(db, scope) {
  const values = [];
  const where = ['dang_su_dung = true'];
  if (scope === 'CA_HAI') {
    where.push("pham_vi = 'CA_HAI'");
  } else if (scope) {
    values.push(scope);
    where.push(`pham_vi IN ('CA_HAI', $${values.length})`);
  }
  const { rows } = await db.query(
    `SELECT ma_can_lam_sang AS code, ten AS name, nhom AS "group", pham_vi AS scope,
      cot_ket_qua AS result_columns, mo_ta AS description
     FROM public.danhmuccanlamsang
     WHERE ${where.join(' AND ')}
     ORDER BY nhom NULLS LAST, ma_can_lam_sang`,
    values,
  );
  return rows;
}

async function findRecord(db, recordId) {
  const { rows } = await db.query(
    'SELECT h.ma_ho_so::text AS id, h.ma_benh_nhan::text AS patient_id, h.loai_benh_an AS kind, h.trang_thai AS status FROM public.hosobenhan h WHERE h.ma_ho_so = $1',
    [recordId],
  );
  return rows[0] || null;
}

async function lockRecord(client, recordId) {
  const { rows } = await client.query(
    'SELECT h.ma_ho_so::text AS id, h.ma_benh_nhan::text AS patient_id, h.loai_benh_an AS kind, h.trang_thai AS status FROM public.hosobenhan h WHERE h.ma_ho_so = $1 FOR UPDATE OF h',
    [recordId],
  );
  return rows[0] || null;
}

async function doctorVisitFor(client, recordId, staffId, visitId = null) {
  if (visitId) {
    const { rows } = await client.query(
      'SELECT ma_phien_kham::text AS id FROM public.phienkham WHERE ma_ho_so = $1 AND ma_bac_si = $2 AND ma_phien_kham = $3 LIMIT 1',
      [recordId, staffId, visitId],
    );
    return rows[0] || null;
  }
  const { rows } = await client.query(
    'SELECT ma_phien_kham::text AS id FROM public.phienkham WHERE ma_ho_so = $1 AND ma_bac_si = $2 ORDER BY lan_kham_thu DESC, ma_phien_kham DESC LIMIT 1',
    [recordId, staffId],
  );
  return rows[0] || null;
}

async function isAssignedDoctor(db, recordId, staffId) {
  const { rows } = await db.query(
    'SELECT 1 FROM public.phienkham WHERE ma_ho_so = $1 AND ma_bac_si = $2 LIMIT 1',
    [recordId, staffId],
  );
  return rows.length > 0;
}

async function createLabRequest(client, { visitId, staffId, codes, priority, reason, note }) {
  const { rows } = await client.query(
    'SELECT public.fn_tao_chi_dinh_can_lam_sang($1::bigint, $2::bigint, $3::text[], $4::text, $5::text, $6::text)::text AS id',
    [visitId, staffId, codes, priority, reason, note],
  );
  return rows[0].id;
}

async function findLabRequest(db, labRequestId) {
  const { rows } = await db.query(
    `SELECT c.ma_chi_dinh::text AS id, pk.ma_ho_so::text AS record_id, c.ma_phien_kham::text AS visit_id,
      c.ma_bac_si::text AS doctor_id, c.trang_thai AS status, c.muc_do_uu_tien AS priority,
      c.ly_do_chi_dinh AS reason, c.ghi_chu AS note, c.thoi_diem_chi_dinh AS ordered_at
     FROM public.chidinhcanlamsang c
     JOIN public.phienkham pk ON pk.ma_phien_kham = c.ma_phien_kham
     WHERE c.ma_chi_dinh = $1`,
    [labRequestId],
  );
  return rows[0] || null;
}

async function readLabRequestDetail(db, labRequestId) {
  const header = await findLabRequest(db, labRequestId);
  if (!header) return null;
  const { rows: items } = await db.query(
    `SELECT i.ma_chi_tiet::text AS id, i.ma_chi_dinh::text AS lab_request_id, i.ma_can_lam_sang AS code,
      d.ten AS name, i.trang_thai AS status, i.ma_ket_qua_can_lam_sang::text AS result_id,
      i.thoi_diem_co_ket_qua AS resulted_at, i.ghi_chu AS note
     FROM public.chitietchidinhcanlamsang i
     JOIN public.danhmuccanlamsang d ON d.ma_can_lam_sang = i.ma_can_lam_sang
     WHERE i.ma_chi_dinh = $1
     ORDER BY i.ma_chi_tiet`,
    [labRequestId],
  );
  return {
    lab_request_id: header.id,
    medical_record_id: header.record_id,
    visit_id: header.visit_id,
    doctor_id: header.doctor_id,
    priority: header.priority,
    status: header.status,
    reason: header.reason,
    note: header.note,
    ordered_at: header.ordered_at,
    items,
  };
}

async function listLabRequestsByRecord(db, recordId) {
  const { rows: headers } = await db.query(
    `SELECT v.ma_chi_dinh::text AS id, v.ma_phien_kham::text AS visit_id, v.ma_ho_so::text AS record_id,
      v.ma_bac_si::text AS doctor_id, v.muc_do_uu_tien AS priority, v.trang_thai AS status,
      v.thoi_diem_chi_dinh AS ordered_at, v.so_muc AS item_count, v.so_muc_co_ket_qua AS completed_count,
      v.cac_muc_dang_cho AS pending_codes, c.ly_do_chi_dinh AS reason, c.ghi_chu AS note,
      c.thoi_diem_huy AS cancelled_at, cancel_n.ho_ten AS cancelled_by_name, c.ly_do_huy AS cancel_reason
     FROM public.v_chidinhcanlamsang_tong_quan v
     JOIN public.chidinhcanlamsang c ON c.ma_chi_dinh = v.ma_chi_dinh
     LEFT JOIN public.nguoi cancel_n ON cancel_n.ma_nguoi = c.ma_nguoi_huy
     WHERE v.ma_ho_so = $1
     ORDER BY v.thoi_diem_chi_dinh DESC, v.ma_chi_dinh DESC`,
    [recordId],
  );
  if (!headers.length) return [];
  const ids = headers.map((row) => row.id);
  const { rows: items } = await db.query(
    `SELECT i.ma_chi_tiet::text AS id, i.ma_chi_dinh::text AS lab_request_id, i.ma_can_lam_sang AS code,
      d.ten AS name, i.trang_thai AS status, i.ma_ket_qua_can_lam_sang::text AS result_id,
      i.thoi_diem_co_ket_qua AS resulted_at, i.ghi_chu AS note
     FROM public.chitietchidinhcanlamsang i
     JOIN public.danhmuccanlamsang d ON d.ma_can_lam_sang = i.ma_can_lam_sang
     WHERE i.ma_chi_dinh = ANY($1::bigint[])
     ORDER BY i.ma_chi_tiet`,
    [ids],
  );
  const grouped = new Map();
  for (const item of items) {
    const list = grouped.get(item.lab_request_id) || [];
    list.push(item);
    grouped.set(item.lab_request_id, list);
  }
  return headers.map((header) => ({
    lab_request_id: header.id,
    medical_record_id: header.record_id,
    visit_id: header.visit_id,
    doctor_id: header.doctor_id,
    priority: header.priority,
    status: header.status,
    reason: header.reason ?? null,
    note: header.note ?? null,
    ordered_at: header.ordered_at,
    cancelled_at: header.cancelled_at ?? null,
    cancelled_by_name: header.cancelled_by_name ?? null,
    cancel_reason: header.cancel_reason ?? null,
    item_count: Number(header.item_count || 0),
    completed_count: Number(header.completed_count || 0),
    pending_codes: header.pending_codes || [],
    items: grouped.get(header.id) || [],
  }));
}

async function listLabResultsByRecord(db, recordId) {
  const { rows } = await db.query(
    `SELECT k.ma_ket_qua_can_lam_sang::text AS id, k.ma_phien_kham::text AS visit_id,
      pk.ma_ho_so::text AS record_id, k.loai_ket_qua_can_lam_sang AS kind,
      k.wbc, k.crp, k.ige_toan_phan, k.can_lam_sang_khac_ghi_chu AS note,
      k.xet_nghiem_khac AS other_tests, k.thoi_diem_thuc_hien AS performed_at
     FROM public.ketquacanlamsang k
     JOIN public.phienkham pk ON pk.ma_phien_kham = k.ma_phien_kham
     WHERE pk.ma_ho_so = $1
     ORDER BY k.ma_ket_qua_can_lam_sang DESC`,
    [recordId],
  );
  return rows;
}

async function findLabResultForRecord(db, resultId, recordId) {
  const { rows } = await db.query(
    `SELECT k.ma_ket_qua_can_lam_sang::text AS id, k.ma_phien_kham::text AS visit_id, pk.ma_ho_so::text AS record_id
     FROM public.ketquacanlamsang k
     JOIN public.phienkham pk ON pk.ma_phien_kham = k.ma_phien_kham
     WHERE k.ma_ket_qua_can_lam_sang = $1 AND pk.ma_ho_so = $2`,
    [resultId, recordId],
  );
  return rows[0] || null;
}

async function cancelLabRequest(client, { labRequestId, actorPersonId, reason }) {
  const { rows } = await client.query(
    'SELECT public.fn_huy_chi_dinh($1::bigint, $2::bigint, $3::text) AS cancelled',
    [labRequestId, actorPersonId, reason],
  );
  return rows[0]?.cancelled === true;
}

async function cancelLabItem(client, { labRequestId, code }) {
  const { rows } = await client.query(
    'SELECT public.fn_huy_muc_chi_dinh($1::bigint, $2::text) AS cancelled',
    [labRequestId, code],
  );
  return rows[0]?.cancelled === true;
}

async function linkLabResult(client, { labRequestId, resultId, codes }) {
  const { rows } = await client.query(
    'SELECT public.fn_ghi_ket_qua_chi_dinh($1::bigint, $2::bigint, $3::text[]) AS linked',
    [labRequestId, resultId, codes],
  );
  return Number(rows[0]?.linked || 0);
}

module.exports = {
  listCatalog,
  findRecord,
  lockRecord,
  doctorVisitFor,
  isAssignedDoctor,
  createLabRequest,
  findLabRequest,
  readLabRequestDetail,
  listLabRequestsByRecord,
  listLabResultsByRecord,
  findLabResultForRecord,
  cancelLabRequest,
  cancelLabItem,
  linkLabResult,
};
