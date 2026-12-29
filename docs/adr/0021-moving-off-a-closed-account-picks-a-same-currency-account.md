# Restoring or copying off a Closed Account goes to an Account the user picks

02 §4.12.4 sends a restored Entry whose Account is now closed to Needs Attention, which does not exist yet. 03 §2.7.6 and 02 §4.3.5 offer only the Default Account. Restoring onto the closed Account would change a frozen balance (ADR 0015), and the Default Account is often in another currency. So restoring an Entry whose Account is closed, and "Copy to account…" on a Closed Account Entry, both open a picker of open Accounts in the Entry's currency, with the Default Account preselected when its currency matches. They are refused only when no open Account in that currency exists, and then the item stays in Recently Deleted. Example: a deleted $60 USD gas Entry on a closed USD card restores to the user's open USD chequing, even though the Default Account is in CAD.

A Transfer with either half on a closed Account is refused ("Cannot restore transfer") and stays in Recently Deleted. Half a Transfer is a broken record, so there is no "restore open half only". Balance Corrections and Transfers are never copied, because a copied correction would make the target Account's balance wrong and a Transfer needs two Accounts.

An item whose parent (Account, Category, Subcategory or Book) is in Recently Deleted or gone for good is refused with OK only: "Restore the [parent] first, then restore this item." or "The [parent] was deleted for good, so this item cannot be restored." The delete guards keep a parent in place while something uses it, so this is rare on one device. The wider parent dialogs of 03 §2.7.6 ("Restore both", "Original account is gone") come with Sync (#34). A Budget, Goal or Loan is a link, not a parent: an Entry whose link is in Recently Deleted already offers "Restore both" or a restore without the link (when its Account is also closed, a Loan in Recently Deleted is refused with OK only).

A group's header reads "Deleted together · N entries", also when the group holds a Transfer (#142).

## Considered Options

- **Restore to Needs Attention (the 02 default).** Dropped for M2.4: the queue is not built, and the user has to fix the entry anyway.
- **Default Account only (the 03 dialogs).** Dropped: entries in any other currency would be stuck in Recently Deleted until they expire.

A restored Entry that goes to another Account keeps its Book, and so do the Entries of an Account Merge. A Book changes only when the person moves the Entry, or when a waiting Entry moves at the close of its Account (#705, ADR 0046).
