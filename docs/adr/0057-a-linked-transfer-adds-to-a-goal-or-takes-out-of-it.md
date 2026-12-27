# A linked Transfer adds to a Goal or takes out of it

Amends [ADR 0033](0033-a-transfer-can-be-a-goal-contribution.md), under which a linked Transfer always adds. Moving money back from savings to chequing for the same Goal then raised Saved, could mark the Goal Reached and stop its repeating Contribution (#704).

## Decision

- **The person says which**, on the Transfer: "Add to goal" (already chosen) or "Take out of goal".
- **It is stored** in `entries.goal_takes_out` (migration `0332-goal-takes-out`, 0 or 1, default 0), the same value on both halves (ADR 0027). It has a meaning only beside a Goal on a Transfer. It stays on the row, unread, when the Goal link is removed or the Goal is deleted, so an Undo brings the right meaning back.
- **No saved row is rewritten.** A missing field reads as 0, in an old Backup or an old item of Recently Deleted. A Transfer back saved before still adds until the person changes it.
- **The CSV file gets no new column.** A take-out writes `goal_id` on its outgoing row only. It is read back as a take-out only when the file holds both rows of the pair, the Goal on the outgoing one and none on the incoming one. An older app brings such a Transfer in without its Goal.
  - An outgoing row alone in a file keeps its Goal and adds, so it counts nothing. A file filtered to the "From" Account therefore brings a take-out back as a Transfer that does not count for its Goal; its two filtered files, one after the other, end the same way, and Import Check names the lost link.
  - A row that joins a saved half takes the saved half's answer, and the saved half is never changed. An incoming row without a Goal takes the Goal of a saved take-out; beside a saved "add" it stays without one, and the lost link is named.
  - An import from 2026-12-19 to 12-25 could save a Goal on the outgoing half only. It counts nothing. When the file holds both halves, it is written without the Goal, or the file would say "take out". An app not updated still writes it, and the updated app then reads a take-out: accepted, because Import Check says "Transfers that take money out of a goal: N" for every take-out it will save.
- **Why a migration:** an older app refuses the newer Backup whole, so it never shows a wrong Saved.

## Not used

- **A guess from the Accounts.** A Goal has no Account, and people hold savings for one Goal in several places, so which way the money went says nothing sure about the Goal. A wrong guess would change Saved without a word.
- **The Goal on the outgoing half only**, which needs no migration. The Goal's list, the filter, deleting the Goal, the CSV import and a simple edit would all go wrong, the halves would disagree (ADR 0027), and rows like that from an old import count nothing today and would start to subtract.
