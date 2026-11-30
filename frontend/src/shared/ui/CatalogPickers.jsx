import { useId, useState } from 'react'
import { useResource } from '../use-resource.js'
import { useSession } from '../session/context.js'
import { hasAllowedAction } from '../../features/auth/session.js'

export function RoomPicker({ id: externalId, name = 'room', label = 'Mã phòng khám (không bắt buộc)', defaultValue = '' }) {
  const generatedId = useId()
  const inputId = externalId || `${generatedId}-room`
  const selectId = `${inputId}-picker`
  const { session } = useSession()
  const canReadFacilities = hasAllowedAction(session?.user, 'facilities.read')
  const [page, setPage] = useState(1)
  const [value, setValue] = useState(defaultValue || '')
  const state = useResource(`/facilities/rooms?page=${page}&limit=20`, { enabled: canReadFacilities })
  const items = Array.isArray(state.data?.items) ? state.data.items : []
  const total = Number(state.data?.total || 0)

  return <div className="resource-picker">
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
    ) : items.length > 0 ? (
      <div className="picker-controls">
        <label htmlFor={selectId}>Chọn nhanh phòng thuộc chi nhánh
          <select id={selectId} value={items.some((item) => String(item.ma_phong_kham) === String(value)) ? String(value) : ''} onChange={(event) => setValue(event.target.value)}>
            <option value="">-- Chọn từ danh sách trang {page} --</option>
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
    ) : null}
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
  const query = new URLSearchParams({ page: String(page), limit: '20' })
  if (keyword) query.set('keyword', keyword)
  const state = useResource(`/catalogs/drugs?${query}`, { enabled: canReadCatalogs })
  const items = Array.isArray(state.data?.items) ? state.data.items : []
  const total = Number(state.data?.total || 0)

  return <div className="resource-picker">
    <label htmlFor={inputId}>Mã thuốc danh mục
      <input
        id={inputId}
        name={name}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        maxLength={50}
      />
    </label>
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
            onChange={(event) => { setKeyword(event.target.value.trim()); setPage(1) }}
            placeholder="Lọc mã hoặc tên thuốc"
            maxLength={100}
          />
        </label>
        {items.length > 0 && (
          <label htmlFor={selectId}>Chọn thuốc từ danh mục
            <select id={selectId} value={items.some((item) => String(item.ma_thuoc) === String(value)) ? String(value) : ''} onChange={(event) => setValue(event.target.value)}>
              <option value="">-- Chọn thuốc ở trang {page} --</option>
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

export function RolePicker({ id: externalId, name = 'role_id', defaultValue = '' }) {
  const generatedId = useId()
  const inputId = externalId || `${generatedId}-role`
  const selectId = `${inputId}-picker`
  const { session } = useSession()
  const canReadRoles = hasAllowedAction(session?.user, 'permissions.read')
  const [page, setPage] = useState(1)
  const [value, setValue] = useState(defaultValue == null ? '' : String(defaultValue))
  const state = useResource(`/admin/roles?page=${page}&limit=20`, { enabled: canReadRoles })
  const items = Array.isArray(state.data?.items) ? state.data.items : []
  const total = Number(state.data?.total || 0)

  return <div className="resource-picker">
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
    {canReadRoles && items.length > 0 && (
      <div className="picker-controls">
        <label htmlFor={selectId}>Chọn vai trò từ danh sách
          <select id={selectId} value={items.some((item) => String(item.ma_vai_tro) === String(value)) ? String(value) : ''} onChange={(event) => setValue(event.target.value)}>
            <option value="">-- Chọn vai trò ở trang {page} --</option>
            {items.map((role) => (
              <option key={role.ma_vai_tro} value={String(role.ma_vai_tro)}>
                #{role.ma_vai_tro} · {role.ten_hien_thi || role.ten_vai_tro}
              </option>
            ))}
          </select>
        </label>
        {total > 20 && (
          <div className="pagination">
            <button type="button" disabled={page <= 1 || state.loading} onClick={() => setPage((p) => p - 1)}>Trang vai trò trước</button>
            <span>Trang {page}</span>
            <button type="button" disabled={page * 20 >= total || state.loading} onClick={() => setPage((p) => p + 1)}>Trang vai trò sau</button>
          </div>
        )}
      </div>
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
  const value = controlledValue !== undefined ? String(controlledValue ?? '') : internalValue
  const state = useResource(`/catalogs/provocation-types?page=${page}&limit=20`, { enabled: canReadCatalogs })
  const items = Array.isArray(state.data?.items) ? state.data.items : []
  const total = Number(state.data?.total || 0)

  function updateValue(nextValue) {
    if (controlledValue === undefined) setInternalValue(nextValue)
    onValueChange?.(nextValue)
    const matched = items.find((item) => String(item.ma_nghiem_phap) === String(nextValue)) || null
    onSelectType?.(matched)
  }

  return <div className="resource-picker">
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
    ) : items.length > 0 ? (
      <div className="picker-controls">
        <label htmlFor={selectId}>Chọn loại nghiệm pháp từ danh mục
          <select
            id={selectId}
            value={items.some((item) => String(item.ma_nghiem_phap) === String(value)) ? String(value) : ''}
            onChange={(event) => updateValue(event.target.value)}
          >
            <option value="">-- Chọn loại nghiệm pháp ở trang {page} --</option>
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
    ) : null}
  </div>
}
