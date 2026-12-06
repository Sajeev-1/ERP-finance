# API conventions

Base URL: `/api/v1`. Interactive documentation (Swagger UI) is at `/api/docs` outside production, or when
`SWAGGER_ENABLED=true`.

## Data formats

| Kind | Format |
|---|---|
| Money | Integer **cents** (LKR minor units), e.g. `150000` = LKR 1,500.00. Never floats. |
| Business dates | `yyyy-MM-dd` strings, stored as UTC midnight. "Today" is computed in Asia/Colombo. |
| Timestamps | ISO 8601 UTC (`createdAt`, `updatedAt`, `postedAt`, …). |
| IDs | MongoDB ObjectId hex strings; invalid IDs return 400. |
| Rates | Percent numbers, e.g. `24.5` = 24.5 % p.a. |

## Responses

```jsonc
// Single resource
{ "data": { … } }
// Paginated list
{ "data": [ … ], "meta": { "total": 120, "page": 1, "limit": 20, "pages": 6 } }
```

List endpoints accept `page` (default 1), `limit` (default 20, max 200), `sort` (`field` or `-field`, from an
allow-list) and `search`. Date-ranged lists also take `from` / `to` (`yyyy-MM-dd`) and `branchId`.
Unknown query or body properties are rejected (400), not ignored.

## Errors

```json
{
  "statusCode": 403,
  "message": "You cannot approve a voucher you prepared (maker-checker)",
  "code": "MAKER_CHECKER",
  "errors": ["…field messages for 400s…"],
  "requestId": "4c1f…",
  "path": "/api/v1/accounting/journals/…/approve",
  "timestamp": "2026-12-05T10:15:00.000Z"
}
```

Stack traces are never returned. Quote the `requestId` (also sent as the `X-Request-Id` header) when reporting a
problem; it appears in the server log and the audit log.

Notable codes: `UNAUTHENTICATED`, `INVALID_CREDENTIALS`, `PERMISSION_DENIED`, `PASSWORD_CHANGE_REQUIRED`, `ACCOUNT_LOCKED`,
`MAKER_CHECKER`, `APPROVAL_AUTHORITY`, `DOCUMENTS_MISSING`, `OVERPAYMENT`, `PERIOD_CLOSED`, `DUPLICATE`.

## Authentication

1. `POST /auth/login` with `{ email, password }` → `{ data: { accessToken, tokenType, expiresIn, user } }` and an `erp_rt` cookie.
2. Send `Authorization: Bearer <accessToken>` on every call. The token lives 15 minutes and is kept in memory only
   by the web app (never in localStorage).
3. `POST /auth/refresh` (cookie + header `X-Requested-With: XMLHttpRequest`) returns a new access token and rotates
   the refresh cookie. Reusing an old refresh token revokes the whole session family.
4. `POST /auth/logout` (or `/auth/logout-all`) revokes refresh tokens and clears the cookie.

The refresh cookie is `HttpOnly`, `SameSite=Strict`, `Secure` in production, and scoped to `/api/v1/auth`.
Users with `mustChangePassword` receive `403 PASSWORD_CHANGE_REQUIRED` everywhere except the password-change and
profile endpoints.

## Caching

All `/api/v1` responses carry `Cache-Control: no-store`. The PWA service worker uses a NetworkOnly strategy for
`/api/` and never caches API responses or tokens.

## Rate limiting

Two limits apply, and exceeding either returns `429`:

| Scope | Limit |
|---|---|
| Every route, per client IP | 300 requests/minute |
| Sign-in, per client IP | 60 attempts/minute (enough for a branch office sharing one public IP) |
| Sign-in, per IP **and** e-mail | 10 attempts/minute |
| Password change, per IP and session | 10 attempts/minute |

Together with the account lockout (5 failed sign-ins), this slows password guessing without blocking colleagues.
The web app treats a `429` or `5xx` on session refresh as temporary: it keeps the session and retries, and never
signs the user out because the server was busy or unreachable.

## Auditing

Every mutating request is written to the append-only audit log (user, IP, user agent, route, entity, outcome,
request ID). Domain actions (approvals, reversals, KYC decisions, settings changes) also record before/after
snapshots. Passwords, tokens and other secrets are redacted.

## Reports and exports

`GET /reports/{portfolio|disbursements|collections|arrears-ageing}` return JSON. Add `format=csv` (requires
`reports.export`) to download a spreadsheet-safe CSV (formula-injection neutralised, UTF-8 with BOM). Reports cap
at 20,000 rows and date ranges at one year.
