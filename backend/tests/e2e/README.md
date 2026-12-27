# Full-Project Backend HTTP E2E Test Suite

End-to-End HTTP test suite covering every module, role, business workflow, authorization boundary, concurrency race, and edge case across the DrMayDay backend (`createApp`) without connecting to or mutating the shared remote PostgreSQL database.

## Suites

1. `01-auth-sessions-recovery-profile.e2e.test.js`: Signup, Login (username/phone/shared-phone/single-device eviction), Web Session cookies, Refresh Rotation & Replay Detection, Logout, Own Sessions, Change Password, OTP Recovery, Profile v2, Private Avatar, CORS, and Auth edge cases.
2. `02-admin-rbac-topology-catalogs.e2e.test.js`: Same-branch Admin Isolation (Branch 1 vs Branch 2), Staff/Patient User Management, Staff Placement Assignment, Admin Session Revocation, RBAC Roles/Permissions/Session-TTL/Subset-Grant Guards, Facilities & Topology CRUD, Clinical Catalogs CRUD.
3. `03-clinical-emr-records-visits.e2e.test.js`: Patient Self-Report Consultation, Queue, Concurrent 2-Doctor Accept Race, First-Contact Lookup & Concurrent Race, Intakes, Records/Visits Workflow (`draft -> in_progress -> completed` & soft-cancel), Clinical Sections/Details, EMR Worklist/Counters/Quick Search, Workspace Snapshot & Atomic Multi-Section Patch, Diary Reminder, and Cross-Role IDOR.
4. `04-forms-classification-labs-prescriptions.e2e.test.js`: Dynamic Form Template Builder (`PHAN_LOAI`/`KHAO_SAT`/`BENH_AN`), Visibility/Copy/Publish/Retire, Classification Assistant (`medrec01`/`02`), Custom `TUY_CHINH` Records (`medrec03`/`08`/`10`), Legacy & Sheet Prescriptions + EAACI steps + Cancel, Lab Requests (`lab01`/`02`) + Results + `auto_fulfill_orders`.
5. `05-chronic-uas-aas-proms-redflag-lesions.e2e.test.js`: UAS7 Daily/Cycles/Summary/Assessments & Sheet UAS7 (`/eligibility`, `/week`), AAS Daily, PROMs, Provocation Tests, Red-Flag Anaphylaxis Screenings, Legacy & Sheet Lesion Tracking 3-Tier CRUD, and Patient Portal Dashboard.
6. `06-media-ai-notifications-analytics-security.e2e.test.js`: Private Raw/Multipart/Batch Media Upload/View/Delete + Cloudinary Compensation, AI Predict Proxy & 1-Tap Analyze, Notifications & Push Devices, Clinical/Branch Analytics, OpenAPI Explorer, Read-Only Write-Policy Barrier, and Error/Security Hygiene.

## Commands

Run from `backend/`:

- Run full E2E suite only: `node --test tests/e2e/*.e2e.test.js`
- Run original unit/integration tests only: `node --test tests/*.test.js`
- Run single E2E file: `node --test tests/e2e/01-auth-sessions-recovery-profile.e2e.test.js`

Note: Cases prefixed with `[BUG-XX]` serve as permanent regression tests locking in the expected contract/security behavior for all verified QA defects.
