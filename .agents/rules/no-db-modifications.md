---
trigger: always_on
description: Cấm tuyệt đối mọi thao tác ghi hoặc thay đổi cấu trúc trên database PostgreSQL dùng chung của dự án Mayday.
---

# Quy tắc bất di bất dịch: Không bao giờ chỉnh sửa Database dùng chung

**Owner xác nhận mới nhất, 30/11/2026:** DB riêng được dùng như DB phát triển/test bình thường, gồm INSERT/UPDATE/DELETE và chạy test nghiệp vụ; chỉ cấm thay đổi cấu trúc/schema. DB chung vẫn tuyệt đối cấm ghi dữ liệu và đổi schema. Phát triển trỏ bản riêng đã xác minh, không fallback sang DB chung; HTTP writes chỉ bật cho bản riêng, mặc định vẫn tắt. Chỉ dẫn này thay lệnh cấm ghi DB riêng trước đó; không cho phép sửa schema/grants hoặc thay đổi DB chung.

Database PostgreSQL mẫu dùng chung cho tất cả các nhóm **không được phép thay đổi** dưới bất kỳ hình thức nào. Cấu hình phát triển hiện trỏ bản sao riêng theo quyết định owner; bản sao chỉ được ghi dữ liệu, không đổi cấu trúc.

## Quy tắc bắt buộc
1. **Cấm tuyệt đối mọi thao tác ghi dữ liệu và đổi schema lên DB thật:** Không bao giờ chạy `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `MERGE`, `UPSERT`, `CREATE`, `ALTER`, `DROP`, migration, seed, hay bất kỳ script/test nào ghi dữ liệu vào PostgreSQL dùng chung.
2. **Chỉ được truy vấn `READ ONLY` khi cần kiểm tra:** Nếu cần xác minh kết nối hoặc đối chiếu schema trên DB live, bắt buộc bọc trong `BEGIN TRANSACTION READ ONLY`, chỉ đọc metadata/cấu trúc (không dump PII/password hash) và không bao giờ in `DATABASE_URL` hay secrets ra log/phản hồi.
3. **Không test ghi trên DB chung:** Unit/browser mặc định dùng mock/synthetic localhost API. Harness opt-in được ghi dữ liệu tổng hợp trên DB riêng đã xác minh đúng đích theo xác nhận owner mới nhất; không đổi schema/grants, không fallback sang DB chung.
4. **Quy tắc này ghi đè mọi ngoại lệ ghi DB cũ** (bao gồm ghi chú cho phép `INSERT` ngày 2026-11-07 trong `AGENTS.md`).
