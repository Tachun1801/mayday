function createFormsRepository(pool) {
  return {
    async listTypes() {
      const { rows } = await pool.query(
        'SELECT ma_loai_mau AS code, ten_loai AS name, mo_ta AS description FROM public.danhmucloaimau ORDER BY ma_loai_mau',
      );
      return rows;
    },

    async listTemplates({ type, status }) {
      const values = [];
      const where = [];
      if (type) { values.push(type); where.push(`loai_mau = $${values.length}`); }
      if (status) { values.push(status); where.push(`trang_thai = $${values.length}`); }
      const { rows } = await pool.query(
        `SELECT ma_mau::text AS id, ma_code AS code, phien_ban AS version, loai_mau AS type,
          ten_mau AS name, mo_ta AS description, trang_thai AS status,
          ma_nguoi_tao::text AS created_by, thoi_diem_tao AS created_at,
          thoi_diem_cap_nhat AS updated_at, thoi_diem_phat_hanh AS published_at
         FROM public.maubieu
         ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY ma_code, phien_ban DESC`,
        values,
      );
      return rows;
    },

    async findTemplate(db, id, lock = false) {
      const { rows } = await db.query(
        `SELECT ma_mau::text AS id, ma_code AS code, phien_ban AS version, loai_mau AS type,
          ten_mau AS name, mo_ta AS description, trang_thai AS status,
          ma_nguoi_tao::text AS created_by, thoi_diem_tao AS created_at,
          thoi_diem_cap_nhat AS updated_at, thoi_diem_phat_hanh AS published_at
         FROM public.maubieu WHERE ma_mau = $1${lock ? ' FOR UPDATE' : ''}`,
        [id],
      );
      return rows[0] || null;
    },

    async getTemplateTree(db, id) {
      const { rows } = await db.query('SELECT public.fn_cau_truc_mau($1::bigint) AS template', [id]);
      return rows[0]?.template || null;
    },

    async createTemplate(db, { code, version, type, name, description, createdBy }) {
      const { rows } = await db.query(
        `INSERT INTO public.maubieu (ma_code, phien_ban, loai_mau, ten_mau, mo_ta, ma_nguoi_tao)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ma_mau::text AS id, ma_code AS code, phien_ban AS version, loai_mau AS type,
           ten_mau AS name, mo_ta AS description, trang_thai AS status,
           ma_nguoi_tao::text AS created_by, thoi_diem_tao AS created_at`,
        [code, version, type, name, description, createdBy],
      );
      return rows[0];
    },

    async updateTemplate(db, id, changes) {
      const cols = { name: 'ten_mau', description: 'mo_ta' };
      const fields = Object.keys(changes);
      const sets = fields.map((f, idx) => `${cols[f]} = $${idx + 1}`);
      const values = [...fields.map((f) => changes[f]), id];
      const { rows } = await db.query(
        `UPDATE public.maubieu SET ${sets.join(', ')} WHERE ma_mau = $${values.length}
         RETURNING ma_mau::text AS id, ma_code AS code, phien_ban AS version, loai_mau AS type,
           ten_mau AS name, mo_ta AS description, trang_thai AS status, thoi_diem_cap_nhat AS updated_at`,
        values,
      );
      return rows[0] || null;
    },

    async publishTemplate(client, id) {
      await client.query('SELECT public.fn_phat_hanh_mau($1::bigint)', [id]);
    },

    async deleteTemplate(db, id) {
      const { rows } = await db.query('DELETE FROM public.maubieu WHERE ma_mau = $1 RETURNING ma_mau::text AS id', [id]);
      return rows.length > 0;
    },

    async createSection(db, { templateId, title, description, order }) {
      const { rows } = await db.query(
        `INSERT INTO public.phanmau (ma_mau, tieu_de, mo_ta, thu_tu)
         VALUES ($1, $2, $3, $4)
         RETURNING ma_phan::text AS id, ma_mau::text AS template_id, tieu_de AS title, mo_ta AS description, thu_tu AS "order"`,
        [templateId, title, description, order],
      );
      return rows[0];
    },

    async findSection(db, id, lock = false) {
      const { rows } = await db.query(
        `SELECT p.ma_phan::text AS id, p.ma_mau::text AS template_id, p.tieu_de AS title,
          p.mo_ta AS description, p.thu_tu AS "order", m.trang_thai AS template_status
         FROM public.phanmau p JOIN public.maubieu m ON m.ma_mau = p.ma_mau
         WHERE p.ma_phan = $1${lock ? ' FOR UPDATE OF m' : ''}`,
        [id],
      );
      return rows[0] || null;
    },

    async updateSection(db, id, changes) {
      const cols = { title: 'tieu_de', description: 'mo_ta', order: 'thu_tu' };
      const fields = Object.keys(changes);
      const sets = fields.map((f, idx) => `${cols[f]} = $${idx + 1}`);
      const values = [...fields.map((f) => changes[f]), id];
      const { rows } = await db.query(
        `UPDATE public.phanmau SET ${sets.join(', ')} WHERE ma_phan = $${values.length}
         RETURNING ma_phan::text AS id, ma_mau::text AS template_id, tieu_de AS title, mo_ta AS description, thu_tu AS "order"`,
        values,
      );
      return rows[0] || null;
    },

    async deleteSection(db, id) {
      const { rows } = await db.query('DELETE FROM public.phanmau WHERE ma_phan = $1 RETURNING ma_phan::text AS id', [id]);
      return rows.length > 0;
    },

    async createQuestion(client, { templateId, sectionId, code, content, type, required, order, unit, minValue, maxValue, parentQuestionId, displayCondition }) {
      const { rows } = await client.query(
        `INSERT INTO public.cauhoi
          (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu, don_vi,
           gia_tri_nho_nhat, gia_tri_lon_nhat, ma_cau_hoi_cha, dieu_kien_hien_thi)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)
         RETURNING ma_cau_hoi::text AS id, ma_mau::text AS template_id, ma_phan::text AS section_id,
           ma_code AS code, noi_dung AS content, loai_cau_hoi AS type, bat_buoc AS required, thu_tu AS "order"`,
        [templateId, sectionId, code, content, type, required, order, unit, minValue, maxValue, parentQuestionId, displayCondition ? JSON.stringify(displayCondition) : null],
      );
      return rows[0];
    },

    async insertOptions(client, { questionId, questionType, options }) {
      const inserted = [];
      for (const opt of options) {
        const { rows } = await client.query(
          `INSERT INTO public.luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING ma_lua_chon::text AS id, ma_code AS code, noi_dung AS content, thu_tu AS "order"`,
          [questionId, questionType, opt.code, opt.content, opt.order],
        );
        inserted.push(rows[0]);
      }
      return inserted;
    },

    async replaceOptions(client, { questionId, questionType, options }) {
      await client.query('DELETE FROM public.luachon WHERE ma_cau_hoi = $1', [questionId]);
      return this.insertOptions(client, { questionId, questionType, options });
    },

    async findQuestion(db, id, lock = false) {
      const { rows } = await db.query(
        `SELECT q.ma_cau_hoi::text AS id, q.ma_mau::text AS template_id, q.ma_phan::text AS section_id,
          q.ma_code AS code, q.noi_dung AS content, q.loai_cau_hoi AS type, q.bat_buoc AS required,
          q.thu_tu AS "order", m.trang_thai AS template_status
         FROM public.cauhoi q JOIN public.maubieu m ON m.ma_mau = q.ma_mau
         WHERE q.ma_cau_hoi = $1${lock ? ' FOR UPDATE OF m' : ''}`,
        [id],
      );
      return rows[0] || null;
    },

    async updateQuestion(client, id, changes) {
      const cols = {
        content: 'noi_dung',
        required: 'bat_buoc',
        order: 'thu_tu',
        unit: 'don_vi',
        minValue: 'gia_tri_nho_nhat',
        maxValue: 'gia_tri_lon_nhat',
        parentQuestionId: 'ma_cau_hoi_cha',
        displayCondition: 'dieu_kien_hien_thi',
      };
      const fields = Object.keys(changes);
      if (!fields.length) {
        const current = await this.findQuestion(client, id);
        if (!current) return null;
        const clean = { ...current };
        delete clean.template_status;
        return clean;
      }
      const sets = fields.map((f, idx) => (f === 'displayCondition' ? `${cols[f]} = $${idx + 1}::jsonb` : `${cols[f]} = $${idx + 1}`));
      const values = [
        ...fields.map((f) => (f === 'displayCondition' && changes[f] !== null ? JSON.stringify(changes[f]) : changes[f])),
        id,
      ];
      const { rows } = await client.query(
        `UPDATE public.cauhoi SET ${sets.join(', ')} WHERE ma_cau_hoi = $${values.length}
         RETURNING ma_cau_hoi::text AS id, ma_mau::text AS template_id, ma_phan::text AS section_id,
           ma_code AS code, noi_dung AS content, loai_cau_hoi AS type, bat_buoc AS required, thu_tu AS "order"`,
        values,
      );
      return rows[0] || null;
    },

    async deleteQuestion(db, id) {
      const { rows } = await db.query('DELETE FROM public.cauhoi WHERE ma_cau_hoi = $1 RETURNING ma_cau_hoi::text AS id', [id]);
      return rows.length > 0;
    },

    async getClassifyQuestions() {
      const { rows } = await pool.query('SELECT public.fn_bo_cau_hoi_phan_loai() AS template');
      return rows[0]?.template || null;
    },

    async findRecord(db, recordId, lock = false) {
      const { rows } = await db.query(
        `SELECT h.ma_ho_so::text AS id, h.ma_benh_nhan::text AS patient_id, h.trang_thai AS status
         FROM public.hosobenhan h WHERE h.ma_ho_so = $1${lock ? ' FOR UPDATE OF h' : ''}`,
        [recordId],
      );
      return rows[0] || null;
    },

    async isAssignedDoctor(db, recordId, staffId) {
      const { rows } = await db.query(
        'SELECT 1 FROM public.phienkham WHERE ma_ho_so = $1 AND ma_bac_si = $2 LIMIT 1',
        [recordId, staffId],
      );
      return rows.length > 0;
    },

    async listRecordAnswers(recordId) {
      const { rows } = await pool.query(
        `SELECT p.ma_phieu::text AS form_id, p.ma_mau::text AS template_id, p.loai_mau AS type,
          p.trang_thai AS status, p.thoi_diem_tao AS created_at, p.thoi_diem_nop AS submitted_at,
          public.fn_doc_cau_tra_loi(p.ma_phieu) AS answers
         FROM public.phieutraloi p
         WHERE p.ma_ho_so = $1
         ORDER BY p.thoi_diem_tao DESC, p.ma_phieu DESC`,
        [recordId],
      );
      return rows;
    },

    async findRecordFormById(client, formId, recordId) {
      const { rows } = await client.query(
        'SELECT ma_phieu::text AS id, ma_mau::text AS template_id, loai_mau AS type, trang_thai AS status FROM public.phieutraloi WHERE ma_phieu = $1 AND ma_ho_so = $2 FOR UPDATE',
        [formId, recordId],
      );
      return rows[0] || null;
    },

    async findDraftFormForTemplate(client, recordId, templateId) {
      const { rows } = await client.query(
        `SELECT ma_phieu::text AS id, ma_mau::text AS template_id, loai_mau AS type, trang_thai AS status
         FROM public.phieutraloi WHERE ma_ho_so = $1 AND ma_mau = $2 AND trang_thai = 'DANG_TRA_LOI'
         ORDER BY ma_phieu DESC LIMIT 1 FOR UPDATE`,
        [recordId, templateId],
      );
      return rows[0] || null;
    },

    async findSingleDraftFormForRecord(client, recordId) {
      const { rows } = await client.query(
        `SELECT ma_phieu::text AS id, ma_mau::text AS template_id, loai_mau AS type, trang_thai AS status
         FROM public.phieutraloi WHERE ma_ho_so = $1 AND trang_thai = 'DANG_TRA_LOI'
         ORDER BY ma_phieu DESC LIMIT 2 FOR UPDATE`,
        [recordId],
      );
      return rows;
    },

    async createRecordForm(client, { templateId, type, patientId, recordId, responderId }) {
      const { rows } = await client.query(
        `INSERT INTO public.phieutraloi (ma_mau, loai_mau, ma_benh_nhan, ma_ho_so, ma_nguoi_tra_loi)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING ma_phieu::text AS id, ma_mau::text AS template_id, loai_mau AS type, trang_thai AS status`,
        [templateId, type, patientId, recordId, responderId],
      );
      return rows[0];
    },

    async saveAnswers(client, formId, answersMap) {
      const { rows } = await client.query(
        'SELECT public.fn_luu_cau_tra_loi($1::bigint, $2::jsonb) AS saved',
        [formId, JSON.stringify(answersMap)],
      );
      return Number(rows[0]?.saved || 0);
    },

    async readAnswers(client, formId) {
      const { rows } = await client.query(
        'SELECT public.fn_doc_cau_tra_loi($1::bigint) AS answers',
        [formId],
      );
      return rows[0]?.answers || {};
    },
  };
}

module.exports = { createFormsRepository };
