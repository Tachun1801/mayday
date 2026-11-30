# Ảnh riêng tư Web

MediaPanel.jsx cung cấp metadata/phân trang, UploadForm (hiển thị ảnh thu nhỏ `<img className="private-image">` từ object URL local và revoke khi đổi tệp/hoàn tất batch/unmount) và public PrivateImage cho hồ sơ/lesion views. Chọn tối đa 10 JPEG/PNG/WebP, mỗi ảnh ≤5 MiB; raw uploads dùng reservation cấp batch trong recovery store, báo callback `onAttachmentsChanged` để đồng bộ bộ chọn ảnh tổn thương, và dùng `ReadbackPanel` đối soát `/attachments` khi batch dở dang hoặc outcome chưa rõ.

PrivateImage tải Bearer → Blob → object URL khi bấm xem; hide/unmount/decode failure revoke URL, abort request cũ, 401 kết thúc phiên. Không provider URL/credentials hoặc browser persistence. Completed ẩn upload nhưng còn scoped view. Tests media-api/render và browser CAP/MAN/PATIENT dùng fake API. [Contract](../../../../doc/current-api.md).
