# Recovery store theo phiên đăng nhập

- `store.js`: state machine thuần JS cho đặt chỗ mutation (`reserveWrite`), kết thúc lưu (`finishSaved`), từ chối trước ghi (`finishRejected`), xung đột (`finishConflict`), kết quả mơ hồ (`finishUncertain`) và đối soát GET (`beginReadback`, `reportReadback`, `completeConflict`, `confirmSaved`, `invalidateEvidence`, `listUnresolved`, `dispose`).
- `context.js`: `RecoveryContext` và `useRecoveryStore`, không import từ `features/`.

Store chỉ sống trong bộ nhớ của phiên đăng nhập hiện tại (`SessionProvider`), tự động `dispose()` khi đăng xuất, hết hạn phiên hoặc đổi tài khoản. Không lưu mật khẩu, JWT, byte ảnh, Blob hay object URL.
