# Asking about possible duplicates in a CSV import

A person imports January from the bank, and later January 15 to February 15. Bank rows carry no id, so the second file would save the overlap again. Import Check asks about such rows. This goes beyond 02 section 5.5.

**The rule.** A row without an id, in any format, is a possible duplicate when a saved Posted or Scheduled Entry has the same Account, date, amount and direction. In file order, each saved Entry answers for one row at most. The person chooses Skip or Save, for one row or for all, and cannot confirm while a row has no choice. A skipped row is as if the file did not have it. A choice belongs to the row and the Account it was made against.

## Considered Options

**Comparing the title** was rejected: people rename Entries, and a renamed Entry would then be saved twice without a word.

**Choosing Skip or Save beforehand** was rejected: either one acts on rows the person has not looked at. Two equal purchases on one day are real, and so is an overlapping file.

**Flagging equal rows of one file against each other** was rejected: a bank lists a purchase once, so two equal rows are two purchases.

## Consequences

A row whose date or amount differs from the saved Entry is not found. Duplicates that are already saved stay. Nothing changes in the CSV format or in saved rows.
