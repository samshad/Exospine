# Loan interest: build plan

Spec: #744 (part of #734). Migration `0333-loan-interest`. **State: in progress.** Settled here: the split, the Loan rules and their cases. Not written yet: the file paths, symbols and tests of C1 and C3 to C6, the money-write tables, the main chunk budget and the feature sections. No ticket starts before they are.

## 1. Tickets and order

File counts are estimates until each ticket's paths are listed.

| Ticket | Concern | Lane | Files | After | Stories |
| --- | --- | --- | --- | --- | --- |
| C1 | Stored data: migration, `Entry` and `Loan` fields, row readers, Backup, Recently Deleted payloads | Core | 15 | none | 80, 91 to 94 |
| C2 | Loan part and Installment rules in `src/domain/loans/` | Core | 18 | C1 | 37, 46 to 53, 56 |
| C3 | Loan writes in `src/db/`, with the SQL twin of the Loan part | Core | 18 | C2 | 43, 44, 54, 55, 58 to 62, 67, 68, 82, 87 to 90, 100 |
| C4 | Interest Category: rewrite of the rows, Merge, delete guard, usage count | Core | 9 | C1 | 22, 25 to 27 |
| C5 | Counted amount and its SQL twin: totals, reports, Budgets | Core | 18 | C1 | 69 to 74 |
| C6 | Tax return, filed-return question, CSV export | Core | 10 | C5 | 75 to 79, 95, 96 |
| F1 | Payment dialog | Insight | 10 | C3 | 1 to 16, 19 to 21, 29 to 33, 45, 98, 99 |
| F2 | Loan editor | Insight | 12 | C3, C4 | 17, 18, 24, 28, 34 to 36, 38 to 42, 57, 97 |
| F3 | Loan page and Loans list | Insight | 8 | C3 | 63 to 66 |
| F4 | Loan section of the Entry editor | Ledger | 10 | C3, C6 | 23, 81, 83 to 86 |

**Two branches and pull requests.** The first holds C1 to C6. Until the second is merged no screen can write interest, so every new column is null and every figure is as before. The second holds F1 to F4, together: a payment with interest and the page that shows it go live in one step. The owner merges the first, because it adds the three columns.

**Feature tickets, for the second planner:**

- **F1** uses `planPayment`, `interestToFit`, `loanPartOf`. Screens: the payment dialog of the Loan page.
- **F2** uses `validateLoan`, `largestShare`, `editedInstallments`. Screens: the Loan editor, new and edit.
- **F3** uses the Loan sums of C3. Screens: the Loan page with its payment and Installment rows; the Loans list.
- **F4** uses `checkLoanRowEdit`, `planRowEditFollow`, `interestToFit`, the filed-return check of C6. Screens: the Entry editor for a posted payment, for linking an Entry, and for a locked waiting Installment.

## 2. Decisions from the code

- **An older app refuses a newer Backup.** A Backup lists the ids of its migrations, and the reader refuses an id it does not know before it reads any row. Versions 0.2 and 0.3 do so already. `0333-loan-interest` is enough.
- **CSV export gets the 43rd column.** `loan_interest_amount` is the last of `CSV_V1_HEADERS`. The reader finds columns by name, not by number: with 0.3 and with today's reader, files of 42 and 43 columns give the same import. The amount is written as `tax_amount` is, and empty when null.
- **CSV import stays as it is.** It reads neither the new column nor Loan rows: a row of a Loan kind is skipped with "Loan entries are not supported yet".

## 3. Loan rules (C2)

### 3.1 Names and signatures

All in `src/domain/loans/`. `Entry.loanInterestAmount`, `Loan.interestCategoryId` and `Loan.installmentPaymentAmount` (each `… | null`) come from C1.

| Symbol | Home | Rule |
| --- | --- | --- |
| `loanPartOf(row: Pick<Entry, 'amount' \| 'loanInterestAmount'>): number` | `loan-part.ts` (new) | Amount minus interest, null read as zero. The one rule for the Loan part. |
| `interestToFit(amount: number, remaining: number): number \| null` | `loan-part.ts` | `amount - remaining` when above zero, else null. The amount in the question and on the button, whatever interest is typed. |
| `largestShare(remaining: bigint, count: number): bigint \| null` | `installment-split.ts` | The larger of `share` and `last` of `installmentShares`; null when that is null. |
| `Installment`, `WaitingInstallment` | as today | Both gain `interest: MinorUnits \| null`. `amount` stays the full amount. |
| `InstallmentChange` | `installment-changes.ts` | `{ id, amount: null }` removes; `{ id, amount, interest }` sets both. The write sets the Category from the interest: the Loan's interest Category, or none. |
| `SplitInput` | `installment-split.ts` | Gains `payEach: MinorUnits \| null`. `loanSplitInput` and `planRestore` pass `loan.installmentPaymentAmount`. |
| `shiftLastInstallment(waiting, shift: { delta: number; extra: number; payEach: MinorUnits \| null })` | `installment-changes.ts` | Section 3.3. `delta` counts Loan parts. |
| `PaymentInput` | `pay-plan.ts` | Gains `interest: number` (zero for none) and `interestCategoryId: CategoryId \| null` (the one chosen now; the Loan's own wins). |
| `PaymentRefusal` | `pay-plan.ts` | Gains `interest` (not whole, below zero, above the amount, or on a No-account Loan) and `interest-category-required`. `LOAN_WRITE_REFUSALS` gains both. |
| `LoanWriteRequest` | `loan-write-request.ts` | `loan-pay` gains the two `PaymentInput` fields; `stored` and `next` of `loan-follow` gain `loanInterestAmount`. |
| `LoanProblem` | `loan.ts` | Gains `interest-category-required`, `interest-category-in-use`, `payment-below-share`, `interest-not-allowed`. |

### 3.2 A new set

For each even share: with `payEach` above the share, the amount is `payEach` and the interest is `payEach - share`. Otherwise (no `payEach`, or not above the share) the amount is the share and the interest is null. The Loan parts therefore always add up to what is split, and interest is never below zero.

| Split | `payEach` | Rows but the last | Last row | Interest in all |
| --- | --- | --- | --- | --- |
| $10,000.00 over 12 | none | $833.33 | $833.37 | none |
| $10,000.00 over 12 | $880.00 | $880.00, interest $46.67 | $880.00, interest $46.63 | $560.00 |
| ¥100,000 over 12 | ¥8,800 | ¥8,800, interest ¥467 | ¥8,800, interest ¥463 | ¥5,600 |
| $10,000.00 over 12 | $833.37 | $833.37, interest $0.04 | $833.37, none | $0.44 |
| $9,246.67 over 10 (Respread) | $880.00 | $924.67, none | $924.64, none | none |

**The largest-share check** is only in `validateLoan`, and only when the save makes a new set: `payEach` below `largestShare` is `payment-below-share`. Respread and restore never refuse for it (last row above). In the first example $833.36 is refused and $833.37 is saved. For $200.00 over 3 the largest share is the first, $66.67, not the last, $66.66.

### 3.3 After a payment

`delta` is the planned Loan part of the paid Installment minus the paid Loan part. `extra` is what was paid above that Installment's full amount, never below zero. A payment that pays no Installment has a planned amount and Loan part of zero.

1. The Loan part of the last waiting row grows or shrinks by `delta`. A row that reaches zero is removed, and its Loan part comes off both the rest of `delta` and the rest of `extra`; the next row before it takes that rest.
2. The row that is left gets the amount `max(new Loan part, min(payEach, old amount - extra))`, and the interest is what is above its Loan part, or null.
3. With no `payEach` the amount is the Loan part and the interest is null: as today.
4. With `delta` and `extra` both zero nothing changes.

Each case below starts from the $880.00 example with 12 waiting, and pays the first Installment ($880.00, interest $46.67, Loan part $833.33). The other ten rows keep $833.33 of Loan part each, $8,333.30 together.

| Case | Paid | Interest | `delta` | `extra` | Last row: amount, interest, Loan part | Left |
| --- | --- | --- | --- | --- | --- | --- |
| Exact | $880.00 | $46.67 | 0 | 0 | $880.00, $46.63, $833.37 | $9,166.67 |
| More interest | $880.00 | $88.00 | +$41.33 | 0 | $880.00, $5.30, $874.70 | $9,208.00 |
| Less interest | $880.00 | none | −$46.67 | 0 | $880.00, $93.30, $786.70 | $9,120.00 |
| Less money (invariant 3) | $800.00 | $46.67 | +$80.00 | 0 | $913.37, none, $913.37 | $9,246.67 |
| More money | $1,500.00 | $46.67 | −$620.00 | $620.00 | $260.00, $46.63, $213.37 | $8,546.67 |
| More interest and more money | $1,000.00 | $166.67 | 0 | $120.00 | $833.37, none, $833.37 | $9,166.67 |
| Interest only | $880.00 | $880.00 | +$833.33 | 0 | $1,666.70, none, $1,666.70 | $10,000.00 |
| Settles early | $10,046.67 | $46.67 |  |  | every waiting row is removed | $0.00 |

Three cases that need another start:

- **More money than the last row holds.** $1,880.00 with $46.67 interest: `delta` −$1,000.00. The last row ($833.37) goes; the row before it becomes $713.37, interest $46.67, Loan part $666.70. Left $8,166.67.
- **Back from invariant 3.** After "Less money", the next payment is $880.00 with no interest: the last row goes from $913.37 to $880.00, interest $13.30, Loan part $866.70. Left $8,366.67.
- **The last Installment.** One row waits, $880.00 with $46.63 interest. Paid as planned, its Loan part $833.37 is all that is left, so the Loan is Settled.

Without decimals: ¥100,000 over 12 at ¥8,800. Paid ¥8,800 with ¥880 interest: last row ¥8,800, interest ¥50, Loan part ¥8,750, left ¥92,080. Paid ¥15,000 with ¥467: last row ¥2,600, interest ¥463, Loan part ¥2,137, left ¥85,467.

**Property test:** over random amounts, counts, `payEach` and payments, the waiting Loan parts add up to what is left whenever one waits and the plan started so; each interest is null or above zero; each amount is at least its Loan part.

### 3.4 The other rules

- **`planPayment`.** `above-remaining` and `settles` compare the Loan part with Remaining. An interest-only payment is allowed on an open Loan. The row carries the interest, and its Category is the interest Category when there is interest, else `countedCategoryFor`.
- **An edited payment** (`planRowEditFollow`). `delta` is the stored Loan part minus the new one. `extra` is the new amount minus the stored one and may be below zero, so correcting $1,500.00 back to $880.00 brings the last row back from $260.00 to $880.00 with $46.63. A row that comes back has a stored amount and Loan part of zero.
- **The trim after Undo or Restore** (`trimmedInstallments`). The excess compares Loan parts. `extra` equals the trimmed Loan part, so amount and Loan part fall alike and interest is not raised.
- **`undoWithinPlan`** carries amount, interest and Category of a row together; a row trimmed on its way back takes all three from the change.
- **Caps** (`checkLoanRowEdit`, `paymentCap`, `remainingAfterRowEdit`) compare Loan parts for payments, amounts for Principal and Forgiveness rows.
- **Paid** (`loanPaid`) sums Loan parts. `loanFloor`, `editedRemaining` and `loanRemaining` follow from it and do not change.
- **`isEvenSplit`** compares Loan parts. **`samePlan`** compares amount and interest. `respreadChangesNothing` compares whole rows and needs no change.
- **`PLAN_FIELDS`** gains `installmentPaymentAmount`: setting, changing or clearing it makes a new set. A new name, or another interest Category, makes none.
- **`loanFault`** and `doubledChoice`: what waits is summed by Loan part, and `isTwin` also compares the interest.
- **Forgive** takes Remaining, which is Loan part only, and removes every waiting row. No change.
- **`planArchive`** keeps `installmentPaymentAmount`; `planRestore` uses it, and clears it when the Loan becomes Flexible. The interest Category stays.

`validateLoan` gains, in this order: `interest-not-allowed` (either field on a No-account Loan, or `installmentPaymentAmount` on a Flexible one); `interest-category-required` (`installmentPaymentAmount` with no interest Category); `interest-category-in-use` (cleared while a posted or waiting payment has interest); `payment-below-share`.
