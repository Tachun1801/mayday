---
trigger: always_on
description: Tuyệt đối cấm thay đổi cấu trúc/schema trên database PostgreSQL dùng chung của dự án Mayday (cho phép ghi dữ liệu test khi bật DATABASE_WRITE_ENABLED=true).
---

# Quy tắc bất di bất dịch: Tuyệt đối không chỉnh sửa cấu trúc Database dùng chung

**Owner xác nhận mới nhất (08/12/2026 & 14/12/2026):** Bản DB riêng đã được gỡ khỏi dự án; backend kết nối trực tiếp vào PostgreSQL dùng chung. Được phép ghi dữ liệu tổng hợp/test (`INSERT`, `UPDATE`, `DELETE`) khi `DATABASE_WRITE_ENABLED=true`, nhưng **tuyệt đối không được thay đổi cấu trúc/schema** dưới bất kỳ hình thức nào.

## Quy tắc bắt buộc
1. **Cấm tuyệt đối mọi thao tác đổi cấu trúc/schema lên DB thật:** Không bao giờ chạy DDL (`CREATE`, `ALTER`, `DROP`, `TRUNCATE`), migration, seed, `GRANT`/`REVOKE`/RLS hay dựng DB thay thế.
2. **Bảo vệ dữ liệu hiện có khi kiểm thử:** Unit test mặc định chạy bằng pool/storage giả (không chạm DB thật). Khi cần ghi dữ liệu test lên DB dùng chung theo yêu cầu chủ dự án, chỉ tạo/sửa/xóa dữ liệu tổng hợp riêng và giữ nguyên dữ liệu y tế hiện hữu; kiểm tra cấu trúc dùng giao dịch `BEGIN TRANSACTION READ ONLY` và không bao giờ in `DATABASE_URL` hay secrets ra log/phản hồi.
3. **Không tự bật ghi khi chưa được cấu hình chủ đích:** `DATABASE_WRITE_ENABLED=false` là mặc định trong mã nguồn và `.env.example` (khi tắt, chỉ cho đọc và 3 route phiên `login`/`refresh-token`/`logout`).
