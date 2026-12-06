# Accounting postings

Every ledger movement goes through `JournalService.post()` — the only code path that writes a journal entry.
It enforces, inside the caller's MongoDB transaction:

- at least two lines, every line either a debit or a credit (never both, never zero);
- total debits = total credits (integer cents, so there is no rounding drift);
- every account exists, is active and is postable (not a group account);
- the entry date falls in an **open** fiscal period (`PERIOD_CLOSED` otherwise);
- a sequential `JV-…` number from the atomic sequence collection.

Posted entries are immutable. Corrections are made only by **reversal**: an equal and opposite entry that references
the original (`reversalOfId`). Both remain in the ledger, so history is never rewritten.

## Default accounts

Codes come from System settings → GL mapping and can be overridden per loan product.

| Purpose | Code | Account |
|---|---|---|
| Loan principal | 1210 | Loans Receivable — Principal |
| Default cash | 1110 | Cash in Hand (any active cash/bank account can be chosen per transaction, e.g. 1120 Bank) |
| Interest income | 4100 | Interest Income — Loans |
| Penalty income | 4300 | Penalty / Default Interest Income |
| Processing fees | 4210 | Loan Processing Fees |
| Documentation fees | 4220 | Documentation Charges |
| Retained earnings | 3200 | Retained Earnings |

Payroll accounts are listed under [Payroll](#payroll-phase-2).

## Loan disbursement

One transaction creates the loan, its installments, the disbursement voucher and this entry. Fees are deducted
from the payout, so the customer receives the net amount.

| Account | Debit | Credit |
|---|--:|--:|
| 1210 Loans Receivable — Principal | principal | |
| Cash / bank (chosen account) | | net payout |
| 4210 Loan Processing Fees | | processing fee |
| 4220 Documentation Charges | | documentation fee |

Example: LKR 500,000 loan, 2 % processing fee, LKR 1,500 documentation fee →
Dr 1210 500,000.00 / Cr cash 488,500.00 / Cr 4210 10,000.00 / Cr 4220 1,500.00.

## Repayment receipt

The receipt is allocated installment by installment, oldest first. Within each installment the configured order
applies (default: penalty → interest → principal). Overpayment is rejected (`OVERPAYMENT`).

| Account | Debit | Credit |
|---|--:|--:|
| Cash / bank (chosen account) | amount received | |
| 1210 Loans Receivable — Principal | | principal part |
| 4100 Interest Income — Loans | | interest part |
| 4300 Penalty Income | | penalty part |

## Receipt reversal

A reversal (by a different user than the cashier, with a reason) posts the exact mirror of the receipt entry,
restores the installment balances and reopens the loan if the receipt had closed it.

## Manual journal vouchers

Prepared as drafts by `journals.create` holders, submitted, then approved and posted by a **different** user with
`journals.approve`. Posted manual vouchers can be reversed (with a reason and a reversal date in an open period).

## Payroll (phase 2)

Codes come from System settings → HR & payroll → Payroll GL accounts. A run is prepared and submitted by a
`payroll.process` holder and approved by a **different** `payroll.approve` holder. Approval posts one journal
(`source: PAYROLL`) dated at the month end, or today if the month has not ended:

| Line | Dr | Cr |
|---|--:|--:|
| 5210 Salaries and Wages (gross pay, after no-pay and including one-off earnings) | gross | |
| 5220 EPF — Employer Contribution (12 %) | EPF 12 % | |
| 5230 ETF Contribution (3 %) | ETF | |
| 2410 EPF Payable (employee 8 % + employer 12 %) | | EPF 20 % |
| 2420 ETF Payable | | ETF |
| 2430 APIT Payable | | APIT |
| 1310 Staff Loans (recovered from pay) | | staff loans |
| 2350 Payroll Deductions Payable (other fixed and one-off deductions) | | other deductions |
| 2340 Salaries Payable (net pay) | | net |

Paying the salaries (`source: PAYROLL_PAYMENT`) posts Dr 2340 Salaries Payable / Cr the chosen cash or bank
account for the run's net total, which brings 2340 back to zero. Remitting EPF, ETF and APIT to the authorities is a
manual journal voucher against 2410/2420/2430 for now.

Calculation rules (all configurable):

- Basic and fixed allowances are pro-rated by days employed in the month for joiners and leavers.
- Overtime = full basic ÷ 240 × 1.5 × hours.
- No-pay = (basic + EPF-liable allowances) ÷ 30 × no-pay days, where no-pay days = absent + ½ per half day +
  unpaid leave, counted on working days only. Unmarked working days count as present.
- EPF 8 %/12 % and ETF 3 % are on EPF-liable earnings (basic + EPF-liable allowances and adjustments − no-pay).
- APIT: monthly gross × 12 is taxed on the cumulative annual table, then ÷ 12. The shipped table is an example and
  **must be checked against the current Inland Revenue tables** before the first live run.

A posted payroll cannot be cancelled: correct it with a journal voucher. Once posted, attendance and leave for that
branch and month are locked.

## Recognition policy (phase 1)

- **Interest and penalty are recognised on a cash basis**: income is credited when it is received, not when it falls due.
  Interest receivable (1220) is reserved for the month-end accrual planned for phase 3.
- Penalty is charged on overdue installments at the product's monthly rate, pro rata per 30 days, after the grace
  days. The daily arrears job (00:30 Asia/Colombo) records penalty on the installment; it reaches the ledger when paid.
- The balance sheet shows unclosed profit as *current earnings* until year-end closing entries are introduced.

## Reconciliation checks

- Trial balance: total debits = total credits (shown as *Balanced* on the report).
- Sum of `principalOutstandingCents` over active loans = balance of 1210 (verified by the demo seed and e2e tests).
- Balance sheet: assets = liabilities + equity + current earnings.
