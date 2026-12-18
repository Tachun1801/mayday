export function resolvePickerSelection(items, idKey, rawValue, selectedLabel = '', prefix = '#') {
  const value = rawValue == null ? '' : String(rawValue)
  if (!value) return { selectValue: '', fallbackOption: null }
  const inItems = Array.isArray(items) && items.some((item) => String(item[idKey]) === value)
  if (inItems) return { selectValue: value, fallbackOption: null }
  return {
    selectValue: value,
    fallbackOption: {
      value,
      label: selectedLabel || `${prefix}${value} (đã chọn)`,
    },
  }
}
