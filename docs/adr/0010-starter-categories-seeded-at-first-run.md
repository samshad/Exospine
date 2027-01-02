# Starter Categories are seeded at first run with fixed ids

Status: accepted. ADR 0073 replaces "twelve flat": a new person now starts with 30 Categories and 242 Subcategories. The rest stands.

A Standard Entry needs a Category, and Category management arrives only in M2.3, so a new user needs some Categories from the start. Twelve flat Starter Categories (Expense: Groceries, Dining Out, Transport, Housing, Utilities, Health, Shopping, Entertainment, Other Expense; Income: Salary, Business Income, Other Income) are added once, in the same step that creates the Default Account when the Main Currency is first chosen (ADR 0001, ADR 0007). Each has a fixed id such as `cat-groceries`, so when Sync arrives two Devices merge them into one row instead of duplicating them, and a delete on one Device carries to the other. They are ordinary Categories: renamed, archived or deleted like any other.

## Considered Options

- **Seed in migration 0210 on every Device.** Dropped: migrations change table shape and should not hold user data.
- **Re-seed at startup whenever the Categories table is empty.** Dropped: a user who deletes every Category would get them back. Devices that finished first run before M2.1 (dev data only; no released users) reset their data once instead.
