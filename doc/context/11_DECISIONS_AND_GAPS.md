# 11 — Quyết định hiện hành và điểm còn thiếu

## Database và phạm vi owner đã chốt

Quyết định mới nhất của owner (08/12 & 14/12/2026): bản DB riêng đã được gỡ khỏi dự án; backend trỏ trực tiếp DB chung và được phép ghi dữ liệu test/tổng hợp khi bật `DATABASE_WRITE_ENABLED=true`, nhưng **tuyệt đối cấm thay đổi cấu trúc/schema** (không DDL, migration, seed/reset, `GRANT`/`REVOKE` hay import dump). `DATABASE_WRITE_ENABLED=false` vẫn là mặc định trong mã nguồn; từ 26/12/2026, owner yêu cầu sửa cấu hình chặn phân công Khoa/Phòng nên `.env.example` bật tường minh `true` cho phát triển/demo (khi tắt, chỉ cho đọc và 3 route phiên `login`/`refresh-token`/`logout`).

Baseline **62 bảng / 671 cột** (cập nhật 16/12/2026 từ metadata `READ ONLY` DB chung; trước đó 62/663 ngày 14/12 và 46/527 ngày 08/12) và 6 view (`v_chukytheodoiuas7`, `v_phiendangnhap_hieu_luc`, `v_hosobenhan_hieu_luc`, `v_doi_chieu_phan_loai`, `v_thietbinhanthongbao_hieu_luc`, `v_chidinhcanlamsang_tong_quan`). Bản riêng đã gỡ; quyền SQL nhóm khác và mapping tenant chưa được xác minh; ownership/doctor/branch không đồng nghĩa group isolation. [Ranh giới DB](../database-boundaries.md) giữ inventory và câu hỏi cho manager.

## Giới hạn đọc/ghi nhân viên cùng chi nhánh — owner, 26/12/2026 & 27/12/2026

Admin chỉ xem và quản lý tài khoản nhân viên thuộc chi nhánh của mình. Backend bỏ ngoại lệ toàn chi nhánh theo tên vai trò `admin` cho cả đọc (`/admin/accounts`, danh sách/tổng số/chi tiết `/admin/users`, scope tài khoản quản lý phiên) lẫn mọi ghi nhân viên (`createStaff`, `assignStaff`, `updateAccount`, `deleteAccount`). Chi nhánh suy từ `nhanvien` theo danh tính đã xác thực; `branch_id` khác chi nhánh bị `403/3101`, ID nhân viên ngoài phạm vi trả `404` (`3007`/`9992`). `assignStaff` cấm chuyển chi nhánh và chỉ cập nhật `ma_khoa_phong`, `ma_phong_kham` kèm `AND ma_chi_nhanh = $4`. Tài khoản chỉ là bệnh nhân giữ nguyên phạm vi quản lý hiện hành.

## Contract đang dùng

- Express/CommonJS, React/Vite/JSX, một pg.Pool; `/api/v1`, envelope code/message/data, success `1000` kể cả create; bigint ID chuỗi, decimal giữ precision. Patient-not-found và record-not-found đều trả `404/4001` (bảng mã chi tiết không có mã riêng cho bệnh nhân).
- Username/SĐT + bcrypt, JWT HS256 15 phút kèm `sid` và `refresh_token` (`phiendangnhap`/`refreshtoken`), token Web trong memory. Reload principal/quyền mỗi request; đổi mật khẩu hoặc thu hồi phiên qua API (`sessions.revoke`) vô hiệu phiên/token. Logout thu hồi phiên trên máy chủ.
- DB role–permission + backend action mapping. Capability luôn đi cùng resource scope; admin không tự được đọc tất cả bệnh án. Admin staff same-branch, subset grants, chặn self role/active, self-delete và own-role mapping; `DELETE /admin/users/:id` cho phép xóa tài khoản trong phạm vi khi không còn bản ghi phụ thuộc (chặn FK `409`), không cho chuyển chi nhánh hay reset mật khẩu người khác.
- Self-report dùng field thật cho CAP/MAN và tiền sử theo cặp, queue chung; patient sửa khi draft chưa visit. Accept nguyên tử tạo initial visit, record `draft → in_progress → completed` (hỗ trợ cả `CAP`, `MAN` và hồ sơ mẫu động `TUY_CHINH` gắn `ma_mau_ban_dau` / `phienkham.ma_mau`), first-exam ghi một lần khi bắt đầu; follow-up trên assigned record.
- Staff visit ghi đúng caller doctor; khóa parent trước child/complete và transaction cha/subtype. Phòng khám gắn khoa cùng chi nhánh qua `phongkham.ma_khoa_phong` (`ON DELETE SET NULL`), nhân viên gắn khoa/phòng qua `nhanvien.ma_khoa_phong` & `ma_phong_kham` (`ck_nv_phong_can_khoa`).
- UAS daily today-only Asia/Ho_Chi_Minh, HSS sẩn phù/ISS ngứa 0..3, duplicate denied, generated score do DB tính. Có cycle/link, thuốc tùy chọn và weekly read theo record. N03 nhập/đọc trên bảng thật; AAS/nghiệm pháp không mời tạo lại sau lưu.
- Media private JPEG/PNG/static WebP ≤5 MiB, UI mặc định ≤10 ảnh tuần tự kèm tùy chọn gửi gộp atomic (`POST /image-attachments/upload-multiple`); owner/assigned staff, same-record refs, active recheck dưới lock; binary authorized no-store, không public locator.
- Lost-response readback phải đúng snapshot/ID/owner, không auto retry. PROMs không có operation key bền vững nên uncertain giữ khóa và đối soát thủ công.

[API hiện hành](../current-api.md), [quy tắc nghiệp vụ](../clinical-policy.md) và README module giữ contract cụ thể, trạng thái approved/pending và lock ordering.

## Cập nhật 08/12/2026: adapter theo slide/Sheet

- DB riêng là bản local tạm thời của owner; khi xong owner trỏ lại DB chung và xóa mọi code/cấu hình liên quan DB riêng. Trong lúc đó backend khởi động với `CLOUDINARY_*` để trống để các dòng `tepdinhkem` sao chép không xóa được ảnh thật.
- Slide 1–9 được làm thành adapter mỏng bọc service cũ, dùng mã nội bộ của bảng chi tiết, trả ra bằng bảng gộp từ 08/12 (`1000` kể cả HTTP 201, `3007`/`3008`, `3103`–`3106`, `4xxx`–`8xxx`). Trường Sheet không có cột hoặc trái chính sách bị từ chối `2003`. Xung đột hoặc thiếu chỗ lưu thì không làm, chỉ ghi vào [slide-gaps](../slide-gaps.md).
- Slide 10 (thông báo, 4 API) và slide 11 (biểu mẫu động, 11 API) không làm: DB không có bảng; trùng gap B01/B03/B04 bên dưới.
- Thư viện mới: `multer@2.5.0` cho `POST /image-attachments/upload`.
- Kiểm chứng hiện tại (16/12/2026): **318/318** unit test backend, **105/105** unit/render test frontend, hai lint sạch, `vite build` sạch (`173` modules), 5 luồng browser synthetic PASS, **82/82** bước HTTP E2E trên PostgreSQL thật PASS (`0` dòng tồn đọng sau rollback), trình diễn trực tiếp 4 chặng trên trình duyệt PASS; `db:verify` chỉ đọc trên DB chung đạt (**62 bảng / 671 cột** khớp baseline).

## Những gap còn lại ngoài biên schema/nhóm Web

| Phần | Tình trạng |
|---|---|
| B01/B02/E02 | **B01 đã hoàn tất toàn bộ phần DB hỗ trợ (14/12 & 16/12):** Slide 11 (11 API + `publish` + mẫu `BENH_AN` Công khai/Riêng tư `pham_vi_chia_se` + `copy`), `medrec01`/`02` (`phieuphanloai` + `v_doi_chieu_phan_loai`), `medrec03` (`TUY_CHINH` + `ma_mau_ban_dau`) và `medrec08`/`10` (`phieutraloi` + `fn_nop_phieu`). Chỉ còn `ansimg01/03/04` chưa làm vì DB không có bảng nối ảnh với câu trả lời (`answer_images`). |
| B03/B04/B05 | **B05** xong 08/12 (`phiendangnhap`/`refreshtoken`). **B03** xong 14/12 (`makhoiphuc` + Telegram Bot OTP). **B04** xong 14/12 & 16/12 (5 API thông báo + `notifications.publisher.js` tự phát thông báo vào `thongbao`; gửi push FCM ra thiết bị thật chờ credentials Firebase). |
| B06/B07 | **B06** xong đầy đủ backend + UI (`lab01`/`lab02`, danh mục CLS cho cả `CAP`/`MAN`/`TUY_CHINH`, hủy phiếu/mục, liên kết kết quả). **B07** (`parent_role_id` cây vai trò, bảng endpoint mapping) không có cột/bảng trong DB. |
| U05/AI | Đã mở khóa nhập đánh giá mức độ hoạt động bệnh UAS7 (`danhgiamucdohoatdongbenh`) cho bác sĩ và cổng proxy `POST /api/v1/ai/predict/image` nối sang service AI ngoài qua `AI_PREDICT_URL` (`503/9002` khi chưa cấu hình). |
| Chuyên môn | P05–P08 và các vòng đời mở rộng vẫn cần xác nhận riêng; không coi code/test PASS là clinical approval. |
| Lifecycle/AI | Transfer/reopen/reclassify, version/sign/retention cần policy/mapping; AI ngoài phạm vi. |
| Vận hành | Group isolation/live deployment chưa chứng minh; lịch sử Git còn payload SQL cũ, xem [runbook](../production-runbook.md). |

Các ví dụ slide/workbook về table count, prefix, code1001, ISS/HSS, items/medicines, size upload và status không được dùng để đổi contract im lặng. DDL/code thực tế xác lập hiện trạng, owner xác lập ý định mới; [nguồn](13_SOURCES.md) giữ provenance. Thiếu persistence, policy, provider và kiểm chứng là các loại gap khác nhau, không gộp thành “DB không làm được”.

## Kiểm chứng

Checkpoint lịch sử `30/11` (173 API HTTP→PG riêng, 204 backend unit, 66 frontend unit) đã được cập nhật bởi các đợt kiểm chứng `08/12` và `14/12` ở mục trên. [Kiểm thử](../testing.md) phân biệt evidence PG thật, provider giả và giới hạn hiện có; không tuyên bố toàn bộ yêu cầu nguồn hoặc production hoàn tất.
