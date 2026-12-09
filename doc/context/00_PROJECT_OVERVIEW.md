# 00 — Tổng quan DrMayDay

DrMayDay quản lý khám và theo dõi mề đay cấp/mạn. Web cho bác sĩ/nhân viên/quản trị và cổng bệnh nhân `/portal`; mobile là workstream riêng, AI ngoài phạm vi hiện tại.

Backend Express 5/CommonJS, frontend React 19/Vite/JSX/React Router/Axios, Node 24+. Modular monolith feature-first, frontend → HTTP JSON `/api/v1` → backend → pg.Pool PostgreSQL. Chỉ backend có DB credentials; Cloudinary adapter phục vụ private media.

Database-first theo 46 bảng và view trong `doc/mayday.sql`, file hiện chỉ còn cấu trúc. Không tự thay schema/migrations/import dump. DB riêng được ghi dữ liệu/test, không đổi cấu trúc; DB chung cấm ghi và đổi cấu trúc. Development trỏ bản riêng được xác minh, không fallback. HTTP writes mặc định false, chỉ opt-in trên bản riêng qua guard.

Luồng chính đã có: signup/login/profile/password, tự khai CAP/MAN và ảnh trước nhận, queue/accept, record/visit/clinical content, prescription/lab results, UAS7/cycle, N03, media/lesion và quản trị theo quyền. Form CAP/MAN cố định, chưa dynamic form engine; không coi clinical code là phê duyệt chuyên môn hoặc group isolation.

[Trạng thái chức năng](../project-report.md), [API](../current-api.md), [kiểm thử](../testing.md) là nguồn hiện hành. Checkpoint 30/11: 173 API case trên PG riêng, 204 backend unit, 66 frontend unit, năm browser synthetic; fingerprint schema trước/sau không đổi. Provider ảnh trong bộ API là giả, live hosting chưa đối chiếu. Cập nhật 08/12: thêm adapter theo slide/Sheet (slide 1–9); số liệu hiện tại và gap ở [11](11_DECISIONS_AND_GAPS.md), API chưa làm ở [slide-gaps](../slide-gaps.md).
