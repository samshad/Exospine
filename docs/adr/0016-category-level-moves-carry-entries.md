# A Category's level move carries its Entries and Saved Titles

The SRS does not say what happens to past Entries when a Category changes level or parent. Each Entry stores both a Category and a Subcategory, so a move would otherwise leave old Entries under the old pair. When a Subcategory moves to a new parent, becomes a main Category, or a main Category becomes a Subcategory, every Entry and Saved Title naming it is rewritten to the new pair in one all-or-nothing save. That includes Entries on Closed Accounts, and each changed row gets a new change time so Sync carries the move to other Devices. Example: moving Coffee from Food to Drinks turns past "Food › Coffee" Entries into "Drinks › Coffee", so Coffee spending stays one line in reports wherever it is filed.

This looks like it contradicts the Kind switch rule (02 §4.5.2), where Entries are not rewritten. It doesn't: a Kind switch changes no Entry field, because Side is read from the Category. A level move changes which Category an Entry points to.

## Considered Options

- **Leave past Entries on the old pair.** Dropped: old Entries would point to a main Category that is no longer the Subcategory's parent, a broken pair that Sync repair (02 §4.5.7) would later move anyway, and reports would split one kind of spending across two lines.
- **Ask the user each time whether to move past Entries.** Dropped: no real-world case wants the split, and the extra choice adds friction.
