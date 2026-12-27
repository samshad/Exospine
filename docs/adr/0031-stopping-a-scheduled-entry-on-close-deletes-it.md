# Stopping a Scheduled Entry when its Account closes sends it to Recently Deleted

02 §4.3.7 says each Scheduled Entry on a closing Account is moved or stopped, but not what stopped means. "Stop" sends the waiting Entry (a Transfer: both halves) to **Recently Deleted**, so its series ends there. The close Undo brings it back once, with the close, the moves and the stops (02 §4.3.7). A later restore from Recently Deleted while the Account is still closed follows the restore rule of 02 §4.12.4: the restored Entry goes to Needs Attention with the reason "closed account".

Why: a cancelled bill is not a skipped one. Skipped means "I chose not to pay this time" and stays in the series' history; a card the user closed means the bill will never come from that Account again. Recently Deleted keeps it restorable without leaving a false "skipped" mark.

## Considered Options

- **Mark it Skipped with no next occurrence.** Dropped: history would show a payment the user skipped that they never meant to skip.
