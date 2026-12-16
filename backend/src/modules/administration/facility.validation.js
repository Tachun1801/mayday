const { HttpError } = require('../../shared/errors');
const { object } = require('./administration-write.validation');
const { FACILITY_KINDS } = require('./facility.definitions');

const missing = () => new HttpError(400, '2001', 'Missing required parameter');
const unsupported = (field) => new HttpError(400, '2003', `${field} is not supported by the database schema`);

function required(body, fields) { for (const field of fields) if (body[field] == null || body[field] === '') throw missing(); }

// Turns a Sheet-shaped body into { column: value }; refuses fields the schema cannot store.
function parseFacilityBody(kind, body, creating) {
  const definition = FACILITY_KINDS[kind];
  const columns = { ...definition.fields, ...(creating ? definition.createFields ?? {} : {}) };
  object(body, [...Object.keys(columns), ...Object.keys(definition.createFields ?? {}), ...(definition.refused ?? [])]);
  for (const field of definition.refused ?? []) if (Object.hasOwn(body, field)) throw unsupported(field);
  if (!creating && definition.createFields) for (const field of Object.keys(definition.createFields)) if (Object.hasOwn(body, field)) throw unsupported(field);
  if (creating) {
    required(body, definition.createRequired);
    for (const group of definition.createAnyOf ?? []) {
      if (!group.some((field) => body[field] != null && body[field] !== '')) throw missing();
    }
  } else if (!Object.keys(body).length) throw missing();
  const values = {};
  for (const [name, [column, convert]] of Object.entries(columns)) {
    if (Object.hasOwn(body, name)) values[column] = convert(body[name]);
  }
  if (creating) for (const [column, value] of Object.entries(definition.defaults ?? {})) values[column] ??= value;
  return values;
}

module.exports = { parseFacilityBody };
