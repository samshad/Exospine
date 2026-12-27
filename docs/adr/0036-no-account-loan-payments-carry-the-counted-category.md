# No-account Loan payments carry the Loan's counted Category

02 §4.4.17 says loan rows have no Category and stay out of category totals, but 02 §4.8.3 says a No-account Loan's payments count as spending or income. Each Loan Payment on a No-account Loan therefore stores the Loan's counted Category as its own Category, and counts in every Income or Expense total: reports, the Category report, Budgets and tax (ADR 0032). When the Loan's counted Category changes, the same write rewrites its payment rows. Payments on a Loan that went into an Account, and Principal rows, have no Category. In the Entry editor, picking a No-account Loan sets the row's Category to the counted Category, and picking any other Loan clears it.

Example: store financing for an e-bike, paid at $100 a month under "Transport". Without the Category on each payment, $1,200 a year of real spending would be missing from the Monthly Ledger and the Category report.

## Considered Options

- **No Category on the row; join the Loan wherever spending is counted.** Dropped: every report, filter, Category Merge and delete check would need its own loan join, and one missed join would quietly drop the spending.
- **Count them only in Budgets and tax (02 as written).** Dropped: spending reports would disagree with Budgets for the same month.
