function isPlainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export async function resolveReadbackTarget(data, config, isCurrent) {
  if (!validateReadbackData(data, config)) throw new Error('Dữ liệu đọc lại không đúng cấu trúc dự kiến.')
  const found = typeof config?.findTarget === 'function' ? await config.findTarget(data) : data
  if (!isCurrent()) throw new Error('Bằng chứng đọc lại đã hết hiệu lực.')
  return found
}

function hasValidRowId(item, idField) {
  if (!isPlainObject(item)) return false
  if (!idField) return true
  const raw = item[idField]
  return raw !== undefined && raw !== null && String(raw).trim() !== ''
}

export function validateReadbackData(data, config = null) {
  if (!isPlainObject(data)) return false
  const expectsList = Boolean(config?.paginated || config?.columns || config?.requireItemsArray || typeof config?.findTarget === 'function')
  if (expectsList) {
    if (!Array.isArray(data.items)) return false
    if (data.total !== undefined && (!Number.isFinite(Number(data.total)) || Number(data.total) < 0)) return false
    const idField = config?.idField
    if (data.items.some((item) => !hasValidRowId(item, idField))) return false
  } else {
    if (Object.keys(data).length === 0) return false
    if (config?.expectedIdField && config?.expectedId != null) {
      if (String(data[config.expectedIdField]) !== String(config.expectedId)) return false
    }
  }
  if (typeof config?.validate === 'function' && !config.validate(data)) {
    return false
  }
  return true
}
