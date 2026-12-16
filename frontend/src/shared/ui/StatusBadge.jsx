const STATUS_META = {
  draft: ['badge-draft', 'Nháp'],
  pending: ['badge-draft', 'Chờ tiếp nhận'],
  in_progress: ['badge-in-progress', 'Đang khám'],
  completed: ['badge-completed', 'Hoàn tất'],
  cancelled: ['badge-cancelled', 'Đã hủy'],
}

export function RecordTypeBadge({ type }) {
  if (!type) return null
  if (type === 'CAP') return <span className="badge badge-type-cap">CAP · Mề đay cấp</span>
  if (type === 'MAN') return <span className="badge badge-type-man">MAN · Mề đay mạn</span>
  if (type === 'TUY_CHINH') return <span className="badge badge-in-progress">TUY_CHINH · Bệnh án theo mẫu</span>
  return <span className="badge badge-draft">{type}</span>
}

export function RecordStatusBadge({ status }) {
  if (!status) return null
  const [cls, label] = STATUS_META[status] || ['badge-draft', status]
  return <span className={`badge ${cls}`}>{label}</span>
}
