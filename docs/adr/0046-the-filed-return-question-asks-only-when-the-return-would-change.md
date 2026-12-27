# The filed-return question asks only when the return would change, and works with Tax off

01 §2.10, 03 §2.3.2 and 02 §4.9.12 warn on every save or delete of an **Entry** inside a filed **Tax Period**, and name only saving, deleting, bulk delete and restoring. We ask "Change a filed return?" when, and only when, a write changes a value the return uses on a **Covered Entry**: its date, amount, currency, tax, **Book**, **Side**, **Direction** or Posted status. Fixing a title asks nothing. Whether the Entry carries tax does not matter, because untaxed income is a figure on the return too.

One domain check compares the rows before and after the write, at the old date and the new date, and every write path calls it: new, edit, delete, Refund, convert, bulk actions, copies, restore, mark paid, loan payments and CSV import. A write on many Entries asks once. Undo never asks, because it puts the figures back. **Auto-pay** never asks, because nobody is there to answer. Restoring a **Backup** never asks, because it replaces the filings too. A move to another **Account** asks only when it changes the Entry's currency or its **Book**. 02 section 4.2 item 4 is the rule for any change of Account, so also a bulk move, and the Book is what that change means, not a second field in the sense of 02 section 4.4 item 10 (a bulk edit applies only the changed fields).

Converting an Entry to a **Transfer** is the one case that looks at the saved Entry alone, on its saved date, so changing the date on the convert form does not skip the question.

02 §4.9.1 says the Tax switch hides every tax part of the app. The report, the period tiles, the **Tax Chip** and the editor's filed-period banner hide with it. The question and the refusal to switch a **Category Kind** do not, because a filing is still on record. With Tax off, the refusal adds "Turn on Tax to see them."

Example: a freelancer has filed Q1. Fixing the typo "Offcie chairs" in March saves with no question; changing that Entry from 113.00 to 103.00 asks. The same happens if they turned Tax off last week.

## Considered Options

- **Ask on every save in a filed period (the SRS wording).** Dropped: "Saving changes that return" would be untrue for a title fix, and people stop reading a warning that is often wrong.
- **Ask only in the editor, delete and restore.** Dropped: importing last quarter's bank file would change a filed return with no word about it.
- **Stop asking while Tax is off.** Dropped: someone who turns Tax off for a day, edits March and turns it back on would have a filed return that no longer matches, and nothing would have said so.

## Consequences

The editor's banner still shows for any Entry in a **Business Book** dated in a filed period, so it says "Saving may change a filed return." The **Needs Attention** items of 02 §4.9.12, including the one for an **Auto-pay** that lands in a filed period, belong to M5.3.

Restore to another Account and Account Merge keep the Book. So Account Merge never asks, and Restore asks only because the Entry comes back into the return, whichever Account it goes to. The one place where a Book follows a moved row without the person choosing it is the close of an Account (#705).
