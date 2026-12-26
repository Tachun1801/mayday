import { useEffect, useId, useRef, useState } from 'react'
import { useSession } from '../auth/context.js'
import { useResource } from '../../shared/use-resource.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { Pagination, ResourceState } from '../../shared/ui/DataView.jsx'
import { ConfirmDeleteButton } from '../../shared/ui/ConfirmDeleteButton.jsx'
import { ReadbackPanel } from '../../shared/ui/ReadbackPanel.jsx'
import { fetchImage, uploadImage, uploadImagesBatch, IMAGE_TYPES, MAX_IMAGE_BYTES } from '../../shared/api/media.js'
import { MediaGalleryView } from './MediaGalleryView.jsx'
import { SHARPNESS_LOW_THRESHOLD, classifySharpnessScore, estimateImageSharpnessScore } from './image-quality.js'
import { formatBytes } from '../../shared/ui/clinical-labels.js'

export function AttachmentDeleteAction({ attachmentId, writable, onDeleted }) {
  if (!writable || !attachmentId) return null
  return <ConfirmDeleteButton
    path={`/image-attachments/${encodeURIComponent(attachmentId)}`}
    label="Xóa ảnh đính kèm"
    confirmLabel={`Xác nhận xóa ảnh đính kèm #${attachmentId} (chỉ người tải lên xóa được khi chưa gắn vào ảnh tiến triển)?`}
    onDeleted={onDeleted}
  />
}

export function PrivateImage({ path }) {
  const { session, signOut } = useSession()
  const [imgState, setImgState] = useState({ path, url: '', error: '', loading: false })
  const request = useRef(null), objectUrl = useRef('')
  const url = imgState.path === path ? imgState.url : ''
  const error = imgState.path === path ? imgState.error : ''
  const loading = imgState.path === path ? imgState.loading : false
  useEffect(() => () => {
    request.current?.abort()
    request.current = null
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current)
      objectUrl.current = ''
    }
  }, [path])
  function hide() {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    objectUrl.current = ''
    setImgState({ path, url: '', error: '', loading: false })
  }
  async function view() {
    if (request.current) return
    const expectedSessionId = session?.id
    const controller = new AbortController(); request.current = controller
    setImgState({ path, url: '', error: '', loading: true })
    try {
      const blob = await fetchImage(path, { token: session.token, signal: controller.signal })
      if (controller.signal.aborted) return
      objectUrl.current = URL.createObjectURL(blob)
      setImgState({ path, url: objectUrl.current, error: '', loading: false })
    } catch (failure) {
      if (!controller.signal.aborted) {
        if (failure.status === 401) signOut(expectedSessionId)
        else setImgState({ path, url: '', error: failure.message, loading: false })
      }
    } finally {
      if (request.current === controller) request.current = null
    }
  }
  return <div>
    {url ? <><img className="private-image" src={url} alt="Ảnh đính kèm hồ sơ, chỉ hiển thị sau khi kiểm tra quyền" onError={() => { hide(); setImgState({ path, url: '', error: 'Ảnh không thể hiển thị. Vui lòng kiểm tra tệp gốc trước khi tải lại.', loading: false }) }} /><button type="button" onClick={hide}>Ẩn ảnh</button></>
      : <button type="button" disabled={loading} onClick={view}>{loading ? 'Đang tải ảnh…' : 'Xem ảnh được cấp quyền'}</button>}
    {error && <p role="alert">{error}</p>}
  </div>
}
export function UploadForm({ path, latch, onFinished }) {
  const { session, signOut } = useSession()
  const id = useId(), activeFlight = useRef(null), previewUrls = useRef([]), blurScoresRef = useRef(new Map()), selectionSeqRef = useRef(0)
  const [pending, setPending] = useState(false), [error, setError] = useState(''), [previews, setPreviews] = useState([]), [batchChecked, setBatchChecked] = useState(false)
  const blocked = latch.locked
  function clearPreviews() {
    for (const url of previewUrls.current) URL.revokeObjectURL(url)
    previewUrls.current = []
    blurScoresRef.current.clear()
    setPreviews([])
  }
  useEffect(() => () => {
    const current = activeFlight.current
    if (current) {
      activeFlight.current = null
      current.latch.finishUncertain(current.writeToken)
      current.controller.abort()
    }
    for (const url of previewUrls.current) URL.revokeObjectURL(url)
    previewUrls.current = []
  }, [])
  function handleFileChange(event) {
    clearPreviews()
    const files = Array.from(event.currentTarget.files || []).filter((file) => file.size)
    if (!files.length) return
    if (files.length > 10 || files.some((file) => !IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES)) {
      setError('Chọn 1–10 ảnh JPEG/PNG/WebP, mỗi ảnh tối đa 5 MB.')
      return
    }
    setError('')
    const seq = selectionSeqRef.current + 1
    selectionSeqRef.current = seq
    const items = files.map((file) => {
      const url = URL.createObjectURL(file)
      previewUrls.current.push(url)
      return { key: `${file.name}::${file.size}`, name: file.name, size: file.size, url, blurScore: null }
    })
    setPreviews(items)
    Promise.all(files.map(async (file) => ({
      key: `${file.name}::${file.size}`,
      score: await estimateImageSharpnessScore(file),
    }))).then((results) => {
      if (selectionSeqRef.current !== seq) return
      const scoreMap = new Map()
      for (const entry of results) {
        if (typeof entry.score === 'number' && Number.isFinite(entry.score)) {
          scoreMap.set(entry.key, entry.score)
          blurScoresRef.current.set(entry.key, entry.score)
        }
      }
      if (scoreMap.size > 0) {
        setPreviews((prev) => prev.map((it) => (scoreMap.has(it.key) ? { ...it, blurScore: scoreMap.get(it.key) } : it)))
      }
    }).catch(() => {})
  }
  async function submit(event) {
    event.preventDefault()
    if (activeFlight.current || blocked) return
    const formData = new FormData(event.currentTarget)
    const files = Array.from(formData.getAll('images')).filter((file) => file.size)
    const batchMode = formData.get('batch_upload') === 'on' && files.length > 1
    const category = String(formData.get('category') || '').trim() || undefined
    const description = String(formData.get('description') || '').trim() || undefined
    const recordId = /^\/medical-records\/([^/]+)\/attachments$/.exec(path)?.[1]
    if (!files.length || files.length > 10 || files.some((file) => !IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES)) {
      setError('Chọn 1–10 ảnh JPEG/PNG/WebP, mỗi ảnh tối đa 5 MB.')
      return
    }
    const writeToken = latch.reserveWrite({ files: files.map((file) => ({ name: file.name, size: file.size, type: file.type })) })
    if (!writeToken) return
    const expectedSessionId = session?.id
    const requestToken = session?.token
    const controller = new AbortController()
    activeFlight.current = { controller, writeToken, latch }
    setPending(true)
    setError('')
    const confirmedIds = []
    let failureMessage = ''
    try {
      if (batchMode && recordId) {
        const blurScores = files.map((file) => {
          const score = blurScoresRef.current.get(`${file.name}::${file.size}`)
          return typeof score === 'number' && Number.isFinite(score) ? score : null
        })
        const hasAnyBlur = blurScores.some((s) => s !== null)
        const savedItems = await uploadImagesBatch(decodeURIComponent(recordId), files, {
          token: requestToken,
          signal: controller.signal,
          category,
          description,
          ...(hasAnyBlur ? { blurScores } : {}),
        })
        for (const item of savedItems) confirmedIds.push(item.id)
      } else {
        for (const file of files) {
          const blurScore = blurScoresRef.current.get(`${file.name}::${file.size}`)
          const saved = await uploadImage(path, file, {
            token: requestToken,
            signal: controller.signal,
            category,
            description,
            ...(typeof blurScore === 'number' && Number.isFinite(blurScore) ? { blurScore } : {}),
          })
          confirmedIds.push(saved.id)
        }
      }
      activeFlight.current = null
      clearPreviews()
      latch.finishSaved(writeToken, { resetForm: true })
    } catch (failure) {
      if (controller.signal.aborted) return
      activeFlight.current = null
      if (failure.status === 401) {
        signOut(expectedSessionId)
        return
      }
      failureMessage = failure.message
      const deterministicFirstFileReject = confirmedIds.length === 0 && [400, 403, 404, 413, 415, 429].includes(failure.status)
      if (deterministicFirstFileReject) {
        latch.finishRejected(writeToken)
      } else if (confirmedIds.length === 0 && failure.status === 409) {
        latch.finishConflict(writeToken)
      } else {
        latch.finishUncertain(writeToken, {
          confirmedIds,
          total: files.length,
          files: files.map((file) => ({ name: file.name, size: file.size, type: file.type })),
        })
      }
    } finally {
      if (!controller.signal.aborted) {
        activeFlight.current = null
        setPending(false)
        onFinished({ uploaded: confirmedIds.length, confirmedIds, total: files.length, error: failureMessage })
      }
    }
  }
  return <form className="intake-form" onSubmit={submit} aria-busy={pending} noValidate>
    <fieldset disabled={pending || blocked}><legend>Thêm ảnh lâm sàng riêng tư</legend>
      <div>
        <span style={{ display: 'block', fontSize: '0.84rem', fontWeight: 500, marginBottom: '0.35rem' }}>
          Ảnh JPEG/PNG/WebP (tối đa 10 ảnh/lượt, 5 MB/ảnh) <span className="req-mark" aria-hidden="true">*</span>
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
          <input
            id={id}
            name="images"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            required
            className="sr-only"
            onChange={handleFileChange}
          />
          <label htmlFor={id} className="button-link secondary" style={{ margin: 0, cursor: 'pointer' }}>
            Chọn ảnh từ máy…
          </label>
          <span className="field-hint" style={{ margin: 0 }}>
            {previews.length > 0 ? `Đã chọn ${previews.length} ảnh` : 'Chưa chọn tệp nào'}
          </span>
        </div>
      </div>
      <label htmlFor={`${id}-cat`}>Phân loại mục đích ảnh (tùy chọn)
        <select id={`${id}-cat`} name="category" defaultValue="">
          <option value="">-- Chưa phân loại --</option>
          <option value="TON_THUONG">Ảnh tổn thương da</option>
          <option value="XET_NGHIEM">Kết quả xét nghiệm</option>
          <option value="DON_THUOC_CU">Đơn thuốc / Hồ sơ cũ</option>
          <option value="KHAC">Tài liệu khác</option>
        </select>
      </label>
      <label htmlFor={`${id}-desc`}>Ghi chú / mô tả ảnh (tùy chọn)
        <input id={`${id}-desc`} name="description" maxLength={2000} placeholder="VD: Sẩn phù vùng cổ tay trái sau 2 giờ" />
      </label>
      <label htmlFor={`${id}-batch`}><input id={`${id}-batch`} name="batch_upload" type="checkbox" checked={batchChecked} onChange={(event) => setBatchChecked(event.currentTarget.checked)} /> Gửi gộp nhiều ảnh trong một lần tải (tối đa 10 ảnh)</label>
      {previews.length > 0 && (
        <>
          {previews.some((it) => typeof it.blurScore === 'number' && it.blurScore < SHARPNESS_LOW_THRESHOLD) && (
            <p role="status" className="emr-alert emr-alert--warn" style={{ margin: '0.45rem 0' }}>
              ⚠ Phát hiện ảnh có dấu hiệu mờ/rung — khuyến nghị chụp lại rõ nét hơn để bác sĩ và AI đánh giá chính xác (vẫn cho phép tải lên nếu cần).
            </p>
          )}
          <ul aria-label="Xem trước ảnh đã chọn">
            {previews.map((item) => {
              const sharpInfo = item.blurScore != null ? classifySharpnessScore(item.blurScore) : null
              return (
                <li key={`${item.name}-${item.size}`}>
                  <img className="private-image" src={item.url} alt={`Xem trước ${item.name}`} />
                  <span>
                    {item.name} ({formatBytes(item.size)})
                    {sharpInfo ? ` · ${sharpInfo.label}` : ''}
                  </span>
                </li>
              )
            })}
          </ul>
        </>
      )}
      <button type="submit">{pending ? 'Đang tải và lưu ảnh…' : 'Tải ảnh lên hồ sơ'}</button>
    </fieldset>{error && <p role="alert">{error}</p>}
  </form>
}
export function MediaPanel({ recordPath, writable = false, canAnalyzeAi = true, showUploaderRoleBadge = true, onAttachmentsChanged, recovery }) {
  const localRecovery = useMutationRecovery(`${recordPath}/attachments`)
  const latch = recovery || localRecovery.forKey('upload')
  const [page, setPage] = useState(1), [notice, setNotice] = useState('')
  const path = `${recordPath}/attachments`, state = useResource(`${path}?page=${page}&limit=20`)
  function finished(result) {
    const confirmedText = result.confirmedIds?.length ? ` Mã tệp đã xác nhận: ${result.confirmedIds.join(', ')}.` : ''
    setNotice(`${result.uploaded}/${result.total} ảnh đã có xác nhận lưu thành công.${confirmedText}${result.error ? ` ${result.error} Kiểm tra danh sách trước khi gửi tiếp.` : ''}`)
    setPage(1)
    state.retry()
    if (result.uploaded > 0 || result.error) onAttachmentsChanged?.()
  }
  const readbackConfig = {
    path,
    paginated: true,
    mode: 'create',
    idField: 'id',
    columns: [['id', 'Mã tệp'], ['ten_tep_goc', 'Tên tệp'], ['dinh_dang_tep', 'Định dạng']],
    apply: (data) => {
      if (page === 1) state.applyData(data)
      else state.retry()
      onAttachmentsChanged?.()
    },
  }
  return <section aria-label="Ảnh đính kèm riêng tư"><h2>Ảnh đính kèm hồ sơ</h2>
    {notice && <p role="status">{notice}</p>}
    <ResourceState {...state} />
    {!state.loading && !state.error && <>
      {writable && <UploadForm key={latch.generation} path={path} latch={latch} onFinished={finished} />}
      {latch.locked && <ReadbackPanel recovery={latch} config={readbackConfig} />}
      <MediaGalleryView
        key={`gallery-page-${page}`}
        items={state.data?.items}
        attachmentsPath={path}
        canAnalyzeAi={canAnalyzeAi}
        showUploaderRoleBadge={showUploaderRoleBadge}
        writable={writable}
        onDeleted={() => { state.retry(); onAttachmentsChanged?.() }}
      />
      {Array.isArray(state.data?.items) && state.data.items.length === 0 && (
        <p>Chưa có ảnh đính kèm nào trên hồ sơ này.</p>
      )}
      {Array.isArray(state.data?.items) && <Pagination page={page} total={state.data.total} onChange={setPage} title="ảnh đính kèm" />}
    </>}
  </section>
}
