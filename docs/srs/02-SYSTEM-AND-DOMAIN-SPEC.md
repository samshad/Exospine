# 02 - System and Domain Spec

Exospine Finance. Technology-agnostic. Status tags show how settled each part was when this was written, as evidence only: **[COMPLETE]** settled in full, **[PARTIAL]** settled in part, **[STUB/PLANNED]** decided in outline only. Every item is built regardless of tag.

---

## 1. Overview and Glossary

Exospine Finance is a web-only, English-only personal and small-business finance tracker. Users record money in and out per account, split it into Books (Home plus business Books), plan with budgets, goals and loans, report by period, and compute indirect tax (HST, VAT, GST, Sales Tax) for filing. Data lives in the browser and syncs between devices through the user's own Google Drive. There is no server database; a small server only holds the Google login. The app never converts between currencies and never fetches exchange rates. CSV is the only export format (PDF deferred).

Settled owner decisions, stated as rules:
- Money is stored as whole minor units. Never floating point.
- No currency conversion. Totals are per currency. Transfers only between same-currency accounts. There is no Exchange Rate entity and no exchange-rate feature.
- Entry dates are civil dates (no time zone shift).
- Web only. English only. CSV only.
- Schema changes are additive only after launch.
- There are no existing users to migrate. The owner's own data needs a one-time import (see Open Questions).
- Use only the app's real concepts. "Book" is the only split-of-finances concept; there are no departments.

### Canonical terms

| Term | Meaning |
|---|---|
| Entry | One recorded or scheduled movement of money in an account (or, for loan rows, in no account). |
| Account | A place that holds entries in exactly one currency. |
| Default Account | Built-in fallback account. Never closed, deleted or merged away. |
| Primary Account | The open account preselected for new entries. Device-only choice. Cannot be closed while primary. |
| Closed Account | Permanent read-only history. |
| Book | Which part of finances an item belongs to: Home (built in) or a business Book. "All Books" is a view. |
| Category / Subcategory | Two-level label for what an entry is for. The word "group" is not used. |
| Category Kind | Income or Expense. Decides an entry's Side. |
| Side | Whether an entry counts as Income or Expense. |
| Direction | Inflow or Outflow on an account. |
| Refund | A non-zero entry whose Direction opposes its Category Kind; reduces the total on its Side. |
| Money | Exact amount in one currency, whole minor units. |
| Main Currency | Display-only home currency. |
| Equivalent | Optional typed amount in another currency, for reference only; never calculated. |
| Transfer | Two linked entries (halves) between two same-currency accounts. |
| Balance Correction | Entry that brings an account to a counted balance. |
| Scheduled Entry | Entry waiting to be paid or skipped. Schedule kinds: Upcoming (one-off), Repeating (paid by hand), Subscription (auto-paid). |
| Entry Resolution | Marking a scheduled entry paid or skipped, advancing its recurrence, with optional Undo. |
| Budget | Spending cap (Expense) or earning target (Income) over a period, one currency, one Book. |
| Category Limit | Optional per-category cap inside a Budget. |
| Goal | Savings target fed by linked entries. No Book. |
| Loan | Money lent or borrowed, one currency, one Book. |
| Tax Rate | Named reusable rate (for example "HST 14%"). |
| Tax Period / Tax Filing | A date range for totals / the record that a return was submitted for it. |
| Tax switch | One synced setting showing or hiding every tax feature. |
| Saved Title | Text rule that auto-fills category on a new entry. |
| Saved Report | Named Entry Filter plus view settings. |
| Entry Filter | Conditions narrowing a list of entries; never changes entries. |
| Counting Policy | Which entries count in Income, Expense and Net: Realized, Scheduled, Balance. |
| Recently Deleted | Holding area for deleted items (7, 15 or 30 days). |
| Needs Attention | Queue of entries with a broken link or state the user must resolve. |
| Device | One browser holding its own copy of the data. |
| Sync | Automatic row-by-row merge between Devices through Google Drive. |
| Delete marker | Permanent record that an item was deleted, so Sync removes it everywhere. |
| Backup / Safety Backup | Dated snapshot of all data and synced settings / automatic one made before a risky action. |
| Large-deletion brake | Sync guard that pauses an incoming sync that would delete an unusually large number of items. |
| Erase All Data / Clear This Device / Start Again | Remove everything everywhere / remove from this Device only / put this Device's data back and resume Sync. |
| Workspace | One of five main areas: Overview, Entries, Accounts, Plan, Reports. |

---

## 2. Core Entities and Fields

Conventions. Every entity has a stable text ID. "Created at" and "Updated at" are UTC milliseconds; entities that lack one say so. "Date" is a civil day (year-month-day). "Time of day" is whole seconds since midnight, 0 to 86,399. "Money" is whole minor units, stored unsigned; Direction gives the sign. Required = must be present; otherwise optional.

### 2.1 Book [COMPLETE]
Purpose: split money into Home and business Books.

| Field | Meaning | Type | Required | Default |
|---|---|---|---|---|
| Name | Display name | text | yes | none |
| Kind | Personal or Business | choice | yes | Business for user-created |
| Colour | Display colour | whole number | no | none |
| Icon | Icon name | text | no | none |
| Sort order | Manual order | whole number | yes | 0 |
| Is default | True only for Home | yes/no | yes | no |
| Is archived | Hidden from pickers | yes/no | yes | no |

Local rules: Home is seeded, built in, never archived or deleted, and is the default Book for anything without one. Unrecognised kind codes read as an "unknown" fallback and are never written.

### 2.2 Account [COMPLETE]

| Field | Meaning | Type | Required | Default |
|---|---|---|---|---|
| Name | Display name (trimmed) | text | yes | none |
| Account type | Checking, Savings, Credit card, Cash, Digital wallet, Investment, Other | choice | yes | Other |
| Last 4 digits | Optional identifier, shown "Name ••1234" | text | no | none |
| Currency | Currency code, upper case | text | yes | none |
| Default Book | Hint for the Book of new entries | link to Book | no | none |
| Colour | Display colour | whole number | no | none |
| Sort order | Manual order | whole number | yes | 0 |
| Is default | True only for the Default Account | yes/no | yes | no |
| Is closed | Permanently read-only | yes/no | yes | no |

Local rules: see 4.3 and 4.13.

### 2.3 Category (main category and subcategory) [COMPLETE]

| Field | Meaning | Type | Required | Default |
|---|---|---|---|---|
| Name | Display name | text | yes | none |
| Kind | Income or Expense | choice | yes | none |
| Parent category | Set only for a subcategory | link to Category | no | none (main category) |
| Colour | Display colour | whole number (alpha-red-green-blue) | no | none |
| Icon | Icon name | text, up to 64 | no | none |
| Emoji | Emoji | text, up to 64 | no | none |
| Sort order | Manual order | whole number | yes | 0 |
| Is archived | Hidden from pickers; history kept | yes/no | yes | no |

Local rules: categories are shared by all Books. One level of subcategory only. See 4.6.

### 2.4 Entry [COMPLETE]
Purpose: the core ledger row.

| Field | Meaning | Type | Required | Default |
|---|---|---|---|---|
| Account | Account holding the entry | link to Account | yes, except loan kinds | none |
| Category | Main category | link to Category | yes for standard entries; none for transfer and balance correction | none |
| Subcategory | Must belong to the Category | link to Category | no | none |
| Kind | Standard, Transfer, Balance correction, Loan principal, Loan payment, Loan forgiveness | choice | yes | Standard |
| Direction | Inflow or Outflow | choice | yes | none |
| Status | Posted, Scheduled, Skipped | choice | yes | Posted |
| Amount (whole minor units) | Unsigned, zero or more, at most 2^53 - 1 | whole number | yes | none |
| Currency | Must equal the account's currency | text | yes | account currency |
| Occurred date | Paid day once posted; planned day while scheduled | date | yes | today |
| Time of day | Optional time | whole number | no | none |
| Title | Up to 500 characters | text | no | empty |
| Note | Up to 5000 characters | text | no | empty |
| Book | Book of the entry | link to Book | yes | Home (a missing value always reads as Home) |
| Tax Rate link | Tax Rate the snapshot came from | link | no | none |
| Tax label | Snapshot of the rate's label | text | no | none |
| Tax rate (thousandths of a percent) | Snapshot; 14.975% is 14,975 | whole number | no | none |
| Tax amount (whole minor units) | Tax contained inside Amount | whole number | no | none |
| Tax is hand-entered | Tax typed by hand | yes/no | yes | no |
| Equivalent amount (whole minor units) | Reference amount in another currency | whole number | no | none |
| Equivalent currency | Currency of the reference amount | text | no | none |
| Transfer group | Shared by the two halves of one Transfer | text id | no | none |
| Loan | Linked Loan | link | no | none |
| Goal | Linked Goal | link | no | none |
| Manual Budget | Manual Budget the entry was put on | link | no | none |
| Excluded Budgets | Automatic Budgets this entry is kept out of | list of Budget links, up to 100 | no | empty |
| Schedule kind | Upcoming, Repeating or Subscription | choice | only if scheduled | none |
| Due date | Day the scheduled entry was meant to be paid; kept after payment | date | no | none |
| Repeat every | Interval count, 1 to 1000 | whole number | no | none |
| Repeat unit | Daily, Weekly, Monthly, Yearly | choice | with Repeat every | none |
| Repeat end date | Last allowed occurrence | date | no | none (no end) |
| Next occurrence created | The next repeat already exists | yes/no | yes | no |
| Series | Groups occurrences of one repeating schedule | text id | no | none |
| Series date | The series' own date when this occurrence was moved alone; empty means its Due date | date | no | none |
| Series day | Day of month 1 to 31 the series falls on when its own date lacks that day | whole number | no | none |

Local rules: see 4.1, 4.2, 4.4, 4.5, 4.12. Entry ID: letters, digits, dash, underscore, up to 64 characters.

### 2.5 Entry Attachment [PARTIAL]
Purpose: metadata for a file stored in the user's Google Drive. The file never lives in the CSV or the local data.

| Field | Meaning | Type | Required | Default |
|---|---|---|---|---|
| Entry | Owning entry | link | yes | none |
| Drive file ID | Where the file lives | text, 10 to 128 | yes | none |
| File name | Up to 255 | text | yes | none |
| Media type | Up to 127 | text | yes | none |
| Size in bytes | 0 to 10 GiB | whole number | yes | none |

Local rules: up to 50 per entry; ordered oldest first; follows its entry into Recently Deleted; cannot be added, changed or removed on a Closed Account. Upload flow is an open question.

### 2.6 Budget [COMPLETE]

| Field | Meaning | Type | Required | Default |
|---|---|---|---|---|
| Name | Display name | text | yes | none |
| Currency | One currency | text | yes | none |
| Book | One Book | link | yes | Home |
| Budget kind | Automatic (rules decide) or Manual (only entries put on it) | choice | yes | none |
| Side | Expense or Income | choice | yes | none |
| Amount (whole minor units) | Whole-budget limit or target | whole number | yes | 0 |
| Limit mode | Fixed amount or Percentage (applies to Category Limits) | choice | yes | Fixed |
| Period unit | Daily, Weekly, Monthly, Yearly, Custom | choice | yes | none |
| Period length | Every N units, at least 1 | whole number | yes | 1 |
| Start date | First day | date | yes | none |
| End date | Empty means open-ended (custom range) | date | no | none |
| Accounts | Accounts that count (Automatic) | list of links | no | all |
| Included categories | Categories that count | list of links | no | all |
| Excluded categories | Categories that do not count | list of links | no | none |
| Scope opt-ins | Count Balance Corrections; count loan entries; count Goal deposits | three yes/no | yes | all no |
| Colour | Display colour | whole number | no | none |
| Is pinned | Shown on Overview | yes/no | yes | yes |
| Is archived | Hidden; history kept | yes/no | yes | no |
| Sort order | Plan order | whole number | yes | 0 |

### 2.7 Budget Category Limit [COMPLETE]
Fields: Budget (required), Category (required), Limit amount (whole minor units, optional), Limit share (basis points, 100 = 1%, optional). Exactly one of the two limit fields is set. One limit per category per Budget. Share is capped at 100,000 (1000%). No Created at.

### 2.8 Goal [COMPLETE]

| Field | Meaning | Type | Required | Default |
|---|---|---|---|---|
| Name | Display name | text | yes | none |
| Currency | One currency (upper case) | text | yes | none |
| Target amount (whole minor units) | Savings target, zero or more | whole number | yes | none |
| Target date | Optional deadline | date | no | none |
| Colour, Icon, Emoji | Display | whole number, text, text | no | none |
| Is pinned / Is archived / Sort order | As Budget | yes/no, yes/no, whole number | yes | yes / no / 0 |

Local rules: no Book. Linked entries may sit in any Book.

### 2.9 Loan [COMPLETE]

| Field | Meaning | Type | Required | Default |
|---|---|---|---|---|
| Name | Display name | text | yes | none |
| Loan direction | Lent or Borrowed | choice | yes | none |
| Principal (whole minor units) | Original amount | whole number | yes | none |
| Currency | One currency | text | yes | none |
| Book | Book at creation | link | yes | Home |
| Start mode | Put into an account, or Not from any account | choice | yes | none |
| Account | Required for "put into an account" | link | conditional | none |
| Plan kind | Installments or Flexible | choice | yes | none |
| Installment count | At least 1 | whole number | for Installments | none |
| Installment interval count / unit | Every N days, weeks, months or years; N at least 1 | whole number, choice | for Installments | none |
| First due date | First installment | date | for Installments | none |
| Monthly payment (whole minor units) | Suggested payment | whole number | no | none |
| Monthly payment is hand-set | Typed by user | yes/no | yes | no |
| Counted category | Category used when payments count as spending | link | no | none |
| Source, Product, Note | Free text | text | no | none |
| Colour, Icon, Emoji | Display | whole number, text, text | no | none |
| Is pinned / Is archived / Sort order | As Budget | yes/no, yes/no, whole number | yes | yes / no / 0 |

### 2.10 Tax Rate [COMPLETE]
Fields: Name (required), Label (required, for example "HST"), Rate (thousandths of a percent, zero up to but not including 100%, required), Is default (no), Is archived (no), Sort order (0). Up to three decimals (14.975).

### 2.11 Tax Filing [COMPLETE]
Fields: Period start, Period end, Filed date (all dates, required; start not after end), Tax label (optional), Book (optional; must not be archived), Note (optional). No Created at.

### 2.12 Saved Title [COMPLETE]
Fields: Pattern (required, trimmed), Match mode (Contains or Exact, required), Category (required, a main category), Subcategory (optional, must belong to that category), Sort order (0).

### 2.13 Saved Report [PARTIAL]
Fields: Name (required, trimmed), Filter (an Entry Filter with view settings, required), Sort order (0). The filter's contents are stored; reading and validating them is specified with the reports.

### 2.14 Custom Currency [COMPLETE]
Fields: Code (2 to 10 upper-case letters or digits; unique), Name, Symbol, Minor digits (whole number 0 to 8). No exchange rate field.

### 2.15 Recently Deleted Item [COMPLETE]
Fields: Item type (Entry, Transfer, Account, Category, Book, Budget, Goal, Loan, Tax Rate, Tax Filing, Saved Report, Attachment), Item ID, Title, Amount (optional), Currency (optional), Payload (the primary row plus child rows), Deleted at (UTC ms). One deletion that removes several things is one item.

### 2.16 Needs Attention Item [COMPLETE]
Fields: Entry, Reason (one of six), Resolved (no), Flagged entry's updated-at (optional). Unique per Entry + Reason.

### 2.17 Synced Setting [COMPLETE]
One row per setting key, merged per setting; untouched defaults have no row. Allowlist (all synced):

| Setting | Default | Allowed values |
|---|---|---|
| Tax switch | off | on/off |
| Main Currency | none set | 2 to 10 letters or digits |
| Recently Deleted retention (days) | 30 | 7, 15, 30 |
| Automatically pay Upcoming | off | on/off |
| Automatically pay Repeating | off | on/off |
| Automatically pay Subscriptions | on | on/off |
| Mark as paid on original day | off | on/off |
| Custom number format | off | on/off |
| Thousands separator | "," | one character, not a digit or sign |
| Decimal mark | "." | one character, not a digit or sign |
| Currency symbol first | on | on/off |
| Short number format | none | none or "compact" |
| Percentage precision | 0 | 0 to 2 |
| Clock format | system | system, 12-hour, 24-hour |
| First day of week | system (-1) | -1 to 6 |

A bad stored value reads as its default; unknown keys are refused on write. There is no Books on/off setting.

### 2.18 Device Preference [PARTIAL]
Never synced, never restored: theme mode (Light, Dark, System), accent (Emerald default, Slate, Gold, Indigo), density (Comfortable default, Compact), layout and display toggles, Primary Account, device name, account tie. Contents beyond this list are not specified.

### 2.19 Delete Marker [COMPLETE]
Fields: Entity type, Item ID, Deleted at (UTC ms). Never removed. Merged across Devices.

---

## 3. Relationships

- Book 1..* Entry. Budget, Loan and Tax Filing name a Book. Account may name a default Book.
- Account 1..* Entry. Entries of a Closed Account stay forever.
- Transfer = 2 Entries sharing one transfer group: Outflow on source, Inflow on target. A group never holds more than two halves.
- Category 1..* Subcategory (one level). Entry names Category and optionally a Subcategory under it.
- Loan 1..* Entry (principal, payments, forgiveness, waiting installments). Loan may name one Account and a counted Category.
- Goal 1..* Entry (deposits and withdrawals).
- Budget 1..* Entry through manual membership (Manual) or through rules (Automatic); an entry may exclude individual Automatic Budgets.
- Budget 1..* Category Limit. Budget lists Accounts and Categories by link.
- Saved Title -> Category (+ optional Subcategory).
- Tax Rate 1..* Entry (entry keeps a copy of label and rate).
- Tax Filing covers entries by date, optionally by Book and label.
- Entry 1..* Attachment; Entry 1..* Needs Attention Item (one per reason).
- Recurrence series: occurrences share a series.
- Recently Deleted Item bundles a primary row plus children (transfer: both halves; category: subcategories, Saved Titles, Category Limits; budget: limits; goal: its scheduled entries; entry: attachments).

```
Book ----< Entry >---- Account
 |           |  \          \__ (Transfer: 2 halves, one group)
 |           |   \__ Loan / Goal / Budget(manual) / Tax Rate
 |           |
 |           +--< Attachment      +--< Needs Attention Item
 |
 +----< Budget >---< Category Limit >---- Category >---- Subcategory
 +----< Loan                              ^
 +----< Tax Filing                        |
                         Saved Title -----+
Shared by all Books: Account, Category, Goal, Saved Title, Tax Rate,
Saved Report, Custom Currency, Recently Deleted.
Per Book: Entry, Budget, Loan. Tax Filing: optional Book.
Integrity is enforced by the app's own rules, not by cascading deletes.
```

---

## 4. Financial and Business Rules

### 4.1 Money, rounding and currency [COMPLETE]
1. Money is whole minor units plus a currency code. 12.34 in a two-decimal currency is 1234. JPY has 0 decimals, KWD 3. All decimals come from one table of currency exponents; custom currencies declare theirs (0 to 8).
2. Maximum stored amount is 2^53 - 1. Larger is refused.
3. Rounding is "half away from zero" and happens only in named places: tax calculation, percentage shares, budget percentage limits, installment splitting, Monthly equivalent. Never silently elsewhere.
4. Amounts in different currencies are never added, compared or converted. Every total, balance and report is per currency.
5. An Entry's currency equals its Account's currency. A Link (loan, goal, budget) is valid only if the target exists and shares the entry's currency.
6. Equivalent amount and Equivalent currency come as a pair, are typed by the user, and never change the Amount or any total.
7. Currency codes are stored and compared upper case.
8. Main Currency changes display only (bare symbol, listed first). It never changes which entries count or any account's currency. A blocking prompt asks for it before the first entry; nothing is saved until the user confirms. Until set, display uses the Primary Account's currency, else the Default Account's currency. It is independent of the Primary Account.
9. An Account's currency can be changed only while nothing references the account (entries, budgets, loans, Recently Deleted items). Otherwise close it and open a new one.
10. If a synced entry lands on an account whose currency has changed, it goes to Needs Attention (reason: account currency changed).
11. Fees are ordinary expense entries in a Fees category, amount typed by hand, never calculated.

### 4.2 Books scoping [COMPLETE]
1. Home is built in, never archived or deleted. Business Books are user-created, any number, and may be archived (archiving clears the default-Book hint on accounts pointing to it; archived Books are hidden unless asked for).
2. A Book can be deleted for good only if no live entry, budget, loan or tax filing and no Recently Deleted item uses it.
3. Book is independent of Account: a business card may hold Home purchases.
4. New entry Book: the account's default Book if active; else the Book being viewed if active; else Home. When an entry's account changes, its Book follows the new account only if the entry's Book was merely the old account's default, or the old account had no default Book and the new one does.
5. Each half of a Transfer takes its own account's Book.
6. Budgets count only entries in their own Book. Goals have no Book. A Loan belongs to the Book chosen at creation; each payment may be in any Book. Tax Filings cover business Books only.
7. Book scope forms: all Books, one Book, all Books except one. An entry with no Book is Home everywhere (budgets, lists, filters, reports).
8. Book controls (tabs, pickers, All Books view) are visible only while at least one active business Book exists. There is no setting for this.
9. Categories, accounts, Saved Titles and tax rates are shared across Books.
10. "Last-used business Book" = Book of the most recently changed entry in an active business Book.

### 4.3 Accounts, balances and Balance Correction [COMPLETE]
1. Balance = sum of Posted entries on the account: Inflow adds, Outflow subtracts. Scheduled and Skipped never count.
2. Name is required (trimmed). Default Book must exist and not be archived.
3. The Default Account is created on first launch, has the fixed id for the Default Account, and can never be closed, deleted or merged away. It may be a merge target.
4. The Primary Account cannot be closed while it is primary. It is a device-only setting.
5. Closed Account: read-only. No new entries (except imported history), no edits that move entries off it except via copy, no Transfer touching it, no attachment change, no Balance Correction. Existing entries may be viewed or copied to the Default Account. Closed accounts are not offered in pickers. An entry on a Closed Account that arrives by Sync is flagged in Needs Attention.
6. Closing is permanent: no reopen. Closing is refused for the Default Account. Closing an already closed account is refused.
7. Closing uses a plan: every scheduled entry on the account is either moved to an open account of the same currency (not closed, not the same account, not the other half's account) or stopped. Plan and close are saved in one step. An Undo reverses the close, the moves and the stops once.
8. Delete an Account only if open, not Default, and empty: no live entries (including transfer halves), no live scheduled entries, no budgets or loans using it, and no Recently Deleted item naming it (bin entries and transfers may be purged to clear it). Delete goes to Recently Deleted.
9. Account Merge: source and target must differ, be open, and share a currency; Default cannot be the source. Transfers between the two are deleted (both halves, with delete markers). Other entries move to the target; budgets, loans and Recently Deleted copies are repointed. Goals are not affected (they have no account). Source is removed.
10. Balance Correction: the user enters the real counted balance and a date. The app writes one Balance Correction entry for the difference (Inflow if real is higher, Outflow if lower), dated on the chosen date, with no category. If the figure already matches, nothing is written. Refused on a Closed Account. The amount is never edited by hand; only its date and note can be edited. To change it, delete and correct again.
11. Balance Corrections are excluded from Income, Expense and tax totals and from budgets unless a budget opts in.
12. Account year view: month-end balance per month of a year; highlight lowest and highest months.

### 4.4 Entries and Transfers [COMPLETE]
1. Amount is zero or more. Direction is Inflow or Outflow. Currency is required. Dates must be real civil dates. Time is within one day.
2. Account is required for every kind except loan kinds. Account must exist, share the entry's currency, and be open (for new entries) unless the entry already uses it.
3. A Standard entry needs a Category. Transfer and Balance Correction have none. The Category must be a main category and live; an archived Category or Book is allowed only if the entry is already on it, or in history import. A Subcategory must belong to the Category under the same rule.
4. Loan kinds need a Loan. Loan, Goal, manual Budget and Tax Rate links, when set, must exist.
5. Equivalent amount and currency are a pair.
6. Transfer: two different open accounts, same currency, one Outflow half on the source and one Inflow half on the target, sharing one group. Both halves are edited and deleted together. A Transfer with a half on a Closed Account is read-only. A Transfer may be scheduled and then waits unpaid until its date; otherwise it counts as moved. Transfers are excluded from Income and Expense totals and from budgets.
7. Moving one entry or one half to another account checks only that the target is open and the same currency; Category, Book and links are not re-checked.
8. Refund: a non-zero entry whose Direction opposes its Category Kind reduces the total on its Side. An entry on a main category of another kind keeps its Side; the Side never flips.
9. Delete an entry: it goes to Recently Deleted (one Transfer half takes the other half; attachments are bundled).
10. Bulk edit: all items are written in one step; if one item is refused nothing is written. Items refused on their own (deleted since, or other fields changed since the draft) are skipped and counted. A bulk edit applies only the changed field(s) to the stored row (category/subcategory, or account/Book/clear tax), keeping everything else as stored.
11. Remove from Budget: for a Manual Budget clears the link; for an Automatic Budget adds the Budget to the entry's Excluded Budgets.
12. Undo of bulk edit or remove restores old values stamped newer; rows edited or deleted since are left alone. Delete shows a 5-second Undo.
13. Duplicate and multi-select actions: Duplicate, Edit, Delete; for Closed-Account entries, "Copy to Default Account".
14. List order: date newest first; then timed entries by time (untimed after); then creation time; then ID.
15. Search text: all words required (space, "&&" or "AND"); alternatives with "||" or "OR"; a typed amount prefix matches the amount; dates like "march 10 2026" or a year; decimal mark follows the user setting; at most 20 terms; case-insensitive including accented letters.
16. Entry Filter options combine with AND across kinds and OR within a kind: status (paid, unpaid, skipped); entry types (normal = Standard or Transfer never scheduled; Upcoming, Repeating, Subscription; loan; Balance Correction); categories (any of, or not in); subcategories (narrow only their own category); Books (all, one, all but one); inclusive date range; amount range in each entry's own currency; Budget, Goal and Loan links (any of, or none); posted only; tax above zero; words in title or note; accounts; Side; Direction.
17. Posted totals, per currency: Income = Inflow minus Outflow on income categories; Expense = Outflow minus Inflow on expense categories (refunds net off). Entries without a Category (Transfers, loan rows) do not appear in category totals. Scheduled and Skipped never count. Balance Corrections are excluded from category and report totals; in plain list totals they appear only as separate "correction in/out" lines when the filter shows them.
18. Needs Attention entry that lives on a Closed Account may be moved to the Default Account when currencies match.
19. History import may place entries on Closed Accounts, archived Categories and archived Books; their closed or archived state is kept.

### 4.5 Categories [COMPLETE]
1. Kind must be Income or Expense. A Subcategory's Kind equals its parent's. Parent must be a main category (one level); a category with subcategories cannot become a subcategory; no self-parent.
2. Changing a main category's Kind changes its subcategories too. Entries are not rewritten. Refused if entries that would switch Side sit in a filed Tax Period (the message lists the periods).
3. Archiving a main category archives its subcategories. Unarchiving a subcategory unarchives its parent.
4. Archived categories are hidden from pickers; new entries cannot use them; Saved Titles pointing to them are skipped; an archived subcategory is dropped from a Saved Title match (the main category still applies).
5. Delete for good is refused while the category has subcategories or is in use (live entries, loans, budgets, limits, Recently Deleted items). Delete to Recently Deleted carries subcategories, Saved Titles and Category Limits.
6. Category Merge: source and target exist, differ, share Kind and level (main into main; sub into sub under any parent), and the target is not one of the source's subcategories. Moves entries, Category Limits, Budget include/exclude lists, Loan counted category, Saved Titles and Recently Deleted payloads. Subcategories whose names match (case-insensitive, trimmed) join the target's; others move under the target. Limits meeting on one category are summed (in percentage mode shares are recomputed and capped). Overlapping include/exclude keeps the target's own setting. The source is deleted with a delete marker and no Recently Deleted item.
7. Repair after Sync or restore: orphan subcategories go under the single live, unarchived main category their entries name (else become main); parent loops are cut; every subcategory sits directly under its top main and takes its Kind. After a merge, an entry's deleted subcategory is cleared when its parent exists.

### 4.6 Budgets [COMPLETE]
1. An entry counts toward a Budget only if all hold: same currency; date inside the period (inclusive); same Book; not a Transfer; Category Kind matches the Side (category-less entries count by Direction); Balance Corrections only if the opt-in is on; loan entries only if the opt-in is on, or the Loan counts as spending and the entry is a loan payment; Goal-linked entries only if the Goal-deposit opt-in is on; the entry does not exclude this Budget.
2. Manual Budget additionally requires the entry be linked to it. Automatic Budget additionally requires: Category not excluded; in the include list if any; Account in the account list if any.
3. Side Expense counts outflow on expense categories; Income counts inflow on income categories. Refunds reduce the count, which can go below zero.
4. Validation: name and currency required; amount zero or more; period length at least 1; start date valid; end not before start; Book exists; accounts exist and match currency; include and exclude lists exist and do not overlap.
5. Period "every N units" limits: days 1000, weeks 500, months 100, years 10. A custom range with no end runs to the last representable civil date.
6. Progress: counted amount; Remaining = limit minus counted (below zero = over); days left (through the last day; none if open-ended) and days elapsed. History: last N periods, current first. Status bands: 0-74% normal, 75-99% warning, 100%+ over (shown with icon and text, not colour alone).
7. Category Limits: one per category per Budget; exactly one of amount or share. A parent's limit counts its own entries plus its subcategories'; a subcategory's limit counts only its own entries.
8. Percentage limits are a share of the parent's limit money (or of the Budget amount for a main category or when the parent has no limit). Switching a Budget between Fixed and Percentage converts every limit so its meaning is preserved (half away from zero; zero divisor gives zero; over-cap stored as cap).
9. Monthly equivalent of a repeating cost: daily x 365.25, weekly x 52, monthly x 12, yearly x 1 per year; divide by the interval count, then by 12; rounded to the nearest unit. Missing or unknown repeat counts zero.
10. Archived Budgets are hidden; pinned, non-archived Budgets appear on Overview, grouped by Book. Delete goes to Recently Deleted with its limits.

### 4.7 Goals [COMPLETE]
1. Saved = Posted entries linked to the Goal in the Goal's currency: Inflow adds, Outflow subtracts. Remaining = Target minus Saved, never below zero. Reached when Saved is at least Target. Contribution count = number of those entries.
2. Name and currency required; Target at least zero; Target date valid if given.
3. Recurring contribution: a repeating scheduled entry linked to the Goal. It stops (no next occurrence) when the Goal is reached, unless it has an end date; the stop is reported.
4. Delete to Recently Deleted moves the Goal's scheduled entries with it; Posted and Skipped entries keep the link. Delete forever unlinks every entry still linked to the Goal. Archived Goals are hidden with history kept. Pinned and sort as Budgets.

### 4.8 Loans [COMPLETE]
1. Loans are not accounts and have no negative-balance pretend account. An account balance moves only for money that really moves in a real account.
2. Direction Lent or Borrowed; Principal at least zero within the maximum; currency required; Book exists and is not archived.
3. Start mode "put into an account": needs an open account in the loan's currency; no counted category. Start mode "not from any account": no account; payments count as spending (Borrowed) or income (Lent) in budgets and tax. Never when money went into an account. There is no separate per-loan spending switch.
4. Creating writes a Principal entry on the start date (Lent = Outflow, Borrowed = Inflow), with the account when put into an account. For Installments it also writes waiting payment entries from the first due date on the interval; the remaining total is split evenly (nearest whole share), the last takes the rounding.
5. Started = sum of Principal entries (else the Principal). Paid = sum of loan payments. Forgiven = sum of forgiveness entries. Remaining = max(0, Started - Paid - Forgiven). Settled when Remaining is zero. Only Posted entries in the loan's currency count.
6. Payment direction: Lent loans receive Inflow; Borrowed loans pay Outflow. Forgiveness and Principal follow the same sides.
7. Record payment and pay installment: amount above zero; not above Remaining (overpayment refused); paid date not in the future; account optional. Paying less than planned adds the shortfall to the last waiting installment (or leaves it owed if none); paying more trims the last waiting installments (one that reaches zero is removed; if the loan settles, all are removed).
8. Forgive: forgives everything left, deletes every waiting installment, writes one forgiveness entry. Borrow/lend more adds a Principal entry, raising Started (Flexible loans).
9. Each loan action has an Undo that removes what it created and restores installments; it fails if already undone or a row changed since.
10. Respread: deletes waiting installments and writes a new even set over what is left.
11. Editing a payment, forgiveness or borrow-more entry changes only amount, date, account, title, note. Refused if locked (the start entry; a waiting installment, which is edited on the loan), amount not above zero or too big, date before the start entry, or the edit would take the loan below zero. After a payment or forgiveness edit the waiting installments follow; after a borrow-more edit they stay.
12. Archive hides and unpins. For Installments it deletes waiting installments for good and stores their count; Flexible loans keep scheduled payments. Unsettled archived loans still count in what is owed. Restore pins again; with "turn plan back on" and enough left it spreads Remaining over the stored count from the first due date, otherwise the plan becomes Flexible.
13. A loan with entries can be archived but not deleted; delete is refused while live entries or Recently Deleted items name it.
14. Totals per currency, split Lent versus Borrowed, per account, with unsettled counts. Soonest due payment per loan (none for Flexible).
15. Tax never applies to loan principal or payment rows.

### 4.9 Tax [PARTIAL]
Data layer settled; reports and UI planned.
1. The Tax switch (default off, synced) shows or hides every tax part of the app. It has no effect on Books. With it off, tax data is kept as written.
2. Tax applies to Standard entries in any Book, including Home, Income or Expense. It never applies to Transfers, Balance Corrections or loan rows.
3. Per entry: No tax, Included tax, or Custom percent. The tax is inside the Amount; the Amount is never changed and is the real amount moved, so balances match bank statements.
4. Formula: tax = Amount x rate / (100 + rate), rounded half away from zero. Pre-tax = Amount minus tax. Rates carry up to three decimals; rate range 0 up to but not including 100.
5. Each taxed entry snapshots label and rate. Changing a Tax Rate never rewrites old entries.
6. A rate requires a tax amount. A tax amount without a rate is valid only if marked hand-entered. Tax must be between 0 and the Amount. Changing the Amount with a rate set recomputes tax; with a hand-entered tax and no rate, tax is kept while it fits.
7. Tax Rates: one default at a time (setting a new default clears the others); an archived rate cannot be default; delete is refused while live entries or Recently Deleted items use it.
8. Tax Period: calendar month, quarter, year, or custom whole-day range.
9. Tax summary per currency and per label: Collected (tax on Income side) and Paid (tax on Expense side); Net = Collected minus Paid. Counts Posted Standard entries plus loan payments on "not from any account" loans. Refunds reduce the side they sit on. Without a Book filter only business Books count; Home tax is recorded but never in a return.
10. Report layout (notebook style): taxed income, non-taxed income, combined income, expenses, tax collected, tax paid, net owed.
11. Tax Filing covers an entry when: entry date is inside the period; Book matches the filing's Book (or the filing has none); label matches (or either has none); and the entry is in a business Book.
12. Effects of a filing: editing a covered entry, or Sync delivering one, raises a "filed tax period" Needs Attention item; a Category Kind change that would move covered entries is refused.
13. Tax Filings go to Recently Deleted when deleted. Filing covers business Books only.

### 4.10 Scheduled and recurring entries, Entry Resolution [COMPLETE]
1. Waiting windows: overdue (before today), due today, upcoming (after today). Lists sort by due date, then occurred date, then ID.
2. Mark paid: posts the entry (both halves of a Transfer). Paid date = today, or the due date if kept and not after today; a future paid date is refused. A different positive paid amount may be entered; the next occurrence keeps the planned amount unless the user chooses "from now on". Loan installments are paid only through loan rules.
3. Skip: status becomes Skipped, counts in no total, keeps its due date, and the next occurrence is made the same way as for mark paid.
4. Next occurrence is made only if the entry repeats, the next is not already made, and the next date is not after the repeat end date. It counts from the series date. Month steps stop at the last day of the month (Jan 31 monthly goes to Feb 28, or Feb 29 in a leap year); the series keeps its anchor day, so Feb 28 goes on to Mar 31.
5. Undo of mark paid or skip: returns rows to Scheduled with old dates and removes next occurrences it made. Refused if any row changed since, an account is now closed, or a next occurrence has attachments or Needs Attention items.
6. Auto-pay pays scheduled entries due today or earlier for each schedule kind whose switch is on (defaults: Upcoming off, Repeating off, Subscriptions on). Catch-up pays a repeating entry period by period when several periods behind, at most 3660 periods per series per run and at most 50 passes. Entries on a Closed Account, in an archived Book, or with an archived Category or Subcategory stay scheduled (either half of a Transfer counts).
7. "Mark as paid on original day" setting makes auto-paid entries take their due date as the paid date.
8. Editing a waiting entry moved to a new date makes it due on that date. For a repeating waiting entry, "this one only" keeps the series where it was; "this and later" moves the series to the new date. The series day preserves a 31st or similar day.
9. An overdue unpaid entry is offered one-tap Mark Paid on Overview.

### 4.11 Needs Attention [COMPLETE]
1. Six reasons: missing account; missing category; missing Book; closed account; account currency changed; filed tax period.
2. Only "closed account" and "filed tax period" may be left as is. The other four must be fixed or the entry deleted. The choice applies on every Device.
3. Fixes: reassign account (the entry keeps its ID so attachments stay); change the entry's currency to its account's currency (a new amount may be entered; no rate applied); reassign Category/Subcategory; reassign Book; delete to Recently Deleted (clears the flag). Resolved rows are kept with a newer stamp. For closed account with matching currency: move to Default Account.
4. Checks run after merges, restores, Sync and the entry editor's save: structural problems on all live entries, context problems on candidate entries. Rows whose entry is gone resolve automatically. No flag is raised for an epoch reset or a brand-new Device.

### 4.12 Recently Deleted and delete guards [COMPLETE]
1. Deleting copies the item (with children) into Recently Deleted, removes the live rows, and writes a delete marker kept forever.
2. Retention 7, 15 or 30 days, default 30, synced. Shortening purges expired items on the same sync and writes delete markers; lengthening never drops items early. Normal expiry is computed locally and writes no marker.
3. Items show only while the live record does not exist (a Transfer shows only when both halves are gone).
4. Restore is a newer edit: rows return stamped at least 1 ms after the delete marker so the restore wins everywhere. Children restore too. Batch restore is all or nothing. Restored entries whose account or Book is missing or closed, or whose currency no longer matches, go to Needs Attention.
5. Delete forever and Empty now remove items and write delete markers so every Device removes them.
6. Purging an account's bin entries and transfers removes those items only (a transfer goes whole).
7. References inside Recently Deleted payloads block deletes elsewhere (Account, Category, Loan, Tax Rate, Book).
8. Delete guards: Home never deleted or archived; Default Account never deleted, closed or merged away; Book needs no live or bin use; Category needs no subcategories and no live or bin use; Account must be empty and open; Loan needs no live entries or bin item; Tax Rate needs no live entries or bin item; Goal and Budget may always go to Recently Deleted (links on entries are cleared).
9. Merge clean-ups: bin transfers between two merged accounts are retired; category IDs in bin payloads are rewritten to the surviving category.
10. Integrity is enforced by app rules, not by cascading deletes. Orphans arriving by Sync go to Needs Attention.

### 4.13 Account close and merge
See 4.3 rules 6 to 9.

### 4.14 Saved Titles, title auto-fill [COMPLETE]
1. Matching is case-insensitive and trimmed. Exact beats Contains. Among Contains the longer pattern wins; ties go by sort order, then created time, then ID. Rules on archived Categories are skipped; an archived Subcategory falls back to the main Category.
2. Learning: when an entry is saved with a title and category, the rule with the same pattern (case-insensitive) is updated, else a new Contains rule is created. Blank titles and archived categories are ignored. On an edit, nothing is learned unless the title or the Category changed.
3. Suggestions while typing: rules whose pattern contains the text; those starting with the text first, then newest sort order.
4. Validation: pattern required; mode Contains or Exact; Category must be a main category; Subcategory must belong to it.

### 4.15 Attachments
See 2.5. Metadata only; ordered oldest first; blocked on Closed Accounts; bundled with the entry in Recently Deleted; many per entry.

### 4.16 Saved reports and report rules [PARTIAL]
1. A Saved Report stores a name and an Entry Filter plus view settings; it syncs across Devices; reordering assigns 0..n-1. It can feed a dashboard widget. Last-used filters are remembered per screen.
2. Summary (all accounts): Income, Expense, Net, Lent, Borrowed, Upcoming, Overdue over a chosen period, per currency, using a Counting Policy: Realized (Posted only), Scheduled, Balance.
3. Reports planned: flexible report (period x Book x category x account), breakdowns (category, account, Book, month, quarter, year, tax rate), comparison (month vs month, year vs year, Business vs Home), trend; monthly notebook ledger (Day, Description, Account, Pre-tax, Tax paid, Tax collected, Total; Pre-tax or Total mode); category report (3, 6 or 12 month lookback; Spending/Income; current vs rolling average); account year ledger.
4. Every report and list has a CSV download (entries flavour and summary flavour). Suggested file name pattern: `HST_2026-Q3_all-books.csv`.

### 4.17 Custom currencies [COMPLETE]
Code 2 to 10 letters or digits; minor digits 0 to 8; changes refused while in use; delete refused while referenced (a usage summary lists reference kinds).

### 4.18 Date handling [COMPLETE]
1. Accounting dates are civil dates; no time zone is ever applied. Optional time of day is whole seconds since midnight.
2. Created, updated and deleted instants are UTC milliseconds.
3. Period boundaries (Tax Periods, Budgets, loan schedules, repeat end dates) are civil dates.
4. There is no per-entry time zone. The default date for a new entry is "today" in the user's current zone, editable.
5. Number, clock and first-day-of-week display follow the synced settings in 2.17.

---

## 5. External Integrations and Sync

### 5.1 Google login [COMPLETE]
1. A small stateless server runs only the login routes: start login, callback, refresh, sign-out. It has no database, never sees entry data, and keeps no state except one encrypted cookie in the user's browser.
2. Start: random state and a PKCE challenge stored in a 5-minute cookie (HttpOnly, Secure, SameSite=Lax); redirect to Google with offline access, always showing account chooser and consent. Optional hint of the tied account id (max 254 characters).
3. Scopes: sign-in identity (openid, email), the Drive app-data folder, and Drive per-file (needed for Attachments).
4. Callback outcomes (never an error page of its own): user cancelled -> home with reason "cancelled"; bad or missing state or code, no refresh token, or any error -> "failed"; either Drive scope not granted -> "scopes" and the app stays Local only; success -> refresh token encrypted into an HttpOnly cookie valid 400 days, redirect home.
5. Refresh (called by the browser for each access token): same-origin only (else 403); no or undecryptable cookie -> 401 and cookie cleared; Google "invalid grant" -> 401 and cookie cleared; any other Google failure -> 502 with cookie kept; success returns an access token, its lifetime as given by Google, email and the stable account id; response is never cached; a rotated refresh token is re-sealed. Identity comes from the ID token, else Google's user info; neither -> 502.
6. Sign-out: same-origin only; always 204 and clears the cookie at once; revoking at Google happens afterwards and its result is ignored.
7. Secrets are trimmed; a setup error logs only the secret's name; any other failure returns a generic 500.
8. The browser calls Google Drive directly with the access token. The Google OAuth app is published; a public privacy page that matches the requested scopes is required.
9. Account tie: a Device that has synced stores Google's stable account id (not the email) and refuses any other account, offering "Sign in as that account" or Clear This Device. A Device that never synced links freely. Signing out keeps the tie; only Clear This Device removes it. Two Google accounts are never merged on one Device.
10. Sign-in states shown: checking; signed in; signed in but offline; sign-in expired; local only.
11. Preview URLs cannot use Google login; tests use a local fake Google.

### 5.2 Local storage [COMPLETE]
1. Data lives in the browser's own storage, one full copy per Device. The app works locally when Sync is paused or the user is signed out.
2. Startup order: check storage support, open, run a trivial read, load device preferences, then run. Any failure shows a full-page "Exospine can't open its storage" screen with tips (use a normal window, free space, try another browser), expandable raw reason and a Reload button. No temporary fallback.
3. The app asks the browser once at startup to keep its data (best effort).
4. Every write goes through a save tracker: keeps the newest unsaved copy; on failure shows a notice (at most once per 30 seconds) and retries every 30 seconds; reports "busy" while saving; the unsaved count survives a reload.
5. One tab owns the data at a time (exclusive lock plus a tab-to-tab announcement). A second tab shows "Use here"; taking it makes the holder finish saves, release, and reload into parked mode. A tab that lost its place stops all writes and reloads. Timings: 1 s reload grace, 1 s announcement wait, 0.5 s first check, 10 s silence = holder gone, 0.3 s claim, 3 s yield wait.
6. Storage mode must not require headers that break the Google sign-in popup.

### 5.3 Drive sync [PARTIAL]
This section is the target.
1. File layout in the hidden app folder: one full-data file per Device (each Device writes only its own, reads all others); a restore-epoch marker holding the current epoch and the permanent erased epoch; Device-removed markers; backups. All names carry a fixed version prefix so files of earlier layouts are ignored. Drive listings are paged (100 per page).
2. Each Device file carries properties: format version, schema version, Device name, restore epoch (when above zero).
3. Timing: every save triggers an upload immediately (no quiet period; saves during an upload get one more pass). Checks for other Devices' changes every 30 s while the page is visible, every 5 min while hidden; checks are silent on failure. Only one upload or check at a time. Nothing runs when signed out or while Erase All Data is pending.
4. A Device skips another Device's file if its Drive version has not changed since last merge; for a changed file it compares every row, not only recent ones.
5. Merge is per row and per setting; settings first, then the rest parent-first. Winner: newer Updated at. Exact tie: the larger deterministic text form of the row wins. A delete marker beats a row on an exact tie. A row is deleted locally when its delete time is at or after its Updated at. Delete markers are never removed and are copied to every Device.
6. Settings merge per key from the allowlist; defaults have no row; device-only preferences never sync.
7. Recently Deleted is a synced table; expiry is computed locally.
8. Damaged file: read the latest healthy older revision; never write to another Device's file; repair only your own.
9. A Device on a newer schema stops syncing, shows "Newer schema version N detected in X (supported: M)" and asks the user to reload; it does not merge.
10. Large-deletion brake counts only the 11 user-facing kinds (Book, Account, Category, Entry, Budget, Goal, Loan, Tax Rate, Tax Filing, Saved Title, Saved Report). Triggers when more than 20 live items would be deleted at once, or at least 5 and more than 10% of local live items. It pauses the incoming merge and asks "<Device name> deleted N items. Apply this here too?". Apply: save a Safety Backup, then merge. Keep them: merge everything else, raise those items' Updated at past the incoming deletions so they survive everywhere, and remove matching Recently Deleted rows with their own delete markers. Restore does not trigger the brake.
11. Restore epoch: a restore writes the restored data as the new starting point at a higher epoch. Devices at an older epoch ignore older files; before replacing local data a Device with unsynced changes saves a Safety Backup, keeps device-only preferences, and shows "Your data was restored from a Backup". A brand-new Device adopts the current epoch immediately.
12. Erase All Data: writes a permanent erased marker, deletes all other app data in Drive, signs the Device out and forgets the account. Devices behind the erased marker stop all Drive writes (Sync, daily and Safety Backups, attachment uploads) and ask: Clear This Device or Start Again. Start Again adopts the current epoch and uploads; several restarted Devices merge. A Device not tied to any account joins without asking.
13. Clear This Device removes all data on this Device only and forgets its Google account; Drive and other Devices are untouched.
14. A Device removed from Sync by another Device stops on next open and offers Clear This Device or Start Again.
15. First sign-in on a Device that already holds data: user chooses Combine or Replace with my Drive data; Sync stays paused until chosen.
16. Sync status shown: not signed in; uploading; up to date with time of last upload; N saves waiting; offline with N saves waiting; sign-in expired; newer version on another Device; paused by the brake; first-sign-in choice needed; removed from Sync; Drive erased on another Device. Pause messages and save-failure notices are pinned on the Sync page.
17. Errors: no session or 401 -> sign-in quietly lost and "sign-in expired" shown; offline -> "Google Drive is unavailable while offline" (restore blocked offline).
18. Needs Attention is raised for entries that arrive onto a Closed Account or into a filed Tax Period, and for orphans.

### 5.4 Backup and restore [PARTIAL]
1. Three buckets. Daily: one per calendar day, made after a Sync when data changed (content fingerprint differs), skipped if today's exists; newest 10 kept. Manual: made by "Back up to Drive now"; kept until deleted. Safety: made before restore, replacing a Device's data, clearing a Device with unsynced changes, or applying the brake; kept 30 days.
2. A Backup is a dated snapshot of all financial data, delete markers and synced settings; device-only preferences are not included or restored. It must pass an integrity check, state its format version, and not be from a newer schema.
3. Metadata per Backup: bucket, label (default "Daily Backup (date)", "Manual Backup", "Safety Backup"), Device name, local date, created time, content fingerprint, safety reason.
4. Actions: Back up to Drive now; Download a Backup to this computer; Restore from a file; per Backup: Restore, Download, Delete (confirmed: "This permanently deletes this snapshot from Google Drive.").
5. Restore asks the user to type RESTORE, then: validate the file in isolation -> read the restore epoch -> take a Safety Backup -> replace this Device's synced data -> upload own file at the new epoch -> write the epoch marker -> clear the Device's version memory. The marker is written last so a crash leaves a recoverable state. Restore replaces data on all Devices.
6. Messages: "Couldn't load Drive Backups" + Retry; "Couldn't back up to Google Drive: <error>"; "Couldn't restore backup: <error>"; "Backup restored"; "Couldn't download backup: <error>"; "Couldn't delete backup: <error>"; unsupported file -> "Unsupported file".

### 5.5 CSV import and export [PARTIAL]
Export built and tested (connected only to one report); import built and tested but without a screen; the new product connects both everywhere.

Export rules:
1. One format (v1) for export and re-import; lossless round trip for entries, transfers, equivalents, tax snapshots and the attachment list. One row per entry, oldest first. UTF-8 with byte-order mark, CRLF line ends, comma separator.
2. Money is signed (Outflow negative), dot decimal, no grouping, no symbol, exactly the currency's minor digits (JPY 1500, KWD 1.250, -40.00). Dates YYYY-MM-DD. Time HH:MM, or HH:MM:SS when seconds are not zero. Tax rate in percent up to 3 decimals. Colour 0xaarrggbb. Booleans "true" or empty. Attachments a list of Drive file ID, name, media type, size.
3. Spreadsheet guard: a text cell starting with =, +, -, @, tab or carriage return gets a leading apostrophe unless it is a plain number; import removes it.
4. A filtered export with no matching rows produces no file.
5. Limits: 50 MB, 200,000 rows, title 500, note 5000, icon and emoji 64, excluded budgets 100, repeat every 1 to 1000, series day 1 to 31, attachments 50 per entry.

Columns (42, in order): 

| # | Header | Meaning |
|---|---|---|
| 1 | id | Entry ID |
| 2 | account | Account name |
| 3 | account_last4 | Last 4 digits (blank or zero = none) |
| 4 | account_type | checking, savings, credit_card, cash, digital_wallet, investment, other |
| 5 | amount | Signed money |
| 6 | currency | Currency code |
| 7 | title | Title |
| 8 | note | Note |
| 9 | date | Occurred date |
| 10 | time | Time of day |
| 11 | kind | standard, transfer, balance correction, loan principal, loan payment, loan forgiveness |
| 12 | direction | inflow or outflow |
| 13 | status | posted, scheduled, skipped |
| 14 | category name | Main category |
| 15 | subcategory name | Subcategory |
| 16 | category_kind | income or expense |
| 17 | color | Category colour |
| 18 | icon | Category icon |
| 19 | emoji | Category emoji |
| 20 | book | Book name |
| 21 | tax_label | Tax label |
| 22 | tax_rate | Percent |
| 23 | tax_amount | Tax amount |
| 24 | tax_manual | Hand-entered flag |
| 25 | pre_tax_amount | For spreadsheets; import ignores it |
| 26 | equivalent_amount | Equivalent amount |
| 27 | equivalent_currency | Equivalent currency |
| 28 | pair_id | Transfer group |
| 29 | loan_id | Loan link |
| 30 | goal_id | Goal link |
| 31 | budget_id | Manual Budget link |
| 32 | excluded_budget_ids | Excluded Budgets |
| 33 | schedule_kind | upcoming, recurring, subscription |
| 34 | due_date | Due date |
| 35 | repeat_every | Repeat count |
| 36 | repeat_unit | daily, weekly, monthly, yearly |
| 37 | repeat_end | Repeat end date |
| 38 | next_created | Next occurrence created |
| 39 | series_id | Series |
| 40 | series_date | Series date |
| 41 | series_day | Series day |
| 42 | attachments | Attachment list |

Import rules:
1. Reads the v1 file (kind column decides), a pre-v1 Exospine file (type column: upcoming, subscription, repetitive; paid; skipped; income flag reads sign of a zero amount), and any bank or other file through a column mapping (date, amount, category, title, note, account; decimal comma option; date-format option; debit/credit column gives direction for unsigned amounts).
2. File: UTF-8, comma or semicolon (decided by the header line), header names case-insensitive, any column order. Title rows above the header are skipped (header = first row with more than 3 non-empty cells). Date and amount columns are required. Over 50 MB or 200,000 rows is refused; a bad row skips only that row.
3. Amounts: minus signs (several dash characters), plus, brackets as negative, currency code or symbol before or after, grouping by dot, comma, space or apostrophe, decimal comma in semicolon files. "20.-" is 20. A bare "$" names every currency that uses it; the account decides; an unclear symbol is refused ("Unclear currency in amount: X. Write its code, such as USD."). Over one trillion: "Amount is too large". Unreadable: "Unable to parse amount".
4. Dates: ISO with optional T or space and time (YYYY-MM-DDTHH:MM[:SS]); otherwise common formats or the user's chosen format. Bad: "Failed to read the date: X. Use the 'Date Format' that matches your data." Impossible dates: "Unreadable date".
5. Direction: from the direction column, else the sign; a zero amount uses the income flag.
6. Old-file tax: hst_rate, hst_amount, hst_manual map to the tax columns with label "HST"; a missing tax amount is computed from the rate (old files only); pre-tax columns ignored; "cad_value" becomes Equivalent (dropped if already CAD).
7. Old-file transfer link: pair_id is the other half's id, one side only; both halves join one new group. In v1, pair_id is the group id; on non-transfers it is ignored with a note. A group never gets a third half; extras start their own transfer with a note.
8. Book names: Home, home, personal map to Home; old "business" maps to the first business Book or a new "Business" Book; other names match any case or create a new business Book.
9. Duplicates: a row whose ID already exists is skipped and counted; nothing is overwritten. A duplicate ID inside the file: the later row gets a new ID with a note.
10. Links: a missing or other-currency loan, goal or budget link is dropped and the entry comes in as a plain entry on the same account; an old file never keeps a loan link. An entry with no account and no loan is skipped. One-sided transfers are allowed and counted.
11. Row skip reasons shown as "Row N: ...": unreadable value (date, amount, kind, status, direction, category kind, repeat unit, schedule kind, id, time, series link, equivalent currency); text too long; unknown currency; currency differs from the chosen account; amount too large for its currency; tax larger than the amount; tax rate without a tax amount, or amount without a rate and not hand-entered; orphan row; transfer halves not in one currency or not opposite.
12. Closed-account, archived-category and archived-Book history comes in anyway and stays closed or archived.
13. Tax is kept as written in v1 files even when the Tax switch is off; linked to a Tax Rate only when label and rate match exactly.
14. Import Check: nothing is saved until accepted. Shows: accounts to match (existing or new; auto-matched by name, currency and last 4), new categories with a guessed Kind (bigger side of money in and out; user can change), new business Books, links dropped and why, and counts (entries to save, already present, into closed accounts, archived categories, archived Books, transfers missing a half, rows skipped with reasons).
15. Save is all-or-nothing in one step: creates Books, accounts, categories, then entries in file order, then attachments. Never creates Loans, Goals, Budgets or Tax Rates.
16. Limits on attachments inside the file: Drive ID 10 to 128 characters, name up to 255, media type up to 127, size 0 to 10 GiB.

### 5.6 Exchange rates [not implemented, by design]
There is no Exchange Rate entity, no rate fetch, no conversion endpoint and no "Exchange Rates" page. Equivalent amounts are typed. Any "CAD value" in old files becomes an Equivalent and is dropped when the entry is already in CAD.

### 5.7 Schema and format evolution
1. Format version 1 is fixed at launch. After launch every change is additive: new optional or defaulted fields and new entities only; never rename, retype or reuse.
2. Every version reads data written by older versions and ignores unknown fields from newer ones.
3. Destructive cleanup only through a tested migration that first makes a Safety Backup, with a test that opens data from every earlier version.
4. Colours are alpha-red-green-blue whole numbers; IDs are stable text; preferences are typed.

---

## 6. Open Questions and Conflicts

Each item: conflict, options with a one-line example, suggested default.

1. **Book controls and tax switch.** Sources disagree: design docs show a global Book pill gated by a "dual-book" setting and a "Dual-Book and HST" toggle; one decision decouples the tax switch from any Books setting; another says no Books setting exists and Book controls show when a business Book exists; the glossary says Home-only hides Book controls. Options: (a) no setting, show when an active business Book exists; (b) a Books on/off setting. Example: user with only Home sees no Book pill under (a); sees one if the toggle is on under (b). Default: (a); tax switch independent.
2. **Exchange Rates page in settings and command palette.** Design docs still list it; owner rule is no conversion. Options: remove; keep as read-only list. Example: remove the "Exchange Rates" tile. Default: remove entirely (done in this spec).
3. **Primary vs Default Account wording.** A design doc says "Primary Bank - Default cannot be closed"; glossary says only the Default Account can never close and Primary is a selection that cannot be closed while selected. Default: glossary wording.
4. **Owner's one-time data import.** One decision says no special importer (CSV is the bridge); another says the owner's Home-book data needs a one-time import of an old Backup or CSV; old CSV columns (tax, CAD value, paid/skipped) are still read. Options: (a) CSV only; (b) also read the old Backup file. Example: (a) owner exports a CSV and imports it with the Import Check. Default: (a), scoped to the owner's data.
5. **Workspace name.** Glossary says "Entries"; design says "Transactions". Default: Entries (used here).
6. **Device removal wording.** Older decisions say "Remove this device from sync" and "Join again"; glossary says "Clear This Device" and "Start Again". Default: Clear This Device and Start Again only.
7. **Home Book identifier.** Glossary says id "personal"; data notes say "home". Example: CSV Book name "personal" still maps to Home either way. Default: Home with one fixed stable id, "home"; import maps names Home, home, personal.
8. **Entries with no Book.** Budgets treat as Home; a Book-scope rule and the list filter treat it as "not Home", so a no-Book entry could count in a Budget but vanish from the Home list. Default: stored Book is never empty; missing reads as Home everywhere (as stated in 4.2).
9. **Closing an already closed account.** One path returns it quietly; the close flow errors. Default: refuse (as in 4.3).
10. **Goal delete.** To Recently Deleted keeps Posted/Skipped links; delete forever unlinks all. Options: keep this (links are cleared only once the goal is gone); or always unlink. Default: as 4.7.4.
11. **Total counting variants.** Category reports exclude Balance Corrections always; list totals show them as separate lines when the filter shows them; Transfers appear in neither. Default: as 4.4.17.
12. **"Upcoming" has three meanings** (waiting status, one-off schedule kind, due-later window). Default: status = Scheduled; kind = Upcoming (one-off); window = "due later".
13. **Saved Title vs "title rule".** Default: Saved Title in all user-facing and spec text.
14. **Clock format setting.** Old key name implied yes/no ("use 24 hour format") but holds system/12-hour/24-hour. Default: "Clock format" with three values.
15. **Monthly equivalent basis.** Daily uses 365.25 days; weekly 52; monthly 12. Option: keep, or use 365 for daily. Example: a 1,000 daily cost = 1,000 x 365.25 / 12 = 30,438 per month. Default: keep (documented).
16. **Auto-pay caps** (3660 periods per series, 50 passes) are two separate caps. Default: keep both.
17. **Tax rate upper bound.** File-format doc says 0 to 100; stored rule says under 100. Default: under 100 (a 100% inclusive rate is meaningless); import refuses 100 with a reason.
18. **Default Account seed.** A fixed seed would be "Cash" in USD; the Main Currency rule forbids a hard-coded fallback currency. Options: ask for the currency at first launch; keep a fixed seed. Example: user in Dubai picks AED before the Default Account is created. Default: create the Default Account when Main Currency is set, using that currency; name "Cash".
19. **"Now" time zone.** Requirements fix America/Halifax; entry dates have no zone. Default: device time zone, editable.
20. **Default tax rate and default Book settings.** Requirements list a "default HST rate" (14%) and "default Book" setting; neither is in the synced allowlist. Default: drop both; use the default Tax Rate flag and the account's default Book.
21. **UI tax wording.** Old files label tax "HST"; the model is generic. Default: show the Tax Rate's own label; seed no rate, the user creates "HST 14%" etc.
22. **"Unassigned" Book.** Design and brainstorm docs mention it; no such Book exists. Default: do not build.
23. **Backup file format.** One idea is to back up the whole database file; design docs say JSON. Options: one versioned JSON file; a binary database file. Default: one versioned JSON file with integrity check; confirmation word RESTORE kept.
24. **Number of synced entity kinds and brake scope.** Sources differ between 17 and 18. This spec lists 17 synced entity kinds (2.1 to 2.17 minus Device Preference and Delete Marker, which are separate) and 11 user-facing kinds for the brake (5.3.10). Default: as listed.
25. **Which sync layout.** Default: one local database, the layout of this spec only, starting empty.
26. **Contact email.** Setup notes say it changes in three places; project rule says one config file. Default: one config file read by app, privacy page and README.
27. **Account tie refusal screen** not traced; spec states the rule (5.1.9) but the exact screen is open. Default: modal with "Sign in as <account>" and "Clear This Device".
28. **Attachment upload path and size limit** not traced; CSV allows up to 10 GiB per file but no app upload limit is stated. Default: upload to the user's Drive via the per-file scope; cap uploads at 25 MB until decided.
29. **Access token lifetime** comes from Google (about 1 hour). Default: never hard-code it.
30. **Import UI timing.** Import has no screen yet. Default: import screen from day one (the owner needs it).
31. **CSV column order and spreadsheet guard.** Two notes order category_kind, subcategory name and the tax columns differently, and one says "quoted" while another says "leading apostrophe". Default: order in 5.5; apostrophe guard.
32. **Outdated requirement lines.** Some first requirement lines differ from later decisions. Default: later decisions win.
33. **Accessibility priority.** Requirements call it lowest priority; design makes keyboard shortcuts, focus rings and contrast part of the design. Default: design wins.
34. **Recently Deleted retention UI.** Decision says shortening purges; glossary lists 7, 15, 30. Default: confirm before purging when shortening.
35. **Duplicated rules across code.** Closed-account refusal and Book fallback are needed in many places. Default: one shared rule each.
36. **Browser storage mode** (must not break Google sign-in popups) and new-repo licence and hosting details are undecided. Default: pick the storage mode that passes a popup test; GPL credit stays.
37. **Minor design gaps.** Monthly ledger columns differ between docs (Account, Total); type scale sizes undefined; issue #544's 8-day wait has no stated purpose. Default: use the column list in 4.16.3.
