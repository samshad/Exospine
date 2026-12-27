# "Use here" always succeeds, and half-typed work is not carried over

Only one tab owns the data. A Parked Tab shows a full page with a "Use here" button and no read-only view. When the user presses it, the Active Tab finishes its saves and parks; anything still being typed in an open editor there is lost. If the Active Tab cannot finish saving (for example the disk is full), the new tab still takes over after the 3-second wait and shows how many changes could not be saved.

## Considered Options

- **Carry drafts across tabs.** Dropped: a lot of machinery for a rare case, and saved data is never at risk.
- **Block the handoff until saves finish.** Dropped: a stuck tab would lock the user out of their own data.
- **Read-only view in the Parked Tab.** Dropped: it would show data that may be stale while another tab is writing.
