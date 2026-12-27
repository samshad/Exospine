# Entry editor sections can claim core fields and add statements to the save

This extends ADR 0027. There, a section only patches the Entry fields it names and never writes core fields or other rows. A Loan Payment needs both. Picking a Loan turns a Standard Entry into a Loan Payment, which changes its kind and clears its Category. Paying a Loan, or editing an existing loan row (02 §4.8.11), also trims or reshapes the Loan's waiting Installments. So a section may now claim named core fields, and it may supply extra statements that run inside the editor's one transaction, under the same Save Tracker key and with the same toast. The Loan writes are built once in `domain/loans` and written by one repository function, which both the Loan page and the editor call.

## Considered Options

- **Hand off to the Loan pay dialog when a Loan is picked.** Dropped: editing an existing loan row in the editor would still need extra writes, and the user would lose the form they were filling in.
- **Save the Entry, then trim Installments in a second write.** Dropped: a failure between the two writes leaves the Loan's plan wrong.
