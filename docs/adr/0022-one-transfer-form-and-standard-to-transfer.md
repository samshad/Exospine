# One Transfer form, and a Standard Entry can become a Transfer

The SRS has two Transfer forms with different fields and wording: Transfer mode in the Entry editor (03 §2.3.2) and a Transfer dialog on Account details (03 §2.4.6). It also fixes an existing Entry's mode. The Entry editor in Transfer mode is the only Transfer form, at `/entries/new?mode=transfer&from=<accountId>`; Account details' "Transfer" opens it with From filled in. It has no Book control: each half takes the new-entry Book of its own Account (02 §4.2.4, §4.2.5).

An existing Standard Entry may switch to Transfer. It keeps its id and becomes the From half (or the To half if it was money in), the user picks the other Account, and its Category, Subcategory and Equivalent are cleared. Example: the most common logging mistake is a credit-card payment, "Chequing −$800", saved as an Expense, which counts it as spending; switching it to a Transfer to the Visa fixes it in place. Transfer to Standard is not offered: delete the Transfer and log a new Entry.

## Considered Options

- **Keep the Account details dialog.** Dropped: two forms for one thing drift apart in rules and wording.
- **Fixed mode on existing Entries (the 03 default).** Dropped: the only fix for the common mistake is delete and re-type.
- **Allow Transfer to Standard too.** Dropped: one half would have to vanish, and the user would have to choose which; delete and re-log is clearer.
