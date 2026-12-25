import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMediaClient, MAX_IMAGE_BYTES } from '../src/shared/api/media-request.js'

test('media uploads send bytes/auth header without a direct Cloudinary URL or token in query', async () => {
  let request
  const file = new File(['synthetic'], 'Ảnh tổng hợp.png', { type: 'image/png' })
  const client = createMediaClient({ async request(options) { request = options; return { data: { code: '1000', data: { id: '31', record_id: '21' } } } } })
  assert.equal((await client.uploadImage('/medical-records/21/attachments', file, { token: 'synthetic-token' })).id, '31')
  assert.equal(request.url, 'api/v1/medical-records/21/attachments'); assert.equal(request.data, file); assert.equal(request.headers['Content-Type'], 'image/png'); assert.equal(request.headers['X-File-Name'], encodeURIComponent(file.name)); assert.equal(request.headers.Authorization, 'Bearer synthetic-token'); assert.ok(!request.url.includes('synthetic-token'))
})
test('media client rejects over-size/unsupported uploads before network and malformed success replies', async () => {
  let calls = 0
  const client = createMediaClient({ async request() { calls++; return { data: { code: '1000', data: {} } } } })
  for (const file of [new File(['<svg/>'], 'synthetic.svg', { type: 'image/svg+xml' }), new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], 'synthetic.png', { type: 'image/png' })]) await assert.rejects(client.uploadImage('/synthetic', file, { token: 'synthetic' }))
  assert.equal(calls, 0)
  await assert.rejects(client.uploadImage('/synthetic', new File(['synthetic'], 'synthetic.png', { type: 'image/png' }), { token: 'synthetic' }))
})
test('private content is fetched as bounded image blobs and 401 remains a controlled auth error', async () => {
  const blob = new Blob(['synthetic'], { type: 'image/png' })
  const client = createMediaClient({ async request(options) { assert.equal(options.responseType, 'blob'); assert.equal(options.headers.Authorization, 'Bearer synthetic'); return { data: blob, headers: { 'content-type': 'image/png' } } } })
  assert.equal(await client.fetchImage('/synthetic/content', { token: 'synthetic' }), blob)
  const invalid = createMediaClient({ async request() { return { data: new Blob(['{}'], { type: 'application/json' }), headers: { 'content-type': 'image/png' } } } })
  await assert.rejects(invalid.fetchImage('/synthetic'))
  const unauthorized = createMediaClient({ async request() { throw { response: { status: 401 } } } })
  await assert.rejects(unauthorized.fetchImage('/synthetic'), (error) => error.status === 401 && !error.message.includes('Cloudinary'))
  const throttled = createMediaClient({ async request() { throw { response: { status: 429, headers: { 'retry-after': '2' } } } } })
  await assert.rejects(throttled.uploadImage('/synthetic', new File(['synthetic'], 'synthetic.png', { type: 'image/png' }), { token: 'synthetic' }), (error) => error.status === 429 && error.retryAfterSeconds === 2 && /2 giây/.test(error.message))
})

test('uploadImagesBatch sends FormData to /image-attachments/upload-multiple and validates limits/responses', async () => {
  let request
  const f1 = new File(['a'], 'a.png', { type: 'image/png' })
  const f2 = new File(['b'], 'b.jpg', { type: 'image/jpeg' })
  const client = createMediaClient({
    async request(options) {
      request = options
      return { data: { code: '1000', total: '2', data: [{ id: '31' }, { id: '32' }] } }
    },
  })
  const rows = await client.uploadImagesBatch('21', [f1, f2], { token: 'synthetic-token' })
  assert.deepEqual(rows.map((r) => r.id), ['31', '32'])
  assert.equal(request.url, 'api/v1/image-attachments/upload-multiple')
  assert.equal(request.method, 'POST')
  assert.equal(request.headers.Authorization, 'Bearer synthetic-token')
  assert.ok(request.data instanceof FormData)
  assert.equal(request.data.get('medical_record_id'), '21')
  assert.equal(request.data.getAll('images').length, 2)

  let calls = 0
  const guardClient = createMediaClient({ async request() { calls++; return { data: { code: '1000', data: [] } } } })
  await assert.rejects(guardClient.uploadImagesBatch('21', [], { token: 't' }))
  await assert.rejects(guardClient.uploadImagesBatch('21', Array.from({ length: 11 }, (_, i) => new File(['x'], `${i}.png`, { type: 'image/png' })), { token: 't' }))
  const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' })
  await assert.rejects(guardClient.uploadImagesBatch('21', [oversized], { token: 't' }))
  const badMime = new File(['%PDF'], 'doc.pdf', { type: 'application/pdf' })
  await assert.rejects(guardClient.uploadImagesBatch('21', [badMime], { token: 't' }))
  assert.equal(calls, 0)
  await assert.rejects(guardClient.uploadImagesBatch('21', [f1], { token: 't' }))
})

test('Task 6: resolveBusinessFetchUrl resolves root-relative and absolute URLs safely for nested browser routes', async () => {
  const { resolveBusinessFetchUrl } = await import('../src/features/media/media-gallery-urls.js')
  assert.equal(
    resolveBusinessFetchUrl('/medical-records/21/attachments/31/ai-analyze', '/'),
    '/api/v1/medical-records/21/attachments/31/ai-analyze',
  )
  assert.equal(
    resolveBusinessFetchUrl('/medical-records/21/attachments/31/ai-analyze', '/sub/'),
    '/sub/api/v1/medical-records/21/attachments/31/ai-analyze',
  )
  assert.equal(
    resolveBusinessFetchUrl('/medical-records/21/attachments/31/ai-analyze', 'https://api.example.com'),
    'https://api.example.com/api/v1/medical-records/21/attachments/31/ai-analyze',
  )
  assert.equal(
    resolveBusinessFetchUrl('/medical-records/21/attachments/31/ai-analyze', 'https://api.example.com/api/v1'),
    'https://api.example.com/api/v1/medical-records/21/attachments/31/ai-analyze',
  )
})

test('S1-01: media client retries fetchImage and uploadImage once on 401 when onUnauthorized returns a fresh token', async () => {
  const blob = new Blob(['synthetic'], { type: 'image/png' })
  const seenAuth = []
  let refreshCalls = 0
  const client = createMediaClient({
    async request(options) {
      seenAuth.push(options.headers.Authorization)
      if (options.headers.Authorization === 'Bearer expired') {
        throw { response: { status: 401 } }
      }
      if (options.responseType === 'blob') {
        return { data: blob, headers: { 'content-type': 'image/png' } }
      }
      return { data: { code: '1000', data: { id: '44', record_id: '21' } } }
    },
  }, '/', {
    onUnauthorized: async (failedToken) => {
      refreshCalls += 1
      assert.equal(failedToken, 'expired')
      return 'rotated'
    },
  })

  assert.equal(await client.fetchImage('/medical-records/21/attachments/44/content', { token: 'expired' }), blob)
  const file = new File(['synthetic'], 'lesion.png', { type: 'image/png' })
  assert.equal((await client.uploadImage('/medical-records/21/attachments', file, { token: 'expired' })).id, '44')
  assert.equal(refreshCalls, 2)
  assert.deepEqual(seenAuth, ['Bearer expired', 'Bearer rotated', 'Bearer expired', 'Bearer rotated'])
})

test('Final review #6: analyzeAttachmentAi retries once on 401 via onUnauthorized and preserves transient refresh errors', async () => {
  const { analyzeAttachmentAi } = await import('../src/features/media/media-gallery-urls.js')
  const { ApiError } = await import('../src/shared/api/request.js')
  const seen = []
  const fakeFetch = async (_url, init) => {
    seen.push(init.headers.Authorization)
    if (init.headers.Authorization === 'Bearer expired') {
      return new Response(JSON.stringify({ code: '9998', message: 'Token expired' }), {
        status: 401, headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(JSON.stringify({ code: '1000', data: { attachment_id: '31', prediction: { wheal_count: 3 } } }), {
      status: 200, headers: { 'content-type': 'application/json' },
    })
  }
  const result = await analyzeAttachmentAi('/medical-records/21/attachments/31/ai-analyze', {
    token: 'expired',
    fetchImpl: fakeFetch,
    onUnauthorized: async (failedToken) => {
      assert.equal(failedToken, 'expired')
      return 'rotated'
    },
  })
  assert.equal(result.kind, 'json')
  assert.equal(result.data.attachment_id, '31')
  assert.deepEqual(seen, ['Bearer expired', 'Bearer rotated'])

  await assert.rejects(
    analyzeAttachmentAi('/medical-records/21/attachments/31/ai-analyze', {
      token: 'expired',
      fetchImpl: fakeFetch,
      onUnauthorized: async () => { throw new ApiError(503) },
    }),
    (err) => err.status === 503,
  )
})

test('S3-#19 & S1 minor: uploadImage guards null file and uploadImagesBatch forwards blur_scores', async () => {
  const { createMediaClient } = await import('../src/shared/api/media-request.js')
  let capturedFormData = null
  const client = createMediaClient({
    async request(cfg) {
      capturedFormData = cfg.data
      return { data: { code: '1000', data: [{ id: '1' }, { id: '2' }] } }
    },
  })
  await assert.rejects(() => client.uploadImage('/medical-records/1/attachments', null, { token: 't' }), (err) => err.status === 400)
  const f1 = new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' })
  const f2 = new File([new Uint8Array([4, 5, 6])], 'b.jpg', { type: 'image/jpeg' })
  await client.uploadImagesBatch('1', [f1, f2], { token: 't', blurScores: [45.5, null] })
  assert.equal(capturedFormData.get('blur_scores'), JSON.stringify([45.5, null]))
})
