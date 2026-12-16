import { useRef, useState } from 'react'

function collectPageDetails(scope) {
  if (!scope) return []
  return Array.from(scope.querySelectorAll('details')).filter((node) => !node.closest('td'))
}

export function SectionJumpBar({ badges = null, sections = [], allowToggleAll = true }) {
  const barRef = useRef(null)
  const [expandedAll, setExpandedAll] = useState(false)
  const validSections = sections.filter((item) => item && item.id && item.label)
  if (!validSections.length && !badges) return null

  function jumpTo(event, targetId) {
    event.preventDefault()
    const target = document.getElementById(targetId)
    if (!target) return
    const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })
    if (!target.hasAttribute('tabindex')) {
      target.setAttribute('tabindex', '-1')
    }
    target.focus({ preventScroll: true })
  }

  function toggleDetailsInScope() {
    const scope = barRef.current?.closest('section') || document
    const nextOpen = !expandedAll
    for (const node of collectPageDetails(scope)) {
      node.open = nextOpen
    }
    if (nextOpen && typeof queueMicrotask === 'function') {
      queueMicrotask(() => {
        for (const node of collectPageDetails(scope)) {
          node.open = true
        }
      })
    }
    setExpandedAll(nextOpen)
  }

  return (
    <div ref={barRef} className="section-jump-bar" role="region" aria-label="Điều hướng nhanh trong trang">
      {(badges || allowToggleAll) && (
        <div className="jump-bar-top">
          <div className="jump-bar-badges">{badges}</div>
          {allowToggleAll && (
            <button type="button" className="secondary jump-toggle-btn" onClick={toggleDetailsInScope}>
              {expandedAll ? 'Thu gọn các mục' : 'Mở rộng các mục'}
            </button>
          )}
        </div>
      )}
      {validSections.length > 0 && (
        <div className="jump-bar-links">
          {validSections.map((sec) => (
            <a key={sec.id} href={`#${sec.id}`} className="jump-pill" onClick={(event) => jumpTo(event, sec.id)}>
              {sec.label}
            </a>
          ))}
        </div>
      )}
    </div>
  )
}
