import { useEffect, useState } from 'react'
import { useToast } from '../../shared/ui/toast-context.js'

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const mm = String(Math.floor(safe / 60)).padStart(2, '0')
  const ss = String(safe % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

export function ProvocationTimerButton({ standardMinutes, testName = '' }) {
  const { notify } = useToast()
  const minutes = Number(standardMinutes)
  const validMinutes = Number.isFinite(minutes) && minutes > 0 ? minutes : 0
  const initialSeconds = validMinutes > 0 ? Math.max(1, Math.round(validMinutes * 60)) : 0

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

  if (initialSeconds <= 0) return null

  return (
    <div style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
      <span
        className={`emr-metric-pill tabular-nums ${
          remainingSec === 0 ? 'emr-metric-pill--ok' : running ? 'emr-metric-pill--warn' : 'emr-metric-pill--info'
        }`}
      >
        ⏱ {formatClock(remainingSec)} / {validMinutes} phút
      </span>
      <button
        type="button"
        className="secondary"
        style={{ minHeight: '1.85rem', padding: '0.15rem 0.55rem', fontSize: '0.77rem' }}
        onClick={() => {
          if (remainingSec === 0) {
            setRemainingSec(initialSeconds)
            setRunning(true)
          } else {
            setRunning((v) => !v)
          }
        }}
      >
        {running ? '⏸ Tạm dừng' : remainingSec === 0 ? '↻ Chạy lại' : '▶ Bắt đầu bấm giờ'}
      </button>
      {(running || remainingSec !== initialSeconds) && (
        <button
          type="button"
          className="secondary"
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
