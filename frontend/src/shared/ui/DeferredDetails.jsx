import { useState } from 'react'

export function DeferredDetails({ summary, children, defaultOpen = false }) {
  const [hasOpened, setHasOpened] = useState(Boolean(defaultOpen))
  function handleToggle(event) {
    if (event.target !== event.currentTarget) return
    if (event.currentTarget.open) setHasOpened(true)
  }
  return <details open={defaultOpen || undefined} onToggle={handleToggle}>
    <summary>{summary}</summary>
    {hasOpened ? (typeof children === 'function' ? children() : children) : null}
  </details>
}
