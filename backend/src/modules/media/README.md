# Ảnh y tế riêng tư

Mount `/api/v1/medical-records/:id/attachments`: GET metadata, POST raw image, GET `/:attachmentId/content`, POST `/:attachmentId/ai-analyze` (ủy quyền `records.read` + `media.read`, gọi `integrations/attachment-ai.service.js` kèm `capacity` lease). Owner/assigned staff phải có media capability; chỉ active record được upload, completed chỉ đọc. [Contract](../../../../doc/current-api.md), [vận hành/đối soát](../../../../doc/production-runbook.md).

- `media.routes.js`: auth, parser 5 MiB, capacity 1 operation/account và 4/process; giữ lease tới khi response/work kết thúc, kể cả abort.
- `media.validation.js`: JPEG/PNG/static WebP, signature/content, kích thước ≤16384 và ≤40M pixels, filename UTF-8.
- `cloudinary.client.js`: signed authenticated upload/download/destroy, UUID mới, fixed HTTPS host, timeout và response bounds; provider URLs/keys chỉ phía backend.
- `media.repository.js`: SQL `tepdinhkem` (kèm tùy chọn `phan_loai_muc_dich` / `category` ≤ 100 ký tự, `mo_ta_tep` / `description` ≤ 2000 ký tự và `diem_do_mo` qua header `X-File-Blur-Score` `0..9999.99`), scoped bằng public clinical record-access; metadata không xuất locator/private paths.
- `media.service.js`: scope/state và phối hợp provider → parent lock/recheck → metadata transaction.

Upload ngoài DB transaction. Lỗi trước COMMIT bù trừ asset mới; COMMIT không rõ thì đọc lại đúng record/account/locator, chưa xác minh được phải giữ asset riêng tư và báo đối soát. Không xóa object có thể đã referenced. Binary response private/no-store, không redirect; UI dùng Blob/revoke. Legacy locator ngoài adapter trả lỗi có kiểm soát.

Tests `media.test.js` dùng provider/pool giả, HTTP loopback và ảnh tổng hợp; `lesion-write.test.js` kiểm tra attachment graph. Chạy `npm test` từ backend; chưa full application/DB/provider E2E.

## Adapter slide 8 (`sheet-media.*`)
`POST /api/v1/image-attachments/upload`, `POST /api/v1/image-attachments/upload-multiple`, `GET /api/v1/image-attachments/view/:id`, `GET /api/v1/image-attachments/user/:user_id` và `DELETE /api/v1/image-attachments/:id`: routes → controller → service → repository (+ mapper; dùng lại `identifier` của clinical). Xóa: kiểm tra kho ảnh quản lý được locator → xóa dòng trong transaction → commit → `destroyLocator`; lỗi hủy tệp sau commit trả `503/9903` và cần đối soát. Xem thêm `doc/slide-gaps.md`.

## img01 & upload-multiple (multipart)

`sheet-media.upload.js` (multer, bộ nhớ: 1 tệp `file` cho `/upload` qua `media.service.upload` + `capacity.middleware`, và tối đa 10 tệp `images` cho `/upload-multiple` qua `media.service.uploadBatch` nguyên tử + `capacity.batchMiddleware` tối đa 1 batch đồng thời toàn tiến trình, giới hạn 5 MiB/tệp, ánh xạ lỗi sang `6001`–`6004`/`2003`/`2007`) chạy sau `authenticate`, `authorize('media.write')` và `capacity`. `capacity.js` là một bộ giới hạn dùng chung cho route cũ và adapter slide 8, được tạo một lần trong `app.js`. Tên tệp UTF-8 được giải mã lại vì busboy đọc là latin1.

