# Finance Company ERP

A modular ERP for a Sri Lankan finance company (LKR, Asia/Colombo, April–March fiscal year). It is a pnpm monorepo:

- a **NestJS** REST API on **MongoDB Atlas** (database `ER-ask`);
- a **React** Progressive Web App.

Phases 1 and 2 cover:

| Area | Modules |
|---|---|
| Platform | Authentication, users, roles and permissions, branches, audit log, system settings, notifications, documents |
| Customers | Front office inquiries, CRM interactions, customers with KYC |
| Lending lifecycle | Loan products and calculator, applications with tiered maker-checker approval, disbursement, repayments and receipts, arrears and penalties, collections |
| Accounting core | Chart of accounts, journal vouchers, fiscal periods, trial balance, P&L, balance sheet, general ledger, daybook |
| Insights | Dashboard and operational reports |
| HR & payroll (phase 2) | Employees, attendance register, leave with approvals, monthly payroll with EPF/ETF/APIT, maker-checker posting to the ledger, payslips and employee self-service |

Cash management and bank management appear in the menu as *coming soon* (phase 3); see [docs/architecture.md](docs/architecture.md#phase-plan).

> **Upgrading from phase 1:** run `pnpm seed` once after deploying. It adds the payroll accounts and grants the new HR/payroll permissions to the built-in roles. Before the first payroll run, check the APIT tax table in System settings → HR & payroll against the current Inland Revenue tables, and add the year's public holidays.

```
finance-company-erp/
├── backend/            NestJS 12 API (ESM, Mongoose 9, Vitest)
├── frontend/           React 19 + Vite 8 PWA (Tailwind 4, shadcn/ui, TanStack Query)
├── docs/               Architecture, API conventions, accounting postings, RBAC matrix
├── docker-compose.yml  nginx (PWA + /api proxy) + API; MongoDB stays on Atlas
└── .env.example        docker compose variables (app secrets live in backend/.env)
```

## Requirements

- Node.js ≥ 22.12 and pnpm 10 (`corepack enable` installs the pinned version).
- A MongoDB Atlas cluster (or any replica set). Transactions are required, so a standalone `mongod` will not work.
- Docker 24+ with Compose v2.24+ (only for the container setup).

## 1. Configure

```bash
pnpm install
cp backend/.env.example backend/.env
```

Edit `backend/.env`:

| Variable | What to set |
|---|---|
| `MONGODB_URI` | `mongodb+srv://<username>:<password>@<cluster-host>/ER-ask?retryWrites=true&w=majority` |
| `JWT_ACCESS_SECRET` | A random string of at least 32 characters. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | The first administrator. They must change the password at first login. |

`backend/.env` is git-ignored and excluded from Docker build contexts, and the API never logs it. The frontend has no secrets; `frontend/.env.example` lists its only two (optional) settings.

**Safety checks at startup.** The API refuses to start:

- if the connected database is not `ER-ask`;
- if the cluster does not support transactions;
- in production, if `JWT_ACCESS_SECRET` or `SEED_ADMIN_PASSWORD` still hold the template values, or if `COOKIE_SECURE` is not `true`.

## 2. Inspect the database (read-only)

```bash
pnpm db:inspect
```

This lists the collections in `ER-ask` with their counts, indexes and field *names*. It never prints values and never writes.

If the database already contains collections the ERP uses (for example `users` or `customers`), review them before going further. The seeder refuses to touch non-empty collections it did not create.

## 3. Seed reference data

```bash
pnpm seed
```

The seed is idempotent and only inserts or updates (it never deletes). It creates:

- permissions and roles;
- the head-office branch;
- the chart of accounts (monthly fiscal periods open automatically at the first posting);
- settings and the loan approval workflow;
- the administrator.

The seed refuses to run against unknown existing data. Pass `pnpm seed -- --allow-existing` only after you have reviewed `db:inspect`.

**Optional demo data** (refused when `NODE_ENV=production`). It adds products, twelve customers and loans in various states, plus four staff logins: `officer@`, `credit@`, `manager@` and `cashier@demo.example.com`.

```bash
SEED_DEMO_PASSWORD='Choose-A-Strong-One1!' pnpm seed:demo
```

## 4. Run in development

```bash
pnpm dev            # API on :3000 and the web app on :5173 (proxies /api to the API)
```

- Web app: http://localhost:5173. Sign in as the seeded administrator.
- API docs (Swagger): http://localhost:3000/api/docs
- Health: http://localhost:3000/api/v1/health

To point the dev server at another API, set `VITE_DEV_API_TARGET` in `frontend/.env.local`.

## 5. Run with Docker

```bash
cp .env.example .env            # host port, public origin, Swagger toggle
docker compose up --build -d    # web on http://localhost:8080
docker compose run --rm backend node dist/scripts/seed.js   # first deployment only
```

**Containers.**

- **frontend**: nginx serves the PWA with a strict Content-Security-Policy and proxies `/api` to the API on the same origin.
- **backend**: runs as a non-root user and has a health check.
- Uploaded documents live in the `uploads` volume.
- MongoDB is not containerised: the API connects to Atlas using `backend/.env`, which is injected at runtime and never copied into an image.

**Production notes.**

- Terminate TLS in front of the `frontend` container, with a load balancer or an ingress. The compose file forces `COOKIE_SECURE=true`.
- Set `PUBLIC_ORIGIN` to the public `https://` URL.
- If another proxy sits in front of nginx, raise `TRUST_PROXY` to the number of proxy hops.
- Back up the `uploads` volume together with the database.
- Allow the server's egress IP in the Atlas network access list.

## Scripts

Run from the repository root.

| Command | What it does |
|---|---|
| `pnpm dev` | Runs the API and the web app with reload |
| `pnpm build` | Production build of both apps |
| `pnpm lint` | oxlint (type-aware on the API) |
| `pnpm typecheck` | TypeScript for both apps |
| `pnpm test` | Unit tests for both apps |
| `pnpm test:e2e` | API end-to-end tests on an in-memory replica set (real transactions) |
| `pnpm db:inspect` | Read-only database inspection |
| `pnpm seed`, `pnpm seed:demo` | Reference data and optional demo data |

## Security model (summary)

**Sessions and authentication**
- The access token (15 minutes) is kept in memory only.
- The refresh token is a rotating `HttpOnly`, `SameSite=Strict` cookie scoped to `/api/v1/auth`. Reusing an old refresh token revokes the whole session.
- Passwords are hashed with Argon2id. Accounts lock after 5 failed sign-ins. Users must change their password at first login.

**Authorisation**
- Every endpoint is checked by permission and branch scope.
- Maker-checker applies to KYC, loan approvals, manual journals and receipt reversals.
- Loan approval is tiered by amount and the approver's limit.

**Input and requests**
- Requests are validated with whitelisting, so unknown fields are rejected.
- Operator injection is blocked. Sign-in is rate-limited per account as well as per IP, so one office behind a shared IP isn't locked out.

**Data**
- Every multi-document financial write runs in one MongoDB transaction.
- Posted ledger entries are immutable and corrected only by reversal. Records are soft-deleted.
- An append-only audit log records every change with before and after values.

**Caching and the PWA**
- API responses are `Cache-Control: no-store`.
- The service worker caches only the static app shell, never API data or tokens.

More detail: [architecture](docs/architecture.md) · [API conventions](docs/api-conventions.md) · [accounting postings](docs/accounting-postings.md) · [RBAC matrix](docs/rbac-matrix.md).
