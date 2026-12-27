# Failure messages follow the Save Tracker

A tracked write that fails is still pending and is retried every 30 s, so the save banner is the one place that says so, and the screen shows no "Could not…" toast for it. The failure toast shows only when the change was not kept: this tab no longer owns the data, or the write never reached the tracker. Entry Save and Copy already work this way; M2.9 applies it to delete, archive, unarchive, close, purge, bulk actions and every Undo in `accounts`, `entries`, `categories`, `books` and `recently-deleted`. `RetryingSaveError` in `src/shared/lib/retrying-save.ts` is how a screen tells the cases apart.

## Considered Options

- **Drop a write that fails the same way every time (audit fix).** Dropped: the spec says no change is ever dropped.
- **Toast every failure.** Dropped: it said "Nothing was changed" about changes that then saved.

M2.9c (#307) applies the rule to the Save of the Category, Book and Saved Title editors, Account and Category reorder Done, Account merge, the Saved Titles switch and "Keep for"; Category merge and restore already followed it. `RetryingSaveError.settled` tells a screen when a retried change finally saved, so it can release a guard and show its usual text (Copy to account).

A write that deletes everything written after it (a Restore, Clear this Device) is tried once and never kept (#688). If it fails at the press it is dropped, the screen says so in plain words, and the person starts it again. Changes that were already waiting stay. A Restore waits until every follow-up step of a saved change has ended, and counts one still open after 5 s as unsaved.
