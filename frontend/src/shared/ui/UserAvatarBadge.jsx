import { useEffect, useRef, useState } from 'react'
import { fetchImage } from '../api/media.js'
import { getInitials } from './format-value.js'

export function UserAvatarBadge({
  fullName,
  hasAvatar = false,
  token = '',
  revision = 0,
  size = 'md',
}) {
  const [blobState, setBlobState] = useState({ key: '', url: '' })
  const currentUrlRef = useRef('')
  const failedKeyRef = useRef('')
  const effectKey = hasAvatar && token ? `${token}:${revision}` : ''

  useEffect(() => {
    if (!effectKey) {
      failedKeyRef.current = ''
      if (currentUrlRef.current) {
        URL.revokeObjectURL(currentUrlRef.current)
        currentUrlRef.current = ''
      }
      return undefined
    }
    if (failedKeyRef.current === effectKey) return undefined
    const controller = new AbortController()
    fetchImage('/profile/avatar', { token, signal: controller.signal })
      .then((blob) => {
        if (controller.signal.aborted) return
        failedKeyRef.current = ''
        if (currentUrlRef.current) URL.revokeObjectURL(currentUrlRef.current)
        const nextUrl = URL.createObjectURL(blob)
        currentUrlRef.current = nextUrl
        setBlobState({ key: effectKey, url: nextUrl })
      })
      .catch((err) => {
        if (!controller.signal.aborted && (err?.status === 404 || err?.status === 403)) {
          failedKeyRef.current = effectKey
        }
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
      {getInitials(fullName, 'DM')}
    </span>
  )
}
