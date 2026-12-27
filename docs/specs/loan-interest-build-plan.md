# Loan interest: build plan

Spec: #744 (part of #734). Migration `0333-loan-interest`. **State: in progress.** Settled here: the split, the Loan rules and their cases. Also settled: the contract tickets C1a to C6, with paths, tests and the money-write tables. Not written yet: the feature sections (F1 to F4). No feature ticket starts before they are.

## 1. Tickets and order

File counts of C1a to C6 come from their listed paths; those of F1 to F4 are estimates. C5a may run beside C2a to C4: they share no file but `src/domain/index.ts`.

| Ticket | Concern | Lane | Files | After | Stories |
| --- | --- | --- | --- | --- | --- |
| C1a | Stored data: the migration, `Entry.loanInterestAmount`, Backup, old Recently Deleted Entries | Core | 22 | none | 80, 91, 92, 94 |
| C1b | `Loan.interestCategoryId` and `Loan.installmentPaymentAmount`, old Recently Deleted Loans | Core | 13 | C1a | 91, 93 |
| C2a | Loan part and new sets of Installments in `src/domain/loans/` | Core | 19 | C1b | 37, 53, 56 |
| C2b | A payment, an edit and an Undo with interest, same folder | Core | 18 | C2a | 46 to 52 |
| C2c | Checks of the Loan and of a payment row, same folder | Core | 11 | C2b | 41, 42 |
| C3a | Paid and "Interest and fees" in SQL: the SQL twin of the Loan part | Core | 6 | C2c | 67 |
| C3b | Payments, Pay now, Pay all, Mark paid, Auto-pay, Respread and Undo in `src/db/` | Core | 17 | C3a | 43, 44, 60, 61, 87, 88, 100 |
| C3c | Loan editor save, restore of a Loan, linking and editing a payment | Core | 8 | C3b | 54, 55, 58, 59, 62, 68, 82, 89, 90 |
| C4 | Interest Category: rewrite of the rows, Merge, level move, delete guard, usage count | Core | 16 | C3c | 22, 25 to 27 |
| C5a | Counted amount and its SQL twin: totals and reports | Core | 19 | C1b | 69 to 71, 74 |
| C5b | Budgets: counted part and Loan part | Core | 14 | C5a, C3a | 72, 73 |
| C6 | Tax return, filed-return question, CSV export | Core | 10 | C5a | 75 to 79, 95, 96 |
| F1 | Payment dialog | Insight | 10 | C3b | 1 to 16, 19 to 21, 29 to 33, 45, 98, 99 |
| F2 | Loan editor | Insight | 12 | C3c, C4 | 17, 18, 24, 28, 34 to 36, 38 to 42, 57, 97 |
| F3 | Loan page and Loans list | Insight | 8 | C3a | 63 to 66 |
| F4 | Loan section of the Entry editor | Ledger | 10 | C3c, C6 | 23, 81, 83 to 86 |

**Two branches and pull requests.** The first holds C1a to C6. Until the second is merged no screen can write interest, so every new column is null and every figure is as before. The second holds F1 to F4, together: a payment with interest and the page that shows it go live in one step. The owner merges the first, because it adds the three columns.

**Feature tickets, for the second planner:**

- **F1** uses `planPayment`, `interestToFit`, `loanPartOf`. Screens: the payment dialog of the Loan page.
- **F2** uses `validateLoan`, `largestShare`, `editedInstallments`. Screens: the Loan editor, new and edit.
- **F3** uses the Loan sums of C3a. Screens: the Loan page with its payment and Installment rows; the Loans list.
- **F4** uses `checkLoanRowEdit`, `planRowEditFollow`, `interestToFit`, the filed-return check of C6. Screens: the Entry editor for a posted payment, for linking an Entry, and for a locked waiting Installment.

## 2. Decisions from the code

- **An older app refuses a newer Backup.** A Backup lists the ids of its migrations, and the reader refuses an id it does not know before it reads any row. Versions 0.2 and 0.3 do so already. `0333-loan-interest` is enough.
- **CSV export gets the 43rd column.** `loan_interest_amount` is the last of `CSV_V1_HEADERS`. The reader finds columns by name, not by number: with 0.3 and with today's reader, files of 42 and 43 columns give the same import. The amount is written as `tax_amount` is, and empty when null.
- **CSV import stays as it is.** It reads neither the new column nor Loan rows: a row of a Loan kind is skipped with "Loan entries are not supported yet".

## 3. Loan rules (C2)

### 3.1 Names and signatures

All in `src/domain/loans/`. `Entry.loanInterestAmount`, `Loan.interestCategoryId` and `Loan.installmentPaymentAmount` (each `… | null`) come from C1a and C1b.

| Symbol | Home | Rule |
| --- | --- | --- |
| `loanPartOf(row: Pick<Entry, 'amount' \| 'loanInterestAmount'>): number` | `loan-part.ts` (new) | Amount minus interest, null read as zero. The one rule for the Loan part. |
| `interestToFit(amount: number, remaining: number): number \| null` | `loan-part.ts` | `amount - remaining` when above zero, else null. The amount in the question and on the button, whatever interest is typed. |
| `largestShare(remaining: bigint, count: number): bigint \| null` | `installment-split.ts` | The larger of `share` and `last` of `installmentShares`; null when that is null. |
| `Installment`, `WaitingInstallment` | as today | Both gain `interest: MinorUnits \| null`. `amount` stays the full amount. |
| `InstallmentChange` | `installment-changes.ts` | `{ id, amount: null }` removes; `{ id, amount, interest }` sets both. The write sets the Category from the interest: the Loan's interest Category, or none. |
| `SplitInput` | `installment-split.ts` | Gains `payEach: MinorUnits \| null`. `loanSplitInput` and `planRestore` pass `loan.installmentPaymentAmount`. |
| `shiftLastInstallment(waiting, shift: { delta: number; extra: number; payEach: MinorUnits \| null })` | `installment-changes.ts` | Section 3.3. `delta` counts Loan parts; `extra` always lies between zero and `-delta`. |
| `LoanMoney` | `loan-part.ts` | `Pick<Entry, 'amount' \| 'loanInterestAmount'>`: what `loanPartOf` takes too. |
| `extraPaid(paid: LoanMoney, planned: LoanMoney \| null): number` | `loan-part.ts` | Section 3.3; `planned` is null when no Installment is paid. |
| `extraEdited(stored: LoanMoney \| null, next: LoanMoney & Pick<Entry, 'kind'>, payEach: MinorUnits \| null): number` | `loan-part.ts` | Section 3.4, the edited payment. Zero with no `payEach`. |
| `paymentCategoryFor(loan, interest: number \| null, chosen?: CategoryId \| null): CategoryId \| null` | `loan-account.ts` | With interest: the Loan's interest Category, else `chosen`. Without: `countedCategoryFor(loan)`. The one rule for the Category of a payment row, posted or waiting. |
| `PaymentInput` | `pay-plan.ts` | Gains `interest: number` (zero for none) and `interestCategoryId: CategoryId \| null` (the one chosen now; the Loan's own wins). |
| `PaymentRefusal` | `pay-plan.ts` | Gains `interest` (not whole, below zero, above the amount, or on a No-account Loan) and `interest-category-required`. `LOAN_WRITE_REFUSALS` gains both. |
| `LoanWriteRequest` | `loan-write-request.ts` | `loan-pay` gains the two `PaymentInput` fields; `stored` and `next` of `loan-follow` gain `loanInterestAmount`. |
| `LoanProblem` | `loan.ts` | Gains `interest-category-required`, `interest-category-in-use`, `payment-below-share`, `interest-not-allowed`. The checks sit in `loan-interest-problems.ts` (new), which `validateLoan` calls. |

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

`delta` is the planned Loan part of the paid Installment minus the paid Loan part. `extra` is money above the plan that went to the Loan: `max(0, min(paid amount - planned amount, paid Loan part - planned Loan part))`. A late fee inside a payment is not extra. A payment that pays no Installment has a planned amount and Loan part of zero.

1. The Loan part of the last waiting row grows or shrinks by `delta`. A row that reaches zero is removed, and its Loan part comes off both the rest of `delta` and the rest of `extra`; the next row before it takes that rest.
2. The row that is left gets the amount `max(new Loan part, min(payEach, old amount - extra))`, and the interest is what is above its Loan part, or null.
3. With no `payEach` the amount is the Loan part and the interest is null: as today.
4. With `delta` zero nothing changes (`extra` is then zero too).

Each case below starts from the $880.00 example with 12 waiting, and pays the first Installment ($880.00, interest $46.67, Loan part $833.33). The other ten rows keep $833.33 of Loan part each, $8,333.30 together.

| Case | Paid | Interest | `delta` | `extra` | Last row: amount, interest, Loan part | Left |
| --- | --- | --- | --- | --- | --- | --- |
| Exact | $880.00 | $46.67 | 0 | 0 | $880.00, $46.63, $833.37 | $9,166.67 |
| More interest | $880.00 | $88.00 | +$41.33 | 0 | $880.00, $5.30, $874.70 | $9,208.00 |
| Less interest | $880.00 | none | −$46.67 | 0 | $880.00, $93.30, $786.70 | $9,120.00 |
| Less money (invariant 3) | $800.00 | $46.67 | +$80.00 | 0 | $913.37, none, $913.37 | $9,246.67 |
| More money | $1,500.00 | $46.67 | −$620.00 | $620.00 | $260.00, $46.63, $213.37 | $8,546.67 |
| Late fee in the payment | $920.00 | $86.67 | 0 | 0 | $880.00, $46.63, $833.37 | $9,166.67 |
| More money, all of it interest | $1,000.00 | $166.67 | 0 | 0 | $880.00, $46.63, $833.37 | $9,166.67 |
| More money, part of it interest | $1,000.00 | $100.00 | −$66.67 | $66.67 | $813.33, $46.63, $766.70 | $9,100.00 |
| More money, no interest | $1,000.00 | none | −$166.67 | $120.00 | $760.00, $93.30, $666.70 | $9,000.00 |
| Interest only | $880.00 | $880.00 | +$833.33 | 0 | $1,666.70, none, $1,666.70 | $10,000.00 |
| Settles early | $10,046.67 | $46.67 |  |  | every waiting row is removed | $0.00 |

Three cases that need another start:

- **More money than the last row holds.** $1,880.00 with $46.67 interest: `delta` −$1,000.00. The last row ($833.37) goes; the row before it becomes $713.37, interest $46.67, Loan part $666.70. Left $8,166.67.
- **Back from invariant 3.** After "Less money", the next payment is $880.00 with no interest: the last row goes from $913.37 to $880.00, interest $13.30, Loan part $866.70. Left $8,366.67.
- **The last Installment.** One row waits, $880.00 with $46.63 interest. Paid as planned, its Loan part $833.37 is all that is left, so the Loan is Settled.

Without decimals: ¥100,000 over 12 at ¥8,800. Paid ¥8,800 with ¥880 interest: last row ¥8,800, interest ¥50, Loan part ¥8,750, left ¥92,080. Paid ¥15,000 with ¥467: last row ¥2,600, interest ¥463, Loan part ¥2,137, left ¥85,467.

**Property test:** over random amounts, counts, `payEach` and payments, the waiting Loan parts add up to what is left whenever one waits and the plan started so; each interest is null or above zero; each amount is at least its Loan part; `extra` lies between zero and `-delta`; the planned interest grows by no more than the planned interest this payment left out.

### 3.4 The other rules

- **`planPayment`.** `above-remaining` and `settles` compare the Loan part with Remaining. An interest-only payment is allowed on an open Loan. The row carries the interest, and its Category is `paymentCategoryFor`.
- **An edited payment** (`planRowEditFollow`): the table and rule below this list.
- **The trim after Undo or Restore** (`trimmedInstallments`). The excess compares Loan parts. `extra` equals the trimmed Loan part, so amount and Loan part fall alike and interest is not raised.
- **`undoWithinPlan`** carries amount, interest and Category of a row together; a row trimmed on its way back takes all three from the change.
- **Caps** (`checkLoanRowEdit`, `paymentCap`, `remainingAfterRowEdit`) compare Loan parts for payments, amounts for Principal and Forgiveness rows.
- **Paid** (`loanPaid`) sums Loan parts. `loanFloor`, `editedRemaining` and `loanRemaining` follow from it and do not change.
- **`isEvenSplit`** compares Loan parts. **`samePlan`** compares amount and interest. `respreadChangesNothing` compares whole rows and needs no change.
- **`PLAN_FIELDS`** gains `installmentPaymentAmount`: setting, changing or clearing it makes a new set. A new name, or another interest Category, makes none.
- **`loanFault`** and `doubledChoice`: what waits is summed by Loan part, and `isTwin` also compares the interest.
- **Forgive** takes Remaining, which is Loan part only, and removes every waiting row. No change.
- **`planArchive`** keeps `installmentPaymentAmount`; `planRestore` uses it, and clears it when the Loan becomes Flexible. The interest Category stays.

**An edited payment.** `delta` is the stored Loan part minus the new one. With `payEach`: `above(row) = max(0, row amount - payEach)`, `change = above(new) - above(stored)`, `loanChange = new Loan part - stored Loan part`. `extra` is zero when one of the two is zero or their signs differ; else it is the one nearer to zero, with its sign. A row that comes back (`stored` null) is a payment that pays no Installment (3.3). For a Forgiveness row `change` is the new amount minus the stored one: its Kind tells that it paid no Installment. A stored payment does not tell, so an extra payment of $300.00 corrected to $400.00 keeps the last amount and raises its planned interest by $100.00. That is accepted: only a planned figure.

| Edit, in the $880.00 example | `delta` | `extra` | Last row before | Last row after |
| --- | --- | --- | --- | --- |
| $860.00 to $880.00, interest $46.67 | −$20.00 | 0 | $880.00, interest $26.63 | $880.00, interest $46.63 |
| $800.00 to $880.00, interest $46.67 | −$80.00 | 0 | $913.37, none | $880.00, interest $46.63 |
| $1,500.00 to $880.00, interest $46.67 | +$620.00 | −$620.00 | $260.00, interest $46.63 | $880.00, interest $46.63 |
| $880.00 to $1,500.00, interest $46.67 | −$620.00 | $620.00 | $880.00, interest $46.63 | $260.00, interest $46.63 |
| $880.00 to $920.00, interest $46.67 to $86.67 | 0 | 0 | $880.00, interest $46.63 | the same |
| $880.00, interest none to $46.67 | +$46.67 | 0 | $880.00, interest $93.30 | $880.00, interest $46.63 |

`validateLoan` gains, in this order: `interest-not-allowed` (either field on a No-account Loan, or `installmentPaymentAmount` on a Flexible one); `interest-category-required` (`installmentPaymentAmount` with no interest Category); `interest-category-in-use` (cleared while a posted payment has interest; a waiting one has interest only with `installmentPaymentAmount`, so the problem before this one covers it, or the save replaces it); `payment-below-share`.

## 4. C1a: Entry field, migration, Backup (22 files)

| Path | Change |
| --- | --- |
| `src/db/schema/0333-loan-interest.ts` (new), `src/db/schema/migrations.ts` | `migration0333LoanInterest`, id `0333-loan-interest`, listed after 0332. Three `ALTER TABLE … ADD COLUMN`: `entries.loan_interest_amount INTEGER`, `loans.interest_category_id TEXT`, `loans.installment_payment_amount INTEGER`. No default, no `UPDATE`, no index. It also runs on a database that already has 0410 to 0442, as 0332 does. |
| `src/domain/entries/entry.ts` | `loanInterestAmount: MinorUnits \| null` on `Entry`; null in `entryDefaults`. |
| `src/domain/csv/csv-import-materialize.ts` | Null in its full Entry literal: import does not read the column. |
| `src/db/repositories/entry-columns.ts` | `loan_interest_amount` last in `ENTRY_COLUMNS`; `loanInterestAmount` in `ENTRY_EDIT_COLUMNS`. |
| `src/db/repositories/entry-row.ts` | `EntryRow`, `entryParams` (last), `rowToEntry`: `optionalMinor(row.loan_interest_amount ?? null)`; zero reads as null. |
| `src/db/repositories/table-columns.ts` | Both new columns last in `LOAN_COLUMNS`. |
| `src/db/repositories/recently-deleted-entry-rows.ts` | The column joins `NULLABLE_NUMBER_COLUMNS` and `ADDED_COLUMNS`. In only one of them, either new or old items become unreadable. |
| `src/domain/snapshot/backup-row-specs.ts`, `src/domain/snapshot/backup-row-schemas.ts` | `loan_interest_amount: 'nullableInt'`, `interest_category_id: 'nullableText'`, `installment_payment_amount: 'nullableInt'`. These kinds read a missing key as null. |
| `src/domain/csv/__tests__/csv-roundtrip-fixtures.ts` and the tests below | The new field. |

| Test | Checks | Turns red when |
| --- | --- | --- |
| `src/db/__tests__/loan-interest-migration.test.ts` (new; layout of `goal-takes-out-migration.test.ts`) | A database with 0442 and without 0333 migrates; every saved row is as before, the new cells null (story 80). | The column gets a default other than null. |
| the same file | An Entry item of Recently Deleted without the key restores with null; one with $46.67 restores with $46.67 (story 91). | The column leaves `ADDED_COLUMNS`; or leaves `NULLABLE_NUMBER_COLUMNS`. |
| `src/domain/snapshot/__tests__/backup-schema.test.ts` | Rows without the three keys read as null; with them, their values (story 92). A file that lists an unknown migration id is refused before a row is read (story 94: what an older app does with ours). | A kind becomes `int`; the id check goes. |
| `src/db/__tests__/migrate.test.ts` | The id is in both lists. | The line in `migrations.ts` goes. |
| `entries-migration`, `recently-deleted-payload-roundtrip`, `guarded-delete-group`, `tax-back-files`, `goal-takes-out-migration` in `src/db/__tests__/` | Column lists and stored texts gain the column. `goal-takes-out-migration` also leaves it out of its old insert. | as today |
| `src/db/__tests__/undo-group-inputs.test.ts` | New digests; its comment names #744. Statement counts stay. | as today |
| `entry-defaults.test.ts`, `csv-import-accounts-roundtrip.test.ts` in `src/domain/` | The field is null. | as today |

The format samples 0.1.0 to 0.2.0-dev in `src/db/__tests__/fixtures/format-1/` stay as they are: they are the old files story 92 is about.

## 5. C1b: Loan fields (13 files)

| Path | Change |
| --- | --- |
| `src/domain/loans/loan.ts` | `interestCategoryId: CategoryId \| null`, `installmentPaymentAmount: MinorUnits \| null` on `Loan`. |
| `src/db/repositories/loan-row.ts` | `LoanRow`, `rowToLoan` (an unreadable value makes the Loan unreadable, as `monthly_payment` does), `LOAN_EDIT_COLUMNS`, `LOAN_COLUMN_KINDS` (`text?`, `number?`). The create, the save with its "already stored" check, and `loanSnapshot` follow from these lists. |
| `src/db/repositories/recently-deleted-loan-payload.ts` | `rowOfKinds` refuses a missing key, also for a kind with `?`. So the reader puts null for the two keys under the stored cell, when that is an object, before it calls `rowWithEntriesFromJson`. `json-guards.ts` stays: `loan-faults-repository.ts` and the Goal and Budget items use it too. |
| `src/features/goals-loans/model/loan-editor.ts` | The draft keeps `stored?.interestCategoryId ?? null` and `stored?.installmentPaymentAmount ?? null`. Without this a save of a name would clear them. |
| `src/db/testing/loan-fixture.ts`, `src/domain/loans/__tests__/loan-fixtures.ts`, `src/features/goals-loans/__tests__/loan-editor-fixtures.ts`, `src/domain/recently-deleted/__tests__/loan-item.test.ts` | Null in the literals. |

| Test | Checks | Turns red when |
| --- | --- | --- |
| `src/db/__tests__/loan-interest-storage.test.ts` (new) | Create, save and read back both fields; Backup out and in keeps all three columns (story 93). | A column leaves `LOAN_EDIT_COLUMNS`. |
| the same file | A Loan item of Recently Deleted without the two keys restores with null (story 91); one with values keeps them. | The null lines in the payload reader go. |
| `src/db/__tests__/recently-deleted-payload-roundtrip.test.ts`, `src/db/__tests__/row-decoders.test.ts`, `src/db/__tests__/loans-repository.test.ts` | Stored text, kinds and params gain the two. | as today |
| `src/features/goals-loans/__tests__/loan-editor-edit.test.ts` | A new name on a Loan with both fields keeps both. | The draft writes null. |

## 6. C2a to C2c: Loan rules

The rules are section 3. Everything new that a caller can leave out reads as "none", so no other test literal changes.

**C2a, Loan part and new sets (19 files).** `loan-part.ts` (new: `loanPartOf`, `interestToFit`, `LoanMoney`), `index.ts`, `installment-changes.ts` (`waitingOf` and `WaitingInstallment.interest`), `installment-split.ts`, `installment-count.ts`, `loan-actions.ts` (`planRespread`, `LoanRowDraft.loanInterestAmount`), `loan-amounts.ts`, `loan-archive.ts`, `loan-edit-plan.ts`, `loan-faults.ts`, `loan-doubled-choice.ts`, and eight tests.

- `PLAN_FIELDS` and its comparison `planFieldsChanged(before, next)` move to `installment-count.ts`, so that `loan-edit-plan.ts` and the check of C2c share them without a circle.
- `loanPaid` sums `loanPartOf`; `LoanEntry` gains `loanInterestAmount`.

**C2b, payments, edits and Undo (18 files).** `loan-part.ts` (`extraPaid`, `extraEdited`), `loan-account.ts` (`paymentCategoryFor`), `installment-changes.ts`, `installment-excess.ts`, `pay-plan.ts`, `loan-edit-rules.ts`, `loan-undo.ts`, `loan-write-request.ts`, `loan-pay-text.ts` (the two new refusals), their callers `src/db/repositories/loan-actions-repository.ts`, `src/db/repositories/loan-write-request.ts` and `src/db/repositories/loan-statements.ts` (types only; the writes are C3), and six tests.

- `PaymentInput.interest` and `interestCategoryId` are optional, left out: none. `planRowEditFollow` gains `payEach`.
- Order of refusals in `planPayment`: `interest` right after `amount`; `interest-category-required` right after `category-required`.

**C2c, the checks (11 files).** `loan.ts`, `loan-interest-problems.ts` (new), `loan-edit-check.ts`, `loan-edit-plan.ts` (`LoanSums`), `loan-row-validation.ts`, `loan-doubled-choice.ts`, and five tests. No text map in `src/features/` must name every problem, so F2 and F4 add the texts below.

- `LoanSums.hasInterest?: boolean`: a Posted payment has interest; C3a reads it. `StoredPlan.hasInterest?` takes it from there, and `StoredPlan.plan?` holds the saved values of `PLAN_FIELDS`. Both are set by `storedPlanOf`.
- `payment-below-share` is asked when the save makes a new set: a new Loan, a changed plan field or a changed principal. The number of Installments is the one `splitsLeft` works out. It is not asked for an archived Loan (`restores` not null), because that save makes none.
- `doubledChoice` ignores `payment-below-share` as it ignores `first-due-before-start`: the repair makes no new set, it leaves rows that are already saved.
- `validateLoanRow`, a payment on an Account Loan: with interest, `categoryProblems` as for a counted payment (an archived Category passes only when the row had it) and no Subcategory; without interest, `category-not-allowed` for any Category, as today. New problem `interest-invalid`: the interest is not a whole amount from 1 to the row's amount, or the row is not a payment on an Account Loan.
- A linked payment on a Loan whose interest Category is archived must pass (story 27): `LoanRowContext.interestCategoryId?` names the Loan's own Category, and `category-archived` is dropped for that one.

**`monthlyPayment` and `monthlyPaymentIsManual`.** Only the Loan editor reads them. They stay as they are in the first pull request, because the old field is still on screen until F2. F2 removes the field for an Account Loan with Installments and, in the same ticket, makes `checkLoanEdit` and `buildLoan` write the stored values of both unchanged on such a Loan (null and false on a new one); `loanMonthlyPayment` is then called only for a No-account Loan. Test in F2: a Loan with a typed $900.00 saves a new name and still holds $900.00, and $900.00 is nowhere on screen.

| Text | Problem or refusal | Source |
| --- | --- | --- |
| "Choose a category" | `interest-category-required` | story 40 |
| "Each payment must be at least $833.37 to pay back the loan." | `payment-below-share`, with `largestShare` in the user's format | story 41 |
| "This loan has interest or fees, so it needs a category." | `interest-category-in-use`; also `interest-category-required` when the saved Loan had a Category and the person cleared it | story 24 |
| none | `interest-not-allowed`, `interest-invalid`, `interest`: the form clears or bounds the field first (story 28), so no person meets them |  |

| Test in `src/domain/loans/__tests__/` | Ticket | Checks | Turns red when |
| --- | --- | --- | --- |
| `loan-part.test.ts` (new) | C2a | Null reads as zero; `interestToFit(88000, 32000)` is 56000, and null at 32000 | The interest is added, not taken off |
| `installment-split.test.ts` | C2a | Table 3.2; `largestShare` of $200.00 over 3 is $66.67 | The last share is used |
| `installment-split-properties.test.ts` | C2a | Loan parts add up for any `payEach` | The interest comes off the share |
| `loan-amounts.test.ts` | C2a | Twelve payments of $880.00 leave $0.00 | Paid sums the amount |
| `loan-edit-plan.test.ts` | C2a | Setting, changing and clearing `payEach` make a set (story 58); a name does not (42) | The field leaves `PLAN_FIELDS` |
| `loan-archive.test.ts` | C2a | Restore uses `payEach` (55); a share above it has no interest (56) | `planRestore` passes null |
| `loan-fault.test.ts` | C2a | 12 rows of $880.00 for $10,000.00 are no fault; two such sets are | `totalOf` sums the amount |
| `loan-doubled-choice.test.ts` | C2a, C2c | Sets that differ only in interest are not the same plan; an uneven set can stay | `isTwin` skips interest; the filter goes |
| `installment-shift.test.ts` (new) | C2b | Table 3.3, its three other starts, yen, and the property test | `extra` is the full extra amount (late fee row) |
| `loan-edit-rules.test.ts` | C2b | Table of the edited payment; caps by Loan part | `extra` is the change of the amount ($860.00 row) |
| `installment-excess.test.ts` | C2b | 12 rows of $880.00 are no excess; a trim lowers amount and Loan part alike | The excess sums amounts |
| `loan-undo.test.ts` | C2b | Undo puts back $46.67 and its Category, also on a trimmed row (87) | Only the amount is mapped |
| `pay-plan.test.ts` | C2b | Interest-only payment allowed (52); $880.00 with $560.00 interest settles $320.00; each refusal and its order; the Loan's own Category wins over the chosen one | The amount is compared with what is left |
| `loan.test.ts`, `loan-edit-check.test.ts` | C2c | $833.36 refused, $833.37 saved (41); a new name on an uneven plan saves (42); Category cleared with and without a posted interest | The check runs on every save |
| `loan-row-validation.test.ts` | C2c | Category with no interest, interest with no Category, interest above the amount, archived Category of the Loan | The rule allows any Category |

**Main chunk.** `npm run build:strict` on 2026-12-27: 646.77 kB, limit 650.75 kB (640.75 + 10), so 3.98 kB is free for the whole of #744. Estimates: C1a 0.3, C1b 0.2, C2a 0.4, C2b 0.6, C2c 0.6 kB, 2.1 kB together. No ticket here adds a module under `src/features/` or `src/db/repositories/` to the main chunk.

## 7. C3a to C3c: Loan writes

### 7.1 Every way that writes or brings back a Loan row

"Interest pair" is `loan_interest_amount` with the Category of `paymentCategoryFor(loan, interest)`.

| Way | Function | With interest | Ticket |
| --- | --- | --- | --- |
| Record payment | `usePayLoan`, `payLoan` | `PayLoanInput` gains `interest?: number` and `interestCategoryId?: CategoryId \| null`, passed to `planPayment`. `draftEntry` writes the pair. It pays the named Installment, else the soonest waiting one, else none: as today. | C3b |
| Pay now, Pay all, Mark paid | `loanStepOf`, `payInstallment`, `use-row-resolution.ts` | `LoanStep` gains `interest: number`: the row's own, zero for none, and zero when it is above the amount. `use-resolution-writes.ts` spreads the step, so it needs no change; `use-row-resolution.ts` names each field and gains it. | C3b |
| Auto-pay | the same, with `onlyAsRead` | `stillDue` also compares the interest: another payment can change it while the amount stays $880.00. Changed since it was read, nothing is written and the Installment waits. | C3b |
| The other Installments after a payment | `installmentChangeStatements`, `changesWhileAsRead` | Both take the `Loan`, not its id. The `UPDATE` sets amount and the pair. The Subcategory stays when the Category is the same, else null. | C3b |
| First interest on a Loan with no interest Category | `payLoan`, `saveLinked`, `saveLinkedEdit` | 7.2 | C3b, C3c |
| Undo of a payment, Respread, Forgive | `undoLoanAction`, `installmentsBackStatements` | Puts back amount, interest, Category and Subcategory of each changed row. Removed rows come back whole, as today. The Loan keeps its interest Category (story 88). | C3b |
| Lend or borrow more | `lendMore` | Never has interest. No change. |  |
| Forgive | `forgiveLoan` | Its row never has interest; every waiting row goes. No change. |  |
| Respread | `respreadLoan`, `installmentEntry` | `installmentEntry` writes the pair of each new row. | C3b |
| New Loan | `createLoanStatements` | The same `installmentEntry`. | C3b |
| Loan editor, new set | `loanEditRows`, `loanEditStatements` | The same. `readLoanRows` reads `interest` of each waiting row, so that `samePlan` can compare it. | C3c |
| Loan editor, same set | `updateInstallmentsStatement` | Sets the interest Category on waiting rows with interest, and `countedCategoryFor(loan)` on the others. | C3c |
| Loan editor, other interest Category | `interestCategoryStatement` | Section 8. | C4 |
| Archive | `archiveLoanStatements` | Removes the waiting rows; both Loan fields stay. No change. |  |
| Restore of an archived Loan | `restoredLoan` | New rows by `installmentEntry`. Its `UPDATE` also writes `installment_payment_amount` from the patch, so that a Loan that becomes Flexible loses it. | C3c |
| Link an Entry, new or stored | `saveLinked`, `saveLinkedEdit` | It pays the **soonest waiting Installment**, and none when none waits: as today. The interest is the one typed; the planned one is not put in. The Category is `paymentCategoryFor`, so the old one gives way (story 84). | C3c |
| Edit a payment | `saveLinkedEdit`, `planChange` | `planRowEditFollow` gets the interest of both rows and `payEach`. The Category follows the new interest, not the stored row. `fields` always holds `loanInterestAmount`, `categoryId` and `subcategoryId`, whatever the editor names. | C3c |
| Delete a payment | the delete bundle | The whole row goes to Recently Deleted with its interest (C1a). What is left rises by the Loan part. No change. |  |
| The plan trim beside a delete, and its Undo | `planTrimStatements`, `trimsBack` | By `changesWhileAsRead` and `installmentsBackStatements`. | C3b |
| Restore a payment or an Installment | `withinPlans`, `withAmount` | A payment comes back whole. A trimmed Installment comes back with the new amount and the pair, not the new amount alone. | C3b |
| Restore a payment without its Loan | `loanRowWithoutLoan` | Clears the interest. The Category stays, because an ordinary Entry needs one. | C3c |
| Delete, Restore and Undo of a whole Loan | `reinsertLoanRowsStatements` | Whole rows (C1a, C1b). No change. |  |
| Repair of a doubled Loan, and its Undo | `planLoanRepair` | Whole rows go to Recently Deleted and come back; no row that stays is written. No change. |  |
| Duplicate, copy, copy in bulk | `duplicateEntry`, `copyToAccount`, `planBulk` | Refused for every Loan row today. No change. |  |
| Bulk edit | `planBulk` | Skips Loan rows ("loan") in every action but delete. No change. |  |
| Merge and level move of a Category | `category-rewrite-statements.ts` | Section 8. | C4 |
| Close or merge of an Account | `account-close-statements.ts`, `account-merge-statements.ts` | Change the Account only. No change. |  |
| Backup | row specs | C1a. | C1a |

A restored payment keeps the Category it was deleted with, also when the Loan has another one by now. That is how the counted Category works today; the next change of the Loan's interest Category moves it.

### 7.2 The Loan's Category in the same write

- `interestCategoryOnce(loanId, categoryId, now)` in `loan-statements.ts`: `UPDATE loans SET interest_category_id = ?, <stamp> WHERE id = ? AND interest_category_id IS NULL`.
- It is made only when the payment has interest and the Loan has no interest Category. `Planned` gains `after?: readonly Statement[]`: statements written **last**, under the guard that the first row stands. It must not go into `beside`: that runs before the first row, and the first row is written only while the Loan has the stamp it was read with. The payment would then never be written.
- Sent again, it changes nothing, because the column is no longer null.
- `needs` gains `categoryExists(categoryId)` for a Category chosen now. When it is already gone at the read, `payLoan` plans with null, so the person reads "Choose a category" (`interest-category-required`).

### 7.3 Paid in SQL

- `LOAN_PART_SQL` in `src/db/repositories/loan-part-sql.ts` (new): the text `(e.amount - COALESCE(e.loan_interest_amount, 0))` over `entries e`. The only SQL form of `loanPartOf`.
- `readSums` sums `LOAN_PART_SQL` in place of `e.amount`, for all three kinds: only a payment has interest. It also sums `COALESCE(e.loan_interest_amount, 0)`.
- `LoanWithAmounts` gains `interest: TotalAmount` (posted interest, for the figure "Interest and fees") and `hasInterest: boolean` (`interest !== 0`), which `LoanSums` reads.

| Place that sums Paid | Follows by |
| --- | --- |
| `readSums`: Loan page, Loans list, "You owe", "You're owed", Overview, every payment rule | `LOAN_PART_SQL` (C3a) |
| `loanPaid`: plan trim, `loanFault`, facts of a Loan in Recently Deleted (`binnedLoanFacts`) | `loanPartOf` (C2a) |
| `MAYBE_FAULTY_SQL` in `loan-faults-repository.ts` | No amount in it. No change. |

### 7.4 Cases of a money write

The example: a Loan of $10,000.00 at $880.00, no payment yet, no interest Category; $880.00 with $46.67 is paid under "Bank costs". "All" is: the payment with interest and Category, the Loan's Category, and the paid Installment gone. No text is new here.

| Case | Stored | The person reads | Test, or why not |
| --- | --- | --- | --- |
| Storage refuses, then recovers | Nothing, then all, once | As today for a payment that waits to save | `loan-interest-kept.test.tsx` |
| The answer is lost | All, once; sent again changes nothing | The payment as saved | the same file, for a payment and for a link |
| The check after the save fails | All, once | As today for a save that could not be checked | `installment-check-fails.test.tsx`: its row gets interest |
| The Installment is paid elsewhere before the retry | Record payment takes the next one with the typed interest; Pay now and Auto-pay write nothing | As today | `loan-interest-kept.test.tsx` |
| The Loan is deleted before the retry | Nothing, also no Category | As today when the Loan is gone | the same file |
| The chosen Category is deleted before the write | Nothing | "Choose a category" | `loan-pay-interest.test.ts` |
| Another payment gave the Loan a Category meanwhile | The payment with the Loan's Category; the chosen one is dropped | The payment as saved | the same file |
| Pressed again in the open dialog | One payment | As today: the dialog waits for the first press | No new path: the dialog's own guard. F1 tests it with interest. |
| Pressed after closing and opening the dialog | A second payment, as the person asked | As today | No new path: each press has its own key. F1 tests it. |
| "Use here" in another tab | All or nothing | As today | Cannot split: all statements are one batch, and a tab that lost the database writes none. |
| An edit is refused, or its answer is lost | The old row and plan, or the new row and plan | As today for an edit | `loan-interest-linked.test.tsx` |

### 7.5 "Change a filed return?"

| Write | What the question gets | Interest in it |
| --- | --- | --- |
| Record payment | `created` of `payLoan` | Yes, from C3b |
| Pay now, Pay all, Mark paid | `installmentsDueFiled`, which copies the waiting row | Yes, no change |
| Loan editor | Paid rows, only when the counted Category changes | None needed: an interest Category gives way only to one of the same Kind |
| Link and edit in the Entry editor | `filedRowsOfSave` with the Entry the editor built | Only when **F4** puts the interest and `paymentCategoryFor` into that Entry, before the question |
| Delete and Restore | Whole rows | Yes, no change |
| Auto-pay, Undo | Never asked |  |

### 7.6 Paths and tests

**C3a, Paid in SQL (6 files).** In `src/db/repositories/`: `loan-part-sql.ts` (new), `loan-totals-sql.ts`. Tests and literals: `src/db/__tests__/loan-totals-parity.test.ts`, `src/db/__tests__/loan-totals-as-of.test.ts`, `loan-editor-fixtures.ts` and `loan-editor-edit.test.ts` in `src/features/goals-loans/__tests__/`.

**C3b, payments, Auto-pay and Undo (17 files).** In `src/db/repositories/`: `loan-statements.ts`, `loan-action-core.ts`, `loan-actions-repository.ts`, `loan-undo-repository.ts`, `loan-plan-trim.ts`, `restore-plan-trim.ts`. Also `src/domain/schedule/resolution.ts`, `src/features/scheduled/hooks/use-row-resolution.ts`, and the nine tests below.

**C3c, Loan editor, restore, link and edit (8 files).** In `src/db/repositories/`: `loan-rows-read.ts`, `loan-statements.ts`, `loan-writes-repository.ts`, `loan-write-request.ts`. Also `src/domain/recently-deleted/restore-loan.ts`, and the three tests below. The request already has its fields from C2b.

| Test in `src/db/__tests__/` | Ticket | Checks | Turns red when |
| --- | --- | --- | --- |
| `loan-totals-parity.test.ts` | C3a | SQL and domain agree on Paid and Left with rows with and without interest; `interest` is $560.00 after 12 payments | `e.amount` in `readSums` |
| `loan-totals-as-of.test.ts` | C3a | Left on a past day counts only the Loan part paid by then | the same |
| `loan-pay-interest.test.ts` (new) | C3b | Required case 1, Borrowed and Lent; the pair on the payment and on the last Installment; an Installment above $880.00 has no interest and no Category; the first payment gives the Loan its Category; the two Category cases of 7.4 | `after` goes into `beside`; the `UPDATE` sets the amount only |
| `loan-interest-kept.test.tsx` (new) | C3b | The rows of 7.4 that name it | the Category statement leaves the batch |
| `installment-check-fails.test.tsx` | C3b | As today, with interest | the interest is not in the step |
| `auto-pay-run.test.ts` | C3b | $880.00 with $46.67 is posted; an Installment whose interest changed since it was read waits | `stillDue` skips the interest |
| `installment-pay.test.tsx` | C3b | Pay all posts each row with its own interest | `loanStepOf` leaves it out |
| `loan-undo.test.ts` | C3b | Undo after "less interest" ($93.30) puts $46.63 and the Category back; the Loan keeps its Category | `installmentsBackStatements` sets the amount only |
| `loan-undo-trim.test.ts` | C3b | A trimmed row that comes back has amount less interest equal to its Loan part | the same |
| `restore-within-plan.test.tsx` | C3b | A trimmed Installment from Recently Deleted has the new interest | `withAmount` sets the amount only |
| `src/domain/schedule/__tests__/loan-steps.test.ts` | C3b | The step has the row's interest; zero when it is above a typed amount | the rule is left out |
| `loan-interest-save.test.ts` (new) | C3c | Create, a new set, a new name that leaves the set, Respread, archive and restore, restore as Flexible | the restore leaves out the column; `updateInstallmentsStatement` sets one Category |
| `loan-interest-linked.test.tsx` (new) | C3c | An imported $880.00 line under "Shopping" becomes a payment of the soonest Installment with the interest Category; without interest it has none; the edits of 3.4; interest cleared takes the Category off; refused or lost answer | the Category comes from the stored row |
| `loan-restore-without.test.tsx` | C3c | Without its Loan the Entry has no interest and keeps its Category | the clearing line goes |

No new texts. **For the screens:** F1 gives `usePayLoan` the fields `interest` and `interestCategoryId`; F4 gives them in the `loan-pay` request, and `loanInterestAmount` in `stored` and `next` of `loan-follow`; F3 reads `LoanWithAmounts.interest`.

## 8. C4: Interest Category

The interest Category is a main Category and follows the counted one in every place. A Loan has at most one of the two.

| Path | File | Change |
| --- | --- | --- |
| The Loan's interest Category changes | `src/db/repositories/loan-statements.ts`, `loan-writes-repository.ts` | New `interestCategoryStatement(loan, now)`: sets `category_id = loan.interestCategoryId, subcategory_id = NULL` on the Loan's `loan-payment` rows, posted and waiting, `WHERE loan_interest_amount IS NOT NULL`. The Loan save runs it when the id differs from the stored one, in the same batch, beside `countedCategoryStatement`: `LoanEditRows.category` becomes `categories: readonly Statement[]`. |
| The Loan's name, Account or Book changes in the same save | `loan-save-repository.ts` `loanEditStatements` | Below this table. |
| The counted Category changes | `loan-statements.ts` `countedCategoryStatement` | Gains `AND loan_interest_amount IS NULL`, so it never clears the Category of a payment with interest. |
| Category Merge and level move, live rows | `category-rewrite-statements.ts` | `loanCategoryStatement` becomes `loanCategoryStatements`: one `UPDATE loans` for `counted_category_id` and one for `interest_category_id`. Both callers spread it. The payment rows already follow: `entries` is rewritten by Category, whatever the kind. |
| Category Merge and level move, Recently Deleted | `src/domain/categories/category-id-rewrite.ts`, case `loan` | Rewrites `interestCategoryId` with `rewrittenMain`, counts it as a change, and puts it in `categoryIds`. |
| Delete guard and its "used by" count | `usage-repository.ts` `refUsage` | `(l.counted_category_id = ? OR l.interest_category_id = ?)`. A Loan counts once, also before any payment has interest. `checkCategoryDelete`, `unusedSql` and the text do not change. |
| A deleted Loan names its Category | `src/domain/recently-deleted/bundle-loan.ts`, `bundle-goal.ts`, `bundle-row-entries.ts` | `OwnUse.categoryId` becomes `categoryIds: readonly (string \| null)[]`; the Loan gives both ids, the Goal none. So a Category that only a deleted Loan holds is refused too, under `deletedItems`. |
| Archive | none | The Loan and its rows keep the id and still count. New Loans do not offer it: `mainCategoryChoices` hides an archived Category unless it is the chosen one. The editor field is F2. |
| Kind switch | none | As the counted Category today: no guard. The Loan and its rows still name the same Category. Its Kind then no longer fits the Loan: the $46.67 of a Borrowed Loan shows as a Refund, −$46.67, in Income. |

Today the statement `follow` expects that the Category statement stamped every waiting row just before. With two Category statements that is no longer so: a waiting row without interest is not stamped when only the interest Category changes, and it would keep the old name in silence. So the stamp it expects goes by row: `MAX(?, k.value + 1)` when the statement for that row ran (the counted one for a row without interest, the interest one for a row with it), else `k.value`. The two statements never touch the same row, so both keep the guard `untouched`.

After a level move under another main Category, the payments hold the new main Category with the moved one as Subcategory, and the Loan holds the new main Category. The next change of the Loan's interest Category clears the Subcategory. Both are as the counted Category today.

**Money writes.** No amount changes here. Each path is one batch that was one batch before, behind the same guards (`mergeOnce`, `levelMoveOnce`, the Loan save key), so a lost answer or a second press changes nothing more.

**Paths, 16 files.** The nine files of the table (`loan-save-repository.ts`, `loan-statements.ts`, `loan-writes-repository.ts`, `category-rewrite-statements.ts`, `category-id-rewrite.ts`, `usage-repository.ts` and the three bundle files) and the seven test files below. C3b and C3c also change `loan-statements.ts` and C3c `loan-writes-repository.ts`, so C4 comes after them.

| Test | Shows | The break that turns it red |
| --- | --- | --- |
| `src/db/__tests__/loan-category-rewrite.test.ts` | A new interest Category moves a posted and a waiting payment with interest; one without interest stays with no Category | Leave out `loan_interest_amount IS NOT NULL` |
| `src/db/__tests__/loan-save-guarded.test.ts` | One save changes the interest Category and the name, with a waiting row that has no interest: every waiting row has the new name, and the batch sent again changes nothing | Expect one stamp for all rows |
| `src/db/__tests__/category-merge-writes.test.ts` | After a merge the Loan and its payments name the target | Drop the second `UPDATE loans` |
| `src/db/__tests__/category-level-move-loan.test.ts` | After a level move the Loan names the new main Category | The same |
| `src/db/__tests__/category-delete-writes.test.ts` | Delete is refused for a Category that only a Loan holds as interest Category, `loans` is 1; and for one that only a deleted Loan holds, `deletedItems` is 1 | Count `counted_category_id` only; or leave the id out of `describeLoan` |
| `src/domain/categories/__tests__/category-id-rewrite.test.ts` | A deleted Loan with that id and no Entry is rewritten, `categoryIds` included | Compare only `countedCategoryId` for a change |
| `src/domain/recently-deleted/__tests__/loan-item.test.ts` | The item of a Loan names its interest Category | Give the counted id only |

Main chunk: no new module.

## 9. C5a, C5b: Counted amount in totals, reports and Budgets

### The rule

| Symbol | Home | Rule |
| --- | --- | --- |
| `countedAmount(row: Pick<Entry, 'amount' \| 'loanInterestAmount'>): MinorUnits` | `src/domain/entries/counted-amount.ts` (new) | `row.loanInterestAmount ?? row.amount`. The amount an Entry adds to its Side. It does not decide the Side: `sideOf` does, as today, so a payment with no Category still counts nowhere. |
| `COUNTED_AMOUNT_SQL` | `src/db/repositories/counted-amount-sql.ts` (new) | `COALESCE(e.loan_interest_amount, e.amount)` over `entries e`. The only SQL form of `countedAmount`. |

- `CountableEntry` gains `loanInterestAmount: MinorUnits | null` (required). `amount` stays the full amount. `toCountableEntry` copies the field.
- Interest is null or above zero, so a payment that counts never counts 0, and the Refund rule (Direction against Category Kind) gives the same answer for the interest as for the full amount. `isRefund`, `isRefundOf` and `sideOfGroup` do not change.
- One SQL group per payment is enough in reports: the Loan part has no Side there, so it is in no group. No `UNION ALL`.
- `TotalsOptions` gains `amounts?: 'counted' | 'full'` (absent reads as `counted`). Only the Account Year read passes `full`: it works out a balance. A financed start stays 0 in both.

### Every place that sums or shows a figure

"Rule" is `countedAmount` or its SQL twin. "Full" is the whole amount.

| Place | File | Counts | Change | Ticket |
| --- | --- | --- | --- | --- |
| Income and Expense in the domain | `src/domain/entries/counting.ts` `incomeExpenseTotals` | Rule | Sum `countedAmount(entry)` | C5a |
| Category breakdown of an Account | `src/domain/entries/category-breakdown.ts` | Rule | Sum `countedAmount(e)`, not `e.amount` | C5a |
| The one totals SELECT | `src/db/repositories/filtered-totals.ts` `AMOUNT_OF_ROW` | Rule | `ELSE` branch becomes `COUNTED_AMOUNT_SQL`; `e.amount` with `amounts: 'full'` | C5a |
| Totals above the Entries list | `src/db/hooks/use-filtered-entries.ts` | Rule | None: the totals SELECT |  |
| Overview: month and daily cash flow | `month-totals-query.ts`, `day-totals-query.ts` | Rule | None: the totals SELECT |  |
| Monthly Ledger totals, Summary, Saved Reports | `use-report-reads.ts`, `use-report-totals.ts` | Rule | None: the totals SELECT |  |
| Category report, Trend, Breakdown, Tax Report | `use-report-history.ts` | Rule | None: the totals SELECT |  |
| Account Year | `use-report-history.ts` `useAccountYearGroups` | Full | Pass `amounts: 'full'` | C5a |
| Account page: Income, Expense, Net | `src/domain/accounts/account-period-totals.ts` | Rule | None: `incomeExpenseTotals` |  |
| Calendar: Income and Spending of a day | `src/features/scheduled/model/calendar-month.ts` | Rule | None: `incomeExpenseTotals` |  |
| Net in a day header | `src/domain/entries/day-groups.ts` `balanceMovement` | Full | None: it is what moved |  |
| Account balances | `account-stats-repository.ts`, `counted-balance-repository.ts` | Full | None |  |
| Entry rows, Monthly Ledger rows, amount filter, search | `EntryRow.tsx`, `LedgerTable.tsx`, `LedgerCards.tsx`, `entry-filter.ts`, `entry-filter-sql.ts` | Full | None: story 69 |  |
| "Still to come" of Summary and reports | `src/domain/reports/waiting-rows.ts` `WAITING_TYPES` | Ordinary Entries only | None: a waiting Installment is not in it today either |  |
| Budget: spent and still to come | `budget-totals-repository.ts` | By part | Below | C5b |
| Budget: Category rows and their Category Limits | `budget-chart-repository.ts` `budgetCategoryTotals`, `src/domain/budgets/breakdown.ts` | By part | SQL only; Limits read its totals | C5b |
| Budget: days and history | `budget-chart-repository.ts` `budgetDayTotals` | By part | SQL only | C5b |
| Budget: list of Entries, and the "Budget" filter of Entries | `listCountedPage`, `budgetSpanCountWhere`, `entry-filter.ts` | Shown once, Full | Below | C5b |
| CSV of a report, of Summary, of the Tax Report | `report-view-csv.ts`, `summary-csv.ts`, `tax-report-csv.ts` | Rule | None: they write totals already summed |  |
| Tax return | `src/domain/tax/tax-period-totals.ts` | Rule | None: the totals SELECT; C6 adds the tests |  |

### Budgets: one row, two parts

A payment with interest is read as two Budget entries. The rules of `passesOptIns` and `passesScope` then need no new case.

| Part | Category | Amount | Counts |
| --- | --- | --- | --- |
| Counted part | the row's own | `countedAmount(row)` | As an Entry of its Category. For a payment: with "Loan entries" on or off (`isCountedLoanPayment`). |
| Loan part, only when there is interest and `loanPartOf(row) > 0` | none, and no Subcategory | `loanPartOf(row)` | As a payment without a Category today: only with the switch on, Side by Direction, and never where the Budget lists the Categories it includes. |

Every other row has the first part only, with its full amount, so nothing else changes. Both parts share the row's Account, Book, currency, date, status, Manual link and excluded Budgets.

**Domain** (`src/domain/budgets/counting.ts`):

- `BudgetEntry` gains `amount` and `loanInterestAmount`.
- `budgetParts(entry, categoryKind)` (not exported) returns the one or two parts: `{ entry, categoryKind, amount }`. The Loan part is `{ ...entry, categoryId: null, subcategoryId: null }` with a null Kind.
- `budgetCounts` keeps its signature and is true when any part counts. Its present body becomes the check of one part.
- `budgetAmount(budget, entry, categoryKind, policy): number` (new, exported) adds `budgetSignedAmount` of the parts that count; 0 with none.
- `budgetSignedAmount` keeps its rule, on the amount of a part.
- `draftFacts` in `src/features/entries/model/sections/budget.ts` passes `amount: 0` and `loanInterestAmount: null`: its draft is always an ordinary Entry, and only the yes or no is read.

**SQL** (`src/db/repositories/budget-side-sql.ts`), over `entries e`; run on SQLite with the figures of the table below:

- `BUDGET_PARTS`: `(SELECT 0 AS loan_part UNION ALL SELECT 1)`, alias `p`, with the condition `(p.loan_part = 0 OR e.loan_interest_amount < e.amount)`. A null interest makes that condition false for part 1, so other rows have one part.
- `PART_CATEGORY`: `CASE WHEN p.loan_part = 1 THEN NULL ELSE e.category_id END`; `PART_SUBCATEGORY` alike.
- `BUDGET_COUNT_JOINS`: `CROSS JOIN` the parts, then `LEFT JOIN categories c ON c.id = PART_CATEGORY`. `CROSS JOIN` keeps `entries` the outer loop, so its date index is still used.
- `BUDGET_SIGNED_AMOUNT`: today's sign rule on `CASE WHEN p.loan_part = 1 THEN <Loan part> ELSE COUNTED_AMOUNT_SQL END`. `<Loan part>` is `LOAN_PART_SQL` (C3a).
- `budget-count-sql.ts`: the include and exclude lists and the "Loan entries" condition read `PART_CATEGORY` and `PART_SUBCATEGORY` in place of `e.category_id` and `e.subcategory_id`. `budget-slice-sql.ts` alike.
- A list must show a row once: `budgetSpanCountWhere` and `listCountedPage` wrap the condition as `EXISTS (SELECT 1 FROM <parts> p LEFT JOIN categories c … WHERE …)`. `listCountedPage` puts the slice inside the `EXISTS`, and keeps the period condition outside too, for the index.
- `budgetDayTotals` counts `COUNT(DISTINCT e.id)`. `budgetCategoryTotals` groups by the part columns.
- The link-back after a restore (`recently-deleted-budget-statements.ts`) already reads the joins inside an `EXISTS`: no change.

**The figures.** A payment of $880.00 with $46.67 interest, on an Expense Budget. Posted, it is in "spent"; waiting, the same figure is in "still to come" and not in "spent".

| Budget | "Loan entries" on | "Loan entries" off |
| --- | --- | --- |
| No Category list | $880.00 ($46.67 under the interest Category, $833.33 under Uncategorised) | $46.67 |
| Includes the interest Category | $46.67 | $46.67 |
| Includes other Categories only | $0.00 | $0.00 |
| Excludes the interest Category | $833.33 | $0.00 |
| Has an Account list without the payment's Account, or the payment has no Account | $0.00 | $0.00 |
| Manual, with the payment linked to it | $880.00 | $46.67 |
| No Category list, payment is interest only ($880.00 of $880.00) | $880.00 | $880.00 |
| No Category list, payment without interest (as today) | $880.00 | $0.00 |

- Lent is the same on an Income Budget.
- **The Budget's list of Entries** shows the row once, with its full $880.00, whenever any part counts. Opened from the row of the interest Category or of Uncategorised, it shows the same row in each. The number of Entries on those two rows is 1 each.
- A Loan row takes no Budget link in the editor, so the Manual row of the table is reached only by a link the Entry had before.

### Paths and tests

**C5a, 19 files.** Domain: `entries/counted-amount.ts` (new), `entries/entry-facts.ts`, `entries/entry.ts`, `entries/counting.ts`, `entries/category-breakdown.ts`, `index.ts`, `tax/filed-return.ts` (its `CountableEntry` literal gains the field; the rest is C6). Database: `repositories/counted-amount-sql.ts` (new), `repositories/filtered-totals.ts`, `repositories/entry-filter-sql.ts` (`TotalsOptions`), `hooks/use-report-history.ts`. Tests: the rows below, with `entries/__tests__/entry.test.ts` and `tax/__tests__/tax-return.test.ts` for the new field.

| Test | Shows | The break that turns it red |
| --- | --- | --- |
| `src/domain/entries/__tests__/counted-amount.test.ts` (new) | 88000 with 4667 gives 4667; with null gives 88000; with 88000 gives 88000 | Return `row.amount` |
| `src/domain/entries/__tests__/counting.test.ts` | Expense $46.67 for the payment (Borrowed), Income $46.67 (Lent); the balance still moves by $880.00 | Sum `entry.amount`; or use the rule in `balanceMovement` |
| `src/domain/entries/__tests__/category-breakdown.test.ts` | $46.67 under the interest Category | Sum `e.amount` |
| `src/db/__tests__/loan-interest-totals.test.ts` (new) | On one set of rows (interest, no interest, a Refund, a No-account payment, a Lent payment), every split of the totals SELECT equals `incomeExpenseTotals` | `e.amount` in `AMOUNT_OF_ROW` |
| `src/db/__tests__/report-history.test.ts` | The Account Year month moves by −$880.00 for that payment | Leave out `amounts: 'full'` |
| `src/features/scheduled/__tests__/calendar-month.test.ts` | The day shows Spending $46.67; its row stays $880.00 | Sum `entry.amount` in `counting.ts` |

**C5b, 14 files.** Domain: `budgets/counting.ts`, `index.ts`. Database: `repositories/budget-side-sql.ts`, `budget-count-sql.ts`, `budget-slice-sql.ts`, `budget-totals-repository.ts`, `budget-chart-repository.ts`. Feature: `entries/model/sections/budget.ts`. Tests: the rows below, with `budgets/__tests__/links.test.ts` for the wider `BudgetEntry`.

| Test | Shows | The break that turns it red |
| --- | --- | --- |
| `src/domain/budgets/__tests__/counting.test.ts` | Every cell of the table of figures, posted and waiting | Give the Loan part the row's Category |
| `src/db/__tests__/budget-counting-parity.test.ts` | SQL and `budgetAmount` agree on every cell; the whole-span read runs without `BUDGET_COUNT_JOINS` | `e.category_id` in the "Loan entries" condition |
| `src/db/__tests__/budget-totals.test.ts` | $880.00 spent, and $880.00 still to come for the waiting one; the list has the row once | Take the `EXISTS` out of `listCountedPage` |
| `src/db/__tests__/budget-charts.test.ts` | Two Category rows, $46.67 and $833.33; the day has one Entry | `COUNT(*)` in the day read |
| `src/db/__tests__/entry-filter-budget.test.ts` (new) | The "Budget" filter lists the row once; "No budget" leaves it out when only the Loan part counts | Check part 0 only in `budgetSpanCountWhere` |

No new texts. Main chunk: `counted-amount.ts` is a few lines beside `counting.ts`, which is there already (about 0.1 kB). `counted-amount-sql.ts` is a new module under `src/db/repositories/`: if the module check finds it in main, move the constant into `sql-fragment.ts`, never into the baseline.

## 10. C6: Tax return, filed-return question, CSV

**The return.** No rule changes: `returnGroups` takes a Loan Payment with a Category, `figuresOf` counts a group without tax as untaxed, and the amount of the group is the interest since C5a. A payment of $880.00 with $46.67 interest, posted, in a Business Book:

| Loan | Untaxed income | Total income | Expenses before tax | Total expenses | Tax collected, paid |
| --- | --- | --- | --- | --- | --- |
| Borrowed | $0.00 | $0.00 | $46.67 | $46.67 | $0.00 |
| Lent | $46.67 | $46.67 | $0.00 | $0.00 | $0.00 |
| Either, no interest | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 |

**Covered Entry.** A posted payment with interest in a Business Book is one, because it has a Category (`countsInReturnTotals`, no change). One without interest, on an Account Loan, is not.

**"Change a filed return?"** `src/domain/tax/filed-return.ts`: `GuardedEntry` gains `loanInterestAmount`, and `values` holds `countedAmount(row)` in place of `row.amount`. So the question follows what the return shows (ADR 0046):

| Write on a payment in a filed period                          | Asks                           |
| ------------------------------------------------------------- | ------------------------------ |
| Interest added, changed or removed                            | Yes                            |
| New payment with interest, or one deleted or restored         | Yes                            |
| Date, currency, Book or Direction changed, with interest      | Yes                            |
| Amount changed from $880.00 to $900.00, interest still $46.67 | No: the return does not change |
| Interest Category changed to another of the same Kind         | No                             |
| Payment without interest: any edit                            | No                             |
| Title or note                                                 | No                             |
| Auto-pay, Undo                                                | Never, as today                |

The callers pass whole rows (section 7.5), so none needs a change here. `installmentsDueFiled` spreads the waiting row, so its interest comes along. A caller that builds the row after the write itself (the payment dialog, F1; the Entry editor, F4) gives it the interest and its Category.

**Filed figures.** The figures saved with a filing are a copy and do not change. The live report beside them does, as for any other changed Entry.

**CSV.** `loan_interest_amount` is appended to `CSV_V1_HEADERS` in `src/domain/csv/csv-columns.ts`, after `attachments`, as column 43. `rowToCells` in `csv-encode.ts` writes `formatCsvAmount(entry.loanInterestAmount, currency)`, as `tax_amount`, and an empty cell when null. `amount` stays the full $880.00. Every Entries file uses this encoder, those of reports included. The importer reads columns by name and does not read this one.

**Texts.** None is new. The question keeps its text. The app says nothing about whether interest can be deducted (story 79).

**Paths, 10 files.** `src/domain/tax/filed-return.ts`, `src/domain/csv/csv-columns.ts`, `src/domain/csv/csv-encode.ts`, `src/db/hooks/use-csv-export.ts` (its comment says 42), and the six test files below. After the merge, on `dev`: "The 42 columns" in the contract map becomes 43.

| Test | Shows | The break that turns it red |
| --- | --- | --- |
| `src/domain/tax/__tests__/filed-return.test.ts` | Each row of the question table | Keep `row.amount` in `values`: the $900.00 row then asks, and a change of the interest alone does not |
| `src/domain/tax/__tests__/tax-period-totals.test.ts` | The three rows of the return table | Give a Loan Payment group `hasTax: true` |
| `src/db/__tests__/tax-report-reads.test.ts` | The same figures from stored rows; a waiting payment and one in Home are not in them | `e.amount` in `AMOUNT_OF_ROW` |
| `src/domain/csv/__tests__/csv-rfc4180.test.ts` | 43 headers; 41 is `attachments`, 42 is `loan_interest_amount` (counted from 0) | Put the column anywhere but last |
| `src/domain/csv/__tests__/csv-roundtrip.test.ts` | `46.67` in the last cell and `-880.00` in `amount`; an empty last cell without interest | Write null as 0 |
| `src/db/__tests__/store-financed-csv.test.ts` | A file of 43 columns with a payment with interest imports with that row skipped, "Loan entries are not supported yet" | Let the parser take a row with interest as an ordinary Entry |

Main chunk: no new module, about 0.1 kB.

## 11. Main chunk of the contract

Today 646.77 kB, limit 650.75 kB: 3.98 kB is free, for the contract and the screens. Never raise the limit. The estimates are guesses; each ticket writes the measured size of `npm run build:strict` in its report.

| Ticket | Estimate, kB | Sum |
| ------ | ------------ | --- |
| C1a    | 0.3          | 0.3 |
| C1b    | 0.2          | 0.5 |
| C2a    | 0.4          | 0.9 |
| C2b    | 0.6          | 1.5 |
| C2c    | 0.6          | 2.1 |
| C3a    | 0            | 2.1 |
| C3b    | 0.1          | 2.2 |
| C3c    | 0.1          | 2.3 |
| C4     | 0.1          | 2.4 |
| C5a    | 0.1          | 2.5 |
| C5b    | 0.3          | 2.8 |
| C6     | 0.1          | 2.9 |

That leaves about 1.1 kB for F1 to F4. No Loan repository is in `scripts/main-modules-baseline.json`, so the SQL of C3 to C5 should add nothing, and a module check that finds one in the main chunk is a fault of the ticket.

2.9 kB is more than the 2.5 kB aimed at, so these stay out from the start:

| Module | How |
| --- | --- |
| `loan-interest-problems.ts` (C2c) | Not exported from `src/domain/index.ts`. Only `loan.ts` imports it. |
| The texts of section 6 | In the lazy features, or in `loan-pay-text.ts`, which is not in the barrel either and is imported by its path. |
| `loan-part-sql.ts`, `counted-amount-sql.ts` | Imported only by repositories that are not in the main chunk. |

**Check after C2c.** When C1a to C2c together measure above 2.1 kB, the ticket finds which of its Loan modules the main chunk holds. It takes those that only lazy pages use out of the barrel, and imports them by path, before C3a starts.
