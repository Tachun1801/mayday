const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { identifier } = require('./clinical.validation');
const { object, text, invalid } = require('./clinical-write.validation');
const { definitions, createCatalogWriteRepository } = require('./catalog-write.repository');
const drugGroups = ['Khang histamine H1 TH2', 'Sinh hoc/dich', 'Uc che mien dich', 'Corticosteroid toan than', 'Khac'];
function createCatalogWriteService(pool) {
  return async (principal, kind, id, body) => {
    if (!principal?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
    if (!Object.hasOwn(definitions, kind)) throw invalid();
    const definition = definitions[kind];
    if (id === null && !definition.create) throw invalid();
    if (id !== null) id = kind === 'drugs' ? text(id, 50, true).trim() : identifier(id);
    object(body, [...Object.keys(definition.fields), ...(kind === 'drugs' && id === null ? ['ma_thuoc'] : [])]);
    if (!Object.keys(body).length) throw invalid();
    const input = {};
    if (kind === 'drugs' && id === null) input.ma_thuoc = text(body.ma_thuoc, 50, true).trim();
    for (const [field, [max, required]] of Object.entries(definition.fields)) {
      if (!Object.hasOwn(body, field) && (id !== null || !required)) continue;
      if (max === 'boolean') { if (typeof body[field] !== 'boolean') throw invalid(); input[field] = body[field]; }
      else if (max === 'identifier') {
        const raw = body[field];
        if (raw === null) input[field] = null;
        else if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw > 0) input[field] = String(raw);
        else input[field] = identifier(raw);
      } else input[field] = text(body[field], max, required);
    }
    if (kind === 'drugs' && input.nhom_dieu_tri != null && !drugGroups.includes(input.nhom_dieu_tri)) throw invalid();
    if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
    try {
      return await withTransaction(pool, async (client) => {
        const repository = createCatalogWriteRepository(client), branchId = await repository.branch(identifier(String(principal.staff_id)));
        if (!branchId) throw new HttpError(403, '3101', 'Permission denied');
        if (kind === 'rooms' && input.ma_khoa_phong != null && !await repository.departmentInBranch(input.ma_khoa_phong, branchId)) {
          throw invalid();
        }
        if (kind === 'branches' && input.ten_chi_nhanh != null) {
          input.ten_chi_nhanh = input.ten_chi_nhanh.trim();
          if (await repository.branchNameTaken(input.ten_chi_nhanh, id)) {
            throw new HttpError(409, '3006', 'Branch name already exists');
          }
        }
        const result = await repository.save(kind, id, input, branchId);
        if (!result) throw new HttpError(404, null, 'Catalogue resource not found');
        return result;
      });
    } catch (error) {
      if (error.code === '23505') {
        if (kind === 'drugs' && id === null && error.constraint === 'pk_thuoc') {
          throw new HttpError(409, '3006', 'Drug code already exists');
        }
        throw new HttpError(409, '2003', 'Catalogue entry conflicts');
      }
      if (['23503', '23514', '23502', '22001'].includes(error.code)) throw invalid();
      throw error;
    }
  };
}
function createCatalogDeleteService(pool) {
  const deletable = new Set(['drugs', 'wheal-characteristics']);
  return async (principal, kind, rawId) => {
    if (!principal?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
    if (!deletable.has(kind)) throw invalid();
    const id = kind === 'drugs' ? text(rawId, 50, true).trim() : identifier(rawId);
    if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
    try {
      return await withTransaction(pool, async (client) => {
        const repository = createCatalogWriteRepository(client);
        const branchId = await repository.branch(identifier(String(principal.staff_id)));
        if (!branchId) throw new HttpError(403, '3101', 'Permission denied');
        const deleted = await repository.remove(kind, id);
        if (!deleted) throw new HttpError(404, null, 'Catalogue resource not found');
        return { id: deleted.id, deleted: true };
      });
    } catch (error) {
      if (['23503', '23001'].includes(error.code)) {
        throw new HttpError(409, '2003', 'Catalogue entry is still referenced by existing records');
      }
      throw error;
    }
  };
}
module.exports = { createCatalogWriteService, createCatalogDeleteService };
