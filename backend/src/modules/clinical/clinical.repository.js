const { recordScope, isNurse, branchVisitExists } = require('./record-access');
const { HttpError } = require('../../shared/errors');
const { nameMatchSql, escapeLike } = require('../../shared/name-search');

const FIRST_EXAM_DATE = `(SELECT first_v.ngay_kham::text FROM public.phienkham first_v
  WHERE first_v.ma_ho_so = h.ma_ho_so AND first_v.lan_kham_thu = 1) AS ngay_kham_lan_dau`;

function scope(principal, values, patientColumn) {
  if (!principal?.patient_id && !principal?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
  values.push(principal.patient_id || null, principal.staff_id || null);
  const patient = `$${values.length - 1}::bigint`;
  const staff = `$${values.length}::bigint`;
  // Read-only branch scope for nurses: any patient with a visit by a doctor of the nurse's branch.
  const nurseBranch = isNurse(principal)
    ? ` OR EXISTS (SELECT 1 FROM public.hosobenhan nurse_h WHERE nurse_h.ma_benh_nhan = ${patientColumn} AND ${branchVisitExists('nurse_h', `$${values.length}`)})`
    : '';
  return `(${patientColumn} = ${patient} OR EXISTS (
    SELECT 1 FROM public.hosobenhan scope_h
    JOIN public.phienkham scope_v ON scope_v.ma_ho_so = scope_h.ma_ho_so
    WHERE scope_h.ma_benh_nhan = ${patientColumn} AND scope_v.ma_bac_si = ${staff}
  )${nurseBranch})`;
}

function createClinicalRepository(pool) {
  async function list(select, from, where, values, order, paging) {
    const count = await pool.query(`SELECT count(*)::text AS total ${from} WHERE ${where}`, values);
    const result = await pool.query(`${select} ${from} WHERE ${where} ORDER BY ${order} LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [...values, paging.limit, paging.offset]);
    return { items: result.rows, total: Number(count.rows[0].total), page: paging.page, limit: paging.limit };
  }

  async function patients(principal, paging, search) {
    const values = [];
    let where = scope(principal, values, 'p.ma_benh_nhan');
    if (search) {
      const nameSql = nameMatchSql('n.ho_ten', search, values);
      if (nameSql) {
        values.push(`%${escapeLike(search.trim())}%`);
        where += ` AND (${nameSql} OR n.so_dien_thoai ILIKE $${values.length} ESCAPE '\\')`;
      }
    }
    return list('SELECT p.*, n.ho_ten, n.ngay_sinh::text AS ngay_sinh, n.gioi_tinh, n.so_dien_thoai, n.dia_chi_tinh_tp, n.dia_chi_xa_phuong, n.dia_chi_so_nha_thon_pho, p.bhyt_gia_tri_den::text AS bhyt_gia_tri_den',
      'FROM public.benhnhan p JOIN public.nguoi n ON n.ma_nguoi = p.ma_benh_nhan', where, values, 'p.ma_benh_nhan', paging);
  }

  async function patient(principal, id) {
    const values = [id];
    const where = scope(principal, values, 'p.ma_benh_nhan');
    const result = await pool.query(`SELECT p.*, n.ho_ten, n.ngay_sinh::text AS ngay_sinh, n.gioi_tinh, n.so_dien_thoai, n.dia_chi_tinh_tp, n.dia_chi_xa_phuong, n.dia_chi_so_nha_thon_pho, p.bhyt_gia_tri_den::text AS bhyt_gia_tri_den
      FROM public.benhnhan p JOIN public.nguoi n ON n.ma_nguoi = p.ma_benh_nhan WHERE p.ma_benh_nhan = $1 AND ${where}`, values);
    return result.rows[0] || null;
  }

  async function facilities(principal, kind, paging, filters) {
    if (!principal?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
    const definitions = { branches: ['chinhanh', 'ma_chi_nhanh'], departments: ['khoaphong', 'ma_khoa_phong'], rooms: ['phongkham', 'ma_phong_kham'] };
    const [table, key] = definitions[kind];
    const params = [principal.staff_id];
    let where = 'f.ma_chi_nhanh = (SELECT nv.ma_chi_nhanh FROM public.nhanvien nv WHERE nv.ma_nhan_vien = $1)';
    if (kind === 'rooms') {
      if (filters?.departmentId) {
        params.push(filters.departmentId);
        where += ` AND f.ma_khoa_phong = $${params.length}`;
      }
      return list(
        'SELECT f.*, f.ma_khoa_phong::text AS department_id, kp.ten_khoa_phong, kp.ten_khoa_phong AS department_name',
        'FROM public.phongkham f LEFT JOIN public.khoaphong kp ON kp.ma_khoa_phong = f.ma_khoa_phong',
        where,
        params,
        `f.${key}`,
        paging,
      );
    }
    return list('SELECT f.*', `FROM public.${table} f`, where, params, `f.${key}`, paging);
  }

  async function records(principal, paging) {
    const values = [];
    const where = recordScope(principal, values);
    return list(`SELECT h.*, h.ngay_bat_dau_dieu_tri_ngoai_tru::text AS ngay_bat_dau_dieu_tri_ngoai_tru, h.ngay_ket_thuc_dieu_tri_ngoai_tru::text AS ngay_ket_thuc_dieu_tri_ngoai_tru, EXISTS (SELECT 1 FROM public.phienkham has_v WHERE has_v.ma_ho_so = h.ma_ho_so) AS has_visit, ${FIRST_EXAM_DATE}`,
      'FROM public.hosobenhan h', `h.trang_thai <> 'cancelled' AND ${where}`, values, 'h.ma_ho_so DESC', paging);
  }

  async function patientRecords(principal, patientId, paging) {
    const values = [patientId];
    const where = recordScope(principal, values);
    return list(`SELECT h.*, h.ngay_bat_dau_dieu_tri_ngoai_tru::text AS ngay_bat_dau_dieu_tri_ngoai_tru, h.ngay_ket_thuc_dieu_tri_ngoai_tru::text AS ngay_ket_thuc_dieu_tri_ngoai_tru, EXISTS (SELECT 1 FROM public.phienkham has_v WHERE has_v.ma_ho_so = h.ma_ho_so) AS has_visit, ${FIRST_EXAM_DATE}`,
      'FROM public.hosobenhan h', `h.ma_benh_nhan = $1 AND h.trang_thai <> 'cancelled' AND ${where}`, values, 'h.ma_ho_so DESC', paging);
  }

  async function record(principal, id) {
    const values = [id];
    const where = recordScope(principal, values);
    const { rows } = await pool.query(`SELECT h.*, h.ngay_bat_dau_dieu_tri_ngoai_tru::text AS ngay_bat_dau_dieu_tri_ngoai_tru, h.ngay_ket_thuc_dieu_tri_ngoai_tru::text AS ngay_ket_thuc_dieu_tri_ngoai_tru,
      EXISTS (SELECT 1 FROM public.phienkham has_v WHERE has_v.ma_ho_so = h.ma_ho_so) AS has_visit,
      EXISTS (SELECT 1 FROM public.phienkham assigned_v WHERE assigned_v.ma_ho_so = h.ma_ho_so AND assigned_v.ma_bac_si = $${values.length}::bigint) AS assigned_to_current_doctor,
      ${FIRST_EXAM_DATE}
      FROM public.hosobenhan h WHERE h.ma_ho_so = $1 AND ${where}`, values);
    if (!rows[0]) return null;
    if (rows[0].loai_benh_an === 'TUY_CHINH') {
      return { ...rows[0], chi_tiet: null };
    }
    const subtype = rows[0].loai_benh_an === 'CAP' ? 'benhanmaydaycap' : 'benhanmaydayman';
    const detail = await pool.query(`SELECT detail.* FROM public.${subtype} detail JOIN public.hosobenhan h ON h.ma_ho_so = detail.ma_ho_so WHERE h.ma_ho_so = $1 AND ${where}`, values);
    return { ...rows[0], chi_tiet: detail.rows[0] || null };
  }

  async function visits(principal, id, paging) {
    const values = [id];
    const where = recordScope(principal, values);
    return list('SELECT v.*, v.ngay_kham::text AS ngay_kham, v.ngay_hen_tai_kham::text AS ngay_hen_tai_kham',
      'FROM public.phienkham v JOIN public.hosobenhan h ON h.ma_ho_so = v.ma_ho_so', `h.ma_ho_so = $1 AND ${where}`, values, 'v.lan_kham_thu DESC, v.ma_phien_kham DESC', paging);
  }

  async function visit(principal, recordId, visitId) {
    const values = [recordId, visitId];
    const where = recordScope(principal, values);
    const { rows } = await pool.query(`SELECT v.*, v.ngay_kham::text AS ngay_kham,
      v.ngay_hen_tai_kham::text AS ngay_hen_tai_kham
      FROM public.phienkham v JOIN public.hosobenhan h ON h.ma_ho_so = v.ma_ho_so
      WHERE h.ma_ho_so = $1 AND v.ma_phien_kham = $2 AND ${where}`, values);
    if (!rows[0]) return null;
    if (rows[0].loai_benh_an === 'TUY_CHINH') {
      return { ...rows[0], chi_tiet: null };
    }
    const subtype = rows[0].loai_benh_an === 'CAP' ? 'phienkhamcap' : 'phienkhamman';
    const detail = await pool.query(`SELECT detail.* FROM public.${subtype} detail
      JOIN public.phienkham v ON v.ma_phien_kham = detail.ma_phien_kham
      JOIN public.hosobenhan h ON h.ma_ho_so = v.ma_ho_so
      WHERE h.ma_ho_so = $1 AND v.ma_phien_kham = $2 AND ${where}`, values);
    return { ...rows[0], chi_tiet: detail.rows[0] || null };
  }

  async function clinicalSection(principal, recordId, section, paging) {
    // Each identifier is fixed application code. A request can only choose a
    // known section; it never supplies a SQL table or column identifier.
    const sections = {
      'personal-history': ['tiensubanthan', 'ma_tien_su_ban_than', 'record'],
      'previous-episodes': ['benhsucacdotbenhtruoc', 'ma_tien_su', 'record'],
      'allergy-context': ['hoancanhkhoiphatdiung', 'ma_hoan_canh_khoi_phat', 'record'],
      infections: ['tinhtrangnhiemtrung', 'ma_tinh_trang_nhiem_trung', 'record'],
      vitals: ['dauhieusinhton', 'ma_dau_hieu_sinh_ton', 'visit'],
      'acute-lesions': ['chitiettonthuongcaptinh', 'ma_chi_tiet_ton_thuong_cap_tinh', 'visit'],
      'chronic-lesions': ['chitiettonthuongsanphu', 'ma_chi_tiet_ton_thuong', 'visit'],
    };
    if (!Object.hasOwn(sections, section)) throw new HttpError(400, '2003', 'Invalid clinical section');
    const [table, key, parent] = sections[section];
    const values = [recordId];
    const where = recordScope(principal, values);
    const from = parent === 'record'
      ? `FROM public.${table} detail JOIN public.hosobenhan h ON h.ma_ho_so = detail.ma_ho_so`
      : `FROM public.${table} detail JOIN public.phienkham v ON v.ma_phien_kham = detail.ma_phien_kham JOIN public.hosobenhan h ON h.ma_ho_so = v.ma_ho_so`;
    return list('SELECT detail.*', from, `h.ma_ho_so = $1 AND ${where}`, values, `detail.${key} DESC`, paging);
  }

  async function uas(principal, id, paging) {
    const values = [id];
    // Patient owners retain their whole history, including unlinked legacy
    // entries. Staff may only read scores linked to their assigned record.
    const where = recordScope(principal, values);
    return list('SELECT u.*, u.ngay_cham_diem::text AS ngay_cham_diem, u.ngay_bat_dau_chu_ky::text AS ngay_bat_dau_chu_ky',
      'FROM public.nhatkyuashangngay u LEFT JOIN public.hosobenhan h ON h.ma_ho_so = u.ma_ho_so_man AND h.ma_benh_nhan = u.ma_benh_nhan',
      `u.ma_benh_nhan = $1 AND (u.ma_benh_nhan = $2::bigint OR ${where})`, values, 'u.ngay_cham_diem DESC, u.ma_nhat_ky_uas DESC', paging);
  }

  async function uasCycles(principal, id, paging) {
    if (!principal?.patient_id && !principal?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
    const values = [id, principal.patient_id || null, principal.staff_id || null];
    // Patient owners read their own cycle rows from v_chukytheodoiuas7. Staff
    // only see cycles attached to their assigned records, with HOP_LE counts
    // scoped via EXISTS so multiple visits by the same doctor never multiply rows.
    const assignedCycleEntry = `EXISTS (
      SELECT 1 FROM public.nhatkyuashangngay n
      JOIN public.hosobenhan h ON h.ma_ho_so = n.ma_ho_so_man AND h.ma_benh_nhan = n.ma_benh_nhan
      WHERE n.ma_chu_ky = c.ma_chu_ky AND n.ma_benh_nhan = c.ma_benh_nhan
        AND EXISTS (
          SELECT 1 FROM public.phienkham scope_v
          WHERE scope_v.ma_ho_so = h.ma_ho_so AND scope_v.ma_bac_si = $3::bigint
        )
    )`;
    const scopedValidDays = `(
      SELECT count(*)::smallint
      FROM public.nhatkyuashangngay sc_n
      JOIN public.hosobenhan sc_h ON sc_h.ma_ho_so = sc_n.ma_ho_so_man AND sc_h.ma_benh_nhan = sc_n.ma_benh_nhan
      WHERE sc_n.ma_chu_ky = c.ma_chu_ky AND sc_n.ma_benh_nhan = c.ma_benh_nhan
        AND sc_n.trang_thai_ngay = 'HOP_LE'
        AND EXISTS (
          SELECT 1 FROM public.phienkham scope_v
          WHERE scope_v.ma_ho_so = sc_h.ma_ho_so AND scope_v.ma_bac_si = $3::bigint
        )
    )`;
    return list(
      `SELECT c.ma_chu_ky, c.ma_benh_nhan, c.ngay_bat_dau::text AS ngay_bat_dau, c.ngay_ket_thuc::text AS ngay_ket_thuc,
        c.trang_thai_chu_ky, c.thoi_diem_tao, c.thoi_diem_cap_nhat,
        CASE WHEN c.ma_benh_nhan = $2::bigint THEN c.so_ngay_hop_le ELSE ${scopedValidDays} END AS so_ngay_hop_le`,
      'FROM public.v_chukytheodoiuas7 c',
      `c.ma_benh_nhan = $1 AND (c.ma_benh_nhan = $2::bigint OR ${assignedCycleEntry})`,
      values,
      'c.ngay_bat_dau DESC, c.ma_chu_ky DESC',
      paging,
    );
  }

  async function recordUasCycles(principal, recordId, paging) {
    const values = [recordId];
    const where = recordScope(principal, values);
    const inScopedRecord = `EXISTS (
      SELECT 1 FROM public.nhatkyuashangngay n
      JOIN public.hosobenhan h ON h.ma_ho_so = n.ma_ho_so_man AND h.ma_benh_nhan = n.ma_benh_nhan
      WHERE n.ma_chu_ky = c.ma_chu_ky AND h.ma_ho_so = $1 AND h.loai_benh_an = 'MAN' AND ${where}
    )`;
    const recordValidDays = `(
      SELECT count(*)::smallint
      FROM public.nhatkyuashangngay sc_n
      JOIN public.hosobenhan h ON h.ma_ho_so = sc_n.ma_ho_so_man AND h.ma_benh_nhan = sc_n.ma_benh_nhan
      WHERE sc_n.ma_chu_ky = c.ma_chu_ky AND h.ma_ho_so = $1 AND h.loai_benh_an = 'MAN' AND ${where}
        AND sc_n.trang_thai_ngay = 'HOP_LE'
    )`;
    return list(
      `SELECT c.ma_chu_ky, c.ma_benh_nhan, c.ngay_bat_dau::text AS ngay_bat_dau, c.ngay_ket_thuc::text AS ngay_ket_thuc,
        c.trang_thai_chu_ky, c.thoi_diem_tao, c.thoi_diem_cap_nhat, ${recordValidDays} AS so_ngay_hop_le`,
      'FROM public.v_chukytheodoiuas7 c',
      inScopedRecord,
      values,
      'c.ngay_bat_dau DESC, c.ma_chu_ky DESC',
      paging,
    );
  }

  async function uasAssessments(principal, recordId, paging) {
    const values = [recordId];
    const where = recordScope(principal, values);
    return list(
      `SELECT d.ma_danh_gia_hoat_dong, d.ma_phien_kham_man, d.du_du_lieu_7_ngay, d.ma_nguoi_danh_gia,
        d.thoi_diem_danh_gia, d.hss7_san_phu_khong_dung_thuoc, d.hss7_san_phu_dung_thuoc_deu,
        d.hss7_san_phu_dung_thuoc_khong_deu, d.iss7_ngua_khong_dung_thuoc, d.iss7_ngua_dung_thuoc_deu,
        d.iss7_ngua_dung_thuoc_khong_deu, d.uas7_tong_khong_dung_thuoc, d.uas7_tong_dung_thuoc_deu,
        d.uas7_tong_dung_thuoc_khong_deu, d.ghi_chu, v.ngay_kham::text AS ngay_kham, v.lan_kham_thu`,
      'FROM public.danhgiamucdohoatdongbenh d JOIN public.phienkham v ON v.ma_phien_kham = d.ma_phien_kham_man JOIN public.hosobenhan h ON h.ma_ho_so = v.ma_ho_so',
      `h.ma_ho_so = $1 AND h.loai_benh_an = 'MAN' AND ${where}`,
      values,
      'd.thoi_diem_danh_gia DESC, d.ma_danh_gia_hoat_dong DESC',
      paging,
    );
  }

  async function recordUasCycleSummary(principal, recordId, cycleId) {
    const values = [recordId, cycleId];
    const where = recordScope(principal, values);
    const ownerIdx = values.push(principal.patient_id || null);
    const { rows } = await pool.query(
      `SELECT c.ma_chu_ky::text AS cycle_id,
        h.ma_ho_so::text AS record_id,
        c.ngay_bat_dau::text AS ngay_bat_dau,
        c.ngay_ket_thuc::text AS ngay_ket_thuc,
        c.trang_thai_chu_ky,
        (SELECT count(*)::smallint FROM public.nhatkyuashangngay n1
          WHERE n1.ma_chu_ky = c.ma_chu_ky AND n1.ma_ho_so_man = h.ma_ho_so AND n1.ma_benh_nhan = h.ma_benh_nhan) AS so_ngay_ghi_nhan_trong_ho_so,
        (SELECT count(*)::smallint FROM public.nhatkyuashangngay n2
          WHERE n2.ma_chu_ky = c.ma_chu_ky AND n2.ma_ho_so_man = h.ma_ho_so AND n2.ma_benh_nhan = h.ma_benh_nhan AND n2.trang_thai_ngay = 'HOP_LE') AS so_ngay_hop_le_trong_ho_so,
        (SELECT count(*)::smallint FROM public.nhatkyuashangngay n3
          WHERE n3.ma_chu_ky = c.ma_chu_ky AND n3.ma_ho_so_man = h.ma_ho_so AND n3.ma_benh_nhan = h.ma_benh_nhan AND n3.trang_thai_ngay = 'KHONG_HOP_LE') AS so_ngay_khong_hop_le_trong_ho_so
      FROM public.chukytheodoiuas7 c
      JOIN public.hosobenhan h ON h.ma_benh_nhan = c.ma_benh_nhan
      WHERE h.ma_ho_so = $1 AND c.ma_chu_ky = $2 AND h.loai_benh_an = 'MAN' AND ${where}
        AND (
          h.ma_benh_nhan = $${ownerIdx}::bigint
          OR EXISTS (
            SELECT 1 FROM public.nhatkyuashangngay sc_n
            WHERE sc_n.ma_chu_ky = c.ma_chu_ky AND sc_n.ma_ho_so_man = h.ma_ho_so AND sc_n.ma_benh_nhan = h.ma_benh_nhan
          )
        )`,
      values,
    );
    const header = rows[0];
    if (!header) return null;
    const dayValues = [recordId, cycleId];
    const dayWhere = recordScope(principal, dayValues);
    const { rows: dayRows } = await pool.query(
      `SELECT n.ma_nhat_ky_uas::text AS ma_nhat_ky_uas,
        n.ngay_cham_diem::text AS ngay_cham_diem,
        n.ngay_thu_may_trong_chu_ky,
        n.diem_san_phu_hss,
        n.diem_ngua_iss,
        n.diem_uas_ngay,
        n.trang_thai_ngay,
        n.trang_thai_dung_thuoc
      FROM public.nhatkyuashangngay n
      JOIN public.hosobenhan h ON h.ma_ho_so = n.ma_ho_so_man AND h.ma_benh_nhan = n.ma_benh_nhan
      WHERE h.ma_ho_so = $1 AND n.ma_chu_ky = $2 AND h.loai_benh_an = 'MAN' AND ${dayWhere}
      ORDER BY n.ngay_cham_diem ASC, n.ma_nhat_ky_uas ASC`,
      dayValues,
    );
    const recordedDays = Number(header.so_ngay_ghi_nhan_trong_ho_so || 0);
    const validDays = Number(header.so_ngay_hop_le_trong_ho_so || 0);
    const invalidDays = Number(header.so_ngay_khong_hop_le_trong_ho_so || 0);
    const validEntries = dayRows.filter((row) => row.trang_thai_ngay === 'HOP_LE');
    const sumField = (rowsList, key) => (rowsList.length > 0
      ? rowsList.reduce((acc, row) => acc + Number(row[key] || 0), 0)
      : null);
    const groupBucket = (rowsList) => ({
      so_ngay_hop_le: rowsList.length,
      tong_hss: sumField(rowsList, 'diem_san_phu_hss'),
      tong_iss: sumField(rowsList, 'diem_ngua_iss'),
      tong_uas: sumField(rowsList, 'diem_uas_ngay'),
    });
    const knownGroups = ['KHONG_DUNG_THUOC', 'DUNG_THUOC_DEU', 'DUNG_THUOC_KHONG_DEU'];
    const byMedication = {
      KHONG_DUNG_THUOC: groupBucket(validEntries.filter((row) => row.trang_thai_dung_thuoc === 'KHONG_DUNG_THUOC')),
      DUNG_THUOC_DEU: groupBucket(validEntries.filter((row) => row.trang_thai_dung_thuoc === 'DUNG_THUOC_DEU')),
      DUNG_THUOC_KHONG_DEU: groupBucket(validEntries.filter((row) => row.trang_thai_dung_thuoc === 'DUNG_THUOC_KHONG_DEU')),
      chua_ghi_nhan_thuoc: groupBucket(validEntries.filter((row) => !knownGroups.includes(row.trang_thai_dung_thuoc))),
    };
    const totalHss = sumField(validEntries, 'diem_san_phu_hss');
    const totalIss = sumField(validEntries, 'diem_ngua_iss');
    const totalUas = sumField(validEntries, 'diem_uas_ngay');
    const completeInRecord = validDays === 7 && invalidDays === 0;
    return {
      cycle_id: header.cycle_id,
      record_id: header.record_id,
      ngay_bat_dau: header.ngay_bat_dau,
      ngay_ket_thuc: header.ngay_ket_thuc,
      trang_thai_chu_ky: header.trang_thai_chu_ky,
      so_ngay_ghi_nhan_trong_ho_so: recordedDays,
      so_ngay_hop_le_trong_ho_so: validDays,
      so_ngay_khong_hop_le_trong_ho_so: invalidDays,
      so_ngay_thieu_trong_ho_so: Math.max(0, 7 - validDays),
      du_7_ngay_hop_le_trong_ho_so: completeInRecord,
      tong_hss_hop_le: totalHss,
      tong_iss_hop_le: totalIss,
      tong_uas_hop_le: totalUas,
      uas7_chinh_thuc_trong_ho_so: completeInRecord ? totalUas : null,
      theo_nhom_thuoc: byMedication,
      days: dayRows,
    };
  }

  async function proms(principal, recordId, paging) {
    const values = [recordId];
    const where = recordScope(principal, values);
    return list(
      `SELECT kp.ma_ket_qua_proms, kp.ma_phien_kham_man, v.ngay_kham::text AS ngay_kham, v.lan_kham_thu,
        kp.uct_diem, kp.aect_diem, kp.act_diem_legacy, kp.dlqi_diem, kp.cu_q2ol_diem::text AS cu_q2ol_diem, kp.thoi_diem_cap_nhat`,
      'FROM public.ketquaproms kp JOIN public.phienkham v ON v.ma_phien_kham = kp.ma_phien_kham_man JOIN public.hosobenhan h ON h.ma_ho_so = v.ma_ho_so',
      `h.ma_ho_so = $1 AND h.loai_benh_an = 'MAN' AND ${where}`,
      values,
      'v.lan_kham_thu DESC, kp.ma_ket_qua_proms DESC',
      paging,
    );
  }

  async function aas(principal, recordId, paging) {
    const values = [recordId];
    const where = recordScope(principal, values);
    return list(
      `SELECT a.ma_nhat_ky_aas, a.ma_ho_so_man, a.ma_benh_nhan, a.ngay_theo_doi::text AS ngay_theo_doi,
        a.co_dot_sung_phu, a.thoi_diem_xuat_hien, a.muc_kho_chiu, a.han_che_hoat_dong,
        a.anh_huong_ngoai_hinh, a.do_nang_tong_the, a.diem_aas_ngay, a.thoi_diem_cap_nhat`,
      'FROM public.nhatkyaashangngay a JOIN public.hosobenhan h ON h.ma_ho_so = a.ma_ho_so_man AND h.ma_benh_nhan = a.ma_benh_nhan',
      `h.ma_ho_so = $1 AND h.loai_benh_an = 'MAN' AND ${where}`,
      values,
      'a.ngay_theo_doi DESC, a.ma_nhat_ky_aas DESC',
      paging,
    );
  }

  async function provocationTests(principal, recordId, paging) {
    const values = [recordId];
    const where = recordScope(principal, values);
    const result = await list(
      `SELECT pnp.ma_phien_nghiem_phap, pnp.ma_phien_kham, v.ngay_kham::text AS ngay_kham, v.lan_kham_thu,
        pnp.ngung_khang_histamine, pnp.thoi_gian_ngung_histamine::text AS thoi_gian_ngung_histamine,
        pnp.ngung_corticoid, pnp.thoi_gian_ngung_corticoid::text AS thoi_gian_ngung_corticoid, pnp.thoi_diem_cap_nhat`,
      'FROM public.phiennghiemphapkichthich pnp JOIN public.phienkham v ON v.ma_phien_kham = pnp.ma_phien_kham JOIN public.hosobenhan h ON h.ma_ho_so = v.ma_ho_so',
      `h.ma_ho_so = $1 AND h.loai_benh_an = 'MAN' AND ${where}`,
      values,
      'v.lan_kham_thu DESC, pnp.ma_phien_nghiem_phap DESC',
      paging,
    );
    if (result.items.length) {
      const childValues = [...values, result.items.map((row) => row.ma_phien_nghiem_phap)];
      const children = await pool.query(
        `SELECT ct.ma_chi_tiet_ket_qua_nghiem_phap, ct.ma_phien_nghiem_phap, ct.loai_nghiem_phap,
          l.ten_nghiem_phap, ct.ket_qua, ct.nguong_gia_tri_so::text AS nguong_gia_tri_so,
          ct.nguong_gia_tri_chu, ct.don_vi_do, ct.diem_ngua_nrs, ct.diem_bong_rat_nrs, ct.diem_dau_nrs,
          ct.la_can_nguyen_khac, ct.can_nguyen_khac_ten
        FROM public.chitietketquanghiemphap ct
        JOIN public.loainghiemphap l ON l.ma_nghiem_phap = ct.loai_nghiem_phap
        JOIN public.phiennghiemphapkichthich pnp ON pnp.ma_phien_nghiem_phap = ct.ma_phien_nghiem_phap
        JOIN public.phienkham v ON v.ma_phien_kham = pnp.ma_phien_kham
        JOIN public.hosobenhan h ON h.ma_ho_so = v.ma_ho_so
        WHERE h.ma_ho_so = $1 AND h.loai_benh_an = 'MAN' AND ${where}
          AND ct.ma_phien_nghiem_phap = ANY($${childValues.length}::bigint[])
        ORDER BY ct.ma_chi_tiet_ket_qua_nghiem_phap ASC`,
        childValues,
      );
      result.items = result.items.map((row) => ({
        ...row,
        items: children.rows.filter((item) => String(item.ma_phien_nghiem_phap) === String(row.ma_phien_nghiem_phap)),
      }));
    }
    return result;
  }

  async function prescriptions(principal, id, paging) {
    const values = [id];
    const where = recordScope(principal, values);
    const result = await list('SELECT d.*, d.ngay_ke_don::text AS ngay_ke_don, v.ma_bac_si::text AS ma_bac_si',
      'FROM public.donthuoc d JOIN public.hosobenhan h ON h.ma_ho_so = d.ma_ho_so LEFT JOIN public.phienkham v ON v.ma_phien_kham = d.ma_phien_kham', `h.ma_ho_so = $1 AND ${where}`, values, 'd.ngay_ke_don DESC, d.ma_don_thuoc DESC', paging);
    if (result.items.length) {
      const childValues = [...values, result.items.map((row) => row.ma_don_thuoc)];
      const children = await pool.query(`SELECT item.*, COALESCE(drug.ten_thuoc, item.ten_thuoc_bo_sung) AS ten_thuoc FROM public.chitietdonthuoc item LEFT JOIN public.thuoc drug ON drug.ma_thuoc = item.ma_thuoc JOIN public.donthuoc d ON d.ma_don_thuoc = item.ma_don_thuoc JOIN public.hosobenhan h ON h.ma_ho_so = d.ma_ho_so WHERE h.ma_ho_so = $1 AND ${where} AND item.ma_don_thuoc = ANY($${childValues.length}::bigint[]) ORDER BY item.ma_chi_tiet_don_thuoc`, childValues);
      result.items = result.items.map((row) => ({ ...row, items: children.rows.filter((item) => String(item.ma_don_thuoc) === String(row.ma_don_thuoc)) }));
      const instructions = await pool.query(`SELECT instruction.*, instruction.ngung_tu_ngay::text AS ngung_tu_ngay
        FROM public.chidanngungthuoc instruction JOIN public.donthuoc d ON d.ma_don_thuoc = instruction.ma_don_thuoc
        JOIN public.hosobenhan h ON h.ma_ho_so = d.ma_ho_so
        WHERE h.ma_ho_so = $1 AND ${where} AND d.ma_don_thuoc = ANY($${childValues.length}::bigint[])
        ORDER BY instruction.ma_chi_dan_ngung`, childValues);
      result.items = result.items.map((row) => ({ ...row, stop_instructions: instructions.rows.filter((item) => String(item.ma_don_thuoc) === String(row.ma_don_thuoc)) }));
    }
    return result;
  }

  async function labs(principal, id, paging) {
    const values = [id];
    const where = recordScope(principal, values);
    const result = await list('SELECT k.*',
      'FROM public.ketquacanlamsang k JOIN public.phienkham v ON v.ma_phien_kham = k.ma_phien_kham JOIN public.hosobenhan h ON h.ma_ho_so = v.ma_ho_so', `h.ma_ho_so = $1 AND ${where}`, values, 'k.ma_ket_qua_can_lam_sang DESC', paging);
    if (result.items.length) {
      const childValues = [...values, result.items.map((row) => row.ma_ket_qua_can_lam_sang)];
      const children = await Promise.all(['ketquacanlamsangcap', 'ketquacanlamsangman'].map((table) => pool.query(`SELECT detail.* FROM public.${table} detail JOIN public.ketquacanlamsang k ON k.ma_ket_qua_can_lam_sang = detail.ma_ket_qua_can_lam_sang JOIN public.phienkham v ON v.ma_phien_kham = k.ma_phien_kham JOIN public.hosobenhan h ON h.ma_ho_so = v.ma_ho_so WHERE h.ma_ho_so = $1 AND ${where} AND k.ma_ket_qua_can_lam_sang = ANY($${childValues.length}::bigint[])`, childValues)));
      const details = children.flatMap((child) => child.rows);
      result.items = result.items.map((row) => ({ ...row, chi_tiet: details.find((detail) => String(detail.ma_ket_qua_can_lam_sang) === String(row.ma_ket_qua_can_lam_sang)) || null }));
    }
    return result;
  }

  async function lesionEpisodes(principal, recordId, paging) {
    const values = [recordId], where = recordScope(principal, values);
    return list('SELECT e.*', 'FROM public.dottonthuongda e JOIN public.hosobenhan h ON h.ma_ho_so = e.ma_ho_so_man',
      `h.ma_ho_so = $1 AND ${where}`, values, 'e.thoi_diem_xuat_hien DESC, e.ma_dot_ton_thuong_da DESC', paging);
  }

  async function lesionEpisode(principal, recordId, episodeId) {
    const values = [recordId, episodeId], where = recordScope(principal, values);
    const { rows } = await pool.query(`SELECT e.ma_dot_ton_thuong_da::text AS id FROM public.dottonthuongda e
      JOIN public.hosobenhan h ON h.ma_ho_so = e.ma_ho_so_man
      WHERE h.ma_ho_so = $1 AND e.ma_dot_ton_thuong_da = $2 AND ${where}`, values);
    return rows[0] || null;
  }

  async function lesionChildren(principal, recordId, episodeId, kind, paging) {
    const values = [recordId, episodeId], where = recordScope(principal, values);
    const isPhoto = kind === 'photos';
    const table = isPhoto ? 'anhchuptonthuong' : 'vitritonthuong';
    // Private object paths/URL columns are deliberately absent. Actual image
    // delivery remains gated on an authorized storage adapter.
    const columns = isPhoto
      ? 'a.ma_anh, a.ma_tep_dinh_kem, a.ma_vi_tri_ton_thuong, a.thoi_diem_chup, a.moc_tien_trien, a.diem_ngua_nrs, a.diem_dau_nrs, a.diem_bong_rat_nrs, a.so_luong_not_san, a.chi_so_auas_cuc_bo'
      : 'a.ma_vi_tri_ton_thuong, a.vi_tri_co_the, a.thoi_diem_xuat_hien, a.ten_thuoc_lien_quan';
    return list(`SELECT ${columns}`, `FROM public.${table} a JOIN public.dottonthuongda e ON e.ma_dot_ton_thuong_da = a.ma_dot_ton_thuong_da JOIN public.hosobenhan h ON h.ma_ho_so = e.ma_ho_so_man`,
      `h.ma_ho_so = $1 AND e.ma_dot_ton_thuong_da = $2 AND ${where}`, values, isPhoto ? 'a.thoi_diem_chup DESC, a.ma_anh DESC' : 'a.ma_vi_tri_ton_thuong', paging);
  }

  async function drugs(paging, search) {
    const values = [];
    let where = 'TRUE';
    if (search) {
      values.push(`%${search.replace(/[\\%_]/g, '\\$&')}%`);
      where = "(t.ten_thuoc ILIKE $1 ESCAPE '\\' OR t.ma_thuoc ILIKE $1 ESCAPE '\\')";
    }
    return list('SELECT t.*', 'FROM public.thuoc t', where, values, 't.ma_thuoc', paging);
  }

  async function patientRedFlagScreenings(principal, patientId, paging) {
    const values = [patientId];
    const where = scope(principal, values, 's.ma_benh_nhan');
    return list(`SELECT s.ma_luot_sang_loc, s.ma_benh_nhan, s.phien_ban_bo_cau_hoi,
        s.co_kho_tho_kho_khe_nghen_hong, s.co_chong_mat_tuc_nguc_sap_ngat,
        s.co_sung_moi_luoi_co_hong, s.co_dau_bung_non_lien_tuc,
        s.co_nguy_co_phan_ve, s.ket_qua_dieu_huong,
        s.xac_nhan_muon_goi_cap_cuu, s.da_nhan_nut_goi_cap_cuu,
        s.so_dien_thoai_cap_cuu, s.thoi_diem_nhan_nut_goi, s.thoi_diem_hoan_tat`,
      'FROM public.sanglocbaodongdo s',
      `s.ma_benh_nhan = $1 AND ${where}`, values, 's.thoi_diem_hoan_tat DESC, s.ma_luot_sang_loc DESC', paging);
  }

  const whealCharacteristics = (paging) => list('SELECT d.*', 'FROM public.dacdiemsanphu d', 'TRUE', [], 'd.ma_dac_diem_san_phu', paging);
  return { patients, patient, patientRecords, patientRedFlagScreenings, facilities, records, record, visits, visit, clinicalSection, uas, uasCycles, recordUasCycles, uasAssessments, recordUasCycleSummary, proms, aas, provocationTests, prescriptions, labs, drugs, whealCharacteristics, lesionEpisodes, lesionEpisode, lesionChildren };
}

module.exports = { createClinicalRepository };
