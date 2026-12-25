import { businessPath } from './business-path.js'
import { ApiError, parseRetryAfter } from './request.js'
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export function createMediaClient(client, baseUrl = '/', { onUnauthorized = null } = {}) {
  function failure(error) {
    if (error instanceof ApiError) return error
    const result = new ApiError(error.response?.status || 0, {
      code: error.response?.data?.code,
      retryAfterSeconds: parseRetryAfter(error.response?.headers),
    })
    if (result.status === 413) result.message = 'Mỗi ảnh phải có kích thước tối đa 5 MB.'
    if (result.status === 415) result.message = 'Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.'
    return result
  }
  async function withAuthRetry(token, signal, run) {
    try {
      return await run(token)
    } catch (error) {
      if (signal?.aborted) throw error
      const mapped = failure(error)
      if (mapped.status === 401 && token && typeof onUnauthorized === 'function') {
        const freshToken = await onUnauthorized(token, { signal })
        if (signal?.aborted) throw Object.assign(new Error('Request aborted'), { aborted: true })
        if (freshToken) {
          try {
            return await run(freshToken)
          } catch (retryError) {
            if (signal?.aborted) throw retryError
            throw failure(retryError)
          }
        }
      }
      throw mapped
    }
  }
  return {
    async uploadImage(path, file, { token, signal, category, description, blurScore } = {}) {
      if (!file || !IMAGE_TYPES.includes(file.type) || file.size < 1 || file.size > MAX_IMAGE_BYTES) throw new ApiError(400)
      return withAuthRetry(token, signal, async (authToken) => {
        const headers = {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': file.type,
          'X-File-Name': encodeURIComponent(file.name),
        }
        if (typeof category === 'string' && category.trim()) {
          headers['X-File-Category'] = encodeURIComponent(category.trim())
        }
        if (typeof description === 'string' && description.trim()) {
          headers['X-File-Description'] = encodeURIComponent(description.trim())
        }
        if (typeof blurScore === 'number' && Number.isFinite(blurScore) && blurScore >= 0 && blurScore <= 9999.99) {
          headers['X-File-Blur-Score'] = blurScore.toFixed(2)
        }
        const response = await client.request({ url: businessPath(path, baseUrl), method: 'POST', data: file, signal, timeout: 45000, headers })
        const data = response.data?.data
        if (response.data?.code !== '1000' || typeof data?.id !== 'string' || !/^[1-9]\d*$/.test(data.id)) throw new ApiError(500)
        return data
      })
    },
    async uploadImagesBatch(recordId, files, { token, signal, category, description, blurScores } = {}) {
      if (!recordId || !Array.isArray(files) || files.length < 1 || files.length > 10) throw new ApiError(400)
      for (const file of files) {
        if (!file || !IMAGE_TYPES.includes(file.type) || file.size < 1 || file.size > MAX_IMAGE_BYTES) throw new ApiError(400)
      }
      return withAuthRetry(token, signal, async (authToken) => {
        const formData = new FormData()
        formData.append('medical_record_id', String(recordId))
        if (typeof category === 'string' && category.trim()) formData.append('category', category.trim())
        if (typeof description === 'string' && description.trim()) formData.append('description', description.trim())
        if (Array.isArray(blurScores) && blurScores.length === files.length) {
          formData.append('blur_scores', JSON.stringify(blurScores.map((s) => (typeof s === 'number' && Number.isFinite(s) && s >= 0 && s <= 9999.99 ? Number(s.toFixed(2)) : null))))
        }
        for (const file of files) formData.append('images', file)
        const response = await client.request({
          url: businessPath('/image-attachments/upload-multiple', baseUrl),
          method: 'POST',
          data: formData,
          signal,
          timeout: 60000,
          headers: { Authorization: `Bearer ${authToken}` },
        })
        const items = response.data?.data
        if (response.data?.code !== '1000' || !Array.isArray(items) || items.length !== files.length || items.some((row) => typeof row?.id !== 'string' || !/^[1-9]\d*$/.test(row.id))) {
          throw new ApiError(500)
        }
        return items
      })
    },
    async uploadAvatar(file, { token, signal } = {}) {
      if (!file || !IMAGE_TYPES.includes(file.type) || file.size < 1 || file.size > MAX_IMAGE_BYTES) throw new ApiError(400)
      return withAuthRetry(token, signal, async (authToken) => {
        const formData = new FormData()
        formData.append('avatar', file)
        const response = await client.request({
          url: businessPath('/profile/avatar', baseUrl),
          method: 'PUT',
          data: formData,
          signal,
          timeout: 45000,
          headers: { Authorization: `Bearer ${authToken}` },
        })
        if (response.data?.code !== '1000') throw new ApiError(500)
        return response.data?.data ?? {}
      })
    },
    async fetchImage(path, { token, signal } = {}) {
      return withAuthRetry(token, signal, async (authToken) => {
        const response = await client.request({ url: businessPath(path, baseUrl), responseType: 'blob', signal, timeout: 20000, headers: { Authorization: `Bearer ${authToken}`, Accept: 'image/jpeg,image/png,image/webp' } })
        const mime = response.headers['content-type']?.split(';')[0].trim()
        if (!IMAGE_TYPES.includes(mime) || !(response.data instanceof Blob) || response.data.type !== mime || !response.data.size || response.data.size > MAX_IMAGE_BYTES) throw new ApiError(500)
        return response.data
      })
    },
  }
}
