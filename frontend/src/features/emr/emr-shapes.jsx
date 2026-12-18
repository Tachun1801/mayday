export function WhealShapeSvg({ shapeKey }) {
  const common = {
    viewBox: '0 0 40 40',
    className: 'emr-shape-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  }
  switch (shapeKey) {
    case 'vong':
      return (
        <svg {...common}>
          <circle cx="20" cy="20" r="12" fill="#fee2e2" stroke="#dc2626" strokeWidth="2.4" />
          <circle cx="20" cy="20" r="6" fill="#fffafa" />
        </svg>
      )
    case 'dut_doan':
      return (
        <svg {...common}>
          <circle
            cx="20"
            cy="20"
            r="12"
            fill="none"
            stroke="#dc2626"
            strokeWidth="2.6"
            strokeDasharray="6 4"
            strokeLinecap="round"
          />
        </svg>
      )
    case 'ban_do':
      return (
        <svg {...common}>
          <path
            d="M11 15c0-4 4-6 8-4 3-3 9-2 10 3 4 2 3 8-1 10 1 5-5 7-9 4-4 3-10 0-9-5-3-2-2-6 1-8Z"
            fill="#fecaca"
            stroke="#dc2626"
            strokeWidth="1.9"
          />
        </svg>
      )
    case 'tron':
      return (
        <svg {...common}>
          <circle cx="20" cy="20" r="11" fill="#fca5a5" stroke="#dc2626" strokeWidth="2" />
        </svg>
      )
    case 'dat_san':
      return (
        <svg {...common}>
          <ellipse cx="20" cy="20" rx="13" ry="9" fill="#fecdd3" stroke="#f43f5e" strokeWidth="1.4" strokeDasharray="2 2" />
        </svg>
      )
    case 'cham':
      return (
        <svg {...common}>
          <circle cx="13" cy="14" r="2.4" fill="#dc2626" />
          <circle cx="22" cy="12" r="2.1" fill="#dc2626" />
          <circle cx="27" cy="20" r="2.5" fill="#dc2626" />
          <circle cx="17" cy="23" r="2.3" fill="#dc2626" />
          <circle cx="12" cy="27" r="1.9" fill="#dc2626" />
          <circle cx="25" cy="28" r="2.2" fill="#dc2626" />
        </svg>
      )
    case 'halo':
      return (
        <svg {...common}>
          <circle cx="20" cy="20" r="14" fill="#fef2f2" stroke="#fca5a5" strokeWidth="1.2" />
          <circle cx="20" cy="20" r="10" fill="#ffffff" />
          <circle cx="20" cy="20" r="5.5" fill="#ef4444" />
        </svg>
      )
    case 'dai':
      return (
        <svg {...common}>
          <path d="M8 29 L31 10" stroke="#fecaca" strokeWidth="7" strokeLinecap="round" />
          <path d="M8 29 L31 10" stroke="#dc2626" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      )
    default:
      return null
  }
}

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
