export { WhealShapeSvg } from '../../shared/ui/WhealShapeSvg.jsx'

export function ExpressionKindSvg({ kind }) {
  const common = {
    width: 34,
    height: 34,
    viewBox: '0 0 36 36',
    'aria-hidden': 'true',
    focusable: 'false',
  }
  if (kind === 'Chi san phu') {
    return (
      <svg {...common}>
        <rect x="2" y="2" width="32" height="32" rx="8" fill="#fef2f2" />
        <circle cx="14" cy="16" r="5" fill="#fca5a5" stroke="#dc2626" strokeWidth="1.6" />
        <circle cx="23" cy="21" r="4" fill="#fecaca" stroke="#dc2626" strokeWidth="1.5" />
      </svg>
    )
  }
  if (kind === 'Chi phu mach') {
    return (
      <svg {...common}>
        <rect x="2" y="2" width="32" height="32" rx="8" fill="#fff7ed" />
        <path d="M8 18c3-5 17-5 20 0-3 6-17 6-20 0Z" fill="#fdba74" stroke="#c2410c" strokeWidth="1.6" />
      </svg>
    )
  }
  return (
    <svg {...common}>
      <rect x="2" y="2" width="32" height="32" rx="8" fill="#f3e8ff" />
      <circle cx="13" cy="14" r="4.5" fill="#fca5a5" stroke="#dc2626" strokeWidth="1.5" />
      <path d="M12 24c2.5-3.5 13.5-3.5 16 0-2.5 4-13.5 4-16 0Z" fill="#fdba74" stroke="#9333ea" strokeWidth="1.5" />
    </svg>
  )
}
