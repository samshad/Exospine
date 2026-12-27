# The Custom Report counts Realized only

ADR 0028 gives every report one fixed **Counting Policy** and no picker, and names the **Custom Report** only as a possible later user of **Scheduled**; it does not decide. The Custom Report uses **Realized** everywhere: in the List, Breakdown, Compare and Trend views, in every total tile and in every CSV. `REPORT_POLICY` gains a `custom` entry; no screen, setting or **Saved Report** changes it. Waiting **Scheduled Entries** never appear, not even as rows.

It holds exactly the **Entries** that have an Income or Expense side (`sideOf`): Standard Entries, **Refunds** (they lower their side and keep the Refund mark), Loan Payments on a No-account **Loan** (ADR 0036) and loan rows that carry a **Category**. **Transfers**, **Balance Corrections**, Loan principal and payments on an Account-linked Loan never have a side (ADR 0004), so they are never listed. The Type choice "Income" / "Expense" follows the Category Kind.

Example: on the 15th someone checks "Groceries this month" against the bank statement. Next week's grocery order is not in it, and moving 500 from chequing to savings does not show up as a row that looks like spending.

Why: the Custom Report then agrees line by line with Summary, the Monthly Ledger, the Category report, the Entries totals and the tax figures.

## Considered Options

- **Scheduled.** Dropped: a waiting bill would count as spent, and the report would disagree with every other report.
- **Realized totals, but waiting rows in the List.** Dropped: the List would hold rows its own totals leave out.
- **List Transfers and Balance Corrections without counting them.** Dropped: a row that changes no total reads like spending.
