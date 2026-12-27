# Deletes never ask to confirm; Undo is the safety net

03 §2.3.2 gives the Entry editor a "Delete entry?" dialog, while bulk delete on the Entries list has none and shows Undo instead. 03 §5.11 defaults to keeping both. Every delete is already recoverable twice: a 5-second Undo toast, then Recently Deleted for 7 to 30 days. So Delete acts at once, everywhere. In the editor it closes the editor, drops any unsaved edits without asking "Discard changes?" (the same as M2.3's Archive), and shows "Entry deleted" or "Transfer deleted" with Undo. Example: you logged the same $4.50 coffee twice. Delete takes one tap, and Undo is there only if you slipped.

## Considered Options

- **Confirm in the editor, Undo on the list (the 03 default).** Dropped: two patterns for one action, and an extra tap on every single delete for something that is already recoverable.
- **Confirm and Undo everywhere.** Dropped: double friction with no extra safety.

## Consequences

Confirms stay only where a step cannot be undone: "Delete forever" and "Empty now" in Recently Deleted. Later specs keep their own warnings that are about something other than the delete itself, such as M4.1's "Change a filed return?".
