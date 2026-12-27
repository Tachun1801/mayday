const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { identifier, invalid } = require('./administration-write.validation');
const { FACILITY_KINDS } = require('./facility.definitions');
const { parseFacilityBody } = require('./facility.validation');
const repository = require('./facility.repository');

const notFound = (what) => new HttpError(404, null, `${what} not found`);
const duplicate = () => new HttpError(409, '3006', 'A resource with the same name already exists');

function createFacilityService(pool) {
  const db = () => { if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable'); return pool; };
  async function transact(operation, { deleting = false, departmentUpdate = false } = {}) {
    try { return await withTransaction(db(), operation); } catch (error) {
      if (error.code === '23505') throw duplicate();
      if (error.code === '23503' || error.code === '23001') {
        const isChildRef = deleting
          || /is still referenced/i.test(error.detail || '')
          || (departmentUpdate && /fk_phong_khoa_cn|fk_nhanvien_khoa_cn|still referenced/i.test(`${error.constraint || ''} ${error.message || ''}`));
        throw isChildRef
          ? new HttpError(409, '2003', 'Resource is still referenced by other data')
          : new HttpError(400, '2003', 'Referenced resource does not exist');
      }
      if (['23514', '23502', '22001'].includes(error.code)) throw invalid();
      throw error;
    }
  }
  return {
    async list(kind, query) {
      const definition = FACILITY_KINDS[kind];
      const filters = {};
      for (const param of Object.keys(definition.filters ?? {})) {
        if (query[param] !== undefined && query[param] !== '') filters[param] = identifier(query[param]);
      }
      const rows = await repository.listFacilities(db(), kind, filters);
      if (rows.length > 1000) throw new Error('Facility list exceeds supported limit');
      return rows;
    },
    async get(kind, rawId) {
      const row = await repository.findFacility(db(), kind, identifier(rawId));
      if (!row) throw notFound(FACILITY_KINDS[kind].label);
      return row;
    },
    async create(kind, body) {
      const definition = FACILITY_KINDS[kind];
      const values = parseFacilityBody(kind, body, true);
      return transact(async (client) => {
        if (kind === 'rooms' && values.ma_khoa_phong != null) {
          const branchId = await repository.findDepartmentBranch(client, values.ma_khoa_phong);
          if (!branchId) throw new HttpError(400, '2003', 'Referenced resource does not exist');
          if (values.ma_chi_nhanh && String(values.ma_chi_nhanh) !== String(branchId)) {
            throw new HttpError(400, '2003', 'Department does not belong to the specified branch');
          }
          values.ma_chi_nhanh = branchId;
        }
        if (definition.uniqueName && await repository.facilityNameTaken(client, kind, values[definition.uniqueName])) throw duplicate();
        return repository.findFacility(client, kind, await repository.insertFacility(client, kind, values));
      });
    },
    async update(kind, rawId, body) {
      const definition = FACILITY_KINDS[kind];
      const id = identifier(rawId), values = parseFacilityBody(kind, body, false);
      return transact(async (client) => {
        if (kind === 'rooms' && values.ma_khoa_phong != null) {
          const current = await repository.findFacility(client, 'rooms', id);
          if (!current) throw notFound(definition.label);
          const deptBranch = await repository.findDepartmentBranch(client, values.ma_khoa_phong);
          if (!deptBranch || String(deptBranch) !== String(current.branch_id)) {
            throw new HttpError(400, '2003', 'Department does not belong to the room branch');
          }
        }
        if (definition.uniqueName && values[definition.uniqueName] !== undefined && await repository.facilityNameTaken(client, kind, values[definition.uniqueName], id)) throw duplicate();
        if (!await repository.updateFacility(client, kind, id, values)) throw notFound(definition.label);
        return repository.findFacility(client, kind, id);
      }, { departmentUpdate: kind === 'departments' });
    },
    async remove(kind, rawId) {
      const id = identifier(rawId);
      await transact(async (client) => {
        const removed = kind === 'departments'
          ? await repository.deleteDepartment(client, id)
          : await repository.deleteFacility(client, kind, id);
        if (!removed) throw notFound(FACILITY_KINDS[kind].label);
      }, { deleting: true });
      return {};
    },
  };
}

module.exports = { createFacilityService };
