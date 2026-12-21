// SQL for branches/departments/rooms. Every function takes a pool or transaction client; table metadata comes from facility.definitions.js.
const { FACILITY_KINDS } = require('./facility.definitions');

async function findFacility(db, kind, id) {
  const definition = FACILITY_KINDS[kind];
  const from = definition.from ?? `public.${definition.table}`;
  const key = definition.whereKey ?? definition.key;
  return (await db.query(`SELECT ${definition.select} FROM ${from} WHERE ${key} = $1`, [id])).rows[0] || null;
}

async function listFacilities(db, kind, filters = {}) {
  const definition = FACILITY_KINDS[kind];
  const from = definition.from ?? `public.${definition.table}`;
  const values = [];
  const clauses = [];
  for (const [param, column] of Object.entries(definition.filters ?? {})) {
    if (filters[param] !== undefined) {
      values.push(filters[param]);
      clauses.push(`${column} = $${values.length}`);
    }
  }
  const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
  return (await db.query(`SELECT ${definition.select} FROM ${from}${where} ORDER BY ${definition.order} LIMIT 1001`, values)).rows;
}

async function findDepartmentBranch(client, departmentId) {
  const { rows } = await client.query('SELECT ma_chi_nhanh::text AS branch_id FROM public.khoaphong WHERE ma_khoa_phong = $1', [departmentId]);
  return rows[0]?.branch_id ?? null;
}

async function facilityNameTaken(client, kind, name, exceptId = null) {
  const definition = FACILITY_KINDS[kind];
  const text = `SELECT 1 FROM public.${definition.table} WHERE lower(${definition.uniqueName}) = lower($1)`;
  const result = exceptId === null ? await client.query(text, [name]) : await client.query(`${text} AND ${definition.key} <> $2`, [name, exceptId]);
  return result.rows.length > 0;
}

async function insertFacility(client, kind, values) {
  const definition = FACILITY_KINDS[kind];
  const columns = Object.keys(values);
  const { rows } = await client.query(`INSERT INTO public.${definition.table} (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING ${definition.key}::text AS id`, columns.map((column) => values[column]));
  return rows[0].id;
}

async function updateFacility(client, kind, id, values) {
  const definition = FACILITY_KINDS[kind];
  const columns = Object.keys(values);
  const { rowCount } = await client.query(`UPDATE public.${definition.table} SET ${columns.map((column, i) => `${column} = $${i + 1}`).join(', ')} WHERE ${definition.key} = $${columns.length + 1}`, [...columns.map((column) => values[column]), id]);
  return rowCount;
}

async function deleteFacility(client, kind, id) {
  const definition = FACILITY_KINDS[kind];
  return (await client.query(`DELETE FROM public.${definition.table} WHERE ${definition.key} = $1`, [id])).rowCount;
}

async function deleteDepartment(client, id) {
  // Block new foreign-key references while detaching existing rooms and deleting the department.
  const lock = await client.query('SELECT 1 FROM public.khoaphong WHERE ma_khoa_phong = $1 FOR UPDATE', [id]);
  if (!lock.rows.length) return 0;
  await client.query('UPDATE public.phongkham SET ma_khoa_phong = NULL WHERE ma_khoa_phong = $1', [id]);
  return deleteFacility(client, 'departments', id);
}

module.exports = { findFacility, listFacilities, findDepartmentBranch, facilityNameTaken, insertFacility, updateFacility, deleteFacility, deleteDepartment };
