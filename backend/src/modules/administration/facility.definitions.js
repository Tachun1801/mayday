// Slide 4 resource definitions: table/column metadata (used by the repository) and field converters (used by validation).
// phongkham links to khoaphong via ma_khoa_phong (same branch enforced by fk_phong_khoa_cn), while description has no column and is refused.
// A room's branch is chosen when it is created (explicitly or derived from department_id) and cannot change later.
const { text, identifier, invalid } = require('./administration-write.validation');

const nullableId = (v) => (v === null ? null : identifier(v));

const FACILITY_KINDS = {
  branches: {
    table: 'chinhanh', key: 'ma_chi_nhanh', label: 'Branch',
    select: 'ma_chi_nhanh::text AS id, ten_chi_nhanh AS name, dia_chi AS address, so_dien_thoai AS phone, trang_thai AS is_active',
    fields: {
      name: ['ten_chi_nhanh', (v) => text(v, 150, true)], address: ['dia_chi', (v) => text(v, 8000, true)],
      phone: ['so_dien_thoai', (v) => text(v, 20, true)], is_active: ['trang_thai', (v) => { if (typeof v !== 'boolean') throw invalid(); return v; }],
    },
    createRequired: ['name', 'address', 'phone'], uniqueName: 'ten_chi_nhanh', order: 'ma_chi_nhanh',
  },
  departments: {
    table: 'khoaphong', key: 'ma_khoa_phong', label: 'Department',
    select: 'ma_khoa_phong::text AS id, ten_khoa_phong AS name, ma_chi_nhanh::text AS branch_id, mo_ta AS description, loai_khoa AS department_type',
    fields: {
      name: ['ten_khoa_phong', (v) => text(v, 150, true)], description: ['mo_ta', (v) => text(v, 8000)],
      branch_id: ['ma_chi_nhanh', identifier], department_type: ['loai_khoa', (v) => text(v, 50, true)],
    },
    createRequired: ['name', 'branch_id'], defaults: { loai_khoa: 'Chuyen khoa' }, filters: { branch_id: 'ma_chi_nhanh' }, order: 'ma_khoa_phong',
  },
  rooms: {
    table: 'phongkham', key: 'ma_phong_kham', label: 'Room',
    from: 'public.phongkham LEFT JOIN public.khoaphong kp ON kp.ma_khoa_phong = phongkham.ma_khoa_phong',
    whereKey: 'phongkham.ma_phong_kham',
    select: 'phongkham.ma_phong_kham::text AS id, phongkham.ten_phong_kham AS name, phongkham.ma_chi_nhanh::text AS branch_id, phongkham.ma_khoa_phong::text AS department_id, kp.ten_khoa_phong AS department_name',
    fields: {
      name: ['ten_phong_kham', (v) => text(v, 150, true)],
      department_id: ['ma_khoa_phong', nullableId],
    },
    createFields: { branch_id: ['ma_chi_nhanh', identifier] },
    createRequired: ['name'],
    createAnyOf: [['branch_id', 'department_id']],
    refused: ['description'],
    filters: { branch_id: 'phongkham.ma_chi_nhanh', department_id: 'phongkham.ma_khoa_phong' },
    order: 'phongkham.ma_phong_kham',
  },
};

module.exports = { FACILITY_KINDS };
