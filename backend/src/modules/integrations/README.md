# Integrations Module (`backend/src/modules/integrations`)

## Purpose

Houses external clinical service adapters owned outside the core DrMayDay backend. Per `AGENTS.md` §1 & §4, medical-image AI model training and inference belong to a separate AI team/service; this module implements only the authenticated HTTP adapter boundary (`POST /api/v1/ai/predict/image`).

## Files

- `ai-predict.service.js`: Validates `itch_severity` (`0..3`, error `9003` -> `1004`), verifies magic-byte image headers via `media.validation.js`, returns `503` (`9002` -> `9999`) when `AI_PREDICT_URL` is not configured, and proxies bounded requests with timeout (`AI_PREDICT_TIMEOUT_MS`, default `5000` ms), translating upstream failures to `502` (`9001` -> `9999`).
- `ai-predict.routes.js`: Express router mounted at `/api/v1/ai` protected by `authenticate`, treating-doctor role guard (`staff_id` + `assertTreatingDoctorRole`), `authorize('records.write')`, `authorize('media.read')` (fail-closed if `authorize` is omitted), and shared media `capacity` leases; streams annotated binary images with `nosniff`/CSP headers or returns JSON `{ code: "1000", message: "OK", data }`.
- `attachment-ai.service.js`: Record-scoped 1-click AI analysis adapter (`POST /api/v1/medical-records/:id/attachments/:attachmentId/ai-analyze` mounted in `media/media.routes.js`); verifies `recordScope` + attachment ownership first (`404`/`6005` -> `9992`), fails fast with `503` (`9002` -> `9999`) before downloading storage bytes when `AI_PREDICT_URL` is unset, and returns `{ attachment_id, disclaimer, prediction }` (or streams annotated binary output).
