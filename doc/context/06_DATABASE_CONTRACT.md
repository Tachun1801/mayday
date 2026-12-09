# 06 — Hợp đồng database

## Xác minh DB dùng chung — 28/11/2026

Owner xác nhận endpoint cấu hình trong `backend/.env` là database mẫu dùng chung cho các nhóm MayDay; nhóm không được tự thay đổi database đó. Giữ cấu hình kết nối riêng tư trong file môi trường đã được Git ignore; không sao chép credentials vào tài liệu hoặc frontend. Lần đối chiếu này chỉ đọc metadata và danh mục phân quyền, không sửa dữ liệu/schema hoặc import dump.

- `npm run db:check`: thành công, PostgreSQL 17.10, transaction READ ONLY được xác nhận; TLS tắt theo ngoại lệ đã được owner cho phép cho endpoint hiện có.
- `npm run db:verify`: thành công, khớp `doc/mayday.sql` về 44 bảng/507 cột: tên/thứ tự/kiểu dữ liệu/NOT NULL/generated/identity/default presence. Các permission được code tham chiếu đều tồn tại; signup role được cấu hình tồn tại và có các grant patient mà verifier yêu cầu.
- Kết quả không chứng minh toàn bộ schema giống tuyệt đối: chưa so sánh đầy đủ constraint, index, trigger, nội dung default/generated expressions, view hoặc dữ liệu từng hàng; chưa nghiệm thu quyền ghi/runtime clinical workflows. Không suy ra có một DB local đang chạy từ sự hiện diện của file dump.

Nguồn cấu trúc: [mayday.sql](../mayday.sql), **46 bảng và view v_chukytheodoiuas7, v_phiendangnhap_hieu_luc** (08/12 thêm `phiendangnhap`, `refreshtoken` và 8 hàm/trigger quản lý phiên, lấy từ metadata chỉ đọc). Audit deploy 16/11/2026 đã loại COPY payload khỏi working copy, giữ nguyên các byte SQL còn lại; không execute/import hoặc seed. Các commit cũ vẫn có dữ liệu định danh/password hash, cần owner xử lý lịch sử Git và tài khoản bị ảnh hưởng trước phát hành. [Schema map](../project-schema-map.md) giữ nhóm bảng/ràng buộc, tránh chép lại toàn bộ DDL.

## Quy tắc thực hiện

- Chỉ backend dùng một pg.Pool cấu hình qua private DATABASE_URL/DATABASE_ENABLED; frontend không DB credential/SQL.
- Database-first, không thêm/sửa/xóa schema, migration, seed, DB container hay storage thay thế. **Cập nhật hiện hành từ 28/11/2026 (`.agents/rules/no-db-modifications.md`): cấm tuyệt đối mọi thao tác ghi (kể cả INSERT) trên PostgreSQL dùng chung.** Nhóm đã dùng 1 lệnh INSERT được duyệt ngày 07/11 cho quyền bệnh nhân (bằng chứng lịch sử); từ 28/11 về sau không thực hiện bất kỳ thao tác ghi nào lên DB dùng chung.
- Discovery READ ONLY trên DB dùng chung; mọi bài test ghi E2E chỉ chạy trên mocks hoặc DB test local cô lập (đã xác minh đích loopback) theo [Kiểm thử và nghiệm thu](../testing.md). Không dùng DB dùng chung làm môi trường disposable hoặc thử ghi rồi rollback.
- SQL tham số hóa, identifiers allowlist, list bounded; multi-row/cha-subtype cùng client/transaction, release mọi nhánh. Constraint violation trả lỗi có kiểm soát, không raw SQL.
- Identity nguoi/taikhoan/benhnhan/nhanvien tách biệt; phone không unique, username unique không phân biệt hoa thường. RBAC vaitro/quyenhan/vaitroquyenhan; không query English tables từ slide.
- hosobenhan, phienkham và ketquacanlamsang có subtype CAP/MAN và deferred FK; assignment tại phienkham.ma_bac_si. Không invent template_id/completed_at/record-level doctor.
- Không ghi generated expressions; giữ bigint/numeric precision, date/time/nullability theo [current-api](../current-api.md). Row locks/conditional writes và UNIQUE bảo vệ state/race thay vì chỉ SELECT trước.
- TLS xác minh certificate trừ ngoại lệ sslmode=disable cho endpoint hiện có được owner duyệt; không startup statement_timeout, timeout query phía client.

- DB riêng là bản local tạm của owner (xem [11](11_DECISIONS_AND_GAPS.md)); khi xong sẽ trỏ lại DB chung và xóa mọi code/cấu hình liên quan DB riêng. Adapter theo Sheet dùng số điện thoại làm username nên trùng trả `3006`.

## Khả năng còn thiếu và bằng chứng

Không có persistence cho dynamic forms/answers/answer_images, notifications/device/settings, OTP/reset/session/blacklist hoặc lab-request header/items. Không dùng bảng chuyên biệt để giả đáp ứng yêu cầu này; [decisions](11_DECISIONS_AND_GAPS.md).

Audit READ ONLY lịch sử (07/11 và 28/11) khớp 44 bảng/507 cột về tên/thứ tự/type/NOT NULL/generated/identity/default presence (sau một INSERT patient role-permission được phép ngày 07/11). **Cập nhật 29/11/2026:** đã nghiệm thu đối chiếu 8 hạng mục schema (`44` bảng, `1` view, `507` cột, `336` constraints khớp ngữ nghĩa — chỉ khác 14 pretty-print cast giữa PG 17.10/17.9, `114` indexes, `22` triggers, `2` functions, `34` sequences) và chạy 60 nhóm case bằng chứng kết hợp trên PostgreSQL 17.9 local cô lập (`mayday_test_20261129_2238`) tại [Kiểm thử và nghiệm thu](../testing.md); DB dùng chung vẫn giữ khóa ghi tuyệt đối. Chi tiết tại [báo cáo](../project-report.md), CLI tại [scripts](../../backend/scripts/README.md) và [runbook](../production-runbook.md).
