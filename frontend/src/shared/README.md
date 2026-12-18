# Shared frontend

`existing-entry.js` và `use-existing-entry.js` kiểm bản ghi một lần qua GET phân trang trước khi mở form AAS/nghiệm pháp. Chỉ kết luận chưa có sau khi đọc hết lịch sử; lỗi/abort/metadata sai giữ khóa, có retry, bỏ response khi đổi tài nguyên/session. Không thay uniqueness hoặc authorization backend.

`use-mutation-recovery.js` cung cấp `isReadbackCurrent(token)` đọc trạng thái store hiện tại để từ chối matcher async hoàn tất sau invalidation/logout. UI readback có matcher async và cờ giữ khóa PROMs, xem [ui](ui/README.md). Lỗi môi trường chặn ghi `403/3101` là từ chối trước mutation, giữ draft theo luồng lỗi 403 hiện có.

- [api/](api/README.md): HTTP client/envelope, business/health URLs và raw media.
- [recovery/](recovery/README.md): session-scoped recovery store trong memory, state machine reservation/conflict/uncertain/readback và context hook.
- [session/](session/README.md): context dùng chung, không import feature.
- [ui/](ui/README.md): bảng/chi tiết/phân trang/trạng thái mutation và `ReadbackPanel`.
- use-resource.js: read/abort, tránh dữ liệu request cũ, nhận `refreshKey` và `enabled`, cung cấp `refetch({ signal })` trả Promise thật và `applyData` cho readback đối soát, 401 logout.
- use-mutation.js: kết hợp ref local với `reserveWrite` đồng bộ trong recovery store, hoàn tất `finishSaved` trước `onSaved` (tách `refresh_failed`), unmount khi đang ghi chuyển sang `uncertain`; lỗi 400/403/404/413/415/429 giữ form, 409 chuyển `conflict`, network/timeout/5xx/malformed chuyển `uncertain`.
- use-mutation-recovery.js: facade `useSyncExternalStore` + `RecoveryContext` theo `scopeKey`/`forKey(formKey)`.
- use-workspace-counters.js: đồng bộ badge số lượng thông báo chưa đọc, hàng đợi chờ nhận ca và thông tin khoa/phòng nhân viên từ `GET /workspace/counters`.

Không tự retry mutation, lưu token/draft hoặc quyết định clinical authorization. Feature khai báo field/payload.
