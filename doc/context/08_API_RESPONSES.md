# 08 — API Response Contract and Business Errors

> **Bảng mã response (đổi ngày 08/12/2026, theo thầy):** API trả ra ngoài dùng **bảng gộp** của tab `3. response code` (cột G–L). Các mã 4 chữ số chi tiết còn xuất hiện trong tài liệu này (`3106`, `4001`, `2001`...) là **mã nội bộ** (service, log, unit test); khi trả HTTP chúng được đổi một lần ở `backend/src/shared/response-codes.js`. Bảng đổi: `9992` (không tồn tại) ← 3007, 4001, 4008, 4101, 4103, 4104, 6005, 7001–7003, 8103, 9102 · `9993` ← 3004, 3005 · `9994` (không có dữ liệu) ← 4002, 5001 · `9995` (chưa xác thực người dùng) ← 3008, 3009 · `9996` (đã tồn tại) ← 3006, 4102 · `9998` (token sai) ← 3001, 3002, 3003 · `9999` (exception) ← 9001, 9002, 9901, 9903 · `1001` (lỗi DB) ← 9902 · `1002` (thiếu tham số) ← 2001, 4006, 4007, 5005, 6001, 7004, 7005, 8001, 8002, 8101, 8102, 9101 · `1003` (sai kiểu) ← 2002, 2007, 6002 · `1004` (sai giá trị) ← 2003–2006, 4004, 4009, 5003, 5004, 7006, 7007, 9003 · `1006` ← 6003 · `1007` ← 6007 · `1008` ← 6004 · `1009` (không có quyền truy cập) ← 3101–3106 · `1010` (đã thực hiện trước đó) ← 4003, 4005, 4105, 5002, 6006, 8003. Route lạ có token hợp lệ trả `9992` (chưa có token thì `9998` vì xác thực chạy trước), thân quá lớn `1004`, quá giới hạn tốc độ và CORS `1009`; lỗi 4xx/5xx không có mã nghiệp vụ lấy mã theo HTTP status (415→`1003`, 409→`1010`, 5xx→`9999`). Mất độ chi tiết ở phía client: `3105`/`3106` đều thành `1009`, `3007`/`3008` thành `9992`/`9995`; thông điệp (`message`) vẫn giữ nội dung chi tiết.

## Contract mới được owner chấp nhận — 2026-11-07

Các write slices DB-first giữ code1000/OK và HTTP201 cho create, HTTP200 cho update/read; bigint string, bool boolean, decimal input string, date YYYY-MM-DD. PATCH chỉ field gửi, null clear nullable. Mã lỗi đã có được tái sử dụng; không tự thêm1001 hoặc blanket-stringify. Exact endpoint payloads/errors tại [current-api](../current-api.md). New create response tối thiểu identifiers; UI không báo thành công/auto retry khi outcome chưa rõ, yêu cầu readback. Các response nguồn cũ có fields không có persistence không được giả nhận/lưu.

Signup trả201/data{account_id,patient_id}, không auto-token/verified flag. First-contact lookup200 chỉ patient_id/full_name/birth_date/gender; no match/đã có hồ sơ404 không danh tính; intake201/data{patient_id,record_id,visit_id,status:draft}, cạnh tranh409. Media upload201/data{id,record_id}; authorized content là binary riêng tư, không JSON/signed redirect. Rate limits429+Retry-After không bịa business code; provider503/9903 có thông báo chung, không URLs/keys/raw errors. Account/UAS read scope siết lại giữ envelope/field types.


## Response envelope

From the detailed API Sheet, typical success/error responses use:

```json
{
  "code": "1000",
  "message": "OK",
  "data": {}
}
```

- `code` is a **string application code**, not the HTTP status. Choose HTTP 2xx/4xx/5xx separately and consistently after inspecting existing contracts.
- Successful reads usually use `"1000"`. Several create endpoints in slides/endpoint tabs use `"1001"` (Created successfully) **but `1001` is missing from the central response-code tab**. **Resolved by the owner:** the adapters return `1000` even for HTTP 201; `1001` is not used.
- `message` is an external string. Avoid leaking internal stack traces, SQL, secrets or record contents into it.
- `data` contains an object or array as specified by each API tab. Do not assume every endpoint returns an identical pagination wrapper.
- Some endpoints are described as returning IDs/bools as strings. Respect verified endpoint contracts, and transform in a dedicated serializer/FE API adapter.
- Client must handle token expiry and `3101`/`3106` without assuming access based on a visible menu.

## Business code inventory from Google Sheet

| Code | Message in Sheet | Intended situation |
|---|---|---|
| `1000` | OK | Thành công |
| `2001` | Missing required parameter | Thiếu tham số |
| `2002` | Invalid parameter type | Sai kiểu |
| `2003` | Invalid parameter value | Sai giá trị |
| `2004` | Invalid phone number format | Sai định dạng số VN |
| `2005` | Invalid email format | Sai email |
| `2006` | Invalid date format | Ngày phải YYYY-MM-DD |
| `2007` | Request body invalid | JSON body không hợp lệ |
| `3001` | Token is invalid | Token sai |
| `3002` | Token expired | Token hết hạn |
| `3003` | User not authenticated | Chưa xác thực |
| `3004` | OTP incorrect | OTP sai |
| `3005` | OTP expired | OTP hết hạn |
| `3006` | User phone or email already exists | Trùng tài khoản |
| `3007` | User account not found | Không có user |
| `3008` | Password incorrect | Sai mật khẩu |
| `3009` | Old password incorrect | Sai mật khẩu cũ |
| `3101` | Permission denied | Không được phép |
| `3102` | Admin role required | Yêu cầu Admin |
| `3103` | Doctor role required | Yêu cầu Doctor |
| `3104` | Patient role required | Yêu cầu Patient |
| `3105` | Doctor not assigned to this record | Không phải bác sĩ phụ trách |
| `3106` | Cannot access another user's data | Không được xem dữ liệu khác chủ |
| `4001` | Medical record not found | Không có bệnh án |
| `4002` | Active medical record required | Cần bệnh án active |
| `4003` | Medical record already completed | Bệnh án đã hoàn tất |
| `4004` | Medical record not in pending status | Không còn pending |
| `4005` | Medical record already accepted by another doctor | Đã có bác sĩ nhận |
| `4006` | Classification options incomplete | Thiếu phân loại |
| `4007` | Answers list cannot be empty | Câu trả lời rỗng |
| `4008` | Question not found in template | Câu hỏi không thuộc mẫu |
| `4009` | Invalid medical record status | Trạng thái không hợp lệ |
| `4101` | Template not found | Không có mẫu |
| `4102` | Template code already exists | Mã mẫu trùng |
| `4103` | Section not found | Không có section |
| `4104` | Question not found | Không có question |
| `4105` | Template in use cannot be deleted | Không xóa mẫu đã dùng |
| `5001` | Patient not eligible for UAS7 scoring | Không đủ điều kiện UAS7 |
| `5002` | UAS7 score for this date already submitted | Đã nộp điểm ngày này |
| `5003` | Invalid ISS7 itch score value | Giá trị ISS7 không hợp lệ |
| `5004` | Invalid HSS7 hive score value | Giá trị HSS7 không hợp lệ |
| `5005` | Score date is required | Thiếu ngày |
| `6001` | Image file is required | Thiếu ảnh |
| `6002` | Unsupported image file format | Kiểu ảnh không hỗ trợ |
| `6003` | Image file size exceeds limit | File quá lớn |
| `6004` | Exceeded maximum batch upload count | Quá 10 ảnh |
| `6005` | Image attachment not found | Không tìm thấy tệp |
| `6006` | Image already mapped to answer | Ảnh đã liên kết |
| `6007` | MinIO object storage error | Lỗi lưu trữ |
| `7001` | Lesion episode not found | Không có đợt |
| `7002` | Lesion location not found | Không có vị trí |
| `7003` | Lesion photo record not found | Không có ảnh theo dõi |
| `7004` | Lesion name cannot be empty | Thiếu tên đợt |
| `7005` | Body part cannot be empty | Thiếu vùng cơ thể |
| `7006` | Invalid milestone value | Chỉ start/peak/normal |
| `7007` | Symptom score out of range | Triệu chứng 0–10 |
| `8001` | Medicines list cannot be empty | Không được rỗng |
| `8002` | Medicine name is required | Thiếu tên thuốc |
| `8003` | Prescription already exists for this record | Đơn đã tồn tại |
| `8101` | Lab tests list cannot be empty | Không có mục xét nghiệm |
| `8102` | Test name is required | Thiếu tên xét nghiệm |
| `8103` | Lab request not found | Không có yêu cầu |
| `9001` | AI model inference failed | Lỗi suy luận AI |
| `9002` | AI service unavailable | AI không sẵn sàng |
| `9003` | Invalid itch severity for AI calculation | Thang đo AI không hợp lệ |
| `9101` | FCM token is required | Thiếu FCM token |
| `9102` | Notification not found | Không có notification |
| `9901` | Internal server error | Lỗi server |
| `9902` | Database connection error | Lỗi DB |
| `9903` | Third-party service error | Lỗi dịch vụ ngoài |

## Quality gates

- Centralize a code registry in backend; don't hard-code numeric messages in every controller.
- Test mappings from invalid JWT, missing parameters, nonexistent resources, ownership denial and SQL constraint failure.
- `1001` is not used (owner decision): create returns HTTP 201 with code `1000`.
- **UAS7 terminology conflict:** some slide sections describe ISS7 as hive count and HSS7 as itch, while the response-code Sheet labels `5003 ISS7 itch` and `5004 HSS7 hive`. Resolved: the detailed code table itself labels `5003` as the ISS7 itch score and `5004` as the HSS7 hive score; the API maps `iss7` to `diem_ngua_iss` and `hss7` to `diem_san_phu_hss` and keeps those meanings.
- The central response-code tab has a **separate unrelated legacy bitmask table in columns F–J**; do not merge those codes (`9992`, etc.) into the DrMayDay application-code registry.

## Current record workflow HTTP mapping — 2026-11-07

PATCH /api/v1/medical-records/:id/status uses string codes already listed above: 200/1000 with data {id:"<string>",status}; malformed/extra input fields 400/2003; unsupported target 400/4009; invalid transition or failed conditional update 409/4009; already completed 409/4003; missing/unassigned record 404/4001; patient-only or missing capability 403/3101. Missing/invalid/expired JWT retains shared auth mapping. Error data is null, raw database errors stay private. The 4004 pending-only code is not reused for the owner-approved draft workflow.
