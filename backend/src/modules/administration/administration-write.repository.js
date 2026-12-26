const { insertPatientAccount } = require('../auth/signup.repository');
function createAdministrationWriteRepository(client) {
  return {
    async actor(accountId) {
      const { rows } = await client.query(`SELECT a.ma_tai_khoan::text AS account_id, a.ma_nguoi::text AS person_id,
        a.ma_vai_tro::text AS role_id, vt.ten_vai_tro AS role_name, nv.ma_chi_nhanh::text AS branch_id
        FROM public.taikhoan a JOIN public.nhanvien nv ON nv.ma_nhan_vien = a.ma_nguoi
        LEFT JOIN public.vaitro vt ON vt.ma_vai_tro = a.ma_vai_tro
        WHERE a.ma_tai_khoan = $1 AND a.trang_thai_hoat_dong = true FOR SHARE OF a, nv`, [accountId]);
      return rows[0] || null;
    },
    async role(id, exclusive = false) {
      const { rows } = await client.query(`SELECT ma_vai_tro::text AS id, ten_vai_tro AS name FROM public.vaitro WHERE ma_vai_tro = $1 FOR ${exclusive ? 'UPDATE' : 'SHARE'}`, [id]);
      return rows[0] || null;
    },
    async permissions(roleId) {
      const { rows } = await client.query(`SELECT q.ma_quyen_han::text AS id, q.ten_quyen_han AS name
        FROM public.vaitroquyenhan vq JOIN public.quyenhan q ON q.ma_quyen_han = vq.ma_quyen_han
        WHERE vq.ma_vai_tro = $1 ORDER BY q.ma_quyen_han`, [roleId]);
      return rows;
    },
    async permissionIds(ids) {
      const { rows } = await client.query('SELECT ma_quyen_han::text AS id, ten_quyen_han AS name FROM public.quyenhan WHERE ma_quyen_han = ANY($1::bigint[]) FOR SHARE', [ids]);
      return rows;
    },
    async account(id, branchId, { anyBranch = false } = {}) {
      // Global admin manages staff across all branches; other staff remain scoped to own branch + patients.
      if (anyBranch) {
        const { rows } = await client.query(`SELECT a.ma_tai_khoan::text AS account_id, a.ma_nguoi::text AS person_id,
          a.ma_vai_tro::text AS role_id, nv.ma_chi_nhanh::text AS branch_id, (nv.ma_nhan_vien IS NULL) AS is_patient
          FROM public.taikhoan a LEFT JOIN public.nhanvien nv ON nv.ma_nhan_vien = a.ma_nguoi
          LEFT JOIN public.benhnhan bn ON bn.ma_benh_nhan = a.ma_nguoi
          WHERE a.ma_tai_khoan = $1 AND (nv.ma_nhan_vien IS NOT NULL OR bn.ma_benh_nhan IS NOT NULL)
          FOR UPDATE OF a`, [id]);
        return rows[0] || null;
      }
      const { rows } = await client.query(`SELECT a.ma_tai_khoan::text AS account_id, a.ma_nguoi::text AS person_id,
        a.ma_vai_tro::text AS role_id, nv.ma_chi_nhanh::text AS branch_id, (nv.ma_nhan_vien IS NULL) AS is_patient
        FROM public.taikhoan a LEFT JOIN public.nhanvien nv ON nv.ma_nhan_vien = a.ma_nguoi
        LEFT JOIN public.benhnhan bn ON bn.ma_benh_nhan = a.ma_nguoi
        WHERE a.ma_tai_khoan = $1 AND (nv.ma_chi_nhanh = $2 OR (nv.ma_nhan_vien IS NULL AND bn.ma_benh_nhan IS NOT NULL))
        FOR UPDATE OF a`, [id, branchId]);
      return rows[0] || null;
    },
    async roleHasOtherScope(roleId, branchId) {
      // Only flag staff accounts in another branch; patient-only accounts have no branch row.
      const { rows } = await client.query(`SELECT EXISTS (SELECT 1 FROM public.taikhoan a
        JOIN public.nhanvien nv ON nv.ma_nhan_vien = a.ma_nguoi
        WHERE a.ma_vai_tro = $1 AND nv.ma_chi_nhanh IS DISTINCT FROM $2::bigint) AS outside_scope`, [roleId, branchId]);
      return rows[0]?.outside_scope !== false;
    },
    async resolvePlacement(branchId, departmentId = null, roomId = null) {
      if (departmentId == null && roomId == null) return { department_id: null, room_id: null };
      let resolvedDeptId = departmentId ?? null;
      if (roomId != null) {
        const { rows } = await client.query(
          'SELECT ma_phong_kham::text AS id, ma_khoa_phong::text AS department_id FROM public.phongkham WHERE ma_phong_kham = $1 AND ma_chi_nhanh = $2',
          [roomId, branchId],
        );
        const room = rows[0];
        if (!room || !room.department_id) return null;
        if (resolvedDeptId !== null && room.department_id !== String(resolvedDeptId)) return null;
        resolvedDeptId = room.department_id;
      }
      if (resolvedDeptId != null) {
        const { rows } = await client.query(
          'SELECT ma_khoa_phong::text AS id FROM public.khoaphong WHERE ma_khoa_phong = $1 AND ma_chi_nhanh = $2',
          [resolvedDeptId, branchId],
        );
        if (!rows[0]) return null;
      }
      return { department_id: resolvedDeptId, room_id: roomId ?? null };
    },
    async createStaff(input, actor, hash, branchId = actor.branch_id) {
      const placement = await this.resolvePlacement(branchId, input.department_id, input.room_id);
      if (!placement) return null;
      const person = await client.query('INSERT INTO public.nguoi (ho_ten, so_dien_thoai, gioi_tinh) VALUES ($1, $2, $3) RETURNING ma_nguoi::text AS id', [input.full_name, input.phone, input.gender ?? null]);
      const personId = person.rows[0].id;
      if (placement.department_id === null && placement.room_id === null) {
        await client.query('INSERT INTO public.nhanvien (ma_nhan_vien, ma_chi_nhanh) VALUES ($1, $2)', [personId, branchId]);
      } else {
        await client.query('INSERT INTO public.nhanvien (ma_nhan_vien, ma_chi_nhanh, ma_khoa_phong, ma_phong_kham) VALUES ($1, $2, $3, $4)', [personId, branchId, placement.department_id, placement.room_id]);
      }
      const { rows } = await client.query(`INSERT INTO public.taikhoan (ma_nguoi, ma_vai_tro, ten_dang_nhap, mat_khau_ma_hoa, trang_thai_hoat_dong)
        VALUES ($1, $2, $3, $4, $5) RETURNING ma_tai_khoan::text AS account_id`, [personId, input.role_id, input.username, hash, input.is_active !== false]);
      return { account_id: rows[0].account_id, person_id: personId };
    },
    async assignStaff(personId, branchId, departmentId, roomId) {
      await client.query(
        'UPDATE public.nhanvien SET ma_chi_nhanh = $1, ma_khoa_phong = $2, ma_phong_kham = $3 WHERE ma_nhan_vien = $4',
        [branchId, departmentId, roomId, personId],
      );
      return { branch_id: branchId, department_id: departmentId, room_id: roomId };
    },
    async createPatient(input, hash) {
      const created = await insertPatientAccount(client, input.role_id, { ...input, birth_date: null }, hash);
      return { account_id: created.account_id, person_id: created.patient_id };
    },
    async updateAccount(target, changes) {
      if (Object.hasOwn(changes, 'full_name')) await client.query('UPDATE public.nguoi SET ho_ten = $2 WHERE ma_nguoi = $1', [target.person_id, changes.full_name]);
      if (Object.hasOwn(changes, 'gender')) await client.query('UPDATE public.nguoi SET gioi_tinh = $2 WHERE ma_nguoi = $1', [target.person_id, changes.gender]);
      if (Object.hasOwn(changes, 'role_id')) await client.query('UPDATE public.taikhoan SET ma_vai_tro = $2 WHERE ma_tai_khoan = $1', [target.account_id, changes.role_id]);
      if (Object.hasOwn(changes, 'is_active')) await client.query('UPDATE public.taikhoan SET trang_thai_hoat_dong = $2 WHERE ma_tai_khoan = $1', [target.account_id, changes.is_active]);
      return { account_id: target.account_id };
    },
    async createRole(input) {
      const { rows } = await client.query('INSERT INTO public.vaitro (ten_vai_tro, ten_hien_thi, mo_ta_vai_tro) VALUES ($1, $2, $3) RETURNING ma_vai_tro::text AS role_id', [input.ten_vai_tro, input.ten_hien_thi, input.mo_ta_vai_tro]);
      return rows[0];
    },
    async roleHasAccounts(roleId) {
      const { rows } = await client.query('SELECT EXISTS (SELECT 1 FROM public.taikhoan WHERE ma_vai_tro = $1) AS used', [roleId]);
      return rows[0]?.used === true;
    },
    async deleteRole(roleId) {
      await client.query('DELETE FROM public.vaitroquyenhan WHERE ma_vai_tro = $1', [roleId]);
      const { rowCount } = await client.query('DELETE FROM public.vaitro WHERE ma_vai_tro = $1', [roleId]);
      return rowCount > 0;
    },
    async deleteAccount(target) {
      // Order matters: taikhoan -> nhanvien -> nguoi. Any remaining reference (RESTRICT) aborts the whole transaction.
      await client.query('DELETE FROM public.taikhoan WHERE ma_tai_khoan = $1', [target.account_id]);
      await client.query(target.is_patient ? 'DELETE FROM public.benhnhan WHERE ma_benh_nhan = $1' : 'DELETE FROM public.nhanvien WHERE ma_nhan_vien = $1', [target.person_id]);
      await client.query('DELETE FROM public.nguoi WHERE ma_nguoi = $1', [target.person_id]);
    },
    async permission(id) {
      const { rows } = await client.query(`SELECT ma_quyen_han::text AS id, ten_quyen_han AS name, mo_ta AS description
        FROM public.quyenhan WHERE ma_quyen_han = $1 FOR UPDATE`, [id]);
      return rows[0] || null;
    },
    async createPermission(input) {
      const { rows } = await client.query(`INSERT INTO public.quyenhan (ten_quyen_han, mo_ta) VALUES ($1, $2)
        RETURNING ma_quyen_han::text AS id, ten_quyen_han AS name, mo_ta AS description`, [input.name, input.description ?? null]);
      return rows[0];
    },
    async updatePermission(id, changes) {
      const sets = [], values = [];
      if (Object.hasOwn(changes, 'name')) { values.push(changes.name); sets.push(`ten_quyen_han = $${values.length}`); }
      if (Object.hasOwn(changes, 'description')) { values.push(changes.description); sets.push(`mo_ta = $${values.length}`); }
      values.push(id);
      const { rows } = await client.query(`UPDATE public.quyenhan SET ${sets.join(', ')} WHERE ma_quyen_han = $${values.length}
        RETURNING ma_quyen_han::text AS id, ten_quyen_han AS name, mo_ta AS description,
        thoi_diem_tao AS created_at, thoi_diem_cap_nhat AS updated_at`, values);
      return rows[0];
    },
    async deletePermission(id) {
      // fk_vtqh_quyen_han is ON DELETE CASCADE: every role loses this permission.
      await client.query('DELETE FROM public.quyenhan WHERE ma_quyen_han = $1', [id]);
    },
    async grantPermissions(roleId, ids, personId) {
      for (const id of ids) {
        await client.query(`INSERT INTO public.vaitroquyenhan (ma_vai_tro, ma_quyen_han, ma_nguoi_gan) VALUES ($1, $2, $3)
          ON CONFLICT ON CONSTRAINT pk_vai_tro_quyen_han DO NOTHING`, [roleId, id, personId]);
      }
    },
    async revokePermission(roleId, permissionId) {
      const { rowCount } = await client.query('DELETE FROM public.vaitroquyenhan WHERE ma_vai_tro = $1 AND ma_quyen_han = $2', [roleId, permissionId]);
      return rowCount > 0;
    },
    async replacePermissions(roleId, ids, personId) {
      await client.query('DELETE FROM public.vaitroquyenhan WHERE ma_vai_tro = $1', [roleId]);
      for (const id of ids) await client.query('INSERT INTO public.vaitroquyenhan (ma_vai_tro, ma_quyen_han, ma_nguoi_gan) VALUES ($1, $2, $3)', [roleId, id, personId]);
      return { role_id: roleId };
    },
    async updateRoleSessionPolicy(roleId, { refresh_ttl_days, absolute_ttl_days, refresh_ttl_hours, absolute_ttl_hours }) {
      if (refresh_ttl_hours != null && absolute_ttl_hours != null) {
        await client.query(
          `UPDATE public.vaitro
           SET thoi_han_refresh_token = make_interval(hours => $2::int),
               han_tuyet_doi_phien = make_interval(hours => $3::int),
               thoi_diem_cap_nhat = GREATEST(CURRENT_TIMESTAMP, thoi_diem_tao)
           WHERE ma_vai_tro = $1`,
          [roleId, refresh_ttl_hours, absolute_ttl_hours],
        );
        return {
          role_id: roleId,
          refresh_ttl_hours,
          absolute_ttl_hours,
        };
      }
      await client.query(
        `UPDATE public.vaitro
         SET thoi_han_refresh_token = make_interval(days => $2::int),
             han_tuyet_doi_phien = make_interval(days => $3::int),
             thoi_diem_cap_nhat = GREATEST(CURRENT_TIMESTAMP, thoi_diem_tao)
         WHERE ma_vai_tro = $1`,
        [roleId, refresh_ttl_days, absolute_ttl_days],
      );
      return {
        role_id: roleId,
        refresh_ttl_days,
        absolute_ttl_days,
      };
    },
  };
}
module.exports = { createAdministrationWriteRepository };
