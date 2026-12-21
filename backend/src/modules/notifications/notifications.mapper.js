// Sheet `61 GET /notifications` (slide 10, notif01): `data` is an array of notifications. Columns the table does not have
// (`avatar`, `reference_id`) are returned as null; `updated_at` is the last change we can know (read time, else creation).
// `app_code` and `data` stay because the web inbox links to the related record through `data`.
function toSheetNotification(row) {
  const read = row.read_at !== null && row.read_at !== undefined;
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    body: row.content ?? null,
    type: row.type,
    avatar: null,
    reference_id: null,
    is_read: read ? '1' : '0',
    created_at: row.created_at,
    updated_at: read ? row.read_at : row.created_at,
    app_code: row.app_code ?? null,
    data: row.data ?? null,
  };
}

module.exports = { toSheetNotification };
