import { useId, useState } from 'react'
import { useMutation } from '../../shared/use-mutation.js'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { dailyAasPayload, todayInVietnam, matchDailyAasReadback } from './portal.js'
import { useExistingEntry } from '../../shared/use-existing-entry.js'

export function DailyAasForm({ record, activeDay = null, onSaved = null, reload = null, recovery }) {
  const id = useId()
  const day = activeDay || todayInVietnam()
  const existing = useExistingEntry(`/medical-records/${encodeURIComponent(record.ma_ho_so)}/aas`, 'ngay_theo_doi', day)
  const [hasSwelling, setHasSwelling] = useState('')
  const [timeSlot, setTimeSlot] = useState('')
  const [scores, setScores] = useState({
    muc_kho_chiu: '',
    han_che_hoat_dong: '',
    anh_huong_ngoai_hinh: '',
    do_nang_tong_the: '',
  })
  const [errorState, setErrorState] = useState({ text: '', day })
  const [savedAas, setSavedAas] = useState(null)
  const mutation = useMutation(
    '/aas/daily',
    'POST',
    (result) => {
      if (result && typeof result === 'object') setSavedAas(result)
      reload?.()
      onSaved?.(result)
    },
    { recovery, kind: 'create' },
  )
  const error = errorState.day === day ? errorState.text : ''

  function submit(event) {
    event.preventDefault()
    if (existing.loading || existing.error || existing.entry || savedAas || mutation.pending || mutation.requiresReadback) return
    try {
      const nowDay = todayInVietnam()
      if (day !== nowDay) {
        throw new Error('Ngày đã bước sang ngày mới theo giờ Việt Nam. Vui lòng kiểm tra lại ngày theo dõi trước khi gửi AAS.')
      }
      if (hasSwelling !== 'true' && hasSwelling !== 'false') {
        throw new Error('Vui lòng chọn Có hoặc Không cho đợt sưng phù hôm nay.')
      }
      const coDotSungPhu = hasSwelling === 'true'
      const payload = dailyAasPayload({
        recordId: record.ma_ho_so,
        day,
        coDotSungPhu,
        thoiDiemXuatHien: timeSlot,
        ...(coDotSungPhu ? {
          mucKhoChiu: scores.muc_kho_chiu,
          hanCheHoatDong: scores.han_che_hoat_dong,
          anhHuongNgoaiHinh: scores.anh_huong_ngoai_hinh,
          doNangTongThe: scores.do_nang_tong_the,
        } : {}),
      })
      setErrorState({ text: '', day })
      mutation.save(payload, payload)
    } catch (failure) {
      setErrorState({ text: failure.message, day })
    }
  }

  const [conflictNotice, setConflictNotice] = useState('')
  const readback = {
    path: `/medical-records/${encodeURIComponent(record.ma_ho_so)}/aas`,
    paginated: true,
    mode: 'terminal',
    idField: 'ma_nhat_ky_aas',
    findTarget: (data) => {
      if (mutation.recovery.conflict) {
        const sameDay = data?.items?.find((row) => String(row.ngay_theo_doi) === String(day))
        if (sameDay) return sameDay
        setConflictNotice(`Hôm nay (${day}) bạn đã ghi nhận nhật ký AAS ở một hồ sơ mề đay mạn khác. Mỗi bệnh nhân chỉ ghi nhận 1 lần/ngày.`)
        return data
      }
      return matchDailyAasReadback(data.items, mutation.recovery.context, String(record.ma_ho_so))
    },
    columns: [
      ['ngay_theo_doi', 'Ngày theo dõi'],
      ['co_dot_sung_phu', 'Có sưng phù'],
      ['diem_aas_ngay', 'Điểm AAS ngày'],
    ],
    apply: (todayRow) => {
      reload?.()
      if (todayRow?.ma_nhat_ky_aas) {
        setConflictNotice('')
        setSavedAas(todayRow)
        onSaved?.(todayRow)
      }
    },
  }

  const swellingEnabled = hasSwelling === 'true'
  const stored = savedAas || existing.entry

  return <section aria-label="Nhật ký phù mạch AAS hôm nay">
    <h2>Nhật ký phù mạch AAS ngày {day} · hồ sơ {record.ma_ho_so}</h2>
    {conflictNotice && <p role="status">{conflictNotice}</p>}
    {existing.loading && <p role="status">Đang kiểm tra bản ghi đã lưu…</p>}
    {existing.error && <p role="alert">{existing.error} <button type="button" onClick={existing.retry}>Kiểm tra lại</button></p>}
    {stored && stored.ngay_theo_doi === day && (
      <p role="status">Đã lưu nhật ký AAS ngày {stored.ngay_theo_doi} · Điểm AAS ngày đã lưu: {stored.diem_aas_ngay}</p>
    )}
    <form key={`${mutation.recovery.generation}:${record.ma_ho_so}:${day}`} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback || existing.loading || Boolean(existing.error) || Boolean(stored)} hidden={Boolean(stored) && !mutation.requiresReadback}>
        <legend>Ghi nhận đợt sưng phù hôm nay</legend>
        <label htmlFor={`${id}-swelling`}>Hôm nay có đợt sưng phù mạch không?
          <select
            id={`${id}-swelling`}
            name="co_dot_sung_phu"
            required
            value={hasSwelling}
            onChange={(event) => {
              const next = event.target.value
              setHasSwelling(next)
              if (next !== 'true') {
                setTimeSlot('')
                setScores({ muc_kho_chiu: '', han_che_hoat_dong: '', anh_huong_ngoai_hinh: '', do_nang_tong_the: '' })
              }
            }}
          >
            <option value="" disabled>Chọn Có hoặc Không</option>
            <option value="false">Không có đợt sưng phù</option>
            <option value="true">Có đợt sưng phù</option>
          </select>
        </label>
        <label htmlFor={`${id}-time-slot`}>Khung giờ xuất hiện (tùy chọn)
          <input
            id={`${id}-time-slot`}
            name="thoi_diem_xuat_hien"
            type="text"
            maxLength={50}
            disabled={!swellingEnabled}
            value={swellingEnabled ? timeSlot : ''}
            onChange={(event) => setTimeSlot(event.target.value)}
            placeholder={swellingEnabled ? 'VD: Buổi sáng / 08:00' : 'Chỉ nhập khi có đợt sưng phù'}
          />
        </label>
        {[
          ['muc_kho_chiu', 'Mức khó chịu (0..3)'],
          ['han_che_hoat_dong', 'Hạn chế hoạt động (0..3)'],
          ['anh_huong_ngoai_hinh', 'Ảnh hưởng ngoại hình (0..3)'],
          ['do_nang_tong_the', 'Độ nặng tổng thể (0..3)'],
        ].map(([field, label]) => (
          <label key={field} htmlFor={`${id}-${field}`}>{label}
            <select
              id={`${id}-${field}`}
              name={field}
              required={swellingEnabled}
              disabled={!swellingEnabled}
              value={scores[field]}
              onChange={(event) => setScores((prev) => ({ ...prev, [field]: event.target.value }))}
            >
              <option value="">{swellingEnabled ? 'Chọn điểm 0..3' : 'Chỉ nhập khi có đợt sưng phù'}</option>
              {[0, 1, 2, 3].map((score) => <option key={score} value={score}>{score}</option>)}
            </select>
          </label>
        ))}
        <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Lưu nhật ký AAS hôm nay'}</button>
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <MutationStatus mutation={mutation} reload={reload} readback={readback} />
    </form>
  </section>
}
