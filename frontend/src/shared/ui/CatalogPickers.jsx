import { useId, useState } from 'react'
import { useResource } from '../use-resource.js'
import { useSession } from '../session/context.js'
import { hasAllowedAction } from '../../features/auth/session.js'
import { resolvePickerSelection } from './picker-selection.js'

export function RoomPicker({ id: externalId, name = 'room', label = 'Mã phòng khám (không bắt buộc)', defaultValue = '', value: controlledValue, onChange }) {
  const generatedId = useId()
  const inputId = externalId || `${generatedId}-room`
  const selectId = `${inputId}-picker`
  const { session } = useSession()
  const canReadFacilities = hasAllowedAction(session?.user, 'facilities.read')
  const [page, setPage] = useState(1)
  const [internalValue, setInternalValue] = useState(defaultValue || '')
  const [selectedLabel, setSelectedLabel] = useState('')
  const isControlled = controlledValue !== undefined
  const value = isControlled ? controlledValue : internalValue
  function setValue(next, label = '') {
    const val = typeof next === 'function' ? next(value) : next
    if (!isControlled) setInternalValue(val)
    setSelectedLabel(val ? label : '')
    onChange?.(val)
  }
  const state = useResource(`/facilities/rooms?page=${page}&limit=20`, { enabled: canReadFacilities })
  const items = Array.isArray(state.data?.items) ? state.data.items : []
  const total = Number(state.data?.total || 0)

  const useSelectControl = Boolean(canReadFacilities && !state.error && items.length > 0)
  const { selectValue, fallbackOption } = resolvePickerSelection(items, 'ma_phong_kham', value, selectedLabel, '#')

  return <div className="resource-picker">
    {useSelectControl ? (
      <div className="picker-controls">
        <label htmlFor={selectId}>{label}
          <select
            id={selectId}
            name={name}
            value={selectValue}
            onChange={(event) => {
              const nextVal = event.target.value
              const matched = items.find((item) => String(item.ma_phong_kham) === nextVal)
              setValue(nextVal, matched ? `#${matched.ma_phong_kham} · ${matched.ten_phong_kham}` : '')
            }}
          >
            <option value="">{total > 20 ? `-- Không chọn phòng (trang ${page}) --` : '-- Không chọn phòng --'}</option>
            {fallbackOption && (
              <option value={fallbackOption.value}>{fallbackOption.label}</option>
            )}
            {items.map((room) => (
              <option key={room.ma_phong_kham} value={String(room.ma_phong_kham)}>
                #{room.ma_phong_kham} · {room.ten_phong_kham}
              </option>
            ))}
          </select>
        </label>
        {total > 20 && (
          <div className="pagination">
            <button type="button" disabled={page <= 1 || state.loading} onClick={() => setPage((p) => p - 1)}>Trang phòng trước</button>
            <span>Trang {page}</span>
            <button type="button" disabled={page * 20 >= total || state.loading} onClick={() => setPage((p) => p + 1)}>Trang phòng sau</button>
          </div>
        )}
      </div>
    ) : (
      <>
        <label htmlFor={inputId}>{label}
          <input
            id={inputId}
            name={name}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            inputMode="numeric"
            pattern="[1-9][0-9]*"
            placeholder="Để trống nếu chưa chọn phòng"
          />
        </label>
        {!canReadFacilities ? (
          <small>Tài khoản không có quyền xem danh mục phòng khám; có thể để trống trường tùy chọn này.</small>
        ) : state.error ? (
          <small role="status">{state.error} Bạn vẫn có thể để trống hoặc nhập mã phòng hợp lệ.</small>
        ) : null}
      </>
    )}
  </div>
}

export function DrugPicker({ id: externalId, name, defaultValue = '' }) {
  const generatedId = useId()
  const inputId = externalId || `${generatedId}-drug`
  const selectId = `${inputId}-picker`
  const searchId = `${inputId}-search`
  const { session } = useSession()
  const canReadCatalogs = hasAllowedAction(session?.user, 'catalogs.read')
  const [page, setPage] = useState(1)
  const [keyword, setKeyword] = useState('')
  const [value, setValue] = useState(defaultValue || '')
  const [selectedLabel, setSelectedLabel] = useState('')
  const query = new URLSearchParams({ page: String(page), limit: '20' })
  const trimmedKeyword = keyword.trim()
  if (trimmedKeyword) query.set('keyword', trimmedKeyword)
  const state = useResource(`/catalogs/drugs?${query}`, { enabled: canReadCatalogs })
  const items = Array.isArray(state.data?.items) ? state.data.items : []
  const total = Number(state.data?.total || 0)

  const useSelectControl = Boolean(canReadCatalogs && !state.error && (items.length > 0 || Boolean(trimmedKeyword)))
  const { selectValue, fallbackOption } = resolvePickerSelection(items, 'ma_thuoc', value, selectedLabel, '')

  return <div className="resource-picker">
    {!useSelectControl && (
      <label htmlFor={inputId}>Mã thuốc danh mục
        <input
          id={inputId}
          name={name}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          maxLength={50}
        />
      </label>
    )}
    {!canReadCatalogs ? (
      <small>Không có quyền đọc danh mục thuốc; hãy để trống mã thuốc và nhập Tên thuốc bổ sung bên dưới.</small>
    ) : state.error ? (
      <small role="status">{state.error} Có thể nhập Tên thuốc bổ sung bên dưới nếu không tra cứu được danh mục.</small>
    ) : (
      <div className="picker-controls">
        <label htmlFor={searchId}>Tìm trong danh mục thuốc
          <input
            id={searchId}
            type="search"
            value={keyword}
            onChange={(event) => { setKeyword(event.target.value); setPage(1) }}
            placeholder="Lọc mã hoặc tên thuốc"
            maxLength={100}
          />
        </label>
        {useSelectControl && (
          <label htmlFor={selectId}>Chọn thuốc từ danh mục
            <select
              id={selectId}
              name={name}
              value={selectValue}
              onChange={(event) => {
                const nextVal = event.target.value
                const matched = items.find((item) => String(item.ma_thuoc) === nextVal)
                setValue(nextVal)
                setSelectedLabel(matched ? `${matched.ma_thuoc} · ${matched.ten_thuoc}` : '')
              }}
            >
              <option value="">{items.length === 0 ? '-- Không có thuốc khớp từ khóa --' : '-- Không chọn từ danh mục (nhập bổ sung bên dưới) --'}</option>
              {fallbackOption && (
                <option value={fallbackOption.value}>{fallbackOption.label}</option>
              )}
              {items.map((drug) => (
                <option key={drug.ma_thuoc} value={String(drug.ma_thuoc)}>
                  {drug.ma_thuoc} · {drug.ten_thuoc}
                </option>
              ))}
            </select>
          </label>
        )}
        {total > 20 && (
          <div className="pagination">
            <button type="button" disabled={page <= 1 || state.loading} onClick={() => setPage((p) => p - 1)}>Trang thuốc trước</button>
            <span>Trang {page}</span>
            <button type="button" disabled={page * 20 >= total || state.loading} onClick={() => setPage((p) => p + 1)}>Trang thuốc sau</button>
          </div>
        )}
      </div>
    )}
  </div>
}

const CORE_STAFF_ROLE_NAMES = new Set(['admin', 'bac_si', 'dieu_duong'])

export function RolePicker({ id: externalId, name = 'role_id', defaultValue = '', staffOnly = false }) {
  const generatedId = useId()
  const inputId = externalId || `${generatedId}-role`
  const selectId = `${inputId}-picker`
  const { session } = useSession()
  const canReadRoles = hasAllowedAction(session?.user, 'permissions.read')
  const [value, setValue] = useState(defaultValue == null ? '' : String(defaultValue))
  const [selectedLabel, setSelectedLabel] = useState('')
  const state = useResource('/roles', { enabled: canReadRoles })
  const rawItems = Array.isArray(state.data) ? state.data : []
  const items = staffOnly ? rawItems.filter((r) => String(r?.name || '').toLowerCase() !== 'benh_nhan') : rawItems
  const coreRoles = staffOnly ? items.filter((r) => CORE_STAFF_ROLE_NAMES.has(String(r?.name || '').toLowerCase())) : []
  const customRoles = staffOnly ? items.filter((r) => !CORE_STAFF_ROLE_NAMES.has(String(r?.name || '').toLowerCase())) : []

  const useSelectControl = Boolean(canReadRoles && !state.error && items.length > 0)
  const { selectValue, fallbackOption } = resolvePickerSelection(items, 'id', value, selectedLabel, '#')

  return <div className="resource-picker">
    {useSelectControl ? (
      <div className="picker-controls">
        <label htmlFor={selectId}>Vai trò
          <select
            id={selectId}
            name={name}
            required
            value={selectValue}
            onChange={(event) => {
              const nextVal = event.target.value
              const matched = items.find((item) => String(item.id) === nextVal)
              setValue(nextVal)
              setSelectedLabel(matched ? `#${matched.id} · ${matched.display_name || matched.name}` : '')
            }}
          >
            <option value="" disabled>-- Chọn vai trò --</option>
            {fallbackOption && (
              <option value={fallbackOption.value}>{fallbackOption.label}</option>
            )}
            {staffOnly && coreRoles.length > 0 && customRoles.length > 0 ? (
              <>
                <optgroup label="Vai trò chuẩn hệ thống">
                  {coreRoles.map((role) => (
                    <option key={role.id} value={String(role.id)}>
                      #{role.id} · {role.display_name || role.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Vai trò tùy chỉnh">
                  {customRoles.map((role) => (
                    <option key={role.id} value={String(role.id)}>
                      #{role.id} · {role.display_name || role.name}
                    </option>
                  ))}
                </optgroup>
              </>
            ) : (
              items.map((role) => (
                <option key={role.id} value={String(role.id)}>
                  #{role.id} · {role.display_name || role.name}
                </option>
              ))
            )}
          </select>
        </label>
      </div>
    ) : (
      <label htmlFor={inputId}>Mã vai trò
        <input
          id={inputId}
          name={name}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          required
          pattern="[1-9][0-9]*"
          inputMode="numeric"
        />
      </label>
    )}
  </div>
}

export function ProvocationTypePicker({
  id: externalId,
  name = 'loai_nghiem_phap',
  value: controlledValue,
  onValueChange = null,
  onSelectType = null,
  defaultValue = '',
}) {
  const generatedId = useId()
  const inputId = externalId || `${generatedId}-provocation-type`
  const selectId = `${inputId}-picker`
  const { session } = useSession()
  const canReadCatalogs = hasAllowedAction(session?.user, 'catalogs.read')
  const [page, setPage] = useState(1)
  const [internalValue, setInternalValue] = useState(defaultValue == null ? '' : String(defaultValue))
  const [selectedLabel, setSelectedLabel] = useState('')
  const value = controlledValue !== undefined ? String(controlledValue ?? '') : internalValue
  const state = useResource(`/catalogs/provocation-types?page=${page}&limit=20`, { enabled: canReadCatalogs })
  const items = Array.isArray(state.data?.items) ? state.data.items : []
  const total = Number(state.data?.total || 0)

  function updateValue(nextValue) {
    if (controlledValue === undefined) setInternalValue(nextValue)
    onValueChange?.(nextValue)
    const matched = items.find((item) => String(item.ma_nghiem_phap) === String(nextValue)) || null
    setSelectedLabel(matched ? `#${matched.ma_nghiem_phap} · ${matched.ten_nghiem_phap}${matched.la_can_nguyen_khac ? ' (cần ghi tên căn nguyên khác)' : ''}` : '')
    onSelectType?.(matched)
  }

  const useSelectControl = Boolean(canReadCatalogs && !state.error && items.length > 0)
  const { selectValue, fallbackOption } = resolvePickerSelection(items, 'ma_nghiem_phap', value, selectedLabel, '#')

  return <div className="resource-picker">
    {useSelectControl ? (
      <div className="picker-controls">
        <label htmlFor={selectId}>Loại nghiệm pháp
          <select
            id={selectId}
            name={name}
            required
            value={selectValue}
            onChange={(event) => updateValue(event.target.value)}
          >
            <option value="" disabled>-- Chọn loại nghiệm pháp (trang {page}) --</option>
            {fallbackOption && (
              <option value={fallbackOption.value}>{fallbackOption.label}</option>
            )}
            {items.map((item) => (
              <option key={item.ma_nghiem_phap} value={String(item.ma_nghiem_phap)}>
                #{item.ma_nghiem_phap} · {item.ten_nghiem_phap}{item.la_can_nguyen_khac ? ' (cần ghi tên căn nguyên khác)' : ''}
              </option>
            ))}
          </select>
        </label>
        {total > 20 && (
          <div className="pagination">
            <button type="button" disabled={page <= 1 || state.loading} onClick={() => setPage((p) => p - 1)}>Trang nghiệm pháp trước</button>
            <span>Trang {page}</span>
            <button type="button" disabled={page * 20 >= total || state.loading} onClick={() => setPage((p) => p + 1)}>Trang nghiệm pháp sau</button>
          </div>
        )}
      </div>
    ) : (
      <>
        <label htmlFor={inputId}>Mã loại nghiệm pháp
          <input
            id={inputId}
            name={name}
            value={value}
            onChange={(event) => updateValue(event.target.value)}
            required
            pattern="[1-9][0-9]*"
            inputMode="numeric"
            placeholder="Nhập mã loại nghiệm pháp"
          />
        </label>
        {!canReadCatalogs ? (
          <small>Không có quyền đọc danh mục nghiệm pháp; hãy nhập mã loại nghiệm pháp hợp lệ nếu cần.</small>
        ) : state.error ? (
          <small role="status">{state.error} Bạn vẫn có thể nhập mã loại nghiệm pháp hợp lệ.</small>
        ) : null}
      </>
    )}
  </div>
}
