# A Saved Report keeps deleted records and follows merges

A **Saved Report** stores the ids of the **Accounts**, **Categories**, Subcategories and **Books** its **Entry Filter** chose. The SRS does not say what happens when one of them changes. The Entries filter's `cleanFilter` simply drops Goal and Loan ids that name no record; done to a Saved Report, "Groceries, last 3 months" would silently become "everything, last 3 months". So a Saved Report never widens silently:

- A **Closed Account** and an **Archived** Category or Book still match; their history counts. The panel lists them under "Closed accounts" and "Archived", so they can be picked too.
- An **Account Merge**, a Category merge and a Category level move rewrite the Saved Reports' ids in the same write, exactly as they do for Budgets, with duplicates removed when the target is already chosen.
- A real delete (in **Recently Deleted** or gone for good) leaves the id in place. It matches nothing and shows as a "Deleted account", "Deleted category" or "Deleted book" chip. It leaves the saved filter only when the user removes the chip and saves; a restore brings the name back. When a filter group is left holding only deleted items, the empty state says so and says what to do.
- Saved Reports, live or in Recently Deleted, never block deleting an Account, Category or Book.

Example: "Visa spending" follows "Old Visa" into "New Visa" on a merge. If the "Client X" Account is deleted by mistake, "Client X income" shows a "Deleted account" chip and no rows, not all income.

## Considered Options

- **Drop missing ids, like Goals and Loans.** Dropped: the report silently widens to everything.
- **Open the report empty with no explanation.** Dropped: a dead end; the person cannot tell why.
- **Block deleting a record a Saved Report uses.** Dropped: a report must never get in the way of tidying the books.
