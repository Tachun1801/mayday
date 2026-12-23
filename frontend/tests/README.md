# Frontend tests

Đợt hoàn thiện luồng chính: `existing-entry.test.js` kiểm trang sau, thiếu metadata/lịch sử và lỗi mạng không mở form; rendering kiểm quyền chỉ đọc và khóa trước kiểm dữ liệu. Browser MAN/PATIENT kiểm cả mở lại trang với bản ghi AAS/nghiệm pháp đã có, không tăng số POST.

Review K02/N03: `patient-portal.test.js` kiểm missing/tri-state answers, UUID/patient/payload và AAS snapshot; `chronic-scales.test.js` kiểm hash đủ 50 items/trường dài/decimal và PROMs candidates; `mutation-recovery.test.js` kiểm matcher async, lỗi và session disposed; `rendering.test.js` kiểm required questions và PROMs unresolved. Browser synthetic PATIENT/MAN thử POST commit rồi 500, target khác ngày/phiên/trang sau, giữ khóa PROMs và không POST lại. Không dùng dữ liệu/provider thật.

Từ frontend: `npm test` bằng Node test runner; thêm `npm run lint`, `npm run build`. Không đọc env thật hoặc gọi DB/provider.

Các `*.test.js` (tổng 105 test) kiểm tra health URL, session/Bearer/envelope, state machine `mutation-recovery`, intake/UAS/workflow payload, dirty clinical fields, định dạng `interval` zero `{}`, media requests, portal ownership/timezone, giao diện **Clinical Precision** (`ui-upgrade`), nâng cấp lâm sàng (`clinical-upgrades`), phân công khoa/phòng + avatar (`topology-avatar-ui`), quản trị mẫu bệnh án `BENH_AN` + hồ sơ `TUY_CHINH` & chốt phân loại (`forms-custom-record-ui`). `render-fixture.js` bọc `RecoveryContext` tường minh phục vụ `rendering.test.js`: Vite bundle JSX và React server render kiểm tra allowlist, escaping, precision, labels, loading/empty/error và controls.

Unit/render không chứng minh DOM interaction. Browser opt-in CAP/MAN/PATIENT/RECOVERY tách ở [scripts](../scripts/README.md), dùng localhost API tổng hợp; không thay live backend/PG/provider acceptance.

`role-picker.test.js` render `RolePicker` với resource giả theo contract `/roles`: 25 vai trò hiển thị cùng lúc, giữ vai trò mặc định ngoài 20 mục đầu, không có phân trang, kiểm tra capability và fallback khi đang tải/rỗng/lỗi. Không gọi API thật.

Kiểm thử vai trò cũng kiểm `RoleManagementPanel`: 25 lựa chọn trong cùng một ô chọn, không có bảng/phân trang, cùng trạng thái tải/rỗng/lỗi/phản hồi sai cấu trúc.
