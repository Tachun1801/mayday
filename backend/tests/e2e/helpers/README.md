# E2E Test Helpers

Pure Node.js (zero extra dependencies) stateful in-memory PostgreSQL + runtime harness for full-project End-to-End (E2E) testing without touching the shared remote PostgreSQL database or external providers.

## Files

- `stateful-db.js`: Relational in-memory tables, seed fixtures (all roles: Guest, Patient A/B, Doctor A/B, Nurse, Admin Branch 1/2, Branch Manager, Dual-Identity Staff+Patient, Locked User, Unassigned First-Contact Patient), real `BEGIN`/`COMMIT`/`ROLLBACK`/`SAVEPOINT` snapshot isolation, async `FOR UPDATE` row-locking mutexes for concurrency tests, and PostgreSQL error simulation (`22021` NUL bytes, `22009` timezone displacement, `23505` UNIQUE, `23503` FK RESTRICT, `23514` CHECK, `42501`/`P0001`).
- `sql-auth-admin.js`: Exact SQL query & `fn_*` simulation for Auth, Sessions, Recovery OTP, Profile, Avatar, Administration, RBAC, Facilities/Topology, Notifications/Devices, and Clinical Catalogs.
- `sql-clinical.js`: Exact SQL query & `fn_*` simulation for Patients, First-Contact, Intakes, Consultations, Medical Records, Visits, Workflow, Prescriptions, Lab Requests/Results, Dynamic Forms/Templates, Classification, UAS7/Cycles/Assessments, AAS, PROMs, Provocation Tests, Red-Flag Screenings, Lesion Tracking, Media/Attachments, Analytics, Patient Portal Dashboard, and EMR Workstation.
- `e2e-runtime.js`: Boots the real Express app (`createApp`) on loopback HTTP with in-memory Cloudinary storage, fake Telegram OTP capture client, fake local AI Predict HTTP server, cookie-jar HTTP helper, and multipart/binary builders. Shared by both backend HTTP E2E suites and the full-stack headless browser E2E script (`frontend/scripts/e2e-full-project.js`).

All test fixtures are synthetic and contain no real patient PII or credentials.
