import { useEffect, useRef, useState } from 'react'

function collectPageDetails(scope) {
  if (!scope) return []
  return Array.from(scope.querySelectorAll('details')).filter((node) => !node.closest('td'))
}

export function SectionJumpBar({
  badges = null,
  sections = [],
  allowToggleAll = true,
  tabbed = false,
  defaultSectionId = '',
  activeId = null,
  onSelect = null,
}) {
  const barRef = useRef(null)
  const [expandedAll, setExpandedAll] = useState(false)
  const [internalActiveId, setInternalActiveId] = useState(defaultSectionId || '')
  const validSections = sections.filter((item) => item && item.id && item.label)
  const sectionIdsKey = validSections.map((s) => s.id).join(',')
  const rawActive = activeId != null ? activeId : internalActiveId
  const resolvedActive = tabbed
    ? (
      rawActive === '__all__' || validSections.some((s) => s.id === rawActive)
        ? rawActive
        : (validSections[0]?.id || '__all__')
    )
    : '__all__'

  useEffect(() => {
    if (!tabbed || typeof document === 'undefined') return
    const ids = sectionIdsKey ? sectionIdsKey.split(',') : []
    for (const id of ids) {
      const target = document.getElementById(id)
      if (target) {
        target.hidden = resolvedActive !== '__all__' && id !== resolvedActive
      }
    }
  }, [tabbed, resolvedActive, sectionIdsKey])

  if (!validSections.length && !badges) return null

  function selectSection(nextId) {
    if (onSelect) {
      onSelect(nextId)
    } else {
      setInternalActiveId(nextId)
    }
  }

  function jumpTo(event, targetId) {
    event.preventDefault()
    if (tabbed) {
      selectSection(targetId)
      return
    }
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
    <div ref={barRef} className={`section-jump-bar${tabbed ? ' section-jump-bar--tabbed' : ''}`} role="region" aria-label="Điều hướng nhanh trong trang">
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
          {validSections.map((sec) => {
            const isActive = tabbed && resolvedActive === sec.id
            return (
              <a
                key={sec.id}
                href={`#${sec.id}`}
                aria-current={isActive ? 'page' : undefined}
                className={`jump-pill ${isActive ? 'jump-pill--active' : ''}`}
                onClick={(event) => jumpTo(event, sec.id)}
              >
                {sec.label}
              </a>
            )
          })}
          {tabbed && (
            <button
              type="button"
              className={`jump-pill ${resolvedActive === '__all__' ? 'jump-pill--active' : ''}`}
              onClick={() => selectSection('__all__')}
            >
              Xem tất cả
            </button>
          )}
        </div>
      )}
    </div>
  )
}
