import { useEffect, useState } from 'react'
import { useToast } from '../../shared/ui/toast-context.js'

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const mm = String(Math.floor(safe / 60)).padStart(2, '0')
  const ss = String(safe % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

export function ProvocationTimerButton({
  standardMinutes,
  testName = '',
  isReference = false,
  allowCustom = false,
  initialCustomMinutes = '10',
}) {
  const { notify } = useToast()
  const minutes = Number(standardMinutes)
  const [customMinutes, setCustomMinutes] = useState(() => String(initialCustomMinutes ?? ''))
  const parsedCustom = Number(customMinutes)
  const validMinutes = Number.isFinite(minutes) && minutes > 0
    ? minutes
    : (allowCustom && Number.isFinite(parsedCustom) && parsedCustom > 0 && parsedCustom <= 60 ? parsedCustom : 0)
  const initialSeconds = validMinutes > 0 ? Math.max(1, Math.round(validMinutes * 60)) : 0
  const isInvalidDuration = initialSeconds <= 0

  const [remainingSec, setRemainingSec] = useState(initialSeconds)
  const [running, setRunning] = useState(false)

  useEffect(() => {
    if (!running || initialSeconds <= 0) return undefined
    const timerId = window.setTimeout(() => {
      if (remainingSec <= 1) {
        setRemainingSec(0)
        setRunning(false)
        notify(
          `Đã hết thời gian chuẩn (${validMinutes} phút) cho ${testName || 'nghiệm pháp kích thích'} — có thể đọc kết quả.`,
          'ok',
        )
      } else {
        setRemainingSec(remainingSec - 1)
      }
    }, 1000)
    return () => window.clearTimeout(timerId)
  }, [running, remainingSec, initialSeconds, validMinutes, testName, notify])

  if (!allowCustom && initialSeconds <= 0) return null

  const displaySeconds = isInvalidDuration ? 0 : remainingSec

  return (
    <div style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
      {allowCustom && !(Number.isFinite(minutes) && minutes > 0) && (
        <input
          type="number"
          min={1}
          max={60}
          step={1}
          aria-label="Số phút bấm giờ nghiệm pháp"
          value={customMinutes}
          onChange={(e) => {
            const val = e.target.value
            setCustomMinutes(val)
            const n = Number(val)
            if (Number.isFinite(n) && n > 0 && n <= 60) {
              setRunning(false)
              setRemainingSec(Math.round(n * 60))
            } else {
              setRunning(false)
              setRemainingSec(0)
            }
          }}
          style={{ width: '4.2rem', minHeight: '1.85rem', padding: '0.15rem 0.4rem', fontSize: '0.78rem' }}
        />
      )}
      <span
        className={`emr-metric-pill tabular-nums ${
          isInvalidDuration
            ? 'emr-metric-pill--info'
            : remainingSec === 0
              ? 'emr-metric-pill--ok'
              : running
                ? 'emr-metric-pill--warn'
                : 'emr-metric-pill--info'
        }`}
      >
        {isInvalidDuration
          ? '⏱ 00:00 · 1–60 phút'
          : `⏱ ${formatClock(displaySeconds)} / ${validMinutes} phút${isReference ? ' · tham khảo' : ''}`}
      </span>
      <button
        type="button"
        className="secondary"
        disabled={isInvalidDuration}
        style={{ minHeight: '1.85rem', padding: '0.15rem 0.55rem', fontSize: '0.77rem' }}
        onClick={() => {
          if (isInvalidDuration) return
          if (remainingSec === 0) {
            setRemainingSec(initialSeconds)
            setRunning(true)
          } else {
            setRunning((v) => !v)
          }
        }}
      >
        {running ? '⏸ Tạm dừng' : (!isInvalidDuration && remainingSec === 0) ? '↻ Chạy lại' : '▶ Bắt đầu bấm giờ'}
      </button>
      {(running || (!isInvalidDuration && remainingSec !== initialSeconds)) && (
        <button
          type="button"
          className="secondary"
          disabled={isInvalidDuration}
          style={{ minHeight: '1.85rem', padding: '0.15rem 0.55rem', fontSize: '0.77rem' }}
          onClick={() => {
            setRunning(false)
            setRemainingSec(initialSeconds)
          }}
        >
          Đặt lại
        </button>
      )}
    </div>
  )
}
