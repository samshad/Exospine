# Paying the tax office is neither income nor expense

Without its own kind, the only way to write down a payment of the tax owed was as an expense (#706). Profit before tax then fell by the tax, and the next return listed the payment as a business cost.

## Decision

- **A new Entry kind, `tax-settlement`:** money out is a Tax Payment, money in a Tax Refund. It moves its Account and is in no other figure: no Side, no Budget, no return. It is above zero, Posted, on an Account, with no Category, tax, Goal, Budget, Loan or repeat. The net with tax in it therefore rises by the payment; before tax it is unchanged.
- **It names its filed period** in `entries.tax_filing_id` (migration `0442-entry-tax-filing`, nullable). An edit never changes the kind, side, Book or filing. "Paid" for a filing adds its Posted rows per currency, refunds taken off, whatever their Book; several payments and another currency are allowed.
- **Why a migration:** the kind alone needs none, but an older app would then accept the Backup, move the balance and show no Entry for it. With a new migration it refuses the file and touches nothing.
- **Unmarking the filing keeps the payment:** the money did move. Undo or Restore of the filing makes the link good again. The same return filed again takes the id of the unmarked filing while that is in Recently Deleted.
- **CSV carries the kind, not the link**, so the balance survives the round trip and the link is empty. No column was added.
- **Penalties and interest are a real cost** and stay an ordinary expense. So does income tax: this kind is only for the tax of the Tax page.
- **No saved row is rewritten.** A payment already saved as an expense changes only at the person's word.
- **"Make it a tax payment"** keeps the row, its amount and its Book; its Category, Budget link and one-time Due Date are cleared, and Undo puts all back or nothing.

## Not used

A Balance Correction says "I counted this Account" (ADR 0053), half a Transfer is a broken pair, and Principal is borrowed money.
