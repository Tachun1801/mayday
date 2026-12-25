import { businessPath } from '../../shared/api/business-path.js'
import { handleUnauthorized } from '../../shared/api/auth-bridge.js'

export function revokeTrackedObjectUrls(
  urlMap,
  revokeFn = (url) => {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url)
    }
  },
) {
  if (!urlMap || typeof urlMap.values !== 'function') return
  for (const url of urlMap.values()) {
    if (url) revokeFn(url)
  }
  urlMap.clear?.()
}

export function resolveBusinessFetchUrl(path, baseUrl = '/') {
  const rel = businessPath(path, baseUrl)
  if (/^https?:\/\//i.test(baseUrl)) {
    const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
    return new URL(rel, normalizedBase).href
  }
  const normalizedPrefix = baseUrl.startsWith('/') ? baseUrl : `/${baseUrl}`
  const withSlash = normalizedPrefix.endsWith('/') ? normalizedPrefix : `${normalizedPrefix}/`
  return `${withSlash}${rel.replace(/^\/+/, '')}`
}

export async function analyzeAttachmentAi(
  path,
  { token, itchSeverity = null, signal, fetchImpl = fetch, onUnauthorized = handleUnauthorized } = {},
) {
  const url = resolveBusinessFetchUrl(path, import.meta.env?.VITE_API_BASE_URL || '/')
  const body = itchSeverity === null || itchSeverity === '' || itchSeverity === undefined
    ? {}
    : { itch_severity: Number(itchSeverity) }

  const send = (authToken) => fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: JSON.stringify(body),
    signal,
  })

  let res = await send(token)
  if (res.status === 401 && token && typeof onUnauthorized === 'function') {
    const freshToken = await onUnauthorized(token, { signal })
    if (signal?.aborted) throw Object.assign(new Error('Request aborted'), { aborted: true })
    if (freshToken) {
      res = await send(freshToken)
    }
  }

  const ct = (res.headers.get('content-type') || '').toLowerCase()
  if (res.ok && ct.startsWith('image/')) {
    const blob = await res.blob()
    return {
      kind: 'image',
      blob,
      disclaimer: 'Kết quả AI chỉ mang tính tham khảo hỗ trợ lâm sàng, không thay thế chẩn đoán của bác sĩ.',
    }
  }

  let payload
  try {
    payload = await res.json()
  } catch {
    payload = null
  }
  if (!res.ok || payload?.code !== '1000') {
    const err = new Error(payload?.message || 'Dịch vụ phân tích AI hiện chưa khả dụng.')
    err.status = res.status
    throw err
  }
  return {
    kind: 'json',
    data: payload.data,
  }
}
