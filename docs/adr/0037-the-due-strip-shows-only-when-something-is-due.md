# The Due Strip shows only when something is due

03 §2.2.1 says the strip at the top of Overview appears "only when needed", but its states give "Bills current" when nothing is due and "No overdue payables" for a payables line. The **Due Strip** shows only when at least one **Scheduled Entry** in the Book scope is overdue or due today; otherwise it is hidden. It lists overdue items first, oldest first, then items due today (`compareWaiting`), three rows, then "+N more". A **Transfer** is one row, not two: the waiting rows come with both halves, and `transferUnits` (`src/domain/entries/transfer-units.ts`) groups them.

The "Bills current" and "No overdue payables" texts in 03 §2.2.1 are not used. A strip that appears only when something needs paying is a clear signal, while a permanent "all clear" bar would take the top of the page on most calm days. "Payables" is also accounting jargon, and wrong for income and Transfers that are due.

Example: Sam has rent scheduled and nothing is due this morning, so Overview has no strip. On the 1st, "Rent · due today" appears at the top.

## Considered Options

- **Show "Bills current" when bills are set up.** Dropped: owner decision, 2026-12-19.
- **Always show "Bills current".** Dropped: the top of the page would hold an all-clear line nearly every day, even for people who never schedule anything.
