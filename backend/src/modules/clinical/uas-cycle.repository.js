async function lockPatientForCycles(client, patientId) {
  const { rows } = await client.query(
    `SELECT p.ma_benh_nhan::text AS patient_id
      FROM public.benhnhan p
      WHERE p.ma_benh_nhan = $1
      FOR NO KEY UPDATE OF p`,
    [patientId],
  );
  return rows[0] || null;
}

async function findOverlappingCycles(client, patientId, startDate, endDate) {
  const { rows } = await client.query(
    `SELECT c.ma_chu_ky::text AS cycle_id,
        c.ngay_bat_dau::text AS ngay_bat_dau,
        c.ngay_ket_thuc::text AS ngay_ket_thuc,
        c.trang_thai_chu_ky
      FROM public.chukytheodoiuas7 c
      WHERE c.ma_benh_nhan = $1
        AND c.ngay_bat_dau <= $3::date
        AND c.ngay_ket_thuc >= $2::date
      ORDER BY c.ma_chu_ky ASC`,
    [patientId, startDate, endDate],
  );
  return rows;
}

async function insertCycle(client, patientId, startDate, endDate) {
  const { rows } = await client.query(
    `INSERT INTO public.chukytheodoiuas7 (ma_benh_nhan, ngay_bat_dau, ngay_ket_thuc)
      VALUES ($1, $2::date, $3::date)
      RETURNING ma_chu_ky::text AS cycle_id,
        ngay_bat_dau::text AS ngay_bat_dau,
        ngay_ket_thuc::text AS ngay_ket_thuc,
        trang_thai_chu_ky`,
    [patientId, startDate, endDate],
  );
  return rows[0];
}

async function lockOwnedCycle(client, cycleId, patientId) {
  const { rows } = await client.query(
    `SELECT c.ma_chu_ky::text AS cycle_id,
        c.ngay_bat_dau::text AS ngay_bat_dau,
        c.ngay_ket_thuc::text AS ngay_ket_thuc,
        c.trang_thai_chu_ky
      FROM public.chukytheodoiuas7 c
      WHERE c.ma_chu_ky = $1 AND c.ma_benh_nhan = $2
      FOR SHARE OF c`,
    [cycleId, patientId],
  );
  return rows[0] || null;
}

async function findCycleBoundRecord(client, cycleId, patientId) {
  const { rows } = await client.query(
    `SELECT ma_ho_so_man::text AS record_id
      FROM public.nhatkyuashangngay
      WHERE ma_chu_ky = $1 AND ma_benh_nhan = $2 AND ma_ho_so_man IS NOT NULL
      ORDER BY ma_nhat_ky_uas ASC
      LIMIT 1`,
    [cycleId, patientId],
  );
  return rows[0]?.record_id || null;
}

module.exports = {
  lockPatientForCycles,
  findOverlappingCycles,
  insertCycle,
  lockOwnedCycle,
  findCycleBoundRecord,
};
