# Frontend

React 19/Vite/JSX, React Router và Axios; Node.js 24+. Web gồm staff/admin và patient portal, chỉ gọi HTTP API, không truy cập PostgreSQL.

## Chạy và kiểm tra

Từ frontend: `npm ci`, `npm run dev` (mặc định `127.0.0.1:5173`). Kiểm tra: `npm test`, `npm run lint`, `npm run build`; `npm run preview` xem build.

[.env.example](.env.example) chỉ chứa cấu hình public. `VITE_API_BASE_URL` mặc định `/`; client thêm `/api/v1` một lần, health gọi `/health`. Vite proxy backend local. Không đặt secrets trong biến VITE.

## Vercel

Root `frontend`, Vite, Node 24.x, build `npm run build`, output `dist`. VITE_API_BASE_URL là HTTPS origin backend tại build time; SPA fallback không thay API proxy. Cấu hình CORS/domain và kiểm chứng theo [runbook](../doc/production-runbook.md).

## Cấu trúc và tài liệu

- [src/](src/README.md): entry, app/router, features và shared infrastructure; README từng feature giữ màn hình và data flow.
- [tests/](tests/README.md): unit/render với toolchain Vite/React hiện có.
- [scripts/](scripts/README.md): browser workflow CAP/MAN/PATIENT/CONSULTATION/RECOVERY bằng API tổng hợp.
- [public/](public/README.md): favicon công khai; không chứa ảnh bệnh nhân.

[API hiện hành](../doc/current-api.md), [trạng thái chức năng](../doc/project-report.md) và [kiểm thử](../doc/testing.md). Backend là thẩm quyền quyền/trạng thái/tính toán; UI không thay server authorization.
