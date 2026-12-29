# The amount of a saved Loan can be corrected

Status: accepted (#707). Departs from 03 §2.5.15, which makes "Loan amount" read-only once a Loan that was put into an Account is saved.

With a payment on it a Loan can't be deleted either, so a typing mistake in its amount stayed for good.

## Decision

- **The amount of a saved Loan can be edited**, with or without an Account, down to what was already paid or forgiven less what was lent or borrowed later.
- **The first Entry and the waiting Installments follow in the same write.** Past payments stay as recorded.
- **A Closed Account is the limit.** It is read-only and its balance is frozen ([ADR 0015](0015-closed-accounts-leave-balance-totals.md)):
  - The amount is fixed while the Loan's first Entry stands on a Closed Account, or while the Loan went into an Account that is now closed.
  - While the first Entry stands on a Closed Account, lent or borrowed, where the money started and the currency are fixed too.
  - Other edits, such as the name, still save. The first Entry stays on the Closed Account, even when the Loan itself moves to another Account.
  - The save checks this again on the Accounts as they are then, so an Account closed in another tab counts.
- **The amount and the Start date are fixed while the Loan's start Entry is gone** (#700, `startRowGone`). A save would otherwise write them over a later "Borrow more" or "Lend more" Entry.
  - The start Entry counts as gone when the Loan's first Principal Entry has another amount than the one stored on the Loan, and was not created with the Loan (its `created_at` is not the Loan's).
  - Restoring the start Entry, or undoing its delete, keeps its `created_at`, so both fields can be edited again.
  - Other edits still save. The save checks the rule again, not only the form.
  - Accepted limit: a later Entry with exactly the Loan's own amount can't be told apart, so the Loan is edited as before.
- **Still locked once the Loan has money:** lent or borrowed, where the money started, the Account and the currency. The first Entry stays locked in the Entry sheet.
- **A balance counted after the start** is asked about as in [ADR 0053](0053-a-counted-balance-stays-counted.md).
- **Money lent or borrowed later** is still added on the Loan page, as its own Entry on its own date.

Example: a $5,000 Loan into Chequing was typed as $50,000, and $500 was paid. After the amount is corrected to $5,000, Chequing goes from $49,500 to $4,500 and $4,500 is left to pay.
