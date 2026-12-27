# Bulk actions skip and count what they cannot do

03 §2.3.1 makes bulk delete do nothing at all when the selection holds one Closed Account entry, and 01 §4.6 calls bulk edits all-or-nothing. 02 §4.4.10 already skips and counts items refused on their own. Every bulk action (Delete, Category, Account, Book, Copy to account) and "Restore all" in Recently Deleted therefore does what it can, skips the rest, and says how many were skipped, with one Undo for what was done. Example: you search "netflix", select all 26 matches and press Delete; one old match sits on a closed card. The toast reads "Deleted 25 entries. 1 on a closed account was skipped." with Undo.

The write of the eligible rows is still one all-or-nothing save: if that save fails, nothing is written. When no row is eligible, a warning toast explains why and offers no Undo, e.g. "Nothing deleted. Closed accounts are read-only history."

## Considered Options

- **Refuse the whole action (the 03 default).** Dropped: one stray row blocks the user from a 25-row clean-up, and the only fix is hunting for the row by hand.
- **Disable the button while any ineligible row is selected.** Dropped: same dead end, with less explanation.

## Consequences

What each action skips: Category and Account skip Transfers and Balance Corrections; Book skips Transfers; Copy to account skips Transfers, Balance Corrections and entries that are not paid; Delete and Restore all skip Closed Account rows and restore conflicts. Actions that need one currency (Account, Copy to account) are disabled with a hint when the selection spans several currencies, because no single target fits.

A skipped Entry cannot be copied, from a Closed Account either: the copy would be a row with no schedule.
