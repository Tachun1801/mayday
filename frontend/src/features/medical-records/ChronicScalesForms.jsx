import { useEffect, useId, useRef, useState } from 'react'
import { useMutation } from '../../shared/use-mutation.js'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { ProvocationTypePicker } from '../../shared/ui/CatalogPickers.jsx'
import { useExistingEntry } from '../../shared/use-existing-entry.js'
import { FieldDetails } from '../../shared/ui/DataView.jsx'
import { buildPromsPayload, buildProvocationPayload, buildProvocationRecoveryContext, matchProvocationReadback, matchPromsCandidates } from './chronic-scales.js'

export function PromsEntryForm({ path, recordPath, reload, recovery }) {
  const id = useId()
  const [savedProms, setSavedProms] = useState(null)
  const mutation = useMutation(
    `${path}/proms`,
    'POST',
    (result) => {
      if (result && typeof result === 'object') setSavedProms(result)
      reload?.()
    },
    { recovery, kind: 'create' },
  )
  const [error, setError] = useState('')
  const baseRecordPath = recordPath || path.replace(/\/visits\/[^/]+$/, '')

  function submit(event) {
    event.preventDefault()
    try {
      const form = new FormData(event.currentTarget)
      const payload = buildPromsPayload({
        uct_diem: form.get('uct_diem'),
        aect_diem: form.get('aect_diem'),
        act_diem_legacy: form.get('act_diem_legacy'),
        dlqi_diem: form.get('dlqi_diem'),
        cu_q2ol_diem: form.get('cu_q2ol_diem'),
      })
      setError('')
      mutation.save(payload, { visit_id: path.split('/').at(-1), payload })
    } catch (failure) {
      setError(failure.message)
    }
  }

  const readback = {
    path: `${baseRecordPath}/proms`,
    paginated: true,
    mode: 'create',
    idField: 'ma_ket_qua_proms',
    allowConfirmSaved: false,
    unresolvedMessage: 'PROMs không có mã thao tác bền vững. Bản ghi cùng điểm có thể đã tồn tại; chưa thể xác nhận lần gửi vừa rồi. Giữ nguyên bản nháp, liên hệ cơ sở y tế để đối soát; không gửi lại hoặc dùng F5 để thử lại.',
    findTarget: (data) => matchPromsCandidates(data.items, mutation.recovery.context, path.split('/').at(-1)),
    columns: [
      ['ma_ket_qua_proms', 'Mã PROMs'],
      ['uct_diem', 'UCT'],
      ['aect_diem', 'AE-CT'],
      ['dlqi_diem', 'DLQI'],
      ['cu_q2ol_diem', 'CU-Q2oL'],
    ],
  }

  return <details>
    <summary>Nhập thang điểm PROMs (mạn)</summary>
    <form key={mutation.recovery.generation} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Kết quả PROMs trong phiên khám</legend>
        <p>Nhập ít nhất một chỉ số chất lượng cuộc sống / kiểm soát bệnh đã đánh giá.</p>
        <label htmlFor={`${id}-uct`}>UCT (0..16)<input id={`${id}-uct`} name="uct_diem" type="number" min={0} max={16} step={1} /></label>
        <label htmlFor={`${id}-aect`}>AE-CT (0..16)<input id={`${id}-aect`} name="aect_diem" type="number" min={0} max={16} step={1} /></label>
        <label htmlFor={`${id}-act`}>ACT (thang cũ, 0..16)<input id={`${id}-act`} name="act_diem_legacy" type="number" min={0} max={16} step={1} /></label>
        <label htmlFor={`${id}-dlqi`}>DLQI (0..30)<input id={`${id}-dlqi`} name="dlqi_diem" type="number" min={0} max={30} step={1} /></label>
        <label htmlFor={`${id}-cuq2ol`}>CU-Q2oL (tối đa 999.99)<input id={`${id}-cuq2ol`} name="cu_q2ol_diem" type="text" inputMode="decimal" placeholder="VD: 24.50" /></label>
        <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Lưu điểm PROMs'}</button>
      </fieldset>
      {savedProms?.prom_id && <p role="status">Đã lưu kết quả PROMs #{savedProms.prom_id}.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <MutationStatus mutation={mutation} reload={reload} readback={readback} />
    </form>
  </details>
}

function emptyProvocationRow(key) {
  return {
    key,
    loai_nghiem_phap: '',
    la_can_nguyen_khac: null,
    ket_qua: '',
    nguong_gia_tri_so: '',
    nguong_gia_tri_chu: '',
    don_vi_do: '',
    diem_ngua_nrs: '',
    diem_bong_rat_nrs: '',
    diem_dau_nrs: '',
    can_nguyen_khac_ten: '',
  }
}

export function ProvocationTestEntryForm({ path, recordPath, reload, recovery }) {
  const id = useId()
  const hashing = useRef(false)
  const active = useRef(true)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  const [savedProvocation, setSavedProvocation] = useState(null)
  const mutation = useMutation(
    `${path}/provocation-tests`,
    'POST',
    (result) => {
      if (result && typeof result === 'object') setSavedProvocation(result)
      resetDraft()
      reload?.()
    },
    { recovery, kind: 'create' },
  )
  const [error, setError] = useState('')
  const [ngungHistamine, setNgungHistamine] = useState('')
  const [histamineDays, setHistamineDays] = useState('')
  const [ngungCorticoid, setNgungCorticoid] = useState('')
  const [corticoidDays, setCorticoidDays] = useState('')
  const [rows, setRows] = useState(() => [emptyProvocationRow(0)])
  const [seq, setSeq] = useState(1)
  const baseRecordPath = recordPath || path.replace(/\/visits\/[^/]+$/, '')
  const existing = useExistingEntry(`${baseRecordPath}/provocation-tests`, 'ma_phien_kham', path.split('/').at(-1))

  function resetDraft() {
    setNgungHistamine('')
    setHistamineDays('')
    setNgungCorticoid('')
    setCorticoidDays('')
    setRows([emptyProvocationRow(0)])
    setSeq(1)
  }

  function updateRow(rowKey, patch) {
    setRows((current) => current.map((row) => (row.key === rowKey ? { ...row, ...patch } : row)))
  }

  async function submit(event) {
    event.preventDefault()
    if (hashing.current || mutation.pending || mutation.requiresReadback || existing.loading || existing.error || existing.entry || savedProvocation) return
    hashing.current = true
    try {
      const payload = buildProvocationPayload({
        ngungKhangHistamine: ngungHistamine,
        thoiGianNgungHistamine: ngungHistamine === 'true' ? histamineDays : '',
        ngungCorticoid,
        thoiGianNgungCorticoid: ngungCorticoid === 'true' ? corticoidDays : '',
        rows,
      })
      const context = await buildProvocationRecoveryContext(baseRecordPath.split('/').at(-1), path.split('/').at(-1), payload)
      if (!active.current) return
      setError('')
      mutation.save(payload, context)
    } catch (failure) {
      if (active.current) setError(failure.message)
    } finally {
      hashing.current = false
    }
  }

  const readback = {
    path: `${baseRecordPath}/provocation-tests`,
    paginated: true,
    mode: 'create',
    idField: 'ma_phien_nghiem_phap',
    findTarget: (data) => {
      if (mutation.recovery.conflict) {
        const visitKey = String(path.split('/').at(-1))
        return data?.items?.find((row) => String(row.ma_phien_kham) === visitKey) || null
      }
      return matchProvocationReadback(data.items, mutation.recovery.context, baseRecordPath.split('/').at(-1), path.split('/').at(-1))
    },
    apply: (row) => {
      setSavedProvocation({ provocation_id: row.ma_phien_nghiem_phap })
      existing.retry()
    },
    onConfirmed: resetDraft,
    onConflictResolved: resetDraft,
    columns: [
      ['ma_phien_nghiem_phap', 'Mã phiên nghiệm pháp'],
      ['ma_phien_kham', 'Mã phiên'],
      ['ngung_khang_histamine', 'Ngừng histamine'],
      ['ngung_corticoid', 'Ngừng corticoid'],
    ],
  }

  return <details>
    <summary>Nhập phiên nghiệm pháp kích thích (mạn)</summary>
    {existing.loading && <p role="status">Đang kiểm tra bản ghi đã lưu…</p>}
    {existing.error && <p role="alert">{existing.error} <button type="button" onClick={existing.retry}>Kiểm tra lại</button></p>}
    {existing.entry && <><p role="status">Phiên khám đã có kết quả nghiệm pháp #{existing.entry.ma_phien_nghiem_phap}.</p>
      <FieldDetails record={existing.entry} fields={[
        ['ngung_khang_histamine', 'Ngừng histamine'], ['ngung_corticoid', 'Ngừng corticoid'],
      ]} />
      <p>Xem đầy đủ trong mục kết quả nghiệm pháp đã lưu phía dưới.</p></>}
    <form key={mutation.recovery.generation} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback || existing.loading || Boolean(existing.error) || Boolean(existing.entry) || Boolean(savedProvocation)} hidden={Boolean(existing.entry || savedProvocation) && !mutation.requiresReadback}>
        <legend>Điều kiện trước nghiệm pháp (1 phiên / 1 lần khám mạn)</legend>
        <label htmlFor={`${id}-stop-histamine`}>Đã ngừng kháng histamine
          <select
            id={`${id}-stop-histamine`}
            name="ngung_khang_histamine"
            value={ngungHistamine}
            onChange={(event) => {
              const next = event.target.value
              setNgungHistamine(next)
              if (next !== 'true') setHistamineDays('')
            }}
          >
            <option value="">Chưa ghi nhận</option>
            <option value="true">Có</option>
            <option value="false">Không</option>
          </select>
        </label>
        <label htmlFor={`${id}-histamine-days`}>Thời gian ngừng histamine (ngày)
          <input
            id={`${id}-histamine-days`}
            name="thoi_gian_ngung_histamine"
            type="text"
            inputMode="decimal"
            value={histamineDays}
            disabled={ngungHistamine !== 'true'}
            onChange={(event) => setHistamineDays(event.target.value)}
            placeholder="VD: 14"
          />
        </label>
        <label htmlFor={`${id}-stop-corticoid`}>Đã ngừng corticoid
          <select
            id={`${id}-stop-corticoid`}
            name="ngung_corticoid"
            value={ngungCorticoid}
            onChange={(event) => {
              const next = event.target.value
              setNgungCorticoid(next)
              if (next !== 'true') setCorticoidDays('')
            }}
          >
            <option value="">Chưa ghi nhận</option>
            <option value="true">Có</option>
            <option value="false">Không</option>
          </select>
        </label>
        <label htmlFor={`${id}-corticoid-days`}>Thời gian ngừng corticoid (ngày)
          <input
            id={`${id}-corticoid-days`}
            name="thoi_gian_ngung_corticoid"
            type="text"
            inputMode="decimal"
            value={corticoidDays}
            disabled={ngungCorticoid !== 'true'}
            onChange={(event) => setCorticoidDays(event.target.value)}
            placeholder="VD: 7"
          />
        </label>

        {rows.map((row, index) => {
          const hasNum = String(row.nguong_gia_tri_so).trim() !== ''
          const hasText = String(row.nguong_gia_tri_chu).trim() !== ''
          const disableOtherCause = row.la_can_nguyen_khac === false
          return <fieldset key={row.key}>
            <legend>Nghiệm pháp {index + 1}</legend>
            <ProvocationTypePicker
              id={`${id}-type-${row.key}`}
              name={`loai_nghiem_phap_${row.key}`}
              value={row.loai_nghiem_phap}
              onValueChange={(nextVal) => updateRow(row.key, { loai_nghiem_phap: nextVal })}
              onSelectType={(matched) => {
                if (!matched) {
                  updateRow(row.key, { la_can_nguyen_khac: null })
                  return
                }
                const isOther = Boolean(matched.la_can_nguyen_khac)
                updateRow(row.key, {
                  la_can_nguyen_khac: isOther,
                  ...(isOther ? {} : { can_nguyen_khac_ten: '' }),
                })
              }}
            />
            <label htmlFor={`${id}-result-${row.key}`}>Kết quả
              <select
                id={`${id}-result-${row.key}`}
                name={`ket_qua_${row.key}`}
                value={row.ket_qua}
                onChange={(event) => updateRow(row.key, { ket_qua: event.target.value })}
              >
                <option value="">Chưa ghi nhận</option>
                <option value="Duong tinh">Dương tính (Duong tinh)</option>
                <option value="Am tinh">Âm tính (Am tinh)</option>
              </select>
            </label>
            <label htmlFor={`${id}-num-${row.key}`}>Ngưỡng giá trị số
              <input
                id={`${id}-num-${row.key}`}
                name={`nguong_gia_tri_so_${row.key}`}
                type="text"
                inputMode="decimal"
                value={row.nguong_gia_tri_so}
                disabled={hasText}
                onChange={(event) => updateRow(row.key, { nguong_gia_tri_so: event.target.value, ...(event.target.value.trim() ? { nguong_gia_tri_chu: '' } : {}) })}
                placeholder="VD: 15.5"
              />
            </label>
            <label htmlFor={`${id}-text-${row.key}`}>Ngưỡng giá trị chữ (dùng thay ngưỡng số)
              <input
                id={`${id}-text-${row.key}`}
                name={`nguong_gia_tri_chu_${row.key}`}
                type="text"
                value={row.nguong_gia_tri_chu}
                disabled={hasNum}
                onChange={(event) => updateRow(row.key, { nguong_gia_tri_chu: event.target.value, ...(event.target.value.trim() ? { nguong_gia_tri_so: '' } : {}) })}
                maxLength={8000}
              />
            </label>
            <label htmlFor={`${id}-unit-${row.key}`}>Đơn vị đo (bắt buộc nếu có ngưỡng; gợi ý: phut, kg, nm, diem)
              <input
                id={`${id}-unit-${row.key}`}
                name={`don_vi_do_${row.key}`}
                type="text"
                value={row.don_vi_do}
                onChange={(event) => updateRow(row.key, { don_vi_do: event.target.value })}
                maxLength={30}
                placeholder="phut / kg / nm / diem / degC"
              />
            </label>
            <label htmlFor={`${id}-nrs-itch-${row.key}`}>NRS ngứa (0..10)
              <input id={`${id}-nrs-itch-${row.key}`} type="number" min={0} max={10} step={1} value={row.diem_ngua_nrs} onChange={(event) => updateRow(row.key, { diem_ngua_nrs: event.target.value })} />
            </label>
            <label htmlFor={`${id}-nrs-burn-${row.key}`}>NRS bỏng rát (0..10)
              <input id={`${id}-nrs-burn-${row.key}`} type="number" min={0} max={10} step={1} value={row.diem_bong_rat_nrs} onChange={(event) => updateRow(row.key, { diem_bong_rat_nrs: event.target.value })} />
            </label>
            <label htmlFor={`${id}-nrs-pain-${row.key}`}>NRS đau (0..10)
              <input id={`${id}-nrs-pain-${row.key}`} type="number" min={0} max={10} step={1} value={row.diem_dau_nrs} onChange={(event) => updateRow(row.key, { diem_dau_nrs: event.target.value })} />
            </label>
            <label htmlFor={`${id}-other-${row.key}`}>
              {row.la_can_nguyen_khac === true ? 'Tên căn nguyên khác (bắt buộc cho loại đã chọn)' : 'Tên căn nguyên khác (chỉ nhập nếu thuộc nhóm căn nguyên khác)'}
              <input
                id={`${id}-other-${row.key}`}
                name={`can_nguyen_khac_ten_${row.key}`}
                type="text"
                value={row.can_nguyen_khac_ten}
                disabled={disableOtherCause}
                required={row.la_can_nguyen_khac === true}
                onChange={(event) => updateRow(row.key, { can_nguyen_khac_ten: event.target.value })}
                maxLength={8000}
              />
            </label>
            <button type="button" disabled={rows.length === 1} onClick={() => setRows((items) => items.filter((item) => item.key !== row.key))}>
              Bỏ dòng nghiệm pháp {index + 1}
            </button>
          </fieldset>
        })}

        <button
          type="button"
          disabled={rows.length >= 50}
          onClick={() => {
            setRows((items) => [...items, emptyProvocationRow(seq)])
            setSeq((value) => value + 1)
          }}
        >
          Thêm dòng nghiệm pháp
        </button>
        <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Lưu phiên nghiệm pháp'}</button>
      </fieldset>
      {savedProvocation?.provocation_id && <p role="status">Đã lưu phiên nghiệm pháp #{savedProvocation.provocation_id}.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <MutationStatus mutation={mutation} reload={reload} readback={readback} />
    </form>
  </details>
}
