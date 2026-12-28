# Shared HTTP

- `errors.js`: HttpError có kiểm soát.
- `http.js`: 404/error handler, che raw stack/SQL/body/provider errors; ghi log metadata allowlist cho nhánh 500/503 qua `request-log.js`.
- `request-log.js`: gán request ID do server tạo và xây dựng bản ghi lỗi allowlist (`request_id`, `method`, `route` template, `status`, `error_name`, `error_code`); không ghi URL/query/body/headers/message/stack/PII.
- `ids.js`: `isBigintId(value)` — kiểm tra ID BIGINT dương dạng chuỗi thập phân (≤ 9223372036854775807); dùng chung cho auth, signup, cấu hình, administration, clinical và media.
- `password-policy.js`: hằng số `BCRYPT_COST = 12`, dummy bcrypt hash cost 12 và kiểm tra password mới (6..72 UTF-8 bytes, không NUL) dùng chung cho auth/signup/administration.
- `rate-limit.js`: first-contact limiter 10 attempts/account/phút, tối đa 1000 entries, fail closed khi đầy; trả 429/Retry-After.

Limiter chỉ trong process, không persistent/distributed quota. Không đưa nghiệp vụ riêng hoặc dữ liệu y tế vào shared/log; auth limiter nằm trong auth module.

`name-search.js`: tìm tên không phụ thuộc thứ tự. `nameMatchSql(cột, từ khóa, values)` tách từ khóa theo khoảng trắng (tối đa 6 từ), đẩy một mẫu `ILIKE` đã escape cho mỗi từ và trả điều kiện yêu cầu tên chứa **mọi** từ, nên "An Thuỳ Nguyễn" tìm ra "Nguyễn Thuỳ An". Dùng cho tìm bệnh nhân và tìm trong Bàn khám EMR; số điện thoại và mã vẫn khớp theo cả từ khóa.
