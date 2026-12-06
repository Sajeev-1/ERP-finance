# RBAC matrix

Generated from `backend/src/permissions/default-roles.ts` and `permission.constants.ts` (the seeded defaults).
Administrators can change role permissions and approval limits at runtime (Admin → Roles); the server is the only
place permissions are enforced. The UI hides what a user cannot do, but every endpoint checks again.

How access is decided for each request:

1. **Authentication** — a valid access token (JWT, 15 minutes) is required unless the route is public (`/health`, `/auth/login`, `/auth/refresh`).
2. **Permission** — the route's `@RequirePermissions(...)` keys must *all* be held by the user's roles.
3. **Branch scope** — records are filtered to the user's home branch plus `allowedBranchIds`, unless a role grants `branches.all`.
4. **Business rules** — maker-checker and four-eyes checks inside services (see below).

## Segregation of duties

| Action | Rule |
|---|---|
| KYC verification | The user who submitted the KYC cannot verify or reject it. |
| Loan application review / recommendation / approval | The maker cannot review, recommend, approve or reject; the recommender cannot approve. |
| Loan approval | Approver must hold `loans.approve`, a role listed in the amount's approval tier, and an approval limit ≥ the amount. |
| Manual journal voucher | The preparer (creator or submitter) cannot approve or reject it. |
| Receipt reversal | The cashier who issued the receipt cannot reverse it. |
| Role assignment | Only `users.manage` holders can assign roles; users cannot change their own roles or status. |
| Leave decision | Nobody approves or rejects their own leave, or a request they entered for someone else. |
| Payroll approval | The preparer (creator or submitter) of a payroll run cannot approve or return it. |
| Pay details | Salary, bank account and NIC need `employees.viewSensitive`; creating an employee needs it too. Audit entries for employees never store these fields. |

## Approval tiers (default)

| Tier | Up to (LKR) | Roles |
|---|--:|---|
| Branch approval | 500,000 | Branch Manager, Credit Manager, General Manager, Super Admin |
| Credit management | 2,000,000 | Credit Manager, General Manager, Super Admin |
| Executive approval | no limit | General Manager, Super Admin |

## Permissions by role

| Permission | `SUPER_ADMIN` | `GENERAL_MANAGER` | `CREDIT_MANAGER` | `BRANCH_MANAGER` | `CREDIT_OFFICER` | `LOAN_OFFICER` | `FRONT_OFFICE` | `CASHIER` | `COLLECTION_OFFICER` | `ACCOUNTANT` | `AUDITOR` | `HR_OFFICER` |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `dashboard.view` — View the dashboard | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `inquiries.read` — View customer inquiries | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |   |   |   | ✓ |   |
| `inquiries.manage` — Create, update, assign and convert inquiries | ✓ | ✓ |   | ✓ |   | ✓ | ✓ |   |   |   |   |   |
| `customers.read` — View customers | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |   | ✓ |   |
| `customers.create` — Register customers | ✓ | ✓ |   | ✓ |   | ✓ | ✓ |   |   |   |   |   |
| `customers.update` — Edit customers and log interactions | ✓ | ✓ |   | ✓ |   | ✓ |   |   |   |   |   |   |
| `customers.viewSensitive` — View unmasked NIC and sensitive data | ✓ | ✓ | ✓ | ✓ | ✓ |   |   |   |   |   | ✓ |   |
| `kyc.verify` — Verify or reject customer KYC | ✓ | ✓ | ✓ | ✓ | ✓ |   |   |   |   |   |   |   |
| `documents.read` — View and download documents | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |   |   |   | ✓ |   |
| `documents.upload` — Upload documents | ✓ | ✓ |   | ✓ | ✓ | ✓ | ✓ |   |   |   |   |   |
| `documents.delete` — Remove documents | ✓ | ✓ |   |   |   |   |   |   |   |   |   |   |
| `loanProducts.read` — View loan products | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |   |   |   | ✓ |   |
| `loanProducts.manage` — Create and edit loan products | ✓ | ✓ |   |   |   |   |   |   |   |   |   |   |
| `loans.read` — View loan applications and loan accounts | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |   | ✓ | ✓ | ✓ | ✓ |   |
| `loans.create` — Create, edit and submit loan applications | ✓ | ✓ |   | ✓ |   | ✓ |   |   |   |   |   |   |
| `loans.review` — Review and recommend loan applications | ✓ | ✓ | ✓ | ✓ | ✓ |   |   |   |   |   |   |   |
| `loans.approve` — Approve or reject loan applications (within approval limit) | ✓ | ✓ | ✓ | ✓ |   |   |   |   |   |   |   |   |
| `loans.disburse` — Disburse approved loans | ✓ | ✓ |   | ✓ |   |   |   | ✓ |   |   |   |   |
| `repayments.read` — View receipts | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |   | ✓ | ✓ | ✓ | ✓ |   |
| `repayments.create` — Accept loan repayments | ✓ | ✓ |   | ✓ |   |   |   | ✓ | ✓ |   |   |   |
| `repayments.reverse` — Reverse receipts | ✓ | ✓ |   | ✓ |   |   |   |   |   |   |   |   |
| `collections.read` — View arrears and collection worklists | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |   |   | ✓ |   | ✓ |   |
| `collections.act` — Log collection actions and promises to pay | ✓ | ✓ |   | ✓ |   | ✓ |   |   | ✓ |   |   |   |
| `collections.manage` — Assign collection officers and run the arrears job | ✓ | ✓ |   | ✓ |   |   |   |   |   |   |   |   |
| `accounting.read` — View chart of accounts, journals and ledgers | ✓ | ✓ |   | ✓ |   |   |   |   |   | ✓ | ✓ |   |
| `accounting.manageAccounts` — Maintain the chart of accounts | ✓ |   |   |   |   |   |   |   |   | ✓ |   |   |
| `journals.create` — Create manual journal vouchers | ✓ | ✓ |   |   |   |   |   |   |   | ✓ |   |   |
| `journals.approve` — Approve and post manual journal vouchers | ✓ | ✓ |   |   |   |   |   |   |   | ✓ |   |   |
| `periods.manage` — Open and close fiscal periods | ✓ | ✓ |   |   |   |   |   |   |   | ✓ |   |   |
| `reports.view` — View reports | ✓ | ✓ | ✓ | ✓ | ✓ |   |   |   |   | ✓ | ✓ |   |
| `reports.export` — Export reports | ✓ | ✓ | ✓ | ✓ |   |   |   |   |   | ✓ | ✓ |   |
| `employees.read` — View employee records | ✓ | ✓ |   | ✓ |   |   |   |   |   |   | ✓ | ✓ |
| `employees.manage` — Create and edit employees | ✓ | ✓ |   |   |   |   |   |   |   |   |   | ✓ |
| `employees.viewSensitive` — View employee salary, bank and NIC details | ✓ | ✓ |   |   |   |   |   |   |   |   |   | ✓ |
| `attendance.read` — View attendance | ✓ | ✓ |   | ✓ |   |   |   |   |   |   | ✓ | ✓ |
| `attendance.manage` — Mark and correct attendance | ✓ | ✓ |   | ✓ |   |   |   |   |   |   |   | ✓ |
| `leave.read` — View leave requests and balances | ✓ | ✓ |   | ✓ |   |   |   |   |   |   | ✓ | ✓ |
| `leave.manage` — Record leave on behalf of employees | ✓ | ✓ |   |   |   |   |   |   |   |   |   | ✓ |
| `leave.approve` — Approve or reject leave requests | ✓ | ✓ |   | ✓ |   |   |   |   |   |   |   | ✓ |
| `payroll.read` — View payroll runs and payslips | ✓ | ✓ |   |   |   |   |   |   |   | ✓ | ✓ | ✓ |
| `payroll.process` — Prepare, calculate and submit payroll runs | ✓ | ✓ |   |   |   |   |   |   |   |   |   | ✓ |
| `payroll.approve` — Approve, post and pay payroll runs | ✓ | ✓ |   |   |   |   |   |   |   | ✓ |   |   |
| `users.read` — View users | ✓ | ✓ |   | ✓ |   |   |   |   |   |   | ✓ | ✓ |
| `users.manage` — Create and manage users | ✓ |   |   |   |   |   |   |   |   |   |   |   |
| `roles.read` — View roles and permissions | ✓ | ✓ |   |   |   |   |   |   |   |   | ✓ |   |
| `roles.manage` — Create and manage roles | ✓ |   |   |   |   |   |   |   |   |   |   |   |
| `branches.read` — View branches | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `branches.manage` — Create and manage branches | ✓ | ✓ |   |   |   |   |   |   |   |   |   |   |
| `branches.all` — Access data of all branches | ✓ | ✓ | ✓ |   |   |   |   |   |   | ✓ | ✓ | ✓ |
| `settings.read` — View system settings | ✓ | ✓ |   |   |   |   |   |   |   |   | ✓ |   |
| `settings.manage` — Change system settings | ✓ |   |   |   |   |   |   |   |   |   |   |   |
| `audit.read` — View the audit log | ✓ | ✓ |   | ✓ |   |   |   |   |   |   | ✓ |   |

## Roles

| Role | Name | Loan approval limit (LKR) | Description |
|---|---|--:|---|
| `SUPER_ADMIN` | Super Administrator | Unlimited | Unrestricted access to every module and branch |
| `GENERAL_MANAGER` | General Manager | Unlimited | Company-wide oversight and highest credit approval tier |
| `CREDIT_MANAGER` | Credit Manager | 2,000,000 | Credit appraisal and mid-tier approvals across branches |
| `BRANCH_MANAGER` | Branch Manager | 500,000 | Runs a branch; approves loans within the branch limit |
| `CREDIT_OFFICER` | Credit Officer | — | Appraises applications and verifies KYC |
| `LOAN_OFFICER` | Loan Officer | — | Originates customers and loan applications |
| `FRONT_OFFICE` | Front Office Executive | — | Handles walk-in and phone inquiries |
| `CASHIER` | Cashier | — | Accepts repayments and handles disbursement payouts |
| `COLLECTION_OFFICER` | Collection Officer | — | Follows up arrears and records promises to pay |
| `ACCOUNTANT` | Accountant | — | Maintains the general ledger and financial reports |
| `AUDITOR` | Internal Auditor | — | Read-only access across the company, including the audit log |
| `HR_OFFICER` | HR Officer | — | Maintains employees, attendance and leave, and prepares payroll |

