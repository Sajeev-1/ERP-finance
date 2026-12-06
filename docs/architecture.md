# Architecture

## Overview

```
Browser (React PWA) ──HTTPS──▶ nginx ──/api──▶ NestJS API ──TLS──▶ MongoDB Atlas (database ER-ask)
        │                        │                  │
  service worker            static shell       local disk: uploads/
  (shell only, no API)      + security headers  (documents, outside web root)
```

The web app and the API share one origin (nginx proxies `/api`), so the refresh cookie is first-party and
`SameSite=Strict` works without CORS. In development the Vite dev server plays nginx's role.

## Repository layout

| Path | Contents |
|---|---|
| `backend/src/<module>/` | One NestJS module per business area: controller, service, `schemas/`, `dto/`, specs |
| `backend/src/common/` | Guards, decorators, filters, interceptors, branch scoping, money/date/NIC utilities |
| `backend/src/database/` | Connection checks (database name, transaction support), transactions, sequences, preflight |
| `backend/src/scripts/` | `inspect-db` (read-only), `seed` (idempotent), `seed-demo` (non-production) |
| `backend/test/` | End-to-end suites on an in-memory replica set (real transactions) |
| `frontend/src/features/<module>/` | Pages and API hooks per business area |
| `frontend/src/components/` | `ui/` (shadcn), `common/`, `forms/`, `tables/`, `layout/` |
| `frontend/src/lib/` | HTTP client, error mapping, LKR/date/NIC helpers |
| `docs/` | This documentation |

## Backend

- **NestJS 12 (ESM)**, Mongoose 9, class-validator DTOs with whitelisting (unknown fields are rejected).
- **Global guard chain**: throttler → JWT authentication → permission check. Routes are private unless marked `@Public()`.
- **Branch scoping**: list queries add a `branchId` filter for the user's branches; single-record reads call
  `assertBranchAccess`. Roles with `branches.all` see every branch.
- **Transactions**: every multi-document financial write (disbursement, receipt, reversal, journal approval,
  arrears processing) runs in one MongoDB transaction. Loans are locked with an `$inc` on `lockVersion` so two
  cashiers cannot post against the same loan concurrently.
- **Numbering**: atomic counters (`sequences` collection) inside the transaction, e.g. `CUS-000123`,
  `APP-COL-2026-00001`, `LN-COL-2026-00001`, `RCP-COL-2026-000001`, `JV-2026-000001`.
- **Jobs**: the daily arrears job runs at 00:30 Asia/Colombo (`@nestjs/schedule`). A unique `job_runs` record per
  business date makes it idempotent across restarts and multiple instances.
- **Events**: an in-process event hub publishes `repayment.posted`, `repayment.reversed` and `arrears.completed`
  after commit; collections listens to keep promises-to-pay up to date. Listener failures are logged and never
  undo the financial operation.
- **Audit**: an interceptor records every mutation; services record domain events with before/after snapshots.
- **Logging**: structured JSON (pino) with request IDs; authorization headers, cookies, passwords, tokens and the
  database URI are redacted.

## HR & payroll (phase 2)

- Collections: `employees`, `attendance_records`, `leave_requests`, `payroll_runs`, `payslips`.
- **Employees** carry the monthly pay structure (basic, allowances flagged EPF-liable, fixed deductions such as staff
  loans) and the salary bank account. These and the NIC are returned only to `employees.viewSensitive` holders and are
  replaced by `[HIDDEN]` in audit entries. An employee can be linked to a sign-in account for self-service.
- **Leave** uses the calendar year and the leave types, weekly off days and public holidays in System settings →
  HR & payroll. Requests are checked for overlaps and remaining balance (pending requests count), and decided by
  someone other than the employee or the person who entered them.
- **Attendance** is a daily register per branch. Approved full-day leave blocks marking; future dates are refused.
- **Payroll** runs are unique per branch and month. Calculation is a pure function (`payroll.calculator.ts`, unit
  tested) fed by the pay structure, the attendance summary and approved leave. Runs move DRAFT → PENDING_APPROVAL →
  POSTED → PAID; posting and payment each run in one transaction with their journal. A posted run locks that
  month's attendance and leave for the branch (`PAYROLL_LOCKED`).
- **Self-service** (`/me/hr`, no permission needed): own profile with a masked account number, leave balances and
  requests, and released (posted or paid) payslips.
- **Upgrading an existing installation**: run `pnpm seed` once after deploying. It adds the payroll GL accounts
  (2340, 2350) and grants the new HR/payroll permissions to the built-in roles exactly once (tracked in
  `roles.seededGrants`), so permissions an administrator removes later stay removed.

## Database safety

The database is MongoDB Atlas, database **ER-ask**, configured only through `MONGODB_URI` in `backend/.env`.

- The API refuses to start unless the connected database name is exactly `ER-ask` and the deployment supports
  transactions (replica set or sharded cluster).
- `pnpm db:inspect` is read-only: it lists collections, counts and index names, and field *names* of one sample
  document, never values.
- The seed scripts only upsert reference data (permissions, roles, chart of accounts, settings, the first
  administrator). A preflight refuses to seed a database that already has non-empty collections with ERP names
  unless `--allow-existing` is passed.
- Nothing in the code drops collections, calls `syncIndexes()` or bulk-deletes documents. Business records are
  soft-deleted (`isDeleted`), and posted accounting entries are corrected only by reversal.

## Frontend

- React 19, Vite 8, TypeScript, Tailwind 4, shadcn/ui (Radix), React Router 8 with lazy routes per module,
  TanStack Query for server state, Zustand for session/UI state, React Hook Form + Zod for forms, Recharts.
- **Session**: the access token is held in memory (Zustand). On load the app calls `/auth/refresh` with the
  HttpOnly cookie to restore the session. A single-flight refresh retries a request once after a 401. Logout is
  broadcast to other tabs.
- **Query cache** is in memory only and cleared on logout; nothing from the API is persisted to storage.
- **Permissions**: navigation and actions are hidden when the user lacks the permission, but the API is the
  authority.
- **Design system**: all colours, radii, shadows and fonts are tokens in `src/index.css` (light and dark
  palettes; indigo primary, Inter for text and Plus Jakarta Sans for headings, both self-hosted). Pages are built
  from the shared pieces in `components/` (`PageHeader`, `StatCard`, `DataTable`, `StatusBadge`, `EmptyState`),
  so a style change there applies everywhere. The app shell is an inset panel beside the sidebar, and a command
  menu (Ctrl K / ⌘K) jumps to pages, starts common tasks, or searches customers, loans and applications.
  Printing always uses the light palette.

## PWA

- Manifest (standalone display, theme `#4f46e5`, 64/192/512 and maskable icons generated from `public/favicon.svg`).
- Service worker (Workbox via `vite-plugin-pwa`, `registerType: 'prompt'`): precaches only the built static
  shell. `/api/` uses **NetworkOnly** and is excluded from the navigation fallback, so customer and financial
  data are never cached. Updates are offered with a "Reload" prompt rather than applied silently.
- Install button (Chromium) and an "Add to Home Screen" hint (iOS); an offline badge appears when connectivity
  drops, and API calls fail with a clear "Cannot reach the server" message.

## Phase plan

| Phase | Scope |
|---|---|
| 1 (done) | Platform, CRM/inquiries, customers & KYC, lending lifecycle, collections, accounting core, dashboard, reports, PWA |
| 2 (done) | HR: employees, attendance, leave, payroll (EPF 8 %/12 %, ETF 3 %, configurable APIT table) with payroll postings and employee self-service |
| 3 | Cash management (tills, vault, transfers), bank accounts and reconciliation, interest accrual and month-end close, rescheduling, early settlement, write-off, SMS/e-mail gateways, Sinhala/Tamil UI |
