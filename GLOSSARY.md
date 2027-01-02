# Exospine Finance

A local-first tracker for personal and small-business money. Each browser keeps
its own full copy of the data; nothing is ever converted between currencies.

## Language

The bold terms below are capitalised in docs and code comments. Running UI sentences use lowercase entries, categories and accounts ("Could not delete the selected entries.", "Could not merge categories"; `docs/srs/03-UI-BLUEPRINT.md`:468, :959). A shipped UI text keeps its casing; changing it is an owner decision.

### Money and dates

**Money**:
An exact amount in one currency, held as a whole number of **Minor Units**.
_Avoid_: Float amount, decimal amount

**Minor Unit**:
The smallest countable piece of a currency: a cent for dollars, a whole yen for yen.
_Avoid_: Cents (for currencies that have none), subunit

**Currency Exponent**:
How many decimal places a currency has: 2 for dollars, 0 for yen, 3 for Kuwaiti dinar.
_Avoid_: Minor digits, precision, scale

**Custom Currency**:
A currency the user defines with its own code and **Currency Exponent**, for one that is not on the built-in list.

**Main Currency**:
The currency the user's totals are shown in first. It changes display only and never converts anything.
_Avoid_: Home currency, base currency

**Equivalent**:
An optional amount in another currency that the user types for reference. It is never calculated.
_Avoid_: Converted amount, exchange value

**Civil Date**:
A calendar day written as year, month and day, with no time zone. It names the same day wherever the user is.
_Avoid_: Timestamp, local date, UTC date

**Cycle**:
A month that starts on the user's chosen day (1 to 31), one day for the whole app, kept as a synced setting. A month without that day starts on its last day. Example: start day 25 gives 25 March to 24 April. A **Budget Period** is not a Cycle.
_Avoid_: Billing period, pay period, statement period

### Accounts and Books

**Account**:
A place that holds **Entries** in exactly one currency.
_Avoid_: Wallet

**Default Account**:
The built-in fallback **Account**, created when the **Main Currency** is first chosen. It can be renamed but never closed, deleted or merged away.
_Avoid_: System account, Cash account (that is only its starting name)

**Primary Account**:
The open **Account** preselected for new **Entries** on this **Device**. It is the **Default Account** until the user picks another.
_Avoid_: Default account, main account

**Account Balance**:
The sum of an **Account**'s Posted **Entries**: Inflows add, Outflows subtract.
_Avoid_: Running total, available balance

**Closed Account**:
An **Account** kept as permanent read-only history. Its **Account Balance** is frozen and left out of every balance total. Closing cannot be undone later.
_Avoid_: Archived account, inactive account

**Account Merge**:
Folding one **Account** into another of the same currency: its **Entries** move to the other Account and it is removed for good.
_Avoid_: Combine, join

**Book**:
The part of the user's finances an item belongs to: **Home** or a business Book.
_Avoid_: Department, workspace, profile

**Home**:
The built-in **Book** for personal money. Anything with no Book reads as Home.
_Avoid_: Personal, Unassigned

**Business Book**:
A **Book** the user creates for one line of business. There may be any number of them.
_Avoid_: Company, work book

**Archived**:
Hidden from pickers and the Book switcher, with all history and totals kept. Applies to a **Category** or a **Business Book**, and can be undone at any time.
_Avoid_: Hidden, inactive (an **Account** is a **Closed Account** instead)

**All Books**:
A view across every **Book**. It is not a Book itself.

### Entries

**Entry**:
One recorded or scheduled movement of money.
_Avoid_: Transaction, record

**Category**:
The top-level label for what an **Entry** is for. A **Subcategory** sits one level under it.
_Avoid_: Group, tag

**Starter Categories**:
The ready-made **Categories** and **Subcategories** that a new person has right after choosing the **Main Currency**: 30 and 242. Each has a fixed id, so that **Devices** join them into one. Devices set up before have the first twelve. They are ordinary Categories the person may change or remove.
_Avoid_: Default categories, built-in categories, presets

**Suggested Categories**:
The **Starter Categories** that a person does not have yet, offered on a page of their own, opened from the Categories page. Nothing is added until they pick it.
_Avoid_: Recommended categories, templates

**Search Words**:
Everyday words the app knows for common **Categories** and **Subcategories**, so that a search finds the user's own, such as "hydro" for Utilities. They are never shown as a name and never stored with the Category.
_Avoid_: Tags, keywords, aliases

**Category Merge**:
Folding one **Category** into another of the same **Category Kind** and level: its **Entries** and **Saved Titles** move to the other Category, **Subcategories** with the same name join, the rest move under it, and the first Category is removed for good.
_Avoid_: Transfer entries, combine

**Category Kind**:
Whether a **Category** is Income or Expense. It decides an **Entry**'s **Side**.
_Avoid_: Category type

**Side**:
Whether an **Entry** counts as Income or Expense. It never flips.

**Direction**:
Whether an **Entry** is an Inflow or an Outflow on its **Account**. Screens show it as "Money in" or "Money out".
_Avoid_: Sign, negative amount

**Refund**:
A non-zero **Entry** whose **Direction** opposes its **Category Kind**. It reduces the total on its **Side** and carries its own tax.
_Avoid_: Negative entry, reversal

**Transfer**:
Two linked **Entries** that move money between two **Accounts** in the same currency. It is never Income or Expense.

**Balance Correction**:
An **Entry** that brings an **Account** to a balance the user counted on a given day, including the balance a new Account starts with. It is never Income or Expense.
_Avoid_: Adjustment, opening balance, starting balance

**Scheduled Entry**:
An **Entry** waiting to be paid or skipped. Its schedule kind is Upcoming (one-off), Repeating (paid by hand) or Subscription (auto-paid).
_Avoid_: Recurring, pending

**Entry Resolution**:
Marking a **Scheduled Entry** paid or skipped.

**Series**:
The **Scheduled Entries** of one Repeating or Subscription schedule. Only the next waiting one is stored; each **Entry Resolution** makes the one after it.
_Avoid_: Recurrence, template

**Due Date**:
The day a **Scheduled Entry** is meant to be paid. It stays on the **Entry** after payment; the paid date is the **Entry**'s own date.
_Avoid_: Planned date

**Planned**:
How the Calendar shows a waiting **Scheduled Entry** or a later date of its **Series** that is not stored yet. A Planned item never counts in a total.
_Avoid_: Projected, forecast

**Auto-pay**:
Paying **Scheduled Entries** that are due, without a tap, for each schedule kind whose synced switch is on. Missed dates are paid one by one (catch-up).
_Avoid_: Auto-mark, auto-post

**Due Strip**:
The strip at the top of Overview listing the **Scheduled Entries** that are overdue or due today, each with one-tap pay and Skip. It holds nothing else: no **Budgets** and no **Needs Attention** items.
_Avoid_: Attention strip, attention, bills due

**Counting Policy**:
The rule for which **Entries** a total includes: **Realized**, **Scheduled** or **Balance**.

**Realized**:
The **Counting Policy** that includes Posted **Entries** only. It is the default everywhere.
_Avoid_: Actual, cleared

**Scheduled** (Counting Policy):
The **Counting Policy** that includes Posted **Entries** plus **Scheduled Entries** still waiting in the period.
_Avoid_: Forecast, projected

**Balance** (Counting Policy):
The **Counting Policy** that includes everything that moved an **Account**'s balance, including **Transfers** and **Balance Corrections**. It never turns those into Income or Expense.

**Entry Filter**:
Conditions that narrow a list of **Entries**. It never changes them.

**Saved Title**:
A text rule that fills in the **Category** on a new **Entry**.
_Avoid_: Title rule, merchant title

**Recently Deleted**:
The holding area for deleted items before they are gone for good.
_Avoid_: Bin, trash

**Delete Marker**:
A permanent note that an item was deleted, so every **Device** removes it too. It is never removed.
_Avoid_: Tombstone

**Needs Attention**:
The queue of **Entries** with a broken link or state the user must resolve. It is the only thing in the app called "attention"; bills that are due belong to the **Due Strip**.

### Planning and tax

**Budget**:
A spending cap or earning target over a period, in one currency and one **Book**. Its amount is always above zero.

**Automatic Budget**:
A **Budget** that counts every **Entry** its rules match (categories, accounts, scope opt-ins).

**Manual Budget**:
A **Budget** that counts only the **Entries** put on it.

**Excluded Budgets**:
The **Automatic Budgets** one **Entry** is kept out of.

**Budget Period**:
One run of a **Budget**'s schedule. A repeating **Budget**'s period runs from its start day through the day before the next one starts, and every start counts from the **Budget**'s first day, so a monthly **Budget** from Jan 31 starts Feb 28, then Mar 31. A one-time **Budget** has a single period ending on its end date; an ongoing **Budget**'s single period has no end.
_Avoid_: Cycle

**Category Limit**:
An optional cap for one **Category** inside a **Budget**.

**Goal**:
A savings target fed by linked **Entries**. It has no **Book**.

**Contribution**:
An **Entry** or **Transfer** linked to a **Goal** that adds to what is saved. A linked **Transfer** is either this or a **Withdrawal**, as the person says; a Contribution adds through its incoming half only.
_Avoid_: Deposit (in code), saving

**Withdrawal** (Goal):
A Standard **Entry** going out, or a **Transfer** marked as taking out, linked to a **Goal**; it lowers what is saved.

**Loan**:
Money lent or borrowed, in one currency and one **Book**.

**Principal**:
The **Entry** that starts a **Loan**, or adds to it later ("Lend more", "Borrow more").

**Loan Payment**:
An **Entry** that pays back part of a **Loan**. It has a **Category** on a **No-account Loan**, where it takes that Loan's counted **Category**, and when it has **Loan Interest**, where it takes the Loan's interest **Category**.
_Avoid_: Repayment, installment (once paid)

**Loan Interest**:
The part of a **Loan Payment** that is interest or fees: typed by hand, or what a fixed payment amount leaves above the **Installment**'s share of the **Loan**. It does not lower what is left on the **Loan**, and it counts as Income (Lent) or Expense (Borrowed).
_Avoid_: Finance charge, amortization

**Installment**:
A waiting **Loan Payment** on a **Loan**'s even repayment plan.

**Forgiveness**:
The one **Entry** that writes off everything left on a **Loan** and settles it.
_Avoid_: Write-off

**No-account Loan**:
A **Loan** whose money never passed through one of the user's **Accounts**, such as store financing. Its **Loan Payments** count as Income or Expense.
_Avoid_: Not from any account, didn't enter an account

**Settled**:
A **Loan** with nothing left to pay or collect.

**Tax Rate**:
A named, reusable rate such as "HST 14%". Tax is always inside an **Entry**'s amount.

**Default Tax Rate**:
The one **Tax Rate** a new **Entry** in a **Business Book** starts on while tax is switched on. A new Home **Entry** starts with no tax.
_Avoid_: Default HST rate, preset rate

**Hand-entered Tax**:
A tax amount the user typed in place of the one worked out from the rate, such as the figure printed on a receipt. A change to the **Entry**'s amount never replaces it.
_Avoid_: Manual tax, tax override

**Tax Period**:
A date range that tax totals are worked out for.

**Tax Filing**:
The record that a return was submitted for a **Tax Period**. It covers one **Business Book** or all of them, never **Home**. It keeps the figures it was filed with, per currency; a filing made before that has none.
A **Business Book** counts in a period's status from its first Posted **Entry** with tax, or from the first day of the first filing that names it, whichever is earlier. A filing for all business Books counts for it only when no Book in view has either by the end of the period.

**Covered Entry**:
A Posted **Entry** that counts in a filed return, taxed or not: it is in a **Business Book** the **Tax Filing** covers and dated inside its **Tax Period**. **Transfers**, **Balance Corrections** and a **Loan**'s **Principal** and **Forgiveness** rows are never covered, with one exception: the first **Principal** row of a Borrowed **Loan** with no **Account** in a **Business Book** is covered when it carries tax.
_Avoid_: Filed entry, locked entry

**Tax Payment**:
An **Entry** for money paid to the tax office for a filed **Tax Period**. It is never Income or Expense; penalties and interest are an expense.

**Tax Refund**:
An **Entry** for money the tax office pays back for a filed **Tax Period**. It is never Income or Expense.
_Avoid_: Refund (that is a **Refund** of a purchase or a sale)

**Tax Chip**:
The line on Overview showing the **Tax Period** the user files next, whether it is filed, and its net tax. It is separate from the **Due Strip**.
_Avoid_: Tax reminder, tax alert, tax due

**Custom Report**:
A report the user builds from an **Entry Filter**, **Books** and a period, shown as a list, breakdown, comparison or trend. It counts only Posted Income and Expense.
_Avoid_: Custom analytics, flexible report

**Saved Report**:
A named **Custom Report**: its **Entry Filter**, **Books**, period and view, kept as the user saved it.

**Rolling Period**:
A period saved by its name, such as This month or Last quarter, that moves with the calendar. A period picked by dates or reached with the arrows stays fixed.
_Avoid_: Relative period, dynamic period

### Devices and storage

**Device**:
One browser holding its own copy of the data.
_Avoid_: Phone, computer, client

**Sync**:
The automatic merge of data between **Devices** through the user's Google Drive.

**Signed In**:
A **Device** that holds a working Google sign-in. It stays Signed In while offline.
_Avoid_: Logged in, connected, linked

**Local Only**:
A **Device** with no Google sign-in. All its data stays in this browser, and the whole app works.
_Avoid_: Guest, offline mode, signed-out mode

**Sign-in Expired**:
The state of a **Device** that was **Signed In** until Google or the browser ended the sign-in. Its data stays, and signing in again brings it back.
_Avoid_: Logged out, session timeout

**Account Tie**:
The one Google account a **Device** syncs with, kept on that Device from its first **Sync**. Signing out keeps it; only **Clear This Device** and **Erase All Data** remove it.
_Avoid_: Linked account, connected account

**First Join**:
The first **Sync** of a **Device** with data that is already in Drive.
_Avoid_: Initial sync, onboarding sync

**Combine**:
The choice at the **First Join** that keeps what is on this **Device** and in Drive, merged into one.
_Avoid_: Merge (that is an **Account Merge** or a **Category Merge**)

**Replace**:
The choice at the **First Join** that drops what is on this **Device** and takes the data from Drive, after a **Safety Backup**.
_Avoid_: Overwrite, reset

**Large-deletion Brake**:
The pause before many deletions from another **Device** are applied here, until the person applies them or keeps the items. **Starter Categories** that nothing uses and nobody changed are not counted.
_Avoid_: Delete guard, safety stop

**Restore Epoch**:
The number that goes up with every Restore for all **Devices**. Data from before the newest one is no longer merged.
_Avoid_: Version, generation

**Clear This Device**:
Removing all data and the **Account Tie** from this **Device** only. Drive and the other Devices keep theirs.
_Avoid_: Reset, log out

**Erase All Data**:
Removing everything Exospine keeps in Drive's hidden folder and on this **Device**. The other Devices keep their data until the person chooses on each: **Clear This Device** or **Start Again**.
_Avoid_: Delete account, factory reset

**Start Again**:
The choice, on a **Device** that finds Drive erased or that was removed from **Sync**, to keep its data and upload it as new.
_Avoid_: Rejoin, resync

**Backup**:
A dated snapshot of all data and synced settings. A **Safety Backup** is one made automatically before a risky action.

**Backup Reminder**:
The banner shown when this **Device** has changes and its last downloaded **Backup** file is more than 14 days old. With no Backup yet, the 14 days count from the first saved **Entry**; with no Entries there is no reminder. **Safety Backups** don't count.
_Avoid_: Backup nag, backup alert

**Active Tab**:
The one browser tab on a **Device** that currently owns the data and may save.
_Avoid_: Holder, owner, lock holder

**Parked Tab**:
A tab that is not the **Active Tab**. It shows nothing but the "Use here" offer.
_Avoid_: Read-only tab, secondary tab

**Use here**:
The action in a **Parked Tab** that makes it the **Active Tab**.
_Avoid_: Take over, steal lock

**Save Tracker**:
The part of the app that watches every save, retries failed ones and keeps the **Unsaved Count**.

**Unsaved Count**:
How many changes have not reached storage. The user sees it until the changes save or they dismiss it.

**Storage Failure**:
The state where the app cannot open its storage at startup. The app stops and explains; it never runs from memory.

**Workspace**:
One of the five main areas: Overview, Entries, Accounts, Plan, Reports.
_Avoid_: Tab, section, module
