# A financed purchase carries its tax at the start of the Loan

Status: accepted (#710). Amends [ADR 0032](0032-loan-payments-count-in-tax-totals-with-no-tax.md).

A business that buys something and pays the store in parts may claim the tax on it at the purchase. Under ADR 0032 no Loan row had tax, so a Borrowed Loan with no Account had no place for it.

## Decision

- The tax belongs to the first **Principal** row that exists (date, then creation, then id) of a Loan that is Borrowed and has no Account, when the row is Posted, has no Account, is in a **Business Book** and has tax. Tax on any other Loan row counts nowhere.
- That row gives its **tax only**, as tax paid, on its date. Its amount counts nowhere. The same tax comes off the cost before tax once, so a period with the start and no payment shows a cost before tax below zero. Totals in full do not change.
- Its Category is the Loan's counted Category, read from the Loan and not stored on the row.
- The payments keep zero tax, as ADR 0032 says.
- Accepted: in a file changed by hand, with tax on a later "Borrow more" row, that tax starts to count once the start row is deleted.
- The row is a **Covered Entry** when it has tax.
- It uses the tax fields every Entry has: no migration, no change to the Backup or CSV format.

This replaces two sentences of ADR 0032: "A loan row never gets a Tax field or a tax amount" and "Principal and Forgiveness rows never count in the tax report" (Forgiveness rows still never do). It departs from 02 section 4.8.15.

## Considered

Keeping the cost before tax at the full amount and only adding the tax paid: over the whole Loan the cost before tax would be too high by the tax the business got back.
