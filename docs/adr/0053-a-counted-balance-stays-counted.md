# A counted balance stays counted

A Balance Correction stores only a difference, so an older Entry that is added, changed or deleted afterwards moves the balance on the counted day (#702). The app now asks about it: "Keep balance" or "Use new balance".

## Decision

- **One watch, in one place, asked after the save.** For each open Account the app remembers its latest Balance Correction and the sum of Posted Entries dated before that day. When that sum moves, one strip asks. No write path changes, and ten old receipts are one question, not ten.
- **"Keep balance" writes a new Balance Correction** on the counted day. No saved row is changed (02 §4.3.10). "Use new balance" writes no Entry and only moves the watch on.
- **Only the latest count is kept.** Counts of 1,000 / 2,000 / 3,000 with 100 spent between the first two end as 1,000 / 1,900 / 3,000.
- **The same day never asks:** a correction has no time of day, so the app cannot know whether the count already held the Entry.
- **A count that matches writes no Entry**, so it moves the watch itself, and remembers what stood when the person counted. An older Entry that lands while that is being saved is still asked about.
- The watch lives in `device_preferences`, so it is neither synced nor in a Backup. An Account Merge and a Restore drop it.

## A count whose date is moved

Its amount stays, so the balance on the new day can differ from what was counted (#745). 1,000.00 is counted on 25 December, 50.00 was spent on the 23rd, and the count is moved to the 20th: the app would say 1,050.00 on the 20th. The same strip asks to keep 1,000.00 on the 20th, which leaves 950.00 today.

It asks only when the count is still the latest one, the Entries other than the count dated before the old day still sum to what was remembered, and the balance on the new day differs from the counted one.

## Missed on purpose

A false question is worse than a missed one. An open question goes without an answer when its count is deleted, when its date is edited while another change is still unanswered, or when the app reads while the Account is closed or the clock stands before the counted day.

After "Keep balance" the watch gets the id of the new row, so an older Entry that lands before the next read is asked about. A tie on `createdAt` starts the watch again without a question.
