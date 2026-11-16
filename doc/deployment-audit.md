# Audit trước deploy Render / Vercel

Ngày kiểm tra: 16/11/2026. Kiểm tra checkout thực tế, chạy bằng Node v24.22.0/npm 12.2.2. Đây là audit khả năng deploy và các rủi ro liên quan; không phải chứng nhận toàn bộ bảo mật/nghiệp vụ hay bằng chứng đã deploy lên cloud.

## A. Tổng quan

Backend Express 5.3.0/CommonJS, pg 8.23.1, bcryptjs/JWT; frontend React 19.3.1, Vite 8.3.6, React Router 7.18.5, Axios 1.21.0/JSX ESM. Hai package riêng, hai lockfile, engines Node >=24; chọn rõ Node 24.x trên cả hai hosting. Không có package/build ở root.

```text
mayday/
├── README.md, AGENTS.md
├── backend/
│   ├── package.json, package-lock.json, .env.example
│   ├── src/
│   │   ├── app/ (server.js, app.js, cors.js)
│   │   ├── config/, database/, shared/
│   │   └── modules/ (health, auth, clinical, administration, media)
│   ├── scripts/
│   └── tests/
├── frontend/
│   ├── package.json, package-lock.json, vite.config.js, vercel.json
│   ├── index.html, .env.example, public/
│   ├── src/ (main.jsx, app/, features/, shared/, assets/)
│   ├── scripts/, tests/
│   └── dist/ (generated, ignored)
└── doc/ (context/, mayday.sql, current-api.md, production-runbook.md, …)
```

Backend entry: `backend/src/app/server.js`; `npm start` chạy `node src/app/server.js`. PORT đã đọc env/fallback 3000 và validate 1..65535 trước audit; không cần thay business logic hay thêm build. `dev` dùng nodemon. Listen nhận port/host từ config, có signal handlers và pool shutdown.

Frontend entry: `frontend/src/main.jsx`, BrowserRouter ở `src/app/App.jsx`. API đi qua Axios boundary, prefix `/api/v1` xử lý một lần; health tách `/health`, media dùng raw body/private Blob. Không tìm thấy local HTTP API URL hardcode trong frontend runtime; localhost trong Vite config chỉ phục vụ dev proxy. Build không gọi backend và không yêu cầu DB.

Backend có shared lazy pg.Pool, SQL tham số hóa/controlled identifiers, transaction helpers, JWT HS256 và reload principal/quyền, scope ownership/assignment/branch. Existing tests kiểm tra 401/403/wrong owner/completed/rollback. Error handler che lỗi nội bộ; JSON body limit và private media limits được giữ nguyên. Không đổi routes/payload/quyền hoặc schema. Health là liveness, không kiểm tra DB/provider.

## B. Các lỗi và rủi ro phát hiện

Vị trí dòng dưới đây theo working tree sau sửa; nội dung “trước sửa” mô tả trạng thái đã kiểm tra ban đầu.

| Mức độ | File/vị trí | Nguyên nhân và ảnh hưởng deploy | Cách xử lý/trạng thái |
|---|---|---|---|
| Critical | `doc/mayday.sql`, COPY `benhnhan` dòng 2308, `nguoi` dòng 2484, `taikhoan` dòng 2572; commit cũ vẫn có payload | Dump được Git theo dõi có dữ liệu định danh và 14 password hash. Rủi ro lộ danh tính/tấn công mật khẩu khi chia sẻ repo; không thể đánh dấu an toàn phát hành chỉ vì `.env` ignored. | Đã bỏ 65 dòng dữ liệu khỏi các COPY blocks, giữ byte-for-byte toàn bộ SQL ngoài payload. Chưa commit/push. Owner cần rà soát phạm vi chia sẻ, xử lý các bản lịch sử/clone và đổi mật khẩu tài khoản bị ảnh hưởng theo quy trình được duyệt. Không tự rewrite history hoặc sửa remote accounts. **Gate còn mở.** |
| High | `backend/src/config/env.js:62` | Trước sửa HOST mặc định 127.0.0.1 kể cả production; Render ingress không truy cập loopback của process. | Production default 0.0.0.0, development vẫn loopback; HOST env override được giữ. Đã kiểm tra socket listen thực tế với PORT động. |
| High | `backend/src/app/app.js:15`, file mới `src/app/cors.js` | Trước sửa không CORS; browser Vercel không đọc được API Render, Bearer/JSON/media preflight không đạt. | Exact-origin allowlist `CORS_ORIGINS`; production HTTPS, không wildcard; preflight trước parser/auth, chỉ các headers cần thiết. Expose Retry-After. Không credentials cookies, không bypass authentication. Tests cả approved/unapproved origin, malformed JSON, auth401 và media preflight. |
| High (cấu hình) | `frontend/.env.example:5`, `src/shared/api/client.js:4`, `vite.config.js:10` | Mặc định `/` đúng cho local/same-origin, nhưng Vercel không có backend proxy; giữ mặc định sẽ gửi API tới domain frontend. `VITE_API_URL` không được code đọc. | Giữ canonical `VITE_API_BASE_URL`, cập nhật hướng dẫn đặt HTTPS Render origin ở build time. Đã build với origin tổng hợp và kiểm tra bundle. Cần điền domain thật trước deploy. |
| Medium | `frontend/src/app/App.jsx:30`, file mới `frontend/vercel.json` | BrowserRouter nhưng chưa có hosting SPA fallback; truy cập trực tiếp/reload deep links có thể 404 trên Vercel. | Thêm rewrite về index.html theo tài liệu Vercel. File này không proxy API. Cấu hình đã kiểm tra; chưa chạy trên Vercel thật. |
| Medium | `backend/src/modules/auth/auth.js:15`, `src/app/app.js:9` | Limiter dùng req.ip; sau reverse proxy, default trust=false có thể gộp người dùng theo IP ingress và gây429. Trust-all lại tạo rủi ro spoofing. | Thêm opt-in `TRUST_PROXY_HOPS` dạng số, default0; test limiter với client IP và spoofed prefix. Operator phải xác minh chain/header thực tế trước khi chọn hop count. **Nghiệm thu proxy còn mở.** |
| Medium | `frontend/package-lock.json`: minimatch → ESLint/config-array | `npm audit` báo 3 Moderate entries, cùng chuỗi dev tooling; có nguy cơ DoS với glob pattern do attacker kiểm soát. Không thuộc frontend runtime đã build. | Chưa nâng toolchain trong bản sửa deploy tối thiểu. Cập nhật ESLint/transitives tương thích để dùng bản minimatch đã vá rồi chạy lại lint/tests/build/audit trong maintenance riêng. Không dùng force upgrade hoặc tự override major dependency. |

Advisory của minimatch: [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249). Mức “Medium” trong báo cáo tương ứng “Moderate” của npm audit.

Kiểm tra secret patterns trên tracked text: không thấy credential provider/private key thực ngoài các placeholders/fixtures; bcrypt dummy trong auth service phục vụ kiểm tra thời gian login, không phải tài khoản. `.env` và `.env.production` được ignore; chỉ `.env.example` được track. Đây là pattern scan working files, không phải scan mọi loại secret/toàn bộ Git history. Đã xác nhận commit cũ của dump tồn tại; làm sạch working file không xóa bản cũ.

## C. Các thay đổi đã thực hiện

| File | Thay đổi |
|---|---|
| `backend/src/config/env.js` | Default host theo NODE_ENV; parse/validate CORS origins và proxy hop count. |
| `backend/src/app/cors.js` (mới) | CORS middleware exact allowlist/preflight/header policy. Không thêm dependency. |
| `backend/src/app/app.js` | Inject CORS/proxy config; CORS trước JSON và authentication. |
| `backend/src/app/server.js` | Truyền CORS/proxy config từ env tới app. |
| `backend/tests/deployment.test.js` (mới) | 5 focused tests về config, CORS và proxy/IP limiter; mocks/loopback. |
| `backend/tests/env-file.test.js` | Cập nhật expected config với hai fields mới. |
| `backend/.env.example` | Hướng dẫn Render HOST/PORT, CORS_ORIGINS/TRUST_PROXY_HOPS. |
| `frontend/vercel.json` (mới) | SPA fallback cho BrowserRouter. |
| `frontend/.env.example` | Phân biệt local proxy với cross-origin production và đúng tên biến. |
| `doc/mayday.sql` | Chỉ loại dữ liệu COPY; giữ SQL/DDL còn lại, không thực thi dump. |
| `backend/README.md` | Render commands/env và health limitations. |
| `backend/src/app/README.md` | CORS/injection và tests. |
| `backend/src/config/README.md` | Host/CORS/proxy configuration. |
| `backend/tests/README.md` | Phạm vi deployment tests. |
| `frontend/README.md` | Vercel commands/env/SPA, local được giữ. |
| `doc/production-runbook.md` | Quy trình tách domain và proxy trust. |
| `doc/context/06_DATABASE_CONTRACT.md` | Dump đã sanitize, lịch sử còn nhạy cảm. |
| `doc/context/11_DECISIONS_AND_GAPS.md` | Các deployment/security gates còn mở. |
| `README.md` | Link báo cáo audit. |
| `doc/deployment-audit.md` (mới) | Báo cáo này. |

Không sửa `doc/README.md` hoặc `doc/api-list.md` đã có thay đổi riêng từ trước task. Không đổi package/lockfile, không thêm dependency. Không thay schema, ghi dữ liệu PostgreSQL hoặc gọi provider để tạo/xóa ảnh.

## D. Cấu hình Deploy

### Render — Web Service / Node

| Mục | Giá trị |
|---|---|
| Root Directory | `backend` |
| Node | Chọn nhánh 24.x; không dựa vào default platform với engines range mở |
| Build Command | `npm ci --omit=dev` |
| Start Command | `npm start` |
| Health Check Path | `/health` (liveness) |
| NODE_ENV | `production` |
| HOST | `0.0.0.0` |
| PORT | Giữ giá trị Render cấp; code fallback3000, không đặt local port cố định trong dashboard |
| DATABASE_ENABLED | `true` để mount business routes |
| DATABASE_URL | Private URI hiện có; không đưa vào frontend/Git/log. Giữ sslmode=disable chỉ cho endpoint đã được owner chấp thuận; endpoint TLS khác verify certificate. |
| JWT_SECRET | Secret ngẫu nhiên riêng tư ít nhất32 bytes |
| CORS_ORIGINS | Exact HTTPS Vercel/custom origin(s), phân cách dấu phẩy, không trailing slash/path/wildcard. Chỉ thêm Preview origins được phép. |
| TRUST_PROXY_HOPS | Default0; cấu hình sau khi kiểm chứng số trusted ingress hops/forwarded headers. Chưa đủ bằng chứng để tự gán giá trị Render. |
| PATIENT_SIGNUP_ROLE_ID | Existing approved patient role nếu cần signup/first-contact; không tạo role/grant lúc startup |
| CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET | Cả ba, private, nếu cần chức năng ảnh |
| RBAC_ACTION_PERMISSIONS | Optional; bỏ trống để giữ mapping hiện có. Override thay toàn mapping, không phải merge. |

Nếu `DATABASE_ENABLED=false`, health vẫn200 nhưng business API không được mount. Có URI và JWT không chứng minh DB accessible từ Render; phải chạy DB check ở Render sau cấu hình. Pool lazy không gọi DB khi start.

Render yêu cầu listen trên0.0.0.0 và port của platform: [Render web services](https://render.com/docs/web-services); pin runtime theo [Node version](https://render.com/docs/node-version). Proxy trust phải phù hợp topology: [Express behind proxies](https://expressjs.com/en/guide/behind-proxies/).

### Vercel

| Mục | Giá trị |
|---|---|
| Root Directory | `frontend` |
| Framework Preset | Vite |
| Node.js Version | 24.x |
| Install Command | `npm ci` (cần devDependencies để build) |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Start Command | Không cần server process cho static artifact |
| VITE_API_BASE_URL | HTTPS origin thực của Render, ví dụ dạng `https://<backend-service>.onrender.com`; đặt Production và Preview phù hợp |
| VITE_HEALTH_URL | Optional; mặc định suy ra `/health` cùng backend origin |

Không khai báo DB/JWT/Cloudinary secrets trong Vercel/VITE. Biến VITE public và được chèn khi build; đổi giá trị phải redeploy. `vercel.json` xử lý deep links nhưng không chuyển API về backend. Không cần đổi tên sang VITE_API_URL.

Hướng dẫn [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite), [Vercel Node24](https://vercel.com/changelog/node-js-24-lts-is-now-generally-available-for-builds-and-functions).

## E. Checklist và bằng chứng kiểm tra

FAIL dưới đây có thể nghĩa là chưa có bằng chứng nghiệm thu, không nhất thiết là code đã lỗi.

| Trạng thái | Kiểm tra/lệnh thực sự đã chạy | Kết quả/giới hạn |
|---|---|---|
| PASS | `npm ci --no-fund --no-audit` từng package | Backend191, frontend172 packages installed; đúng lockfile. |
| PASS | Backend `npm run lint` | Exit0 trước/sau sửa. |
| PASS | Backend `npm test -- --test-reporter=tap` | 169 tests pass sau sửa; trước sửa164 pass khi cho phép loopback. Lượt sandbox ban đầu có13 test files fail do không mở được HTTP socket; rerun ngoài sandbox pass. |
| PASS | Frontend `npm run lint`, `npm test -- --test-reporter=tap` | Lint exit0; cả8 test files pass. |
| PASS | Frontend `npm run build` | Default build exit0, dist/index.html + CSS/JS; backend không cần chạy. |
| PASS | `VITE_API_BASE_URL=https://render-audit.example npm run build` | Exit0; bundle chứa HTTPS origin tổng hợp, không chứa local HTTP API origin. URL này chỉ là test marker, không phải domain deploy; sau kiểm tra đã rebuild lại bằng cấu hình mặc định để không để artifact trỏ tới marker. |
| PASS | Backend staged temp copy `npm ci --omit=dev --no-fund --no-audit`, `npm start` | Cài94 production packages; HTTP health200, auth/me401, preflight204, JSON error. DB URL tổng hợp không accessible, không truy vấn DB thật. |
| PASS | Kiểm tra production socket trong `/proc/net/tcp` | Thực sự listen0.0.0.0 ở PORT động được cấp qua env. Process dừng sau SIGTERM; unit lifecycle kiểm tra cleanup bằng doubles. |
| PASS | Local `npm start` + Vite dev server từ config thực | Backend default loopback3000; proxy /health200, /api trả JSON404 khi DB tắt; deep link trả HTML. Không ghi DB. |
| PASS | `env DATABASE_ENABLED=true npm run db:check` | DB thật: ok:true, PostgreSQL17.10, readOnly:true, tls:false (ngoại lệ đã duyệt). Sandbox lượt đầu network_permission_denied; retry ngoài sandbox thành công. Đây là kết nối từ máy audit, chưa từ Render. |
| PASS | CORS/auth/proxy deployment tests | JSON/Bearer/raw image headers; approved/unapproved origins, invalid headers/methods; auth401 và malformed JSON vẫn giữ policy; IP limiter không tin spoofed prefix khi cấu hình đúng. |
| PASS | Sanitize/scan dump | Đối chiếu byte với HEAD ngoài COPY payload hoàn toàn khớp;44 tables giữ nguyên; password hashes không còn trong working dump. Không execute SQL. |
| PASS | `git check-ignore` và secret pattern scan | Private env ignored; không in credentials. Pattern scan có giới hạn, không phải full history scan. |
| PASS | Backend `npm audit --omit=dev --json` | 0 advisories cho production dependencies tại thời điểm kiểm tra. Không khẳng định mọi devDependency backend được audit. |
| FAIL | Frontend `npm audit --json` | 3 Moderate entries: minimatch, ESLint, config-array. Dev chain còn tồn tại; không có High/Critical trong kết quả. |
| PASS | `git diff --check` | Không lỗi whitespace ở patch. |
| FAIL | Làm sạch mọi bản Git history/account exposure | Chưa thực hiện; không tự rewrite shared history/reset passwords trong task này. |
| FAIL | Render/Vercel production domain, TLS và live-browser E2E | Chưa deploy/chưa có domain thật, chưa xác minh cloud settings, deep link trên Vercel, actual frontend→backend traffic hoặc DB access từ Render. |
| FAIL | Ingress IP/rate-limit trên Render | Chưa có chain thực để chốt TRUST_PROXY_HOPS. |
| FAIL | Clinical writes/provider E2E | Không chạy; chưa có scope real-data test được duyệt. Unit tests dùng doubles không thay nghiệm thu DB/provider thật. |

Không có backend build/typecheck script; không tự tạo hoặc tuyên bố đã chạy. Browser workflow CAP/MAN/PATIENT có script riêng nhưng không chạy trong audit này. Không thực hiện schema parity audit toàn diện mới hoặc ghi thử DB.

## F. Kết luận

Các lỗi code/config cản mô hình Render backend + Vercel frontend đã được sửa tối thiểu và kiểm tra cục bộ. Có thể chuẩn bị deploy staging kiểm soát sau khi commit thay đổi, điền đúng env và xử lý dữ liệu nhạy cảm theo quyền chia sẻ repository.

**Chưa đủ điều kiện xác nhận sẵn sàng phát hành production.** Gate còn lại: xử lý dữ liệu/password hashes trong lịch sử Git và các tài khoản bị ảnh hưởng; cấu hình domain/env thực; xác minh proxy trust/IP limiter, database từ Render và frontend/API/deep links/TLS trên hosting; nghiệm thu workflow được phép. Dev-tool advisory được ghi nhận để cập nhật có kiểm soát. Không tuyên bố cloud deploy hoặc toàn bộ ứng dụng production đã thành công.
