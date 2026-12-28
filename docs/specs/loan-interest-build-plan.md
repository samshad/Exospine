# Loan interest: build plan

Spec: #744 (part of #734). Migration `0333-loan-interest`. **State: complete**; C1a to C3c are merged (#802). Sections 3 to 10 are the contract, 11 to 16 the screens, 17 the main chunk.

## 1. Tickets and order

File counts come from the listed paths. "After" names tickets; a later pull request starts only when the one before it is merged.

| Ticket | Concern | Lane | Files | After | Stories |
| --- | --- | --- | --- | --- | --- |
| C1a | Stored data: the migration, `Entry.loanInterestAmount`, Backup, old Recently Deleted Entries | Core | 22 | none | 80, 91, 92, 94 |
| C1b | `Loan.interestCategoryId` and `Loan.installmentPaymentAmount`, old Recently Deleted Loans | Core | 14 | C1a | 91, 93 |
| C2a1 | Installments carry their interest: the Loan part, reading, comparing and checking a set, in `src/domain/loans/` | Core | 21 | C1b | 37 (stored part) |
| C2a2 | New sets with "You pay each time", and Paid by Loan part, same folder | Core | 17 | C2a1 | 37, 55, 56, 58 |
| C2b | A payment, an edit and an Undo with interest, same folder | Core | 17 | C2a2 | 46 to 53 |
| C2c | Checks of the Loan and of a payment row, same folder | Core | 10 | C2b | 41, 42 |
| C3a | Paid and "Interest and fees" in SQL: the SQL twin of the Loan part | Core | 6 | C2c | 67 |
| C3b | Payments, Pay now, Pay all, Mark paid, Auto-pay, Respread and Undo in `src/db/` | Core | 20 | C3a | 43, 44, 60, 61, 87, 88, 100 |
| C3c | Loan editor save, restore of a Loan, linking and editing a payment | Core | 11 | C3b | 54, 55, 58, 59, 62, 68, 82, 89, 90 |
| C4 | Interest Category: rewrite of the rows, Merge, level move, delete guard, usage count | Core | 19 | C3c | 22, 25 to 27 |
| C4b | No Restore of interest to a No-account Loan | Core | 5 | C4 | 90 (the refusal) |
| C5a | Counted amount and its SQL twin: totals and reports | Core | 20 | C1b | 69 to 71, 74 |
| C5b | Budgets: counted part and Loan part | Core | 12 | C5a, C3a | 72, 73 |
| C6 | Tax return, filed-return question, CSV export | Core | 11 | C5a | 75 to 79, 95, 96 |
| C7 | Shared interest field, question and button, Category picker; their rule and texts | Core | 13 | C2c | 14, 98, 99 (shared part) |
| F1 | Payment dialog | Insight | 10 | C3b, C7 | 1 to 16, 19 to 21, 29 to 33, 45, 97 to 100 |
| F2a | Loan editor: interest Category | Insight | 10 | C3c, C4, C7 | 17, 18, 24, 27, 28, 57 |
| F2b | Loan editor: "You pay each time" | Insight | 18 | F2a | 28, 34 to 36, 38 to 42, 57, 97 |
| F3 | Loan page and Loans list | Insight | 9 | C3a, C7 | 63 to 67 |
| F4 | Loan section of the Entry editor | Ledger | 17 | C3c, C6, C7, F1 to F3 | 23, 27, 77, 78, 81 to 86, 97 to 99 |

**Three branches and pull requests**, in this order:

1. C1a, C1b, C2a1, C2a2, C2b, C2c, C3a, C3b, C3c, one after the other. It adds the three columns, so the owner merges it.
2. C4, C4b, C5a, C5b, C6. C4 and C5a share no file and may run side by side. C4b comes after C4, because both change `loan-item.test.ts`. C5b and C6 come after C5a, and may run side by side too.
3. C7, F1, F2a, F2b, F3, F4, all together. C7 first; then F1, F2a and F3, which share no file and may run side by side; F2b after F2a; F4 last.

No screen writes interest before the third, so until then every new column is null and the first two change no figure. A payment with interest and the page that shows it go live in one step. Each `spec/` branch is cut from `origin/master` after the one before it is merged, or stacked as `docs/DELIVERY.md` section 7 says.

**Every ticket:** run `npm run build:strict`, note the measured size in the report (section 17).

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
| `moneyOf(row: { amount: MinorUnits; interest: MinorUnits \| null }): LoanMoney` | `loan-part.ts` | An `Installment` or `WaitingInstallment` as `loanPartOf` and `extraPaid` take it. `isEvenSplit`, `shiftLastInstallment` and `planPayment` (`delta`, and the planned side of `extraPaid`) call `loanPartOf(moneyOf(row))` or hand on `moneyOf(row)`. |
| `interestToFit(amount: number, remaining: number): number \| null` | `loan-part.ts` | `amount - remaining` when above zero, else null. The amount in the question and on the button, whatever interest is typed. |
| `largestShare(remaining: bigint, count: number): bigint \| null` | `installment-split.ts` | The larger of `share` and `last` of `installmentShares`; null when that is null. |
| `Installment`, `WaitingInstallment` | as today | Both gain `interest: MinorUnits \| null`, required, so the compiler finds every place that forgets it. `amount` stays the full amount. |
| `InstallmentChange` | `installment-changes.ts` | `{ id, amount: null }` removes; `{ id, amount, interest }` sets both. The write sets the Category from the interest: the Loan's interest Category, or none. |
| `SplitInput` | `installment-split.ts` | Gains `payEach: MinorUnits \| null`, required. `loanSplitInput` and `planRestore` pass `loan.installmentPaymentAmount`. |
| `shiftLastInstallment(waiting, shift: { delta: number; extra: number; payEach: MinorUnits \| null })` | `installment-changes.ts` | Section 3.3. `delta` counts Loan parts; `extra` always lies between zero and `-delta`. |
| `LoanMoney` | `loan-part.ts` | `Pick<Entry, 'amount' \| 'loanInterestAmount'>`: what `loanPartOf` takes too. |
| `extraPaid(paid: LoanMoney, planned: LoanMoney \| null): number` | `loan-part.ts` | Section 3.3; `planned` is null when no Installment is paid. |
| `extraEdited(stored: LoanMoney \| null, next: LoanMoney & Pick<Entry, 'kind'>, payEach: MinorUnits \| null): number` | `loan-part.ts` | Section 3.4, the edited payment. Zero with no `payEach`. |
| `paymentCategoryFor(loan, interest: number \| null, chosen?: CategoryId \| null): CategoryId \| null` | `loan-account.ts` | With interest: the Loan's interest Category, else `chosen`. Without: `countedCategoryFor(loan)`. The one rule for the Category of a payment row, posted or waiting. |
| `PaymentInput` | `pay-plan.ts` | Gains `interest?: number` (left out or zero: none) and `interestCategoryId?: CategoryId \| null` (the one chosen now; the Loan's own wins). |
| `PaymentRefusal` | `pay-plan.ts` | Gains `interest` (not whole, below zero, above the amount, or on a No-account Loan) and `interest-category-required`. `LOAN_WRITE_REFUSALS` gains both. |
| `LoanWriteRequest` | `loan-write-request.ts` | `loan-pay` gains the two `PaymentInput` fields. `loan-follow` gains `interestCategoryId` (null when none was chosen now), and its `stored` and `next` gain `loanInterestAmount`. All are optional and left out read as none, so the Entry editor compiles unchanged until F4. |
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

- **`planPayment`.** `above-remaining`, `settles` and `remainingAfter` use the Loan part. An interest-only payment is allowed on an open Loan. The row carries the interest, and its Category is `paymentCategoryFor`.
- **An edited payment** (`planRowEditFollow`): the table and rule below this list.
- **The trim after Undo or Restore** (`trimmedInstallments`). The excess compares Loan parts. `extra` equals the trimmed Loan part, so amount and Loan part fall alike and interest is not raised.
- **`undoWithinPlan`** carries amount, interest and Category of a row together; a row trimmed on its way back takes amount and interest from the change, and its Category from `paymentCategoryFor(loan, interest)`. Its Subcategory stays only when the Category is the same, else null.
- **Caps** (`checkLoanRowEdit`, `paymentCap`, `remainingAfterRowEdit`) compare Loan parts for payments, amounts for Principal and Forgiveness rows. `paymentCap` stays as it is: `amountRefusal` gives it `clampedMinorUnits(loanPartOf(stored))` as `own`, because `loanPartOf` returns a plain number.
- **Paid** (`loanPaid`) sums Loan parts. `loanFloor`, `editedRemaining` and `loanRemaining` follow from it and do not change.
- **`isEvenSplit`** compares Loan parts. **`samePlan`** compares amount and interest. `respreadChangesNothing` compares whole rows and needs no change.
- **`PLAN_FIELDS`** gains `installmentPaymentAmount`: setting, changing or clearing it makes a new set. A new name, or another interest Category, makes none.
- **`loanFault`** and `doubledChoice`: what waits is summed by Loan part, and `isTwin` also compares the interest.
- **Forgive** takes Remaining, which is Loan part only, and removes every waiting row. No change.
- **`planArchive`** keeps `installmentPaymentAmount`; `planRestore` uses it, and clears it when the Loan becomes Flexible: `RestorePatch` gains `installmentPaymentAmount`, the stored value when the plan is turned on, else null. The interest Category stays.

**An edited payment.** `delta` is the stored Loan part minus the new one. With `payEach`: `above(row) = max(0, row amount - payEach)`, `change = above(new) - above(stored)`, `loanChange = new Loan part - stored Loan part`. `extra` is zero when one of the two is zero or their signs differ; else it is the one nearer to zero, with its sign. A row that comes back (`stored` null) is a payment that pays no Installment (3.3). For a Forgiveness row `change` is the new amount minus the stored one: its Kind tells that it paid no Installment. A stored payment does not tell, so an extra payment of $300.00 corrected to $400.00 keeps the last amount and raises its planned interest by $100.00. That is accepted: only a planned figure.

| Edit, in the $880.00 example | `delta` | `extra` | Last row before | Last row after |
| --- | --- | --- | --- | --- |
| $860.00 to $880.00, interest $46.67 | −$20.00 | 0 | $880.00, interest $26.63 | $880.00, interest $46.63 |
| $800.00 to $880.00, interest $46.67 | −$80.00 | 0 | $913.37, none | $880.00, interest $46.63 |
| $1,500.00 to $880.00, interest $46.67 | +$620.00 | −$620.00 | $260.00, interest $46.63 | $880.00, interest $46.63 |
| $880.00 to $1,500.00, interest $46.67 | −$620.00 | $620.00 | $880.00, interest $46.63 | $260.00, interest $46.63 |
| $880.00 to $920.00, interest $46.67 to $86.67 | 0 | 0 | $880.00, interest $46.63 | the same |
| $880.00, interest none to $46.67 | +$46.67 | 0 | $880.00, interest $93.30 | $880.00, interest $46.63 |

`validateLoan` gains, in this order: `interest-not-allowed` (either field on a No-account Loan, or `installmentPaymentAmount` on a Flexible one); `interest-category-required` (`installmentPaymentAmount` with no interest Category); `interest-category-in-use` (cleared while a payment that the save leaves in place has interest: a posted one, or a waiting one when the save makes no new set). The interest Category and "You pay each time" may be cleared in one save when no posted payment has interest, because that save replaces the waiting rows. The fourth is `payment-below-share`.

## 4. C1a: Entry field, migration, Backup (22 files)

| Path | Change |
| --- | --- |
| `src/db/schema/0333-loan-interest.ts` (new), `src/db/schema/migrations.ts` | `migration0333LoanInterest`, id `0333-loan-interest`, listed after 0332. Three `ALTER TABLE … ADD COLUMN`: `entries.loan_interest_amount INTEGER`, `loans.interest_category_id TEXT`, `loans.installment_payment_amount INTEGER`. No default, no `UPDATE`, no index. It also runs on a database that already has 0410 to 0442, as 0332 does. |
| `src/domain/entries/entry.ts` | `loanInterestAmount: MinorUnits \| null` on `Entry`; null in `entryDefaults`. |
| `src/domain/csv/csv-import-materialize.ts` | Null in its Entry: import does not read the column. The literal starts from `entryDefaults(base.now)`, which keeps the file under the line cap. |
| `src/db/repositories/entry-columns.ts` | `loan_interest_amount` between `goal_takes_out` and `tax_filing_id` in `ENTRY_COLUMNS`: migrations run in the order of their ids, so a new database gets the column there, and `table-columns.test.ts` wants the order of the table; `loanInterestAmount` in `ENTRY_EDIT_COLUMNS`. |
| `src/db/repositories/entry-row.ts` | `EntryRow`, `entryParams` (the same place), `rowToEntry`: `optionalMinor` alone keeps a zero, so a zero and a missing key are both turned into null before it. Built as `=== 0 ? null : optionalMinor(… ?? null)`, because lint refuses `\|\|`. |
| `src/db/repositories/table-columns.ts` | Both new columns last in `LOAN_COLUMNS`. |
| `src/db/repositories/recently-deleted-entry-rows.ts` | The column joins `NULLABLE_NUMBER_COLUMNS` and `ADDED_COLUMNS`. In only one of them, either new or old items become unreadable. |
| `src/domain/snapshot/backup-row-specs.ts`, `src/domain/snapshot/backup-row-schemas.ts` | `loan_interest_amount: 'nullableInt'`, `interest_category_id: 'nullableText'`, `installment_payment_amount: 'nullableInt'`. These kinds read a missing key as null. The first goes between `goal_takes_out` and `tax_filing_id` of the `entries` spec, the other two last in the `loans` spec, after `target_date`. |
| `src/domain/csv/__tests__/csv-roundtrip-fixtures.ts` and the tests below | The new field. |

| Test | Checks | Turns red when |
| --- | --- | --- |
| `src/db/__tests__/loan-interest-migration.test.ts` (new; layout of `goal-takes-out-migration.test.ts`) | A database with 0442 and without 0333 migrates; every saved row is as before, the new cells null (story 80). | The column gets a default other than null. |
| the same file | An Entry item of Recently Deleted without the key restores with null; one with $46.67 restores with $46.67 (story 91). A stored 0, as a Backup can bring, reads as null. | The column leaves `ADDED_COLUMNS`; or leaves `NULLABLE_NUMBER_COLUMNS`; or the zero is handed to `optionalMinor`. |
| `src/domain/snapshot/__tests__/backup-schema.test.ts` | Rows without the three keys read as null; with them, their values (story 92). A file that lists an unknown migration id is refused before a row is read (story 94: what an older app does with ours). | A kind becomes `int`; the id check goes. |
| `src/db/__tests__/migrate.test.ts` | The id is in both lists. | The line in `migrations.ts` goes. |
| `entries-migration`, `recently-deleted-payload-roundtrip`, `guarded-delete-group`, `tax-back-files`, `goal-takes-out-migration` in `src/db/__tests__/` | Column lists and stored texts gain the column. `goal-takes-out-migration` also leaves it out of its old insert. | as today |
| `src/db/__tests__/undo-group-inputs.test.ts` | New digests; its comment names #744. Statement counts stay. | as today |
| `entry-defaults.test.ts`, `csv-import-accounts-roundtrip.test.ts` in `src/domain/` | The field is null. | as today |

The format samples 0.1.0 to 0.2.0-dev in `src/db/__tests__/fixtures/format-1/` stay as they are: they are the old files story 92 is about.

## 5. C1b: Loan fields (14 files)

| Path | Change |
| --- | --- |
| `src/domain/loans/loan.ts` | `interestCategoryId: CategoryId \| null`, `installmentPaymentAmount: MinorUnits \| null` on `Loan`. |
| `src/db/repositories/loan-row.ts` | `LoanRow`, `rowToLoan` (an unreadable value makes the Loan unreadable, as `monthly_payment` does), `LOAN_EDIT_COLUMNS`, `LOAN_COLUMN_KINDS` (`text?`, `number?`). The create, the save with its "already stored" check, and `loanSnapshot` follow from these lists. |
| `src/db/repositories/recently-deleted-loan-payload.ts` | `rowOfKinds` refuses a missing key, also for a kind with `?`. So the reader puts null for the two keys under the stored cell, when that is an object, before it calls `rowWithEntriesFromJson`. `json-guards.ts` stays: `loan-faults-repository.ts` and the Goal and Budget items use it too. |
| `src/features/goals-loans/model/loan-editor-texts.ts` (new) | `amountFloorText` moves here from `loan-editor.ts`, unchanged: that file has 250 counted lines, the cap, and the draft gains two. |
| `src/features/goals-loans/model/loan-editor.ts` | The draft keeps `stored?.interestCategoryId ?? null` and `stored?.installmentPaymentAmount ?? null`. Without this a save of a name would clear them. |
| `src/db/testing/loan-fixture.ts`, `src/domain/loans/__tests__/loan-fixtures.ts`, `src/features/goals-loans/__tests__/loan-editor-fixtures.ts`, `src/domain/recently-deleted/__tests__/loan-item.test.ts` | Null in the literals. |

| Test | Checks | Turns red when |
| --- | --- | --- |
| `src/db/__tests__/loan-interest-storage.test.ts` (new) | Create, save and read back both fields; Backup out and in keeps all three columns (story 93). | A column leaves `LOAN_EDIT_COLUMNS`. |
| the same file | A Loan item of Recently Deleted without the two keys restores with null (story 91); one with values keeps them. | The null lines in the payload reader go. |
| `src/db/__tests__/recently-deleted-payload-roundtrip.test.ts`, `src/db/__tests__/row-decoders.test.ts`, `src/db/__tests__/loans-repository.test.ts` | Stored text, kinds and params gain the two. | as today |
| `src/features/goals-loans/__tests__/loan-editor-edit.test.ts` | A new name on a Loan with both fields keeps both. | The draft writes null. |

Built with one swap in the 14 files: `row-decoders.test.ts` needed no change, because it builds its columns from `LOAN_COLUMN_KINDS`; `src/db/__tests__/loan-interest-migration.test.ts` did, because its old Loan row must leave out the two new columns.

## 6. C2a1 to C2c: Loan rules

The rules are section 3. The order is C2a1, C2a2, C2b, C2c. The new fields of `Installment`, `WaitingInstallment`, `SplitInput`, `LoanEntry` and `LoanRowDraft` are required; what a caller of a payment or a check may leave out (`PaymentInput`, `LoanWriteRequest`, `LoanSums`, `StoredPlan`, `LoanRowContext`) is optional and reads as none.

**C2a1, Installments carry their interest (21 files).** In `src/domain/loans/`: `loan-part.ts` (new: `LoanMoney`, `loanPartOf`, `moneyOf`), `index.ts`, `installment-split.ts`, `installment-changes.ts`, `loan-edit-plan.ts`, `loan-faults.ts`, `loan-doubled-choice.ts`. Also `src/db/repositories/loan-rows-read.ts`. Tests in `src/domain/loans/__tests__/`: `loan-part.test.ts` (new), `installment-split.test.ts`, `loan-edit-plan.test.ts`, `loan-fault.test.ts`, `loan-doubled-choice.test.ts`, and for the new field `loan-fixtures.ts`, `loan-edit-check.test.ts`, `respread-nothing-waits.test.ts`. In `src/db/__tests__/`: `loan-interest-storage.test.ts`, and for the new field `respread-nothing-waits.test.tsx`, `respread-payments-made.test.tsx`. In `src/features/goals-loans/__tests__/`, for the new field: `loan-editor-edit.test.ts`, `loan-editor-waiting.test.ts`.

- `waitingOf` copies the interest of the row. `splitInstallments` writes null until C2a2.
- `isEvenSplit` compares Loan parts. In `loan-edit-plan.ts`, `editedInstallments` hands on the interest of the waiting rows and `samePlan` compares it.
- `loanFault` and `doubledChoice` as section 3.4 says.
- `readLoanRows` reads the saved column, never a fixed null. In its `SELECT`, `loan_interest_amount` comes after `occurred_on`: `LoanPaymentReads.test.tsx` and `LoanFaultNotice.test.tsx` find this read by its text up to there, and so stay as they are. A stored zero or an interest that cannot be read is none, as `rowToEntry` has it: the row never leaves the plan for it.

**C2a2, new sets and Paid (17 files).** In `src/domain/loans/`: `loan-part.ts` (`interestToFit`), `installment-split.ts` (`payEach`, `largestShare`), `installment-count.ts`, `loan-actions.ts` (`planRespread`, `LoanRowDraft.loanInterestAmount`), `loan-archive.ts`, `loan-edit-plan.ts`, `loan-amounts.ts`. Also `src/features/goals-loans/model/installment-form.ts`. Tests in `src/domain/loans/__tests__/`: `loan-part.test.ts`, `installment-split.test.ts`, `installment-split-properties.test.ts`, `loan-amounts.test.ts`, `loan-edit-plan.test.ts`, `loan-archive.test.ts`, and for the new fields `loan-actions.test.ts`, `loan-fixtures.ts`. In `src/db/__tests__/`, for the new field: `loan-totals-parity.test.ts`.

- `installment-form.ts` passes `payEach: null` to `splitInstallments` until F2b gives it the real value.
- The helper `loanRowDraft` gives `loanInterestAmount: null`; `planPayment` sets it from C2b on.
- `PLAN_FIELDS` and its comparison `planFieldsChanged(before, next)` move to `installment-count.ts`, so that `loan-edit-plan.ts` and the check of C2c share them without a circle.
- `loanPaid` sums `loanPartOf`; `LoanEntry` gains `loanInterestAmount`.

**C2b, payments, edits and Undo (17 files).** `loan-part.ts` (`extraPaid`, `extraEdited`), `loan-account.ts` (`paymentCategoryFor`), `installment-changes.ts`, `installment-excess.ts`, `pay-plan.ts`, `loan-edit-rules.ts`, `loan-undo.ts`, `loan-write-request.ts`, their callers `src/db/repositories/loan-actions-repository.ts`, `src/db/repositories/loan-write-request.ts` and `src/db/repositories/loan-statements.ts` (types only; the writes are C3), and the six tests of the table below. Built in 15 files: `loan-actions-repository.ts` and `loan-statements.ts` needed no change.

- `PaymentInput.interest` and `interestCategoryId` are optional, left out: none. `planRowEditFollow` gains `payEach`.
- `loan-write-request.ts`: the fields of section 3.1, `interestCategoryId` of `loan-follow` among them. `loan-pay-text.ts` stays: a refusal it does not name gives the text for a failed save. C7 adds the words, before a screen can meet one.
- Order of refusals in `planPayment`: `interest` right after `amount`; `interest-category-required` right after `category-required`.

**C2c, the checks (10 files).** `loan.ts`, `loan-interest-problems.ts` (new), `loan-edit-check.ts`, `loan-edit-plan.ts` (`LoanSums`), `loan-row-validation.ts`, `loan-doubled-choice.ts`, and the four tests of the table below. `loan-interest-problems.ts` takes only types from `loan.ts`, so the two make no circle at run time. No text map in `src/features/` must name every problem, so C7, F2a and F2b add the texts below.

- `LoanSums` gains `interestPaid?: TotalAmount` (posted payments only) and `hasInterest?: boolean` (posted or waiting); C3a reads both. `StoredPlan` gains the same two and `plan?`, the saved values of `PLAN_FIELDS`. `storedPlanOf` sets all three. The Loan editor already hands the `sums` it reads to `storedPlanOf`, so they reach it with no change there.
- `interest-category-in-use`: the Category is cleared, and `interestPaid` is not zero, or `hasInterest` is true and the save makes no new set: neither a plan field nor the principal changes, or the Loan was Flexible and stays so, whatever else changes.
- `payment-below-share` is asked when the save makes a new set: a new Loan, a changed plan field or a changed principal. The number of Installments is the count itself on a new Loan, else `editInstallmentCount(stored, loan, left)` with `left` = principal minus `floor`, also when the count was not changed (`splitsLeft` stops before that). It is not asked when `floor` is too large, when nothing is left, or when that number is null or below 1. It is also not asked for an archived Loan (`restores` not null), because that save makes none.
- `doubledChoice` ignores `payment-below-share` as it ignores `first-due-before-start`: the repair makes no new set, it leaves rows that are already saved.
- `validateLoanRow`, a payment on an Account Loan: with interest, `categoryProblems` as for a counted payment (an archived Category passes only when the row had it); it judges a Subcategory too, because a level move leaves one (section 8). Without interest, `category-not-allowed` for any Category or Subcategory, as today. New problem `interest-invalid`: the interest is not a whole amount from 1 to the row's amount, or the row is not a payment on an Account Loan.
- A linked payment on a Loan whose interest Category is archived must pass (story 27): `LoanRowContext` gains `interestCategoryId?: CategoryId | null`, the Loan's own interest Category, and `category-archived` is dropped for that one. Left out, only the Category the row had passes. The Entry editor gives it from F4 on.

**`monthlyPayment` and `monthlyPaymentIsManual`.** Only the Loan editor reads them. They stay as they are in the first two pull requests, because the old field is still on screen until F2b. F2b removes the field for an Account Loan with Installments and, in the same ticket, makes `checkLoanEdit` and `buildLoan` write the stored values of both unchanged on such a Loan (null and false on a new one). Every other Loan goes through `loanMonthlyPayment` as today, which gives null for a Flexible one, so an Account Loan turned Flexible still stores null. Test in F2b: a Loan with a typed $900.00 saves a new name and still holds $900.00, and $900.00 is nowhere on screen.

| Text | Problem or refusal | Source |
| --- | --- | --- |
| "Choose a category" | `interest-category-required`, the problem and the refusal | story 40 |
| "Each payment must be at least $833.37 to pay back the loan." | `payment-below-share`, with `largestShare` in the user's format | story 41 |
| "This loan has interest or fees, so it needs a category." | `interest-category-in-use`; also `interest-category-required` when the saved Loan had a Category and the person cleared it | story 24 |
| none | `interest-not-allowed`, `interest-invalid`, `interest`: the form clears or bounds the field first (story 28), so no person meets them |  |

| Test in `src/domain/loans/__tests__/` | Ticket | Checks | Turns red when |
| --- | --- | --- | --- |
| `loan-part.test.ts` (new) | C2a1, C2a2, C2b | C2a1: null reads as zero, also through `moneyOf`. C2a2: `interestToFit(88000, 32000)` is 56000, and null at 32000. C2b: `extraPaid` and `extraEdited` on the tables of 3.3 and 3.4 | The interest is added, not taken off |
| `src/db/__tests__/loan-interest-storage.test.ts` | C2a1 | A waiting Installment stored with $46.67 comes out of `readLoanRows` with interest 4667 | The read gives null |
| `installment-split.test.ts` | C2a1, C2a2 | C2a1: rows of $880.00 whose Loan parts are an even split are one. C2a2: table 3.2; `largestShare` of $200.00 over 3 is $66.67 | `isEvenSplit` compares amounts; the last share is used |
| `installment-split-properties.test.ts` | C2a2 | Loan parts add up for any `payEach` | The interest comes off the share |
| `loan-amounts.test.ts` | C2a2 | Twelve payments of $880.00 leave $0.00 | Paid sums the amount |
| `loan-edit-plan.test.ts` | C2a1, C2a2 | C2a1: two plans that differ only in interest are not the same. C2a2: setting, changing and clearing `payEach` make a set (story 58); a name does not (42) | `samePlan` skips the interest; the field leaves `PLAN_FIELDS` |
| `loan-archive.test.ts` | C2a2 | Restore uses `payEach` (55); a share above it has no interest (56); restored as Flexible, the patch clears it | `planRestore` passes null; the patch leaves the field out |
| `loan-fault.test.ts` | C2a1 | 12 rows of $880.00 for $10,000.00 are no fault; two such sets are | `totalOf` sums the amount |
| `loan-doubled-choice.test.ts` | C2a1, C2c | Sets that differ only in interest are not the same plan; an uneven set can stay | `isTwin` skips interest; the filter goes |
| `installment-shift.test.ts` (new) | C2b | Table 3.3, its three other starts, yen, and the property test | `extra` is the full extra amount (late fee row) |
| `loan-edit-rules.test.ts` | C2b | Table of the edited payment; caps by Loan part | `extra` is the change of the amount ($860.00 row) |
| `installment-excess.test.ts` | C2b | 12 rows of $880.00 are no excess; a trim lowers amount and Loan part alike | The excess sums amounts |
| `loan-undo.test.ts` | C2b | Undo puts back $46.67 and its Category, also on a trimmed row (87) | Only the amount is mapped |
| `pay-plan.test.ts` | C2b | Interest-only payment allowed (52); $880.00 with $560.00 interest settles $320.00, with `remainingAfter` 0; each refusal and its order; the Loan's own Category wins over the chosen one | The amount is compared with what is left |
| `loan.test.ts`, `loan-edit-check.test.ts` | C2c | $833.36 refused, $833.37 saved (41); on a saved plan with 12 waiting, only "You pay each time" changed to $833.36 is refused; a new name on an uneven plan saves (42); Category cleared with a posted interest is refused; cleared with "You pay each time" and only waiting interest is saved; cleared alone with waiting interest is refused | The check runs on every save; it stops where the count is unchanged; it asks `hasInterest` only |
| `loan-row-validation.test.ts` | C2c | Category with no interest, interest with no Category, interest above the amount, archived Category of the Loan; a payment with interest and a Subcategory of its Category passes | The rule allows any Category; any Subcategory is refused |

## 7. C3a to C3c: Loan writes

### 7.1 Every way that writes or brings back a Loan row

"Interest pair" is `loan_interest_amount` with the Category of `paymentCategoryFor(loan, interest)`.

| Way | Function | With interest | Ticket |
| --- | --- | --- | --- |
| Record payment | `usePayLoan`, `payLoan` | `PayLoanInput` gains `interest?: number` and `interestCategoryId?: CategoryId \| null`, passed to `planPayment`. Both stay in the input, so a payment that is planned again keeps them. `draftEntry` writes the pair. `payLoan` becomes async, as `forgiveLoan` is, because it asks whether the chosen Category is still there. It pays the named Installment, else the soonest waiting one, else none: as today. | C3b |
| Pay now, Pay all, Mark paid | `loanStepOf`, `payInstallment`, `use-row-resolution.ts`; Mark paid in the Entry editor: `payInstallmentFromEditor` in `src/features/entries/hooks/resolve-loan.ts` | `LoanStep` gains `interest: number`: the row's own, zero for none, and zero when it is above the amount. `use-resolution-writes.ts` spreads the step, so it needs no change. `use-row-resolution.ts` and `resolve-loan.ts` name each field and pass `interest: step.interest`; the compiler does not find it when one forgets, because `PayLoanInput.interest` is optional. | C3b |
| Auto-pay | the same, with `onlyAsRead` | `stillDue` also compares the interest: another payment can change it while the amount stays $880.00. Changed since it was read, nothing is written and the Installment waits. The day comes from the caller, as today: no new code for midnight. | C3b |
| The other Installments after a payment | `installmentChangeStatements`, `changesWhileAsRead` | Both take the `Loan`, not its id. The `UPDATE` sets amount and the pair. The Subcategory stays when the Category is the same, else null. | C3b |
| First interest on a Loan with no interest Category | `payLoan`, `saveLinked`, `saveLinkedEdit` | 7.2 | C3b, C3c |
| Undo of a payment, Respread, Forgive | `undoLoanAction`, `installmentsBackStatements` | Puts back amount, interest, Category and Subcategory of each changed row. Removed rows come back whole, as today. The Loan keeps its interest Category (story 88). An edited payment has no Undo, as today: it is taken back by editing again. The Undo record of `saveLinkedEdit` is never given to `undoLoanAction`, because it would delete the payment. | C3b |
| Lend or borrow more | `lendMore` | Never has interest. No change. |  |
| Forgive | `forgiveLoan` | Its row never has interest; every waiting row goes. No change. |  |
| Respread | `respreadLoan`, `installmentEntry` | `installmentEntry` writes the pair of each new row. | C3b |
| New Loan | `createLoanStatements` | The same `installmentEntry`. | C3b |
| Loan editor, new set | `loanEditRows`, `loanEditStatements` | The same. `samePlan` compares the interest, which `readLoanRows` reads since C2a1. | C3c |
| Loan editor, same set | `updateInstallmentsStatement` | Sets the interest Category on waiting rows with interest, and `countedCategoryFor(loan)` on the others. | C3c |
| Loan editor, other interest Category | `interestCategoryStatement` | Section 8. | C4 |
| Archive | `archiveLoanStatements` | Removes the waiting rows; both Loan fields stay. No change. |  |
| Restore of an archived Loan | `restoredLoan` | New rows by `installmentEntry`. Its `UPDATE` also writes `installment_payment_amount` from the patch, so that a Loan that becomes Flexible loses it. | C3c |
| Link an Entry, new or stored | `saveLinked`, `saveLinkedEdit` | It pays the **soonest waiting Installment**, and none when none waits: as today. The interest is the one typed; the planned one is not put in. The Category is `paymentCategoryFor`, so the old one gives way (story 84). `planLinked` names each field and gains `interest` and `interestCategoryId` of the request, which it passes to `planPayment`. `withCategory` also sets `loanInterestAmount`, from the planned payment row. | C3c |
| The next occurrence of a linked repeating Entry | `withCategory` | `nextOccurrence` copies the amount from the row it follows, so the interest is copied too: `withCategory` sets the same interest, Category and Subcategory on the first row and on each `next` row of the Loan. A payment with interest and no Category, or on an Account Loan with a Category and no interest, is never written. The interest always fits: `finishScheduledSave` makes each `next` row from the saved row, with its amount. | C3c |
| Edit a payment | `saveLinkedEdit`, `planChange`, `linkedEditSteps` | `planRowEditFollow` gets the interest of both rows and `payEach`. The Category follows the new interest, not the stored row: for a payment `planChange` returns, in place of the stored row, the interest of the new row, `categoryId` from `paymentCategoryFor(loan, interest, chosen)`, and the stored Subcategory only when the Category is the same, else null. `withCategory` writes the three. A Principal or Forgiveness row keeps what is stored, as today. So does a payment with no interest on the stored and on the new row: it keeps its stored Category and Subcategory, and no field is added. The rule holds as soon as one of the two has interest (decided while C3c was built). `planChange` never calls `planPayment`, so it answers `interest-category-required` itself when the new row has interest and that Category is null; its error type gains that reason. A Category chosen now goes to the Loan by 7.2, from `interestCategoryId` of `loan-follow`; the Loan's own wins. `linkedEditFields` in `loan-write-request.ts` adds `loanInterestAmount`, `categoryId` and `subcategoryId` to `fields` for such a payment, whatever the editor names; `linkedEditSteps` in `src/db/hooks/linked-edit-steps.ts` calls it with the row read from the database. It hands the same list to the write and to `readEdited`, so the check whether the edit was saved compares the interest and the Category too. | C3c |
| Delete a payment | the delete bundle | The whole row goes to Recently Deleted with its interest (C1a). What is left rises by the Loan part. No change. |  |
| The plan trim beside a delete, and its Undo | `planTrimStatements`, `trimsBack` | By `changesWhileAsRead` and `installmentsBackStatements`. | C3b |
| Restore a payment or an Installment | `withinPlans`, `withAmount` | A payment comes back whole. A trimmed Installment comes back with the new amount and the pair, not the new amount alone: `trimOneLoan` and the map in `withinPlans` carry the interest and the Category beside the amount. When a row with interest comes back to an Account Loan that has no interest Category (it was cleared while the row was deleted), `trimOneLoan` plans with the Category of the first such row as the Loan's own, and adds `interestCategoryOnce(loan.id, <that Category>, now)` to `trims`. Those are written after the rows, so a Loan that comes back in the same write gets it too. | C3b |
| Restore a payment without its Loan | `loanRowWithoutLoan` | Clears the interest. The Category stays: `loanRowWithoutLoan` checks the row with `validateStandardEntry`, which refuses a null Category as `category-required`, and the row would then not come back at all. A payment without interest has no Category, so it is still refused, as today. | C3c |
| Delete, Restore and Undo of a whole Loan | `reinsertLoanRowsStatements` | Whole rows (C1a, C1b). No change. |  |
| Repair of a doubled Loan, and its Undo | `planLoanRepair` | Whole rows go to Recently Deleted and come back; no row that stays is written. No change. |  |
| Duplicate, copy, copy in bulk | `duplicateEntry`, `copyToAccount`, `planBulk` | Refused for every Loan row today. No change. |  |
| Bulk edit | `planBulk` | Skips Loan rows ("loan") in every action but delete. No change. |  |
| Merge and level move of a Category | `category-rewrite-statements.ts` | Section 8. | C4 |
| Close or merge of an Account | `account-close-statements.ts`, `account-merge-statements.ts` | Change the Account only. No change. |  |
| Backup | row specs | C1a. | C1a |

**A changed row without interest keeps its Category.** Corrected after the review of the whole branch: when a payment row, posted or waiting, has no interest before a change and none after it, its stored Category and Subcategory stay, in every way above but a save of the Loan (`updateInstallmentsStatement`). The pair is written only when one of the two has interest. The rule is `changedPaymentCategory` in `loan-account.ts`, and a `CASE` in `installmentChangeStatements`.

A restored payment keeps the Category it was deleted with, also when the Loan has another one by now. That is how the counted Category works today; the next change of the Loan's interest Category moves it.

### 7.2 The Loan's Category in the same write

- `interestCategoryOnce(loanId, categoryId, now)` in `src/db/repositories/loan-category-statements.ts` (new, C3b; C4 adds the other Category statements, because `loan-statements.ts` is near the cap of 250 lines): `UPDATE loans SET interest_category_id = ?, <stamp> WHERE id = ? AND interest_category_id IS NULL`.
- It is made only when the payment has interest and the Loan has no interest Category. `Planned` gains `after?: readonly Statement[]`: statements written **last**, under the guard that the first row stands. It must not go into `beside`: that runs before the first row, and the first row is written only while the Loan has the stamp it was read with. The payment would then never be written.
- Sent again, it changes nothing, because the column is no longer null.
- `needs` gains `categoryExists(categoryId)` for a Category chosen now, only when `interestCategoryOnce` is part of the write: a payment without interest, or on a Loan with its own Category, does not wait for it. When it is already gone at the read, `payLoan` plans with null, so the answer is `interest-category-required` (what the person reads: 7.4; the words of the dialog come with C7). `saveLinked` and `saveLinkedEdit` do the same: a link through `planPayment`, an edit of a payment through `planChange`. In `saveLinked` and for a link in `saveLinkedEdit`, `needs` joins this with `accountUsable`.

### 7.3 Paid in SQL

- `LOAN_PART_SQL` in `src/db/repositories/loan-part-sql.ts` (new): the text `(e.amount - COALESCE(e.loan_interest_amount, 0))` over `entries e`. The only SQL form of `loanPartOf`.
- `readSums` sums `LOAN_PART_SQL` in place of `e.amount`, for all three kinds: only a payment has interest. It also sums `COALESCE(e.loan_interest_amount, 0)` of the payments. `readNextDue`, which reads the waiting rows of each Loan, also gives whether one of them has interest.
- `LoanWithAmounts` gains `interestPaid: TotalAmount` (posted payments only, for the figure "Interest and fees") and `hasInterest: boolean` (posted or waiting, for the rule that the Category cannot be cleared). `LoanSums` reads both.

| Place that sums Paid | Follows by |
| --- | --- |
| `readSums`: Loan page, Loans list, "You owe", "You're owed", Overview, every payment rule | `LOAN_PART_SQL` (C3a) |
| `loanPaid`: plan trim, `loanFault`, facts of a Loan in Recently Deleted (`binnedLoanFacts`) | `loanPartOf` (`loanFault` C2a1, `loanPaid` C2a2) |
| `withRow` in `restore-loan-group.ts`: the rows of one restore, each checked beside those before it | `loanPartOf` for a payment (C3c) |
| `otherPlanRows` in `restore-loan-plans.ts`: what waits and what comes back, against what is left | `loanPartOf(row)` for an Entry, `loanPartOf(moneyOf(row))` for a waiting Installment (C3c) |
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
| The chosen Category is deleted before the write | Nothing | Payment dialog: "Choose a category". Entry editor: the general text of `loan-refusal.ts`, or for a late refusal of a change the text of `lateChangeRefusalText`; both as today | `loan-pay-interest.test.ts` |
| Another payment gave the Loan a Category meanwhile | The payment with the Loan's Category; the chosen one is dropped | The payment as saved | the same file |
| Pressed again in the open dialog | One payment | As today: the dialog waits for the first press | No new path: the dialog's own guard. F1 tests it with interest. |
| Pressed after closing and opening the dialog | A second payment, as the person asked | As today | No new path: each press has its own key. F1 tests it. |
| "Use here" in another tab | All or nothing | As today | Cannot split: all statements are one batch, and a tab that lost the database writes none. |
| An edit is refused, or its answer is lost | The old row and plan, or the new row and plan | As today for an edit | `loan-interest-linked.test.tsx` |
| An edit gives an old payment its first interest, under a Category chosen now | The row with interest and Category, the Loan's Category and the Installments, all or nothing. The Loan's own Category wins when it got one meanwhile. | As today for an edit | the same file |

### 7.5 "Change a filed return?"

| Write | What the question gets | Interest in it |
| --- | --- | --- |
| Record payment, Pay now, Mark paid | `created` of `payLoan`, from `usePayLoan` | Yes, from C3b |
| Pay all | `installmentsDueFiled`, which copies the waiting row | Yes, no change |
| Loan editor | Paid rows, only when the counted Category changes | None needed: an interest Category gives way only to one of the same Kind |
| Link and edit in the Entry editor | `filedRowsOfSave` with the Entry the editor built | Only when **F4** puts the interest and `paymentCategoryFor` into that Entry, before the question |
| Delete and Restore | Whole rows | Yes, no change |
| Auto-pay, Undo | Never asked |  |

### 7.6 Paths and tests

**C3a, Paid in SQL (6 files).** In `src/db/repositories/`: `loan-part-sql.ts` (new), `loan-totals-sql.ts`. Tests and literals: `src/db/__tests__/loan-totals-parity.test.ts`, `src/db/__tests__/loan-totals-as-of.test.ts`, `loan-editor-fixtures.ts` and `loan-editor-edit.test.ts` in `src/features/goals-loans/__tests__/`. Built in 4 files: the last two needed no change. `loan-totals-parity.test.ts` also tests that a real save refuses to clear the interest Category of a posted payment.

**C3b, payments, Auto-pay and Undo (20 files).** In `src/db/repositories/`: `loan-category-statements.ts` (new), `loan-statements.ts`, `loan-action-core.ts`, `loan-actions-repository.ts`, `loan-undo-repository.ts`, `loan-plan-trim.ts`, `restore-plan-trim.ts`. Also `src/domain/schedule/resolution.ts`, `src/features/scheduled/hooks/use-row-resolution.ts`, `src/features/entries/hooks/resolve-loan.ts`, and the ten tests below. Built in 24 files: `InstallmentPaidOnce.test.tsx` in `src/app/__tests__/` tests Pay now with interest, and `loan-action-setup.ts`, `loan-fixture.ts` and `index.ts` of `src/db/testing/` share the seeds (`AT_880`, `openInterestLoan`, `lastWaiting`, `installmentInterestStatements`). `payLoan` also asks whether a chosen Category is there when the payment has no interest: one read more. A Category cannot be deleted while a payment in Recently Deleted uses it, so a restored payment always finds its own.

**C3c, Loan editor, restore, link and edit (11 files).** In `src/db/repositories/`: `loan-statements.ts`, `loan-writes-repository.ts`, `loan-write-request.ts`. Also `src/db/hooks/linked-edit-steps.ts`, `restore-loan.ts`, `restore-loan-group.ts` and `restore-loan-plans.ts` in `src/domain/recently-deleted/`, and the four tests below. The request already has its fields from C2b. `LoanRestoreFacts.waiting` in `restore-loan.ts` gains `interest`: `readLoanRows` gives it since C2a1, and `binnedLoanFacts` sets it from `loanInterestAmount` of its rows. Built in 12 files: `loan-action-setup.ts` gained `interestSeed`. **For C4:** a save that changes only the interest Category leaves the waiting rows on the old one until `interestCategoryStatement` moves them; `loan-interest-save.test.ts` expects the old one, with a comment, and C4 changes that line.

The "already stored" check of a Loan save needs no code: `sameOwnFields` in `loan-edit-check.ts` compares every field of the `Loan`, and the check of a new Loan follows from the column lists of C1b. C3c tests both.

| Test in `src/db/__tests__/` | Ticket | Checks | Turns red when |
| --- | --- | --- | --- |
| `loan-totals-parity.test.ts` | C3a | SQL and domain agree on Paid and Left with rows with and without interest; `interestPaid` is $560.00 after 12 payments, and `hasInterest` is true with only a waiting interest | `e.amount` in `readSums` |
| `loan-totals-as-of.test.ts` | C3a | Left on a past day counts only the Loan part paid by then | the same |
| `loan-pay-interest.test.ts` (new) | C3b | Required case 1 without its Income and Expense figure (C5a tests that), Borrowed and Lent: Checking moved by −$560.00 (Lent +$560.00), Settled, Paid $10,000.00, interest $560.00. Lent, $9,166.67 left after one payment: Forgive writes $9,166.67 with no interest and removes every waiting row, and the payment keeps $46.67 and its Category (61, 62). The pair on the payment and on the last Installment; an Installment above $880.00 has no interest and no Category; the first payment gives the Loan its Category; the two Category cases of 7.4 | `after` goes into `beside`; the `UPDATE` sets the amount only; what is left counts the full amount |
| `loan-interest-kept.test.tsx` (new) | C3b | The rows of 7.4 that name it | the Category statement leaves the batch |
| `installment-check-fails.test.tsx` | C3b | As today, with interest | the interest is not in the step |
| `auto-pay-run.test.ts` | C3b | $880.00 with $46.67 is posted; an Installment whose interest changed since it was read waits; one with interest that is due tomorrow waits today, and a run with the next day as today posts it with $46.67 and its Category (60) | `stillDue` skips the interest; the step drops the interest |
| `installment-pay.test.tsx` | C3b | Pay all posts each row with its own interest | `loanStepOf` leaves it out |
| `loan-undo.test.ts` | C3b | Undo after "less interest" ($93.30) puts $46.63 and the Category back; the Loan keeps its Category | `installmentsBackStatements` sets the amount only |
| `loan-undo-trim.test.ts` | C3b | A trimmed row that comes back has amount less interest equal to its Loan part | the same |
| `restore-within-plan.test.tsx` | C3b | A trimmed Installment from Recently Deleted has the new interest. The only payment with interest is deleted, the Loan's Category is cleared, the payment is restored: the Loan has the Category of the payment again | `withAmount` sets the amount only; the Category statement is left out |
| `src/domain/schedule/__tests__/loan-steps.test.ts` | C3b | The step has the row's interest; zero when it is above a typed amount | the rule is left out |
| `src/app/__tests__/editor-kept-installment.test.tsx` | C3b | Mark paid in the Entry editor on an Installment of $880.00 with $46.67 stores $46.67 and its Category. The row makes its own Account Loan with an interest Category: `installmentLoanSeed` is a No-account Loan and stays as it is | `resolve-loan.ts` leaves out `interest` |
| `loan-interest-save.test.ts` (new) | C3c | Create, a new set, a new name that leaves the set, Respread, archive and restore, restore as Flexible; after a lost answer a save that changed only the interest Category or only "You pay each time" is found as stored and written once | the restore leaves out the column; `updateInstallmentsStatement` sets one Category |
| `loan-interest-linked.test.tsx` (new) | C3c | An imported $880.00 line under "Shopping" becomes a payment of the soonest Installment with the interest Category; without interest it has none; the edits of 3.4; interest cleared takes the Category off; the first interest in an edit gives the Loan its Category, a Loan that has one keeps it; an edit with interest and no Category anywhere is refused with `interest-category-required`; lost answer of an edit of the interest only; a monthly payment of $880.00 with $46.67 linked to a Flexible Loan makes a waiting one of $880.00 with $46.67 and the same Category | the Category comes from the stored row; only the first row gets the interest; `planLinked` drops `interest`; `linkedEditSteps` hands on the editor's `fields` as they are; `interestCategoryId` is left out |
| `loan-restore-without.test.tsx` | C3c | Without its Loan the Entry has no interest and keeps its Category. Delete a payment of $880.00 with $46.67: Left rises by $833.33 (89). Restore it: interest and Category are back and Left falls by $833.33; with $850.00 left it comes back, with less than $833.33 left it is refused as today (90) | the clearing line goes; the cap takes the amount, not the Loan part |
| `src/domain/recently-deleted/__tests__/loan-group.test.ts` | C3c | The 12 payments of required case 1, deleted together, all come back together. Six Installments that wait and six of an older plan that come back, each $880.00 with its interest, are not "another plan" beside $10,000.00 left | `withRow` adds the amount; `otherPlanRows` sums the amounts |

No new texts. **For the screens:** F1 gives `usePayLoan` the fields `interest` and `interestCategoryId`; F4 gives them in the `loan-pay` request, and in `loan-follow` `interestCategoryId` and the `loanInterestAmount` of `stored` and `next`; F3 reads `LoanWithAmounts.interestPaid`.

## 8. C4: Interest Category

The interest Category is a main Category and follows the counted one in every place. A Loan has at most one of the two.

| Path | File | Change |
| --- | --- | --- |
| The Loan's interest Category changes | `src/db/repositories/loan-category-statements.ts`, `loan-writes-repository.ts` | New `interestCategoryStatement(loan, now)`: sets `category_id = loan.interestCategoryId, subcategory_id = NULL` on the Loan's `loan-payment` rows, posted and waiting, `WHERE loan_interest_amount IS NOT NULL`. The Loan save runs it when the id differs from the stored one, in the same batch, beside `countedCategoryStatement`: `LoanEditRows.category` becomes `categories: readonly Statement[]`. `loanEditRows` takes it from `categoryStatements(before, loan, now)` (new, same file): none, one or both, by `countedCategoryChanged(before, loan)` and `interestCategoryChanged(before, loan)`. The first moves there from `loan-writes-repository.ts`, which would pass 250 lines otherwise; the second is new: `loan.interestCategoryId !== before.interestCategoryId`. |
| The Loan's name, Account or Book changes in the same save | `loan-save-repository.ts` `loanEditStatements` | Below this table. |
| The counted Category changes | `loan-category-statements.ts` `countedCategoryStatement`, moved from `loan-statements.ts`; `src/db/hooks/use-save-loan.ts` imports `countedCategoryChanged` from there | Gains `AND loan_interest_amount IS NULL`, so it never clears the Category of a payment with interest. |
| Category Merge and level move, live rows | `category-rewrite-statements.ts` | `loanCategoryStatement` becomes `loanCategoryStatements`: one `UPDATE loans` for `counted_category_id` and one for `interest_category_id`. Both callers spread it. The payment rows already follow: `entries` is rewritten by Category, whatever the kind. |
| Category Merge and level move, Recently Deleted | `src/domain/categories/category-id-rewrite.ts`, case `loan` | Rewrites `interestCategoryId` with `rewrittenMain`, counts it as a change, and puts it in `categoryIds`. |
| Delete guard and its "used by" count | `usage-repository.ts` `refUsage` | `(l.counted_category_id = ? OR l.interest_category_id = ?)`. A Loan counts once, also before any payment has interest. `checkCategoryDelete`, `unusedSql` and the text do not change. |
| A deleted Loan names its Category | `src/domain/recently-deleted/bundle-loan.ts`, `bundle-goal.ts`, `bundle-row-entries.ts` | `OwnUse.categoryId` becomes `categoryIds: readonly (string \| null)[]`; the Loan gives both ids, the Goal none. So a Category that only a deleted Loan holds is refused too, under `deletedItems`. |
| Archive | none | The Loan and its rows keep the id and still count. New Loans do not offer it: `mainCategoryChoices` hides an archived Category unless it is the chosen one. The editor field is F2a. |
| Kind switch | none | As the counted Category today: no guard. The Loan and its rows still name the same Category. Its Kind then no longer fits the Loan: the $46.67 of a Borrowed Loan shows as a Refund, −$46.67, in Income. |

Today the statement `follow` expects that the Category statement stamped every waiting row just before. With two Category statements that is no longer so: a waiting row without interest is not stamped when only the interest Category changes, and it would keep the old name in silence. So the stamp it expects goes by row: `MAX(?, k.value + 1)` when the statement for that row ran (the counted one for a row without interest, the interest one for a row with it), else `k.value`. `loanEditStatements` asks `countedCategoryChanged(read.sums.loan, loan)` and `interestCategoryChanged(read.sums.loan, loan)` which of them ran, and builds `CASE WHEN entries.loan_interest_amount IS NULL THEN <counted> ELSE <interest> END` from the two answers. The two statements never touch the same row, so both keep the guard `untouched`.

After a level move under another main Category, the payments hold the new main Category with the moved one as Subcategory, and the Loan holds the new main Category. The next change of the Loan's interest Category clears the Subcategory. Both are as the counted Category today.

**C4b: a payment with interest does not come back to a No-account Loan** (found in the review of the first pull request; Boss Man chose to refuse, never to drop saved interest in silence). When its only payment is deleted, an Account Loan can become a No-account Loan, and the payment would come back with interest that such a Loan cannot have.

- `loanRestoreRefusal` in `src/domain/recently-deleted/restore-loan.ts` answers `interest-no-account` when `entry.loanInterestAmount` is set and `facts.loan.startMode` is `none`. It asks this right after `loanMismatch`, for a posted payment and for a waiting Installment. `LoanRestoreReason` gains the reason, and the `loan` of `LoanRestoreFacts` gains `startMode`; `loanRestoreFacts` hands on the whole Loan already. One Entry and a group both go through this function.
- Text in `LOAN_REFUSED_BODIES`, `src/domain/recently-deleted/loan-refused-text.ts`: "This entry has interest in it, but the loan no longer goes through an account. It can come back once the loan does again."
- Tests: `loan-item.test.ts` (refused with interest on a No-account Loan; not refused without interest, nor on an Account Loan) and `loan-group.test.ts` (one such row stops the group), both in `src/domain/recently-deleted/__tests__/`. The break: leave out the question about the interest, or about how the Loan started.

**Paths of C4b, 5 files:** the two source files and the two tests above, and `src/features/entries/model/__tests__/delete-messages.test.ts`. Its `SENTENCES` lists the words of every `LoanRestoreReason`, so it does not compile until the new one is there. It is a ticket of its own, after C4.

**Money writes.** No amount changes here. Each path is one batch that was one batch before, behind the same guards (`mergeOnce`, `levelMoveOnce`, the Loan save key), so a lost answer or a second press changes nothing more.

**Paths of C4, 19 files.** The eleven files of the table (`loan-category-statements.ts`, `use-save-loan.ts`, `loan-save-repository.ts`, `loan-statements.ts`, `loan-writes-repository.ts`, `category-rewrite-statements.ts`, `category-id-rewrite.ts`, `usage-repository.ts` and the three bundle files) the seven test files below, and `src/db/__tests__/loan-interest-save.test.ts`, where the line on the waiting rows changes (7.6, C3c). C3b creates `loan-category-statements.ts`, C3b and C3c also change `loan-statements.ts`, and C3c `loan-writes-repository.ts`, so C4 comes after them. `readLoanPaidRows` stays in `loan-writes-repository.ts`: a test replaces it there.

| Test | Shows | The break that turns it red |
| --- | --- | --- |
| `src/db/__tests__/loan-category-rewrite.test.ts` | A new interest Category moves a posted and a waiting payment with interest; one without interest stays with no Category | Leave out `loan_interest_amount IS NOT NULL` |
| `src/db/__tests__/loan-save-guarded.test.ts` | One save changes the interest Category and the name, with a waiting row that has no interest: every waiting row has the new name, and the batch sent again changes nothing | Expect one stamp for all rows |
| `src/db/__tests__/category-merge-writes.test.ts` | After a merge the Loan and its payments name the target | Drop the second `UPDATE loans` |
| `src/db/__tests__/category-level-move-loan.test.ts` | After a level move the Loan names the new main Category | The same |
| `src/db/__tests__/category-delete-writes.test.ts` | Delete is refused for a Category that only a Loan holds as interest Category, `loans` is 1; and for one that only a deleted Loan holds, `deletedItems` is 1 | Count `counted_category_id` only; or leave the id out of `describeLoan` |
| `src/domain/categories/__tests__/category-id-rewrite.test.ts` | A deleted Loan with that id and no Entry is rewritten, `categoryIds` included | Compare only `countedCategoryId` for a change |
| `src/domain/recently-deleted/__tests__/loan-item.test.ts` | The item of a Loan names its interest Category | Give the counted id only |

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

- `BudgetEntry` gains `amount` and `loanInterestAmount`, both required.
- `budgetParts(entry, categoryKind)` (not exported) returns the one or two parts: `{ entry, categoryKind, amount }`. `amount` is a `MinorUnits`; that of the Loan part is `clampedMinorUnits(loanPartOf(entry))`. The Loan part is `{ ...entry, categoryId: null, subcategoryId: null }` with a null Kind.
- `budgetCounts` keeps its signature and is true when any part counts. Its present body becomes the check of one part.
- `budgetAmount(budget, entry, categoryKind, policy): number` (new, exported) adds `budgetSignedAmount` of the parts that count; 0 with none.
- `budgetSignedAmount` keeps its rule, on the amount of a part.
- `draftFacts` in `src/features/entries/model/sections/budget.ts` passes `amount: clampedMinorUnits(0n)` and `loanInterestAmount: null`: its draft is always an ordinary Entry, and only the yes or no is read.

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

**C5a, 20 files.** Domain: `entries/counted-amount.ts` (new), `entries/entry-facts.ts`, `entries/entry.ts`, `entries/counting.ts`, `entries/category-breakdown.ts`, `index.ts`, `tax/filed-return.ts` (its `CountableEntry` literal gains `loanInterestAmount: null`, because `GuardedEntry` has no such field before C6, which puts `row.loanInterestAmount` there; until then no figure of it reads the amount). Database: `repositories/counted-amount-sql.ts` (new), `repositories/filtered-totals.ts`, `repositories/entry-filter-sql.ts` (`TotalsOptions`), `hooks/use-report-history.ts`. Tests: the rows below, with `entries/__tests__/entry.test.ts` and `tax/__tests__/tax-return.test.ts` for the new field, and `src/domain/__tests__/entry-fixtures.ts`: its `entry()` gives `loanInterestAmount: null`, and a number given to it goes through `m()`, as `tax` does.

| Test | Shows | The break that turns it red |
| --- | --- | --- |
| `src/domain/entries/__tests__/counted-amount.test.ts` (new) | 88000 with 4667 gives 4667; with null gives 88000; with 88000 gives 88000 | Return `row.amount` |
| `src/domain/entries/__tests__/counting.test.ts` | Expense $46.67 for the payment (Borrowed), Income $46.67 (Lent); the balance still moves by $880.00 | Sum `entry.amount`; or use the rule in `balanceMovement` |
| `src/domain/entries/__tests__/category-breakdown.test.ts` | $46.67 under the interest Category | Sum `e.amount` |
| `src/db/__tests__/loan-interest-totals.test.ts` (new) | On one set of rows (interest, no interest, a Refund, a No-account payment, a Lent payment), every split of the totals SELECT equals `incomeExpenseTotals`. The 12 payments of required case 1: Expense $560.00 under the interest Category; Lent, Income $560.00 | `e.amount` in `AMOUNT_OF_ROW` |
| `src/db/__tests__/report-history-hooks.test.tsx` | `useAccountYearGroups`: the Account Year month moves by −$880.00 for that payment | Leave out `amounts: 'full'` |
| `src/features/scheduled/__tests__/calendar-month.test.ts` | The day shows Spending $46.67; its row stays $880.00 | Sum `entry.amount` in `counting.ts` |

**C5b, 12 files.** Domain: `budgets/counting.ts` (`src/domain/index.ts` exports all of it already). Database: `repositories/budget-side-sql.ts`, `budget-count-sql.ts`, `budget-slice-sql.ts`, `budget-totals-repository.ts`, `budget-chart-repository.ts`. Feature: `entries/model/sections/budget.ts`. Tests: the five rows below.

| Test | Shows | The break that turns it red |
| --- | --- | --- |
| `src/domain/budgets/__tests__/counting.test.ts` | Every cell of the table of figures, posted and waiting | Give the Loan part the row's Category |
| `src/db/__tests__/budget-counting-parity.test.ts` | SQL and `budgetAmount` agree on every cell; the whole-span read runs without `BUDGET_COUNT_JOINS`. **Changed expectation:** for a payment with both parts the Category rows count it twice, the days once. The expected slice goes by part: Uncategorised also holds a payment whose Loan part counts. `domainSigned` uses `budgetAmount`, and `sqlSigned` sums the parts per Entry | `e.category_id` in the "Loan entries" condition |
| `src/db/__tests__/budget-totals.test.ts` | $880.00 spent, and $880.00 still to come for the waiting one; the list has the row once | Take the `EXISTS` out of `listCountedPage` |
| `src/db/__tests__/budget-charts.test.ts` | Two Category rows, $46.67 and $833.33; the day has one Entry | `COUNT(*)` in the day read |
| `src/db/__tests__/entry-filter-budget.test.ts` (new) | The "Budget" filter lists the row once; "No budget" leaves it out when only the Loan part counts | Check part 0 only in `budgetSpanCountWhere` |

No new texts.

## 10. C6: Tax return, filed-return question, CSV

**The return.** No rule changes: `returnGroups` takes a Loan Payment with a Category, `figuresOf` counts a group without tax as untaxed, and the amount of the group is the interest since C5a. A payment of $880.00 with $46.67 interest, posted, in a Business Book:

| Loan | Untaxed income | Total income | Expenses before tax | Total expenses | Tax collected, paid |
| --- | --- | --- | --- | --- | --- |
| Borrowed | $0.00 | $0.00 | $46.67 | $46.67 | $0.00 |
| Lent | $46.67 | $46.67 | $0.00 | $0.00 | $0.00 |
| Either, no interest | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 |

**Covered Entry.** A posted payment with interest in a Business Book is one, because it has a Category (`countsInReturnTotals`, no change). One without interest, on an Account Loan, is not.

**"Change a filed return?"** `src/domain/tax/filed-return.ts`: `GuardedEntry` gains `loanInterestAmount`, its `CountableEntry` literal takes `row.loanInterestAmount` in place of null, and `values` holds `countedAmount(row)` in place of `row.amount`. So the question follows what the return shows (ADR 0046):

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

**Texts.** None is new, and one changes: "a 42-column v1 CSV" in `src/features/settings/components/DataBackupView.tsx` becomes "a 43-column v1 CSV". The question keeps its text. The app says nothing about whether interest can be deducted (story 79).

**Paths, 11 files.** `src/domain/tax/filed-return.ts`, `src/domain/csv/csv-columns.ts`, `src/domain/csv/csv-encode.ts`, `src/db/hooks/use-csv-export.ts` (its comment says 42), `src/features/settings/components/DataBackupView.tsx`, and the six test files below. After the merge, on `dev`: "The 42 columns" in the contract map becomes 43.

| Test | Shows | The break that turns it red |
| --- | --- | --- |
| `src/domain/tax/__tests__/filed-return.test.ts` | Each row of the question table | Keep `row.amount` in `values`: the $900.00 row then asks, and a change of the interest alone does not |
| `src/domain/tax/__tests__/tax-period-totals.test.ts` | The three rows of the return table | Give a Loan Payment group `hasTax: true` |
| `src/db/__tests__/tax-report-reads.test.ts` | The same figures from stored rows; a waiting payment and one in Home are not in them | `e.amount` in `AMOUNT_OF_ROW` |
| `src/domain/csv/__tests__/csv-rfc4180.test.ts` | 43 headers; 41 is `attachments`, 42 is `loan_interest_amount` (counted from 0) | Put the column anywhere but last |
| `src/domain/csv/__tests__/csv-roundtrip.test.ts` | `46.67` in the last cell and `-880.00` in `amount`; an empty last cell without interest | Write null as 0 |
| `src/db/__tests__/store-financed-csv.test.ts` | A file of 43 columns with a payment with interest imports with that row skipped, "Loan entries are not supported yet" | Let the parser take a row with interest as an ordinary Entry |

## 11. C7: shared interest parts (13 files)

| Path | Change |
| --- | --- |
| `src/domain/loans/loan-interest-text.ts` (new) | The texts below. Imported by path, not through the barrel, as `loan-pay-text.ts`. |
| `src/domain/loans/loan-interest-form.ts` (new) | `loanInterestView`, below. Imported by path. |
| `src/components/domain/LoanInterestFields.tsx` (new) | `LoanInterestFields` and `OverLeftButton`. `LoanInterestFields` takes the `id` and the `inputRef` of its interest field from the caller. Imported by path, not in `index.ts`. |
| `src/components/domain/CategoryPicker.tsx` | Two optional props: `label` (default "Category") and `onClear`. With `onClear`, pressing the chosen chip again calls it; choosing it again under More does not. |
| `src/components/domain/TouchedAmountField.tsx` | Optional `inputRef`, passed on to `AmountInput`. |
| `src/features/goals-loans/model/loan-messages.ts`, `src/features/goals-loans/model/loan-errors.ts`, `src/features/goals-loans/components/LoanEditorFields.tsx` | `CHOOSE_CATEGORY_TEXT` and `NO_CATEGORY_TEXT` move to `loan-interest-text.ts`; these files import them from there. |
| `src/domain/loans/loan-pay-text.ts` | `refusalText` gives `CHOOSE_CATEGORY_TEXT` for `interest-category-required`. `interest` keeps the text for a failed save: the form refuses it first. |
| `src/domain/loans/__tests__/loan-interest-form.test.ts`, `src/components/domain/__tests__/LoanInterestFields.test.tsx`, `src/components/domain/__tests__/CategoryPickerClear.test.tsx` (all new), `src/domain/loans/__tests__/late-refusal-text.test.ts` | Tests. |

| Text | Name | Source |
| --- | --- | --- |
| "Interest or fees in this payment" | `INTEREST_LABEL` | story 6 |
| "$833.33 goes to the loan." | `goesToLoanText(amount)` | story 7 |
| "Interest or fees can't be more than the payment." | `INTEREST_ABOVE_PAYMENT_TEXT` | story 11 |
| "Only $320.00 left. Is the other $560.00 interest or fees?" | `overLeftText(left, other)` | story 29 |
| "Yes, count it as interest or fees" | `COUNT_AS_INTEREST_TEXT` | story 30 |
| "Count interest and fees under" | `INTEREST_UNDER_LABEL` | story 17 |
| "Choose a category" | `CHOOSE_CATEGORY_TEXT` (moved) | story 20 |
| "There is no category for these payments yet. Add one first." | `NO_CATEGORY_TEXT` (moved) | story 21 |
| "includes $46.67 interest or fees" | `includesInterestText(amount)` | story 66 |

**The rule.** `loanInterestView(input)` takes `{ loan, atMost, amount, interestText, chosenId, left, categories, info, marks, settings }`. `atMost` is the largest Loan part allowed (`TotalAmount`); `amount` is null while Amount is empty or not an amount; `left` is true once a field was left that makes the errors show: Amount or the interest field in F1, the interest field in F4. It returns:

| Field | Value |
| --- | --- |
| `shown` | True on an Account Loan (`startMode` is `account`), whichever Account pays. When false, every other field is empty and `interest` is 0. |
| `interest` | Minor Units; 0 for an empty field and for 0; null for text that is no amount or below zero (`evaluateAmountExpression` with `allowZero`). |
| `error` | In this order: the `amountMessage` text for null (shown when `left`); `INTEREST_ABOVE_PAYMENT_TEXT` when `amount` is known and smaller (shown when `left`); `NO_CATEGORY_TEXT` when a Category is needed and none of the Kind exists (shown at once). |
| `category` | Null, unless interest is above zero and the Loan has no interest Category and one can be picked. Then `{ kind, value, error }`: kind from `loanCategoryKind(loan, 'payment')`, `value` is `chosenId` while that Category is offered, else null; error `CHOOSE_CATEGORY_TEXT` while `value` is null. |
| `question` | Null, unless `amount` and `interest` are known, `atMost` is above zero and not too large, and `amount - interest` is above `atMost`. Then `{ text, fill }` from `interestToFit(amount, atMost)`; `fill` is `formatAmount(...)`, ready for the field. |
| `line` | `goesToLoanText(amount - interest)` when interest is above zero and `error` and `question` have nothing to refuse; else null. |
| `blocked` | True for a null interest, interest above the amount, a missing Category, or a question. It does not wait for `left`. |

**What is drawn, top to bottom.** `LoanInterestFields`: the interest field (`TouchedAmountField`, label `INTEREST_LABEL`), the line, the Category picker. `OverLeftButton` is separate, because it stands under the field that shows the question.

- The line is one `<p role="status">` that is always in the page and empty when there is no line, so a screen reader hears each change.
- Errors are tied to their field by `aria-describedby`, as `AmountInput` and `CategoryPicker` do already.
- The button is `type="button"`, `variant="outline"`, `h-auto min-h-9 max-w-full whitespace-normal text-left`, so its text wraps at 320 px. A press sets the text to `fill` and moves the focus to the interest field, in this order; it saves nothing. It is off while a save runs.
- No "optional" word and no helper text: the spec gives none.

| Test | Checks | Turns red when |
| --- | --- | --- |
| `loan-interest-form.test.ts` | Empty and 0 give 0 and ask no Category (9); "abc" and "-5" are refused (12); $880.00 of $880.00 gives "$0.00 goes to the loan." (10); $900.00 of $880.00 blocks before the field is left and shows the text after (11) | 0 asks for a Category; `blocked` waits for `left` |
| the same file | $880.00 with $320.00 left: question with $560.00; the same $560.00 when $100.00 is typed (29, 32); with $0.00 left there is no question (13) | `fill` is what is missing, $460.00; `atMost` zero is not looked at |
| the same file | Borrowed offers Expense, Lent Income (18); none of the Kind gives `NO_CATEGORY_TEXT` (21); an archived Category of the Loan asks nothing (27); a No-account Loan gives `shown: false` (3) | The kind is fixed; the check looks at offered Categories only |
| the same file | Yen without decimals, and a comma as decimal mark in the field, the line and `fill` (14) | `fill` is written with a point |
| `LoanInterestFields.test.tsx` | Press the button: the field holds 560.00 and has the focus, `onChange` was called once and nothing else (30, 98); field and picker have their names, error and status roles (99) | The focus stays on the button; the status element is drawn only with a text |
| `CategoryPickerClear.test.tsx` | The chosen chip pressed again clears with `onClear`, and keeps the choice without it; choosing it again under More keeps it | More calls `onClear` |
| `late-refusal-text.test.ts` | The refusal `interest-category-required` reads "Choose a category" | The case is left out: it reads as a failed save |

No money is written here, and nothing calls the new parts before F1.

## 12. F1: payment dialog (10 files)

**Regions**, Account Loan, top to bottom. A No-account Loan and the "Lend more" and "Borrow more" dialogs draw today's list, without the bold ones.

1. "Amount". Its error slot shows the question.
2. **The button**, only with the question.
3. **"Interest or fees in this payment"**, **the line**, **the Category picker** (only when asked).
4. "Deposit to" or "Pay from", "Date", the kept line, Cancel and Collect or Pay: as today.

| State | What the person sees |
| --- | --- |
| Opens, nothing waits | Both fields empty. No error, no line. Pay is off. |
| Opens, an Installment waits | Amount empty; the interest field holds the planned interest of the Installment this payment pays ($46.67). No error, no line. Pay is off (45). |
| Amount typed | Line "$833.33 goes to the loan."; Pay is on. While "8" is typed over $46.67, Pay is off and no error shows; it shows only once a field is left. At "88" Pay is on, as $88.00 is more than $46.67. |
| Interest cleared or 0 | No line, no Category; saved as today (8, 9). |
| First interest on this Loan | Picker with "Choose a category"; Pay is off until one is chosen (15, 20). No Category of the Kind: the text under the interest field; clearing the field turns Pay on (21). |
| Next payment | No picker: the Loan has its Category (16). |
| Loan part above what is left | The question under Amount, the button below it, Pay is off (29 to 32). No-account Loan: "Only $320.00 left", no button (33). |
| Settled Loan | "This loan is already settled." under Amount, no question, Pay is off (13). |
| Saving | Pay and the button are off. |
| Save failed | "Couldn't record the payment. Nothing was changed." under Amount; every typed value stays. The next change clears it. |
| Reopened | A fresh form, with the planned interest of the Installment that is soonest then. |

**Paths.**

| Path in `src/features/goals-loans/` | Change |
| --- | --- |
| `model/loan-payment-form.ts` | `LoanActionForm` gains `interestText` and `interestCategoryId`. `newLoanActionForm` gains a fourth argument `interestText: string`. The context gains `categories`. The view gains `interest: LoanInterestView \| null`, null in `more` mode. `refusalOf` passes `interest` (0 when it is null) and `interestCategoryId` to `planPayment`. On an Account Loan `amountError` is `interest.question.text` whenever there is a question, whatever `planPayment` refuses, a wrong date included; `above-remaining` itself gives no text there. `QUIET` gains `interest` and `interest-category-required`: `LoanInterestView` shows both. In `pay` mode `canSave` also needs `!interest.blocked`. |
| `hooks/use-loan-payment.ts` | Reads the Categories with `useCategories`. In `pay` mode the query joins `foldQueryStatus` beside the Loan and the Accounts, so the form shows only once they are read, and a failed read shows "Could not load this loan.". In `more` mode it is not waited for, and the context gets an empty list. The planned interest is that of the row `installmentPaid(rows.data?.waiting ?? [])` names; it follows the read until the person types in the field. `useLoanActionDialog` gains a last optional parameter `plannedInterest: MinorUnits \| null = null` and gives `newLoanActionForm` its text: `formatAmount(plannedInterest, info, marks)`, or empty for null. `use-loan-more.ts` does not change. `touch` is called when Amount or the interest field is left. `LoanActionWrite` gains optional `interest` and `interestCategoryId`, set in pay mode only; the Category is null unless it was asked. |
| `components/LoanPaymentDialog.tsx` | Regions 2 and 3, only when `view.interest` is not null and `shown`. It holds the ref of the interest field and gives it to both parts. |
| `__tests__/LoanPaymentInterest.test.tsx` (new), `__tests__/loan-action-model.test.ts`, `__tests__/LoanPaymentRefusals.test.tsx`, `__tests__/LoanPaymentKept.test.tsx`, `__tests__/loan-dialog-host.tsx` | Tests. `loan-dialog-host.tsx` gains a builder of the $880.00 Account Loan, `loan_interest_amount` in `rows()`, and a read of the Loan's `interest_category_id`. |
| `src/app/__tests__/PaymentFailures.test.tsx`, `src/app/__tests__/filed-return-loan-payment.test.tsx` | Tests. The Loan of `installmentLoanSeed` is a No-account Loan, so each new case adds statements that make it an Account Loan with an interest Category and planned interest. |

**Money writes.** Interest, its Category and the Loan's Category travel in the same input and the same batch as the amount (C3b), so each case ends as it does today.

| Case | Stored | The person reads | Test or reason |
| --- | --- | --- | --- |
| Storage refuses, then recovers | Nothing, then the payment once, with all parts | The save banner and the kept line; the dialog stays open with its values, then closes: "Payment recorded" | `LoanPaymentKept`: after the retry the row has $46.67 and the Loan its Category |
| The answer is lost | The payment once | "Payment recorded" | `PaymentFailures`: one row, one interest |
| The check after the save fails | Perhaps the payment, whole | The dialog closes; "Couldn't check if this payment was saved. Look at your payments before you record it again." | `PaymentFailures`: today's case with interest typed |
| The Loan is deleted before the retry | Nothing | "This payment was not recorded." | Today's test covers it: the refusal comes before any figure is read |
| The Installment is paid before the retry | The payment pays the next one, with the interest the person typed | "Payment recorded" | `loan-interest-kept` (C3b), planned again; the typed interest is never replaced |
| Another payment lowers what is left before the retry | Nothing | "This payment was not recorded. It is more than what is left on this loan." | `LoanPaymentKept` |
| Pressed again in the open dialog, or after reopening | One payment | Pay is off while the first is not settled | `LoanPaymentKept`: today's hold is by Loan, so the new fields change nothing |
| "Use here" in another tab | All or nothing | As today | One batch; this ticket adds no second write |

| Test | Checks | Turns red when |
| --- | --- | --- |
| `LoanPaymentInterest` | Pay $880.00 with $46.67: stored amount, interest, Category and the Loan's Category (1, 5 to 7, 15); the next payment asks nothing (16); the same on a Lent Loan, stored as Income (2); with "No account" (4) | The Category is not passed; the field hides with the Account |
| the same file | Empty and 0 store null, and no picker shows (8, 9); $880.00 of $880.00 leaves the balance (10); $900.00 refused (11); "abc" refused (12); no Category chosen or made at the start (19); picker missing or empty (20, 21); while the Categories are read there is no form, and when they cannot be read the dialog says "Could not load this loan." | Pay stays on; the Categories are handed on as an empty list |
| the same file | $320.00 left and $880.00: question, Pay off, press, field has $560.00 and the focus, nothing stored; Pay settles the Loan (29, 30). $8,800.00 stays refused (31). $100.00 typed: one press gives $560.00 (32). With a date in the future as well, the question still stands above its button | The press saves; `amountError` waits for `above-remaining` |
| the same file | Opens with $46.67 and no error (45); cleared and paid, the payment has no interest | The empty text falls back to the planned interest |
| `LoanPaymentRefusals` | No-account Loan: no field, "Only $320.00 left", no button (3, 33). Today's cases are No-account Loans and stay unchanged. New: an Account Loan reads the question; a settled Account Loan reads "This loan is already settled.", with no question and Pay off (13) | The rule reads the paying Account, not the Loan |
| `loan-action-model` | Yen and a comma mark (14); add-more mode has no interest | The mode is not checked |
| `filed-return-loan-payment` | Payment with interest dated in a filed period asks "Change a filed return?" | The created row has no Category |

**Walk** (desktop, 360 and 320 px): pay an Installment with its planned interest; a first interest with eight long Category names; the question and its button; all of it by keyboard in the order Amount, button, interest, picker, Account, Date, Pay; no sideways scroll (97, 98).

## 13. F2a: Loan editor, interest Category (10 files)

**Region.** "Count interest and fees under" (`CategoryPicker` with `label` and `onClear`) on every Account Loan, inside the "How it's repaid" part: directly after the Flexible or Installments choice, and on Installments between the payment field and the preview line. There, its error stands next to the field that causes it. A No-account Loan keeps "Count payments under" in its place and does not get this field.

| State | What the person sees |
| --- | --- |
| Nothing chosen | The chips, no error, no text. Save is on (19). |
| No Category of the Kind | "There is no category for these payments yet. Add one first." in muted text in place of the chips. Save is on. |
| Chosen, then pressed again | Cleared. |
| Cleared while a payment has interest | "This loan has interest or fees, so it needs a category." under the chips; Save is off (24). |
| Archived Category of the Loan | Shown as chosen; not offered on another Loan (27). |
| Saving, save failed, reopened | As the editor today; reopened, the stored Category is chosen. |

**What is cleared.** Lent or Borrowed changes: the interest Category, only when the direction differs from `form.direction`, because `SegmentedControl` also calls `onChange` when the chosen side is pressed again. "Didn't enter an account": the interest Category; it stays empty when the person goes back. Flexible: it stays (57).

**Paths** in `src/features/goals-loans/`: `model/loan-form.ts` (`interestCategoryId` in the form, `formFromLoan`, `startModePatch`), `model/loan-editor.ts` (the draft takes it from the form), `model/loan-messages.ts` (`INTEREST_NEEDS_CATEGORY_TEXT`, "This loan has interest or fees, so it needs a category."), `model/loan-errors.ts` (`problemText` gives it for `interest-category-in-use`; `slotOf` already puts all three Category problems in `category`), `components/LoanInterestCategoryField.tsx` (new), `components/LoanRepayFields.tsx`, `components/LoanBasicsFields.tsx` (the direction clears it); tests `__tests__/LoanInterestCategory.test.tsx` (new), `__tests__/loan-editor-harness.tsx` (gains an optional `sums`, handed to `buildLoan`), `__tests__/LoanEditorErrors.test.tsx`. `hooks/use-loan-editor.ts` stays as it is: it already hands on the Categories and the `sums`.

| Test | Checks | Turns red when |
| --- | --- | --- |
| `LoanInterestCategory` | Chosen, saved and shown again (17); Expense for Borrowed, Income for Lent (18); an archived one stays chosen on its Loan and is not offered on a new one (27) | The kind is fixed; the draft keeps the stored id |
| the same file | Cleared with a payment that has interest: the text, Save off (24); cleared without one: saves null | The draft keeps the stored Category, so the check never sees it cleared |
| the same file | Direction or start changed: null is saved (28); the chosen side pressed again keeps it; Flexible keeps it (57); a No-account Loan has no such field (3) | `startModePatch` leaves it; the direction is not compared |
| `LoanEditorErrors` | Each problem has its text in the `category` slot | The problem goes to `form` |

## 14. F2b: Loan editor, "You pay each time" (18 files)

**Region.** On an Account Loan with Installments, "You pay each time" (Lent: "They pay you each time") stands where the payment field stood: after "Every", before the interest Category. It is a `TouchedAmountField`, `id="loan-pay-each"`. The old field, "Recalculate" and the "Each installment is ..." line are gone on such a Loan, and unchanged on a No-account Loan (3, 36).

| State | What the person sees |
| --- | --- |
| Empty | Preview with even shares, as today (39). |
| $880.00 | "12 installments of $880.00, Jan 12, 2027 to Dec 12, 2027" (38). |
| $880.00, no Category | "Choose a category" under the picker; Save is off (40). The saved Loan had one and it was cleared: "This loan has interest or fees, so it needs a category." (24). |
| $833.36 | "Each payment must be at least $833.37 to pay back the loan."; Save is off; no preview (41). |
| 0 or no amount | Today's amount texts; Save is off; no preview. |
| Typing | Save is off at once; the text shows when the field is left. On text the person did not change, it shows at once: a new number of payments can make a saved $880.00 too small. |
| Uneven saved plan, only the name changed | No check, saves (42). The preview shows as today, "(last $913.37)" included. |
| Saving, save failed, reopened | As the editor today; reopened, $880.00 stands in the field. |

**What is cleared.** "You pay each time" becomes empty when Lent or Borrowed changes (only when the direction differs, as in F2a), with "Didn't enter an account", and with Flexible (28, 57). Going back does not refill it.

**The old value.** `monthlyPayment` and `monthlyPaymentIsManual` of an Account Loan with Installments are written as they are stored (null and false on a new Loan), by `buildLoan` and by `checkLoanEdit`. No screen shows them there. `withPlanPayment` and `paymentHint` do not run for such a Loan. The check `payment-invalid` of the old field runs only for a No-account Loan; on an Account Loan it comes from `payEachOf` alone. Every other Loan goes through `loanMonthlyPayment`, which gives null for a Flexible one, so an Account Loan turned Flexible still stores null. The condition is the same in both functions.

**Paths** in `src/features/goals-loans/`:

| Path | Change |
| --- | --- |
| `model/loan-form.ts` | `payEachText`; `formFromLoan`; cleared in `startModePatch`; new `planKindPatch`. |
| `model/loan-pay-each.ts` (new) | `payEachOf(form, info, marks)`: null for empty, else the amount or `payment-invalid`; the text for `payment-below-share` with `largestShare(BigInt(remaining), number of new Installments)`. |
| `model/loan-editor.ts` | The draft takes both from there; on an Account Loan the preview is null while the payment slot has a problem, on a No-account Loan it stays as today; `withPlanPayment` moves to `loan-pay-each.ts` for the line limit. `BuiltLoan` gains `payEachText: string \| null` (for `payment-below-share`) and `interestCategoryText: string` (for `interest-category-required`), also in the early return of `buildLoan`. |
| `model/installment-form.ts` | `planInstallments` passes `payEach`. |
| `model/loan-errors.ts`, `model/loan-messages.ts` | The text through `worded`; the two labels. `loanFormErrors` gains a last optional parameter `quietPayment = false`: when true the `payment` slot gets no text. `interest-category-required` reads `INTEREST_NEEDS_CATEGORY_TEXT` (F2a) when the saved Loan had a Category, else `CHOOSE_CATEGORY_TEXT`. `slotOf` already puts `payment-below-share` in `payment`. |
| `components/LoanPayEachField.tsx` (new), `components/LoanRepayFields.tsx`, `components/LoanBasicsFields.tsx` | The field; the old one only with `startMode` `none`; the direction clears it. |
| `hooks/use-loan-editor.ts` | Keeps whether the field was left, beside `touched`: the shared `TouchedField` type stays. It and `loan-editor-harness.tsx` pass the two texts of `BuiltLoan` in `worded`, and `quietPayment` true on an Account Loan while the field was not left and `payEachText` of the form differs from the one it opened with. |
| `src/domain/loans/loan-edit-check.ts` | The stored values, as above. This ticket may change this one domain file. |
| `__tests__/LoanPayEach.test.tsx`, `__tests__/loan-pay-each.test.ts` (both new) | Tests. |
| `__tests__/loan-editor-plan.test.ts`, `loan-editor-edit.test.ts`, `loan-editor-harness.tsx`, `LoanEditorFields.test.tsx` | They use the old field. **Changed expectation:** cases about it move to a No-account Loan; the Account Loan has no such field. In `loan-editor-plan`: a typed payment is manual and kept. In `loan-editor-edit`: the stored $333.33, the two cases of #690, the switch to 12 Installments, the three hint cases. In `LoanEditorFields`: the preview with "Monthly payment", "Recalculate", the label of a Lent plan. |
| `src/domain/loans/__tests__/loan-edit-check.test.ts` | **Changed expectation:** its Account Loan keeps the stored $250.00 where the test expects a new $600.00. The $600.00 case and the typed $123.45 case move to a No-account Loan. |

**Money writes** (F2a and F2b). The Loan save is one write with one key, planned in C3c: Loan, start row, waiting Installments and the Category of the payments.

| Case | Stored | The person reads | Test or reason |
| --- | --- | --- | --- |
| Storage refuses, then recovers | Nothing, then everything once | As a Loan save today; the editor stays open with its values | `LoanPayEach`: after the retry, 12 rows of $880.00 and the Category |
| The answer is lost | Everything once | As today | `loan-interest-save` (C3c) tests the "already stored" check with both new columns; no code here |
| The check after the save fails | Perhaps everything, never a part | As today | One batch; no code here |
| The Loan is deleted before the retry | Nothing | As today | The save is refused by the Loan row, before any new field is read |
| A payment is recorded before the retry | As today for a Loan that changed (`answerLoanEdit`) | As today | No code here |
| Pressed again, open or reopened | One set | As today | Same Loan id and key; the new fields are part of the Loan |
| "Use here" in another tab | All or nothing | As today | One batch |

| Test | Checks | Turns red when |
| --- | --- | --- |
| `loan-pay-each.test.ts` | $833.36 names $833.37; $200.00 over 3 names $66.67; yen; comma mark; empty is null | The last share is named |
| `LoanPayEach` | New Loan with $880.00: preview, 12 rows, interest $46.67 and $46.63 (34, 37, 38); label on a Lent Loan (35); empty: rows as today (39); no Category (40); too small (41) | `planInstallments` drops `payEach` |
| the same file | A typed $900.00 in the old field: a new name saves, $900.00 is still stored and nowhere on screen (36) | `buildLoan` writes null |
| the same file | 0 typed in the old field, then "from an account": no error, the preview shows, Save is on | The old check runs for every Loan |
| the same file | Saved $880.00, 12 changed to 6: the text shows at once, Save is off | Every payment error waits for the field to be left |
| the same file | Direction, start and Flexible clear it; the chosen side pressed again keeps it; Flexible keeps the Category (28, 57) | `planKindPatch` is not used; the direction is not compared |
| `loan-editor-edit` | A new name on an uneven plan saves (42) | The check runs on every save |
| `loan-edit-check.test.ts` | An Account Loan with Installments keeps both stored values through a changed plan; turned Flexible it stores null; a No-account Loan works them out as today | `checkLoanEdit` calls `loanMonthlyPayment` for every Loan; or keeps the stored values of a Flexible one |
| `LoanEditorFields` | No-account Loan: old field, "Recalculate" and hint as today (3) | The condition is the plan kind only |

**Walk** (desktop, 360 and 320 px, keyboard): new Borrowed Loan of the example; too small, then right; clear the Category; change to Lent and to Flexible; the last text wraps at 320 px.

## 15. F3: Loan page and Loans list (9 files)

- **Figures.** Paid or Collected, Balance Left, the percentage and the banner come from `LoanWithAmounts`, which counts Loan parts since C3a. No sum is made here.
- **"Interest and fees"** is a fourth box of the figure row, after "Original Loan", only when `interestPaid` is above zero (or too large to count). It counts posted payments only. With three boxes the row stays as it is; with four it is `grid-cols-2 sm:grid-cols-4`, so at 320 px there are two rows of two.
- **The notice on a Loan stored wrong.** `useFaultNotice` in `use-loan-page.ts` sums the full amounts of what waits, and `currencyBackText` compares that with what is left. It must sum `loanPartOf(moneyOf(row))`, else a Loan with a payment in another currency is told to press Respread for no reason.
- **Rows.** A payment or waiting Installment with interest gets the small line "includes $46.67 interest or fees" where a start row has its tax line. The amount stays $880.00. The line is text of the row, so a screen reader reads it with the row.
- **States.** While the Loan is read, the page is as today; the box and the lines come with the same read as the figures beside them, so none shows alone. Nothing is typed or saved here.
- **Loans list and totals.** No code: "To pay", "You owe" and "You're owed" read the same Loan part.

**Paths:** `src/features/goals-loans/model/loan-detail.ts` (`LoanDetailInput.interestPaid`, metric key `interest`), `src/features/goals-loans/model/loan-text.ts` (`INTEREST_AND_FEES_TEXT`), `src/features/goals-loans/components/DetailHero.tsx` (columns), `src/features/goals-loans/components/LinkedEntries.tsx` (`StartTaxLine` becomes one line part for both texts), `src/features/goals-loans/hooks/use-loan-page.ts` (the notice), and four tests.

| Test | Checks | Turns red when |
| --- | --- | --- |
| `src/features/goals-loans/__tests__/loan-detail.test.ts` (new) | With $46.67 the fourth figure is there; with zero there are three (64, 65) | The figure is always added |
| `src/app/__tests__/LoanDetail.test.tsx` | After one payment: Paid $833.33, Left $9,166.67, 8%, "Interest and fees" $46.67; with $9,166.67 forgiven, Paid plus Left plus forgiven is $10,000.00 (63). The row shows $880.00 and the line; a row without interest has no line (66). Lent says "Collected" | Paid sums full amounts; the line is tied to the kind only |
| `src/app/__tests__/LoansTotals.test.tsx` | "You owe $9,166.67" with 11 Installments of $880.00 waiting (67) | What is left sums the waiting amounts |
| `src/app/__tests__/LoanFaultNotice.test.tsx` | A Loan with a payment in another currency whose waiting Installments have interest and whose Loan parts add up to what is left: the notice does not name Respread | The notice sums the full amounts |

**Walk:** the page with three and with four figures, at desktop, 360 and 320 px, with an amount of nine digits.

## 16. F4: Loan section of the Entry editor (17 files)

**Regions.** All inside row 13, in this order: the Loan picker with its error, the button, "Interest or fees in this payment", the line, the Category picker. The rows around it do not move.

| Entry | What the person sees |
| --- | --- |
| Posted payment of an Account Loan | The picker, read-only as today, then the interest field with the stored interest or empty (81). |
| Ordinary Entry linked to an Account Loan | The field appears with the link, empty (84). Unlinking removes it and forgets what was typed; a Category is asked again, as today. |
| Loan with no interest Category | The picker as in the dialog; the choice is remembered on the Loan (83). |
| Loan part above what fits | The question under the Loan picker, then the button; Save is refused (85). It replaces "Only ... is left on ..., so this payment can be at most ..." on an Account Loan. With nothing that fits (`atMost` zero) there is no question and today's text stays. A No-account Loan and a forgiveness keep today's text. |
| Interest set to 0 or empty | The payment loses its Category on Save (23). |
| Locked waiting Installment, start row | "Change this on the Loan page."; no interest field (86). |
| No-account Loan, forgiveness, or a Loan not loaded yet | As today, with no interest field; the stored interest and Category are kept, also when another field is saved. |
| An Entry of a Closed Account | The editor is read-only, so no field can be saved; the stored interest and Category stay. |
| Loan in Recently Deleted | Cannot be reached: the app never deletes a Loan that has a recorded payment (story 93, ADR 0017). If it were stored so, a save is refused with "Your change to this payment was not saved." and the stored title, interest and Category stay. |

- **One view.** `loan.ts` exports `interestViewOf(slice, core, ctx, left): LoanInterestView | null`, the only call of `loanInterestView` here. It is null for every row of the last four lines of the table and while the Categories are not loaded. `validate` calls it with `left` true, `LoanSectionView` with its own `left`: a `useState` above its early returns, set by `onTouch` of the interest field, or true when Save put an error under `loanInterestAmount`. Leaving Amount alone does not show the error; Save does.
- **How much fits** (`atMost`): `paymentCap(one.remaining, own)`, where `own` is `clampedMinorUnits(loanPartOf(stored))` for a posted payment and 0 for a new link. So: what is left, plus the stored Loan part. Example: the only payment, $880.00 with $46.67 on a Loan of $833.33. Clearing the interest asks "Only $833.33 left. Is the other $46.67 interest or fees?".
- **Errors and focus.** The section's `validate` gives the question under its own key, `loanQuestion`, and the interest and Category errors under `loanInterestAmount`; a blocked view always gives one of them, so Save is refused also before the field is left. The question comes before `linkMessage` and `editMessage`, whatever they refuse, a wrong date included. The picker shows `view.question.text`, else `errors.loanId`, else the locked text; `errors.loanQuestion` is never drawn, so a question goes once the view has none. `errorTargets` is `{ loanInterestAmount: '#entry-loan-interest' }`, so an interest or Category error moves the focus to the interest field, also on a new link. For the question, `focusTarget` becomes `#entry-loan [role="combobox"]:not(:disabled), #entry-loan-interest`: on a saved payment the picker is off, so the focus goes to the interest field.
- **The filed-return question** needs no code of its own: `filedRowsOfSave` compares the stored row with the built one, and the built one now has the interest and its Category (C6).
- **Saving, save failed, reopened:** as the editor today; typed values stay after a failed save.

**Paths** in `src/features/entries/`:

| Path | Change |
| --- | --- |
| `model/sections/loan.ts` | The slice gains `interestText` and `interestCategoryId`. `fields` gains `loanInterestAmount`; `dirty`, `start`, `react` and `next` know it. `start` writes the stored interest with `formatAmount`, and leaves the text empty when it does not know the currency; a text that was not touched keeps the stored interest, so an empty start never clears it. `linkPatch` takes the Category from `paymentCategoryFor`, for a new link and for a saved payment of a known Account Loan, and sets `subcategoryId` to null on both. `writes` sends `interest` in `loan-pay`, and `loanInterestAmount` in `stored` and `next` of `loan-follow`; each of the two requests also carries `interestCategoryId`, null when none was chosen now. |
| `model/sections/loan-link-message.ts` | Both messages take the interest, an unreadable one as 0, and hand it to `planPayment` and `checkLoanRowEdit`. For a payment on an Account Loan they give no text for `above-remaining` and `above-limit` while the interest is unreadable: its own error refuses the Save. `interest` and `interest-category-required` give none either: the view shows both. |
| `model/entry-form.ts`, `model/entry-loan-form.ts` | `loans` of `EntryBuildContext` gains `Partial<Pick<Loan, 'interestCategoryId'>>`, and `buildLoanRowFromForm` gives it to `validateLoanRow` as `interestCategoryId` of `LoanRowContext` (C2c): so the Loan's archived interest Category passes on a new link and on a first interest. When the Loan is not found, a row with interest reads as `account`; without interest the Category decides, as today. `isLoanOnly` in `entry-loan-form.ts` also names `interest-invalid` (C2c). |
| `model/sections/section-model.ts`, `hooks/use-entry-lookups.ts` | The section context gains `categories?: readonly Category[]`, absent until loaded. |
| `hooks/sections/LoanSectionView.tsx`, `components/sections/LoanSection.tsx` | Draw the shared view of C7. Unlinking there clears both new fields of the slice. |
| `__tests__/loan-section-start.test.ts`, `__tests__/section-context-facts.test.ts` | The slice's new fields. |
| `src/app/__tests__/LoanSectionInterest.test.tsx` (new), `LoanSectionCap.test.tsx`, `LoanRowEdit.test.tsx`, `editor-linked-kept.test.tsx`, `editor-linked-edit.test.tsx`, `filed-return-loan-edit.test.tsx`, `LoanSectionLink.test.tsx` | Tests. The Loans in these files are No-account Loans, so each new case has its own seed: `startMode: 'account'`, an `accountId`, no `countedCategoryId`, and an `interestCategoryId` where the case needs one. |

**Money writes.**

| Case | Stored | The person reads | Test or reason |
| --- | --- | --- | --- |
| Storage refuses, then recovers | Nothing, then row, interest, Category, Loan's Category and Installments together | The save banner, as a linked save today | `editor-linked-kept`: with $46.67 |
| The answer is lost | Everything once | As today | `editor-linked-edit`: an edit of the interest only is found as saved, because C3c compares the interest and the Category |
| The check after the save fails | Perhaps everything, never a part | "Couldn't check if this payment was saved. Look at your payments before you record it again." | Today's test covers it; no new step |
| The Loan is deleted before the retry | Nothing | "Your change to this payment was not saved." for a stored Entry; "This payment was not recorded." for a new one | `editor-linked-edit`, with an interest edit |
| The payment itself is deleted before the retry | Nothing, and nothing stays unsaved | "Could not open the entry. Try again." in the editor; "Your change to this payment was not saved." does not show | `editor-linked-edit` |
| Another payment lowers what fits before the retry | Nothing | "Your change to this payment was not saved. It is more than what is left on this loan." | `editor-linked-edit` |
| The chosen Category is deleted just before the write | Nothing | The general text, as today; the live picker then asks "Choose a category" again | `loan-refusal.ts` does not change; no code here |
| Pressed again, open or reopened | One change | As today: the save is held by the Entry | Same key per Entry; no code here |
| "Use here" in another tab | All or nothing | As today | One batch |

| Test | Checks | Turns red when |
| --- | --- | --- |
| `LoanSectionInterest` | Add $46.67 to a posted $880.00: row, Category, Paid, Left and the last Installment follow (81, 82); asked for the Category, and the Loan keeps it, also after Undo of a payment (83, 88); 0 removes interest and Category (23) | `loan-follow` leaves out the Category; `linkPatch` keeps the stored one |
| the same file | Link an $880.00 Entry of "Groceries": with interest it gets the interest Category, without it none (84); unlinked again, no interest is saved | The old Category stays |
| the same file | The Loan of an $880.00 payment with $46.67 is in Recently Deleted (the app cannot bring this about): a new title is refused with "Your change to this payment was not saved."; the stored title, interest and Category stay | The Category alone decides how the Loan started |
| the same file | An Entry linked with interest to a Loan whose interest Category is archived is saved under it (27) | `interestCategoryId` is not handed to `validateLoanRow` |
| the same file | A new link above what is left, with a date before the Loan's start: the question stands above its button; a lower Amount takes both away | `linkMessage` comes first; the old `errors.loanQuestion` is drawn |
| the same file | A waiting Installment is locked and has no field (86); keyboard order and focus after the button (98, 99) | `isLockedRow` is not asked |
| `LoanRowEdit` | Clearing the interest above what fits asks the question; the button puts it back; nothing is saved before Save (85). On a Settled Loan, clearing the interest of an interest-only payment is refused with today's text | `atMost` leaves out the row's own Loan part; `above-limit` gives no text without a question |
| `LoanSectionCap` | Today's cases are No-account Loans and stay unchanged, forgiveness included. New: an Account Loan reads the question | The text changes for all |
| `filed-return-loan-edit` | Interest added, changed and removed in a filed period asks; only a title, or a payment without interest, does not (77, 78) | The patch leaves out the interest |
| `LoanSectionLink` | A No-account Loan has no interest field and links as today (3) | The field shows on every Loan |

**Walk** (desktop, 360 and 320 px, keyboard): add interest to an old payment; link an imported Entry; the question and its button; a filed period.

## 17. Main chunk

`npm run build:strict` on 2026-12-27: 646.77 kB. Limit 650.75 kB (640.75 + 10), so 3.98 kB is free for all 19 tickets. **The limit is never raised.** It measures the entry file only; a chunk beside it does not count.

**Measured again with the packages of #786:** 641.79 kB before the first ticket, 642.25 kB after C1a (+0.46). Later tickets compare with these.

In that build the Loan rules (`loan.ts`, `loan-edit-plan.ts`, `pay-plan.ts`), the Loan repositories, `counting.ts`, the CSV encoder, the Backup row specs, `CategoryPicker`, `TouchedAmountField` and the Loan and Entry editors each lie outside the entry file. The migrations and the column lists lie in it. The estimates follow from that; "none expected" still has a small reserve, because a build can move a shared module.

| Ticket | Estimate, kB | Sum  | What goes into the entry file                               |
| ------ | ------------ | ---- | ----------------------------------------------------------- |
| C1a    | 0.3          | 0.30 | the migration, the column lists, the reader of an Entry row |
| C1b    | 0.1          | 0.40 | none expected                                               |
| C2a1   | 0.05         | 0.45 | none expected                                               |
| C2a2   | 0.05         | 0.50 | none expected                                               |
| C2b    | 0.1          | 0.60 | none expected                                               |
| C2c    | 0.1          | 0.70 | none expected                                               |
| C3a    | 0            | 0.70 | none                                                        |
| C3b    | 0.1          | 0.80 | none expected                                               |
| C3c    | 0.1          | 0.90 | none expected                                               |
| C4     | 0.1          | 1.00 | none expected                                               |
| C5a    | 0.1          | 1.10 | none expected                                               |
| C5b    | 0.1          | 1.20 | none expected                                               |
| C6     | 0.1          | 1.30 | none expected                                               |
| C7     | 0.05         | 1.35 | none expected                                               |
| F1     | 0            | 1.35 | none                                                        |
| F2a    | 0            | 1.35 | none                                                        |
| F2b    | 0.05         | 1.40 | none expected                                               |
| F3     | 0            | 1.40 | none                                                        |
| F4     | 0            | 1.40 | none                                                        |

The sum is 1.40 kB of the 3.98 kB. **Every ticket runs `npm run build:strict` and notes the measured size**, also at its merge.

| Module that stays out | How | What would pull it in |
| --- | --- | --- |
| `loan-interest-problems.ts` (C2c) | Not exported from the barrel. `loan.ts` imports it, and goes with it into the shared chunk `loan-*.js`. The barrel does not pull `loan.ts` in: `package.json` marks scripts as free of side effects. | A use of a function of `loan.ts` in a module that loads at start |
| `loan-part.ts` (C2a1) | In the barrel, used by Loan modules only | `loanPartOf` in `entry-row.ts` or `entry.ts` |
| `counted-amount.ts` (C5a) | In the barrel, used by `counting.ts` and other modules outside the entry file | A use in `entry-row.ts` or `entry.ts` |
| `loan-interest-text.ts`, `loan-interest-form.ts` (C7) | Imported by path, never through `src/domain/index.ts` | An export from the barrel together with a use at start |
| `LoanInterestFields.tsx` (C7) | Imported by path, never through `src/components/domain/index.ts` | A use on a page that is not lazy |
| `loan-part-sql.ts` (C3a), `counted-amount-sql.ts` (C5a) | Imported only by repositories that are not in `scripts/main-modules-baseline.json` | An import in `entries-repository.ts`, `entry-columns.ts`, `entry-row.ts` or `sql-fragment.ts` |
| The new parts of the payment dialog, the Loan pages and the Entry editor (F1 to F4) | Those pages and dialogs are lazy | An import from the `index.ts` of the feature without `React.lazy` |

A module check that finds a new repository or feature module in the entry file is a fault of the ticket: mend the import, never the baseline.

**Check after C2c, done:** 642.25 kB, so +0.46 kB. The rule was: When C1a to C2c together measure above 0.7 kB, the ticket finds which of its Loan modules the entry file holds, and takes the import away that pulls it in, before C3a starts.
