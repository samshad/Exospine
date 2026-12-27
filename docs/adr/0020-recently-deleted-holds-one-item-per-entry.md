# Recently Deleted holds one item per Entry, grouped by deletion

02 §2.15 says "one deletion that removes several things is one item". Read literally, a bulk delete of 25 Entries would be one item that can only come back whole. That rule is about an item and its children (a Category with its Subcategories and Saved Titles), not about a selection. So each Entry is its own Recently Deleted item, a Transfer is one item holding both halves, and items deleted in one action share a group. The page shows the group under "Deleted together · 25 entries" with "Restore all", and each item in it can still be restored alone. The Undo toast restores the whole group. Example: you bulk-delete 25 Netflix entries, then want only the March one back.

M2.4 defines one stored format and the restore checks for every item type that M2.2b and M2.3b need (entry, transfer, account, category with its Saved Titles, book), and builds the delete, restore and dialogs for entries and transfers only. Those later specs add their screens without changing the format.

## Considered Options

- **One item per delete action.** Dropped: getting one Entry back means restoring all 25 and deleting 24 again.
- **One item per Entry with no grouping.** Dropped: restoring a mistaken bulk delete would take 25 taps.
- **Define only the entry and transfer formats now.** Dropped: M2.2b and M2.3b would each reshape the shared format later.
