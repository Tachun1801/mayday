const { HttpError } = require('../../shared/errors');
const { isBigintId } = require('../../shared/ids');
const { branchVisitExists } = require('../clinical/record-access');

async function setActorContext(client, auth) {
  const actorId = auth?.staff_id || auth?.person_id || '';
  await client.query("SELECT set_config('mayday.ma_nguoi', $1::text, true)", [String(actorId)]);
}

function createFormsRepository(pool) {
  return {
    async listTypes() {
      const { rows } = await pool.query(
        'SELECT ma_loai_mau AS code, ten_loai AS name, mo_ta AS description FROM public.danhmucloaimau ORDER BY ma_loai_mau',
      );
      return rows;
    },

    async listTemplates(dbOrFilter, maybeFilter) {
      const db = maybeFilter ? dbOrFilter : pool;
      const { type, status } = maybeFilter || dbOrFilter || {};
      const values = [];
      const where = [];
      let sourceSql;
      if (type === 'BENH_AN') {
        sourceSql = 'public.fn_danh_sach_mau_benh_an()';
      } else if (type) {
        values.push(type);
        where.push(`loai_mau = $${values.length}`);
        sourceSql = 'public.maubieu';
      } else {
        sourceSql = `(
          SELECT * FROM public.maubieu WHERE loai_mau <> 'BENH_AN'
          UNION ALL
          SELECT * FROM public.fn_danh_sach_mau_benh_an()
        ) AS visible_templates`;
      }
      if (status) {
        values.push(status);
        where.push(`trang_thai = $${values.length}`);
      }
      const { rows } = await db.query(
        `SELECT ma_mau::text AS id, ma_code AS code, phien_ban AS version, loai_mau AS type,
          ten_mau AS name, mo_ta AS description, trang_thai AS status,
          pham_vi_chia_se AS visibility,
          ma_nguoi_tao::text AS created_by, thoi_diem_tao AS created_at,
          thoi_diem_cap_nhat AS updated_at, thoi_diem_phat_hanh AS published_at
         FROM ${sourceSql}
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
          pham_vi_chia_se AS visibility,
          ma_nguoi_tao::text AS created_by, thoi_diem_tao AS created_at,
          thoi_diem_cap_nhat AS updated_at, thoi_diem_phat_hanh AS published_at
         FROM public.maubieu WHERE ma_mau = $1${lock ? ' FOR UPDATE' : ''}`,
        [id],
      );
      return rows[0] || null;
    },

    async getTemplateTree(db, id) {
      const { rows } = await db.query(
        `SELECT public.fn_cau_truc_mau(m.ma_mau) AS template,
          m.loai_mau AS type,
          m.trang_thai AS status,
          m.pham_vi_chia_se AS visibility,
          m.ma_nguoi_tao::text AS created_by
         FROM public.maubieu m
         WHERE m.ma_mau = $1`,
        [id],
      );
      const row = rows[0];
      if (!row) return null;
      if (!row.template) {
        if (row.type === 'BENH_AN') {
          throw new HttpError(403, '3103', 'Doctor permission required for this template');
        }
        return null;
      }
      if (row.visibility === undefined && row.created_by === undefined) return row.template;
      return {
        ...row.template,
        pham_vi_chia_se: row.visibility ?? row.template.pham_vi_chia_se ?? null,
        visibility: row.visibility ?? row.template.visibility ?? row.template.pham_vi_chia_se ?? null,
        ma_nguoi_tao: row.created_by ?? row.template.ma_nguoi_tao ?? null,
        created_by: row.created_by ?? row.template.created_by ?? row.template.ma_nguoi_tao ?? null,
      };
    },

    async createTemplate(db, { code, version, type, name, description, createdBy, visibility = null }) {
      const { rows } = await db.query(
        `INSERT INTO public.maubieu (ma_code, phien_ban, loai_mau, ten_mau, mo_ta, ma_nguoi_tao, pham_vi_chia_se)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING ma_mau::text AS id, ma_code AS code, phien_ban AS version, loai_mau AS type,
           ten_mau AS name, mo_ta AS description, trang_thai AS status,
           pham_vi_chia_se AS visibility,
           ma_nguoi_tao::text AS created_by, thoi_diem_tao AS created_at`,
        [code, version, type, name, description, createdBy, visibility],
      );
      return rows[0];
    },

    async updateTemplate(db, id, changes) {
      const cols = { name: 'ten_mau', description: 'mo_ta', visibility: 'pham_vi_chia_se' };
      const fields = Object.keys(changes);
      const sets = fields.map((f, idx) => `${cols[f]} = $${idx + 1}`);
      const values = [...fields.map((f) => changes[f]), id];
      const { rows } = await db.query(
        `UPDATE public.maubieu SET ${sets.join(', ')} WHERE ma_mau = $${values.length}
         RETURNING ma_mau::text AS id, ma_code AS code, phien_ban AS version, loai_mau AS type,
           ten_mau AS name, mo_ta AS description, trang_thai AS status,
           pham_vi_chia_se AS visibility, thoi_diem_cap_nhat AS updated_at`,
        values,
      );
      return rows[0] || null;
    },

    async updateVisibility(db, id, visibility) {
      return this.updateTemplate(db, id, { visibility });
    },

    async copyTemplate(client, sourceId, newCode = null) {
      const { rows } = await client.query(
        'SELECT public.fn_sao_chep_mau_benh_an($1::bigint, $2::text)::text AS id',
        [sourceId, newCode],
      );
      return rows[0]?.id || null;
    },

    async publishTemplate(client, id) {
      await client.query('SELECT public.fn_phat_hanh_mau($1::bigint)', [id]);
    },

    async retireTemplate(client, id) {
      await client.query("UPDATE public.maubieu SET trang_thai = 'NGUNG_DUNG' WHERE ma_mau = $1", [id]);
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
          p.mo_ta AS description, p.thu_tu AS "order", m.trang_thai AS template_status,
          m.loai_mau AS template_type, m.ma_nguoi_tao::text AS template_created_by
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
          q.thu_tu AS "order", q.gia_tri_nho_nhat AS min_value, q.gia_tri_lon_nhat AS max_value,
          q.ma_cau_hoi_cha::text AS parent_question_id, q.dieu_kien_hien_thi AS display_condition,
          m.trang_thai AS template_status, m.loai_mau AS template_type, m.ma_nguoi_tao::text AS template_created_by
         FROM public.cauhoi q JOIN public.maubieu m ON m.ma_mau = q.ma_mau
         WHERE q.ma_cau_hoi = $1${lock ? ' FOR UPDATE OF m' : ''}`,
        [id],
      );
      return rows[0] || null;
    },

    async listTemplateQuestionParents(client, templateId) {
      const { rows } = await client.query(
        'SELECT ma_cau_hoi::text AS id, ma_cau_hoi_cha::text AS parent_id FROM public.cauhoi WHERE ma_mau = $1',
        [templateId],
      );
      return rows;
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

    // Read-only branch scope for nurses: a doctor of the caller's branch has a visit on the record.
    async isBranchVisible(db, recordId, staffId) {
      const { rows } = await db.query(`SELECT 1 FROM public.hosobenhan h WHERE h.ma_ho_so = $1 AND ${branchVisitExists('h', '$2')} LIMIT 1`, [recordId, staffId]);
      return rows.length > 0;
    },

    async isAssignedDoctor(db, recordId, staffId) {
      const { rows } = await db.query(
        'SELECT 1 FROM public.phienkham WHERE ma_ho_so = $1 AND ma_bac_si = $2 LIMIT 1',
        [recordId, staffId],
      );
      return rows.length > 0;
    },

    async isAssignedToPatient(db, patientId, staffId) {
      const { rows } = await db.query(
        'SELECT 1 FROM public.hosobenhan h JOIN public.phienkham pk ON pk.ma_ho_so = h.ma_ho_so WHERE h.ma_benh_nhan = $1 AND pk.ma_bac_si = $2 LIMIT 1',
        [patientId, staffId],
      );
      return rows.length > 0;
    },

    async listRecordAnswers(recordId) {
      const { rows } = await pool.query(
        `SELECT p.ma_phieu::text AS form_id, p.ma_mau::text AS template_id, p.loai_mau AS type,
          p.ma_phien_kham::text AS visit_id,
          p.trang_thai AS status, p.thoi_diem_tao AS created_at, p.thoi_diem_nop AS submitted_at,
          public.fn_doc_cau_tra_loi(p.ma_phieu) AS answers
         FROM public.phieutraloi p
         WHERE p.ma_ho_so = $1
         ORDER BY p.thoi_diem_tao DESC, p.ma_phieu DESC`,
        [recordId],
      );
      if (!rows.length) return rows;
      const templateIds = [...new Set(rows.map((r) => r.template_id).filter(Boolean))];
      if (!templateIds.length) return rows;
      const { rows: qRows } = await pool.query(
        `SELECT pm.ma_mau::text AS template_id, ch.ma_cau_hoi::text AS question_id, ch.ma_code AS question_code, ch.noi_dung AS question_label
         FROM public.phanmau pm
         JOIN public.cauhoi ch ON ch.ma_phan = pm.ma_phan
         WHERE pm.ma_mau = ANY($1::bigint[])`,
        [templateIds],
      );
      if (!qRows.length) return rows;
      const qIds = qRows.map((q) => q.question_id);
      const { rows: optRows } = await pool.query(
        `SELECT lc.ma_cau_hoi::text AS question_id, lc.ma_code AS option_code, lc.noi_dung AS option_label
         FROM public.luachon lc
         WHERE lc.ma_cau_hoi = ANY($1::bigint[])`,
        [qIds],
      );
      const qByTpl = new Map();
      const qCodeById = new Map();
      for (const q of qRows) {
        if (!qByTpl.has(q.template_id)) qByTpl.set(q.template_id, {});
        qByTpl.get(q.template_id)[q.question_code] = q.question_label;
        qCodeById.set(q.question_id, { templateId: q.template_id, code: q.question_code });
      }
      const optByTpl = new Map();
      for (const opt of optRows) {
        const meta = qCodeById.get(opt.question_id);
        if (!meta) continue;
        if (!optByTpl.has(meta.templateId)) optByTpl.set(meta.templateId, {});
        const map = optByTpl.get(meta.templateId);
        if (!map[meta.code]) map[meta.code] = {};
        map[meta.code][opt.option_code] = opt.option_label;
      }
      return rows.map((row) => ({
        ...row,
        ...(qByTpl.has(row.template_id) ? { question_labels: qByTpl.get(row.template_id) } : {}),
        ...(optByTpl.has(row.template_id) ? { option_labels: optByTpl.get(row.template_id) } : {}),
      }));
    },

    async findRecordFormById(client, formId, recordId) {
      const { rows } = await client.query(
        'SELECT ma_phieu::text AS id, ma_mau::text AS template_id, loai_mau AS type, ma_phien_kham::text AS visit_id, trang_thai AS status FROM public.phieutraloi WHERE ma_phieu = $1 AND ma_ho_so = $2 FOR UPDATE',
        [formId, recordId],
      );
      return rows[0] || null;
    },

    async findDraftFormForTemplate(client, recordId, templateId, visitId = null, { matchNullVisit = false } = {}) {
      if (matchNullVisit && visitId == null) {
        const { rows } = await client.query(
          `SELECT ma_phieu::text AS id, ma_mau::text AS template_id, loai_mau AS type, ma_phien_kham::text AS visit_id, trang_thai AS status
           FROM public.phieutraloi
           WHERE ma_ho_so = $1 AND ma_mau = $2 AND trang_thai = 'DANG_TRA_LOI'
             AND ma_phien_kham IS NULL
           ORDER BY ma_phieu DESC LIMIT 1 FOR UPDATE`,
          [recordId, templateId],
        );
        return rows[0] || null;
      }
      const { rows } = await client.query(
        `SELECT ma_phieu::text AS id, ma_mau::text AS template_id, loai_mau AS type, ma_phien_kham::text AS visit_id, trang_thai AS status
         FROM public.phieutraloi
         WHERE ma_ho_so = $1 AND ma_mau = $2 AND trang_thai = 'DANG_TRA_LOI'
           AND ($3::bigint IS NULL OR ma_phien_kham = $3)
         ORDER BY ma_phieu DESC LIMIT 1 FOR UPDATE`,
        [recordId, templateId, visitId],
      );
      return rows[0] || null;
    },

    async findSingleDraftFormForRecord(client, recordId) {
      const { rows } = await client.query(
        `SELECT ma_phieu::text AS id, ma_mau::text AS template_id, loai_mau AS type, ma_phien_kham::text AS visit_id, trang_thai AS status
         FROM public.phieutraloi WHERE ma_ho_so = $1 AND trang_thai = 'DANG_TRA_LOI'
         ORDER BY ma_phieu DESC LIMIT 2 FOR UPDATE`,
        [recordId],
      );
      return rows;
    },

    async findDoctorLatestVisit(client, recordId, staffId) {
      const { rows } = await client.query(
        `SELECT ma_phien_kham::text AS visit_id
         FROM public.phienkham
         WHERE ma_ho_so = $1 AND ma_bac_si = $2
         ORDER BY lan_kham_thu DESC, ma_phien_kham DESC LIMIT 1`,
        [recordId, staffId],
      );
      return rows[0]?.visit_id || null;
    },

    async lockDoctorVisit(client, recordId, visitId, staffId) {
      const { rows } = await client.query(
        `SELECT ma_phien_kham::text AS visit_id
         FROM public.phienkham
         WHERE ma_phien_kham = $1 AND ma_ho_so = $2 AND ma_bac_si = $3
         FOR UPDATE`,
        [visitId, recordId, staffId],
      );
      return rows[0]?.visit_id || null;
    },

    async createRecordForm(client, { templateId, type, patientId, recordId, visitId = null, responderId }) {
      if (visitId != null) {
        const { rows } = await client.query(
          `INSERT INTO public.phieutraloi (ma_mau, loai_mau, ma_benh_nhan, ma_ho_so, ma_phien_kham, ma_nguoi_tra_loi)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING ma_phieu::text AS id, ma_mau::text AS template_id, loai_mau AS type, ma_phien_kham::text AS visit_id, trang_thai AS status`,
          [templateId, type, patientId, recordId, visitId, responderId],
        );
        return rows[0];
      }
      const { rows } = await client.query(
        `INSERT INTO public.phieutraloi (ma_mau, loai_mau, ma_benh_nhan, ma_ho_so, ma_nguoi_tra_loi)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING ma_phieu::text AS id, ma_mau::text AS template_id, loai_mau AS type, trang_thai AS status`,
        [templateId, type, patientId, recordId, responderId],
      );
      return rows[0];
    },

    async resolveAnswersQuestionCodes(client, templateId, answersMap) {
      const numericIds = Object.keys(answersMap).filter((k) => isBigintId(k));
      if (!numericIds.length) return answersMap;
      const params = templateId ? [numericIds, templateId] : [numericIds];
      const { rows } = await client.query(
        `SELECT ma_cau_hoi::text AS id, ma_code AS code
         FROM public.cauhoi
         WHERE ma_cau_hoi = ANY($1::bigint[])${templateId ? ' AND ma_mau = $2' : ''}`,
        params,
      );
      const codeById = new Map(rows.map((r) => [String(r.id), r.code]));
      const resolved = {};
      for (const [key, value] of Object.entries(answersMap)) {
        if (isBigintId(key)) {
          const mapped = codeById.get(key);
          if (!mapped) throw new HttpError(404, '4008', 'Unknown question identifier');
          resolved[mapped] = value;
        } else {
          resolved[key] = value;
        }
      }
      return resolved;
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

    async submitForm(client, formId) {
      await client.query('SELECT public.fn_nop_phieu($1::bigint)', [formId]);
    },

    async createClassificationForm(client, { patientId = null, responderId = null }) {
      const { rows } = await client.query(
        'SELECT public.fn_tao_phieu_phan_loai($1::bigint, $2::bigint)::text AS form_id',
        [patientId, responderId],
      );
      return rows[0]?.form_id || null;
    },

    async submitClassificationForm(client, { formId, suggestedType, ruleVersion }) {
      await client.query(
        'SELECT public.fn_nop_phieu_phan_loai($1::bigint, $2::text, $3::text)',
        [formId, suggestedType, ruleVersion],
      );
    },

    async confirmClassification(client, { formId, recordId, staffId }) {
      await client.query(
        'SELECT public.fn_xac_nhan_phan_loai($1::bigint, $2::bigint, $3::bigint)',
        [formId, recordId, staffId],
      );
    },

    async findClassificationComparison(db, formId) {
      const { rows } = await db.query(
        `SELECT ma_phieu::text AS ma_phieu, ma_ho_so::text AS ma_ho_so, ma_benh_nhan::text AS ma_benh_nhan,
          ma_code_mau, phien_ban_mau, phien_ban_quy_tac, ket_qua_goi_y, ket_qua_bac_si_chot,
          khop, ma_nguoi_xac_nhan::text AS ma_nguoi_xac_nhan, thoi_diem_xac_nhan
         FROM public.v_doi_chieu_phan_loai
         WHERE ma_phieu = $1`,
        [formId],
      );
      return rows[0] || null;
    },

    async listRecordClassifications(db, recordId) {
      const { rows } = await db.query(
        `SELECT ma_phieu::text AS ma_phieu, ma_ho_so::text AS ma_ho_so, ma_benh_nhan::text AS ma_benh_nhan,
          ma_code_mau, phien_ban_mau, phien_ban_quy_tac, ket_qua_goi_y, ket_qua_bac_si_chot,
          khop, ma_nguoi_xac_nhan::text AS ma_nguoi_xac_nhan, thoi_diem_xac_nhan
         FROM public.v_doi_chieu_phan_loai
         WHERE ma_ho_so = $1
         ORDER BY thoi_diem_xac_nhan DESC, ma_phieu DESC`,
        [recordId],
      );
      return rows;
    },
  };
}

module.exports = { createFormsRepository, setActorContext };
