# Tài liệu dự án

Đọc [README gốc](../README.md) để chạy local, sau đó chọn tài liệu theo nhu cầu. Các plan thực thi đã xong, bản dự thảo bị thay thế và nhật ký sửa lỗi lặp đã được hợp nhất; trạng thái dưới đây lấy theo code và kết quả đã xác minh.

| Tài liệu | Nội dung |
|---|---|
| [Trạng thái dự án](project-report.md) | Chức năng đã có, chưa hỗ trợ và giới hạn nghiệm thu |
| [API hiện hành](current-api.md) | Route, payload/response, kiểu dữ liệu và quyền |
| [OpenAPI 3.0](openapi.json) & [Postman](postman-collection.json) | Đặc tả máy đọc và bộ request kiểm thử `/health` & `/api/v1/*` |
| [Bản đồ schema](project-schema-map.md) | **62 bảng / 671 cột**, 6 view và quan hệ chính; [DDL baseline](mayday.sql) chỉ có cấu trúc, không được import vào DB chung |
| [Ranh giới database](database-boundaries.md) | Ownership, cách ly nhóm và persistence còn thiếu |
| [Quy tắc nghiệp vụ](clinical-policy.md) | Workflow/CAP/MAN/TUY_CHINH/UAS, quyết định đã chốt và phần chuyên môn |
| [Bản đồ trường tự khai](self-report-field-map.md) | Field API → bảng/cột thật và phần chưa có persistence |
| [Đối chiếu yêu cầu](requirements-traceability.md) | Yêu cầu → code/test và đầu mối quyết định |
| [Kiểm thử](testing.md) | Kết quả unit (`318` backend / `105` frontend), 5 luồng browser, `82` bước E2E PostgreSQL thật và hướng dẫn OTP Telegram (cập nhật 16/12) |
| [slide-gaps](slide-gaps.md) | API theo slide/Sheet chưa làm hoặc khác Sheet, và lý do |
| [Vận hành](production-runbook.md) | Cấu hình local/hosting, DB guard, preflight và xử lý lỗi |
| [Context](context/README.md) | Kiến trúc, domain, bảo mật và nguồn đề bài |

Code/tests/DDL xác lập hiện trạng; chỉ đạo mới nhất của owner xác lập giải pháp mong muốn. Slide/workbook là nguồn yêu cầu, không chứng minh endpoint hay bảng đã tồn tại. Không thêm schema hoặc thay contract để làm xanh test của repo khác.
