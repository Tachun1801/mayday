export function WhealShapeSvg({ shapeKey, size = 40 }) {
  const common = {
    width: size,
    height: size,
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
