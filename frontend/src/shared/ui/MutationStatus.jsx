import { ReadbackPanel } from './ReadbackPanel.jsx'

export function MutationStatus({ mutation, reload, readback = null, hideCreateNotice = false }) {
  const recovery = mutation.recovery
  return <>
    {mutation.error && <p role="alert" className="error">{mutation.error}</p>}
    {!hideCreateNotice && !mutation.error && recovery?.notice === 'saved' && mutation.kind === 'create' && (
      <p role="status">Đã lưu bản ghi mới. Biểu mẫu đã được làm trống cho lần nhập tiếp theo.</p>
    )}
    {recovery?.notice === 'refresh_failed' && (
      <p role="alert" className="error">Đã lưu thành công nhưng chưa làm mới được dữ liệu hiển thị. Không gửi lại biểu mẫu vừa lưu.</p>
    )}
    {mutation.requiresReadback && <ReadbackPanel recovery={recovery} config={readback} reload={reload} />}
  </>
}
