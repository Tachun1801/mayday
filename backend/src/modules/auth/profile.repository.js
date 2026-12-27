const PERSON_COLUMNS = {
  full_name: 'ho_ten', gender: 'gioi_tinh', hamlet_address: 'dia_chi_so_nha_thon_pho',
  commune_address: 'dia_chi_xa_phuong', city_address: 'dia_chi_tinh_tp',
};
const PATIENT_COLUMNS = {
  career: 'nghe_nghiep', ethnic: 'dan_toc', health_insurance_number: 'bhyt_so_the', health_insurance_validate: 'bhyt_gia_tri_den',
  next_of_kin_name: 'nguoi_nha_ho_ten_dia_chi', next_of_kin_phone: 'nguoi_nha_so_dien_thoai',
};

async function update(client, table, key, id, columns, changes) {
  const fields = Object.keys(changes).filter((field) => Object.hasOwn(columns, field));
  if (!fields.length) return;
  const assignments = fields.map((field, index) => `${columns[field]} = $${index + 1}`);
  await client.query(`UPDATE public.${table} SET ${assignments.join(', ')} WHERE ${key} = $${fields.length + 1}`,
    [...fields.map((field) => changes[field]), id]);
}

function createProfileRepository(pool) {
  return {
    async read(personId) {
      const { rows } = await pool.query(`SELECT n.ho_ten AS full_name, n.so_dien_thoai AS phone, n.gioi_tinh AS gender,
          n.ngay_sinh::text AS birth_date, n.dia_chi_so_nha_thon_pho AS hamlet_address,
          n.dia_chi_xa_phuong AS commune_address, n.dia_chi_tinh_tp AS city_address,
          n.duong_dan_anh_dai_dien AS avatar_path,
          a.trang_thai_hoat_dong AS is_active,
          vt.ten_vai_tro AS role_name, vt.ten_hien_thi AS role_display_name,
          bn.nghe_nghiep AS career, bn.dan_toc AS ethnic, bn.bhyt_so_the AS health_insurance_number,
          bn.bhyt_gia_tri_den::text AS health_insurance_validate, bn.nguoi_nha_ho_ten_dia_chi AS next_of_kin_name,
          bn.nguoi_nha_so_dien_thoai AS next_of_kin_phone,
          (SELECT min(h.thoi_diem_kham_lan_dau) FROM public.hosobenhan h WHERE h.ma_benh_nhan = n.ma_nguoi AND h.trang_thai <> 'cancelled') AS first_visit,
          (SELECT min(v.ngay_kham)::text
             FROM public.hosobenhan h JOIN public.phienkham v ON v.ma_ho_so = h.ma_ho_so AND v.lan_kham_thu = 1
             WHERE h.ma_benh_nhan = bn.ma_benh_nhan AND h.trang_thai <> 'cancelled') AS first_visit_date,
          (SELECT h.ngay_bat_dau_dieu_tri_ngoai_tru::text FROM public.hosobenhan h
             WHERE h.ma_benh_nhan = n.ma_nguoi AND h.trang_thai <> 'cancelled'
             ORDER BY h.ma_ho_so DESC LIMIT 1) AS outpatient_start_date,
          (SELECT h.ngay_ket_thuc_dieu_tri_ngoai_tru::text FROM public.hosobenhan h
             WHERE h.ma_benh_nhan = n.ma_nguoi AND h.trang_thai <> 'cancelled'
             ORDER BY h.ma_ho_so DESC LIMIT 1) AS outpatient_end_date,
          nv.ma_chi_nhanh::text AS branch_id, cn.ten_chi_nhanh AS branch_name,
          nv.ma_khoa_phong::text AS department_id, kp.ten_khoa_phong AS department_name,
          nv.ma_phong_kham::text AS room_id, pk.ten_phong_kham AS room_name
        FROM public.nguoi n
        LEFT JOIN public.taikhoan a ON a.ma_nguoi = n.ma_nguoi
        LEFT JOIN public.vaitro vt ON vt.ma_vai_tro = a.ma_vai_tro
        LEFT JOIN public.benhnhan bn ON bn.ma_benh_nhan = n.ma_nguoi
        LEFT JOIN public.nhanvien nv ON nv.ma_nhan_vien = n.ma_nguoi
        LEFT JOIN public.chinhanh cn ON cn.ma_chi_nhanh = nv.ma_chi_nhanh
        LEFT JOIN public.khoaphong kp ON kp.ma_khoa_phong = nv.ma_khoa_phong
        LEFT JOIN public.phongkham pk ON pk.ma_phong_kham = nv.ma_phong_kham
        WHERE n.ma_nguoi = $1`, [personId]);
      return rows[0] || null;
    },
    async write(client, personId, changes) {
      await update(client, 'nguoi', 'ma_nguoi', personId, PERSON_COLUMNS, changes);
      await update(client, 'benhnhan', 'ma_benh_nhan', personId, PATIENT_COLUMNS, changes);
    },
  };
}

module.exports = { createProfileRepository, PERSON_COLUMNS, PATIENT_COLUMNS };
