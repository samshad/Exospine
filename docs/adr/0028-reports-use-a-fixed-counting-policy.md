# Reports use a fixed Counting Policy; there is no picker

02 §4.16.2 says Summary works "using a Counting Policy: Realized (Posted only), Scheduled, Balance", but no screen in 03 has a control to choose one. We give each report one fixed policy, written once in `domain/reports`, and no screen, setting or report CSV lets the user change it:

- **Summary**: Income, Expense and Net use **Realized**. The information the **Scheduled** policy would add is shown on Summary's own waiting rows, "Overdue" and "Due later" (02 §6.12), each with money in and money out. Waiting Entries are never folded into Income, Expense or Net. So nothing 02 §4.16.2 lists is lost.
- **Monthly Ledger** and **Category report**: **Realized**.
- **Account Year ledger**: **Balance** (everything that moved the Account, Transfers and Balance Corrections included; 02 §4.3.12).

The **Scheduled** policy stays defined (ADR 0004) for later users such as Budgets and the Custom report, but no M4.2 screen uses it.

Why: someone matching a bank statement or preparing taxes needs "Expense" to mean money that really left, on every screen, every Device and every CSV, and to agree with the Overview and Entries totals, which are Realized.

## Considered Options

- **A Summary switch "Paid only" / "Include scheduled".** Dropped: the same screen would show two different "Expense" figures, and a downloaded CSV would not say which.
- **A synced setting every report follows.** Dropped: a report would silently disagree with the Overview and Entries totals.
