import { useEffect, useRef, useState } from 'react'
import { fetchImage } from '../api/media.js'

function initialsOf(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'DM'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase()
}

export function UserAvatarBadge({
  fullName,
  hasAvatar = false,
  token = '',
  revision = 0,
  size = 'md',
}) {
  const [blobState, setBlobState] = useState({ key: '', url: '' })
  const currentUrlRef = useRef('')
  const effectKey = hasAvatar && token ? `${token}:${revision}` : ''

  useEffect(() => {
    if (!effectKey) return undefined
    const controller = new AbortController()
    fetchImage('/profile/avatar', { token, signal: controller.signal })
      .then((blob) => {
        if (controller.signal.aborted) return
        if (currentUrlRef.current) URL.revokeObjectURL(currentUrlRef.current)
        const nextUrl = URL.createObjectURL(blob)
        currentUrlRef.current = nextUrl
        setBlobState({ key: effectKey, url: nextUrl })
      })
      .catch(() => {
        // Fallback silently to initials badge if avatar is absent or temporarily unavailable
      })
    return () => {
      controller.abort()
    }
  }, [effectKey, token])

  useEffect(() => () => {
    if (currentUrlRef.current) {
      URL.revokeObjectURL(currentUrlRef.current)
      currentUrlRef.current = ''
    }
  }, [])

  const activeUrl = effectKey && blobState.key === effectKey ? blobState.url : ''
  const sizeClass = size === 'lg' ? 'avatar-circle avatar-lg' : 'avatar-circle avatar-sm'

  if (activeUrl) {
    return (
      <span className={sizeClass}>
        <img src={activeUrl} alt={`Ảnh đại diện của ${fullName || 'người dùng'}`} />
      </span>
    )
  }

  return (
    <span className={sizeClass} aria-hidden="true">
      {initialsOf(fullName)}
    </span>
  )
}
