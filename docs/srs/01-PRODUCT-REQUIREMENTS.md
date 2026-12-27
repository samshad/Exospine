# 01 - Product Requirements

Exospine Finance, technology-agnostic. Canonical terms, fields and rules live in `02-SYSTEM-AND-DOMAIN-SPEC.md` ("02"); this file says what the product does and why, and links to 02 instead of repeating rules.

Tags show how settled each part was when this was written, as evidence only: **[COMPLETE]** settled in full, **[PARTIAL]** settled in part, **[STUB/PLANNED]** a placeholder, or decided in outline only. Every capability is built regardless of tag.

---

## 1. App Purpose and Target User

### 1.1 Vision
Exospine Finance is "the backbone of your finances": one calm place to record money in and out per account, split it between Home and business Books, plan with budgets, goals and loans, report by period, and work out indirect tax (HST, VAT, GST, Sales Tax) for filing. It replaces a paper ledger notebook and the quarterly tax scramble. Data stays in the user's browser and syncs between their devices through their own Google Drive (see 02 §5).

### 1.2 Target user
- **Primary:** a self-employed professional in a tax jurisdiction with indirect tax (for example Canada). Several income streams, some taxed and some not. Needs separate Business and Home Books, two or more currencies kept apart, tax on any entry, a periodic tax report ready for filing, and a CSV for every report.
- **Secondary:** people in VAT, GST or Sales Tax jurisdictions with named, multi-rate tax; and people with no indirect tax who simply leave the Tax switch off.
- **Operator:** a solo owner who ships the product; there are no existing users to migrate (the owner's own data is a one-time import, see 02 §6.4).

### 1.3 Problems solved
- One ledger across several accounts, cards and currencies without fake combined totals (see 02 §4.1).
- Business and personal money on shared cards, kept apart by Book, not by account (02 §4.2).
- Tax collected and tax paid on any entry, totalled per period, with a record of what was filed (02 §4.9).
- Bills and subscriptions that must not be forgotten: overdue strip, one-tap pay, auto-pay (02 §4.10).
- Budgets, savings goals and money lent or borrowed in one view (02 §4.6 to 4.8).
- Lossless CSV out and in, so the user is never locked in (02 §5.5).
- Safety against mistakes: Recently Deleted, Undo, Backups, a brake on mass deletes (02 §4.12, 5.3, 5.4).

### 1.4 Design principles
Fewer steps; visible state; instant feedback; no hidden combined totals; sign and colour never the only signal; designed from real use. The locked visual language is the Atelier design (calm, editorial, tabular figures, Emerald default accent, Light/Dark/System).

### 1.5 Explicit non-goals
- No currency conversion, exchange rates or rate fetching, ever. Totals are per currency; Main Currency is display only (02 §4.1, 5.6).
- No native or mobile apps, no mobile-only features (local notifications, in-app purchases, email or notification scanning). Web only, desktop and mobile browsers.
- English only. No translation work.
- CSV is the only export. PDF and print are deferred.
- No server database. A small server exists only for Google login and never sees user data (02 §5.1).
- No database reader or migration path for data of other apps beyond CSV import.
- Loans are not accounts and there is no fake negative-balance account (02 §4.8).
- No merging of two Google accounts on one Device (02 §5.1.9).
- No Exchange Rates page, no Books on/off setting, no "Unassigned" Book (02 §6.1, 6.2, 6.22).
- No fees calculator: fees are ordinary expenses typed by hand (02 §4.1.11).

---

## 2. Core Modules and Feature Inventory

One capability per line. Counts at the end of the file.

### 2.1 Navigation and app shell
- Five Workspaces (Overview, Entries, Accounts, Plan, Reports) as top tabs on wide screens and a bottom tab bar on narrow screens; only the active one is shown, scroll position kept per Workspace. [COMPLETE]
- Top bar: brand, Book switch (All Books / Home / one business Book), sync-problem button, Search/commands, New Entry, theme toggle, Settings. [COMPLETE]
- Book switch shown only while an active business Book exists (02 §4.2.8). [COMPLETE]
- Stacked banners shown only when they apply: newer version, large-deletion brake, first sign-in choice, data erased, restored from Backup, Needs Attention, home-screen tip. [PARTIAL]
- Back behaviour: clears a selection, then closes the top page, then goes to Overview; never leaves the app. [COMPLETE]
- Editors (entry, budget, goal, loan, category) float over the page below; other pages replace it; 150 ms fade, none under reduced motion. [COMPLETE]
- Real browser addresses (deep links, reload on the same page, shareable report links). [STUB/PLANNED]

### 2.2 Overview
- Per-currency balance strip, never summed; counts of active and closed accounts; Primary and filtered tags. [COMPLETE]
- Attention strip: overdue and due-today scheduled items with one-tap Mark Paid, Skip this occurrence, and a transfer item that asks which account to use. [COMPLETE]
- Current-month cash-flow card: daily bars and income versus spending per currency. [COMPLETE]
- Recurring-burn card (subscriptions by weight) linking to Subscriptions. [PARTIAL]
- Recent activity (latest entries) with "See all". [COMPLETE]
- Pinned Budgets card and Goals and Loans card with progress. [COMPLETE]
- Tax status chip for the current Tax Period when the Tax switch is on. [COMPLETE]
- Monthly Journal shortcut and New Entry button. [COMPLETE]
- Main Currency prompt gating the page until chosen (nothing converts). [COMPLETE]
- Two-column layout from 992 px wide, one column below. [COMPLETE]

### 2.3 Entries
Entry editor
- One editor for every entry kind: Expense / Income / Transfer mode, large amount, Category, Subcategory, Account, Book, date, title, note. [COMPLETE]
- Calculator-style amount input (add, subtract, multiply, divide, brackets, live result). [COMPLETE]
- Refund switch; optional Equivalent amount on foreign-currency entries. [COMPLETE]
- Date shortcuts (Today, Yesterday, original date) and optional time. [COMPLETE]
- Tax section: No tax, a Tax Rate, or Custom percent; live preview of pre-tax and tax; override and "use calculated" (02 §4.9). [COMPLETE]
- Links to a Budget (manual or exclude), Goal and Loan, offering only what fits the entry's currency and kind. [COMPLETE]
- Schedule section: repeat every N days, weeks, months or years, optional end date, mark as upcoming. [COMPLETE]
- Resolution bar on scheduled entries: Mark paid / Receive and Skip. [COMPLETE]
- Save, Save and add another, Duplicate, Delete (to Recently Deleted). [COMPLETE]
- Unsaved-change guard on close; confirm before changing a filed return. [COMPLETE]
- Closed-account entries open read-only with "Copy to Default Account". [COMPLETE]
- Repeating-entry date move: "only this one" or "this and later ones". [COMPLETE]
- Attachments: add file or photo from the user's Google Drive, open, preview, remove. [PARTIAL]
- Saved Title auto-fill of Category and Subcategory while typing a title (02 §4.14). [PARTIAL]

Entries list
- Day-grouped list with daily net per currency; paired-transfer indicator; status tags. [COMPLETE]
- Search by name, note, account, category; Date range; Side switch; Taxed-only toggle; five sort orders. [COMPLETE]
- Filter sheet: categories (including "not these"), amount range, accounts, Book, Side, Direction, entry type, paid status, currency, Budget, Goal, Loan, title and note text (02 §4.4.16). [COMPLETE]
- Removable chips for every active filter; Reset. [COMPLETE]
- Multi-select with sticky bar: Edit (one), Duplicate, Copy to Default Account, change Category, move Account, Delete with 5-second Undo, Clear. [COMPLETE]
- Download CSV of the current filtered list. [PARTIAL]

Calendar and Scheduled
- Month calendar: per-day dots and amounts, selected-day detail, double-tap to add, month picker, currency chips. [COMPLETE]
- Scheduled list (upcoming and overdue) with Add Scheduled, Skip and Pay now. [PARTIAL]
- Subscriptions list with Skip and Pay. [PARTIAL]
- Auto-pay of scheduled entries on their due date, per schedule kind (see Settings). [PARTIAL]

### 2.4 Accounts
- Accounts list: active and Closed Accounts, per-currency filter chips, cards with name, currency, last 4, balance, entry count, badges (Primary, Default Account, Closed, business Book). [COMPLETE]
- Card actions: View Entries, Year Ledger, Details, Edit or Info, Close, make Primary. [COMPLETE]
- Account details: Balance, period bar (Month, Year, All time, Cycle, Custom), Income, Expense, Net, Lent, Borrowed, Upcoming, Overdue, category breakdown, day-grouped entries. [COMPLETE]
- Add and edit Account (name, type, last 4, currency, default Book, colour), reorder. [PARTIAL]
- Correct balance: type the real balance, app records the difference (02 §4.3.10). [COMPLETE]
- Transfer between two same-currency accounts from the account page. [COMPLETE]
- Close account flow: move or stop each scheduled entry first, confirm, Undo for a few seconds. [COMPLETE]
- Merge into another same-currency account, with confirmation. [COMPLETE]
- Delete an unused account; "Why can't I delete?" lists what uses it and offers close, merge, show entries, or delete bin entries for good. [COMPLETE]
- Default Account explained in place instead of Close, Merge, Delete. [COMPLETE]
- Make Primary toggle. [COMPLETE]

### 2.5 Books
- Book chosen on every entry; new entry follows its account's Book unless changed (02 §4.2.4). [COMPLETE]
- Book scope on lists, Accounts, Plan and reports via the top-bar switch. [COMPLETE]
- Create, rename, colour, archive business Books. [STUB/PLANNED]
- Saved-in-another-Book notice after saving an entry. [COMPLETE]

### 2.6 Categories
- Category editor: name, icon, colour, Kind (Income or Expense), main or subcategory, parent. [COMPLETE]
- Subcategories section with add, drag reorder, delete. [COMPLETE]
- Kind-switch check listing the refunds, scheduled entries, subcategories and Budgets affected before confirming. [COMPLETE]
- Category list with edit, archive, Category Merge and delete options. [PARTIAL]
- Saved Titles list: add, edit, delete, automatically add titles. [PARTIAL]
- Full category picker with search. [COMPLETE]

### 2.7 Plan: Budgets
- Budget list grouped by Book with progress meters (normal, warning, over; icon, stripe and badge, not colour alone). [PARTIAL]
- Budget editor: name, amount, Side, Book, schedule presets (ongoing, monthly, weekly, every 2 weeks, yearly, one-time, custom), category mode (all, only selected, all except), currency, accounts, opt-in entry kinds, Automatic or Manual, colour, show on Overview. [COMPLETE]
- Budget detail: remaining or spent hero, status badge, today marker, pace line, category donut with filters, trajectory chart (cumulative or daily, prior periods, to today or full period), period's entries with "Remove from this budget". [COMPLETE]
- Budget history: period trend (line or bar), watched categories with averages, period cards, load more. [COMPLETE]
- Category limits as amounts or percentages, with allocation summary and subcategory rows. [COMPLETE]
- Manage Budgets: search, drag reorder, archive, restore, delete, remaining-or-spent display switch. [COMPLETE]
- Pin to Overview (new Budgets start pinned). [COMPLETE]

### 2.8 Plan: Goals
- Goal editor: name, icon, target amount, currency, optional target date with monthly pace hint. [COMPLETE]
- Goal detail: saved, remaining, percent, progress, contributions list with "Remove from this goal", Add Contribution. [COMPLETE]
- Recurring contribution: weekly, every 2 weeks, monthly or yearly; fixed amount or split what is left. [COMPLETE]
- Manage Goals: search, reorder, archive, unarchive, delete. [COMPLETE]
- Quick deposit buttons on Goal cards. [STUB/PLANNED]

### 2.9 Plan: Loans
- Loans list with You owe and You're owed per currency, Lent / Borrowed filter, search. [COMPLETE]
- Loan editor: lent or borrowed, name, amount, source and product, start in an account or not, Book, payments-count category, Flexible or Installments plan with term, count, first due date, interval and preview. [COMPLETE]
- Loan detail: paid or collected, balance left, progress, entries, "schedule ran out" banner. [COMPLETE]
- Record payment, lend or borrow more, forgive remaining, each with Undo. [COMPLETE]
- Archive loan (removes unpaid installments) and restore with "turn the plan back on". [COMPLETE]
- Manage Loans: search, reorder, archive, delete. [COMPLETE]

### 2.10 Tax
- Tax switch in Settings showing or hiding every tax part (02 §4.9.1). [COMPLETE]
- Named, reusable Tax Rates with a default; Tax Rates management screen. [STUB/PLANNED]
- Per-entry tax: inclusive formula, snapshot of label and rate, hand-entered override. [COMPLETE]
- Tax report by Tax Period: year with quarter and month tiles, Full Year, custom range. [COMPLETE]
- Per-currency tiles: tax collected, tax paid and claimable, net owed or refundable, tax on Home entries shown but never filed. [COMPLETE]
- Charts: taxable versus exempt income, collected versus paid. [COMPLETE]
- Book breakdown and optional category breakdown; list of taxed entries with rate badge. [COMPLETE]
- Filing record: mark a period as filed (date, confirmation or note), edit, unmark; Filed badge on period tiles. [COMPLETE]
- Warning when saving, deleting or restoring an entry inside a filed period. [COMPLETE]
- Tax-off guard on the report with a one-tap "Turn on Tax". [COMPLETE]
- Needs Attention for entries arriving by Sync into a filed period. [PARTIAL]
- Tax report CSV (summary and entries). [COMPLETE]

### 2.11 Reports
- Reports hub with tabs (Tax, Monthly Ledger, Account Year, Category), saved-report chips, quick links to Subscriptions and Custom Report. [COMPLETE]
- Summary: Income, Expense, Net, Lent, Borrowed, Upcoming, Overdue per currency; period bar; account and category chips; income-and-expenses or net mode. [COMPLETE]
- Monthly Ledger (notebook style): month stepper, Full Total or Pre-tax basis, Book switch, filters, table on wide screens and cards on narrow ones. [COMPLETE]
- Account Year Ledger: month-end balances, curve and 12-month table, high and low months, year stats; tap a month to open its ledger. [COMPLETE]
- Category Report: month, Spending or Income, look-back of 3 mo, 6 mo, 1 yr or 2 yr, strip, boxes, pie and bars, benchmarks versus rolling average, category history. [COMPLETE]
- Custom Report: List, Breakdown, Compare (period versus period, Business versus Home) and Trend views; period presets and stepper; group by and then by; per-currency totals. [COMPLETE]
- Report filter sheet: period, Book, type, tax, currency, accounts, categories, text, amount range. [COMPLETE]
- Saved Reports: save, rename, update, delete (up to 200), reopen in one tap; syncs across Devices. [COMPLETE]
- Last-used filters and view remembered per screen. [COMPLETE]
- Saved Report as a pinned Overview widget. [STUB/PLANNED]
- CSV download on every report page (entries and summary flavours). [PARTIAL]
- CSV download on the Summary page. [STUB/PLANNED]
- PDF and print. [STUB/PLANNED] (deferred by decision)

### 2.12 Recently Deleted
- Page listing deleted Entries, Transfers, Accounts, Categories, Budgets, Goals, Loans and more, with kind badge and summary. [COMPLETE]
- Restore, Delete forever, Empty now (confirmed), and an inspect sheet for bundled items. [COMPLETE]
- Retention choice of 7, 15 or 30 days, confirm before a shorter value purges. [COMPLETE]
- Restore conflict dialogs: closed account, missing or deleted account, category, subcategory, Goal, Loan or Budget, filed period. [COMPLETE]
- 5-second Undo toast after deletes. [COMPLETE]
- Activity Log of changed and deleted entries. [PARTIAL]

### 2.13 Settings and Formatting
- Settings page: Appearance, Tax, Entries, Plan, Data and Backup, Workspace Tools, About, Danger zone. [COMPLETE]
- Appearance: Light / Dark / System, four accent presets (Emerald default), Comfortable or Compact density. [PARTIAL]
- Formatting and Regional: number format presets and custom separators, symbol before or after, short numbers, percentage precision, clock format, first day of week, live preview. [COMPLETE]
- Main Currency choice (display only). [COMPLETE]
- Auto-pay switches per schedule kind and "mark as paid on original day" (synced). [COMPLETE]
- Device-only display toggles (overdue strip, highlight paired transfers, daily net subtotals, budget and goal total display). [COMPLETE]
- Custom currencies (code, name, symbol, minor digits). [STUB/PLANNED]
- Workspace Tools launcher: Categories, Saved Titles, Activity Log, Recently Deleted. [COMPLETE]
- Clear This Device and Erase All Data, each behind its own confirmation. [PARTIAL]

### 2.14 Sync and Backup
- Sign in with Google (cancel, failure and missing-permission outcomes keep the app Local only); sign-in states shown. [COMPLETE]
- Account tie refusal with "Sign in as that account" or Clear This Device. [PARTIAL]
- Automatic Sync between Devices, row by row; status line with last upload, saves waiting, offline, expired, newer version. [PARTIAL]
- First sign-in on a Device with data: Combine or Replace with my Drive data. [PARTIAL]
- Large-deletion brake prompt: apply or keep. [PARTIAL]
- Needs Attention queue with per-reason fixes (02 §4.11). [PARTIAL]
- Backups: manual, automatic daily (newest 10), Safety (30 days); list with badges. [PARTIAL]
- Download a Backup; restore from a Drive Backup or a file after typing RESTORE; per-Backup delete. [PARTIAL]
- Restore notice on other Devices ("Your data was restored from a Backup"). [PARTIAL]
- Erase All Data, Clear This Device, Start Again flows. [PARTIAL]
- One tab owns the data at a time; second tab offers "Use here". [COMPLETE]
- Save tracker: retry every 30 s, throttled notice, unsaved count survives reload. [COMPLETE]
- Full-page "can't open its storage" screen with tips and Reload. [COMPLETE]

### 2.15 Import and Export
- Export Full Ledger CSV from Settings. [COMPLETE]
- Lossless v1 CSV export of entries (42 columns, 02 §5.5). [PARTIAL]
- Import of earlier-format CSV with account mapping. [COMPLETE]
- Import of v1 files, pre-v1 files and bank files with column mapping, decimal comma and date format options. [PARTIAL]
- Import Check preview (accounts, new categories with guessed Kind, new business Books, dropped links, counts, skipped rows with reasons); all-or-nothing save. [PARTIAL]
- Spreadsheet-formula guard on export and import. [PARTIAL]

### 2.16 Onboarding
- First-run welcome with three value points and Get Started; reopenable from Settings as Done. [COMPLETE]
- Blocking Main Currency prompt before the first entry. [COMPLETE]
- Default Account created when Main Currency is set (02 §6.18). [STUB/PLANNED]
- Optional Google sign-in step during first run. [STUB/PLANNED]

### 2.17 About and Help
- About page: logo, version with copy, licence, seven-topic FAQ (currencies never added, Books on shared cards, Closed Accounts, deleted by mistake, Loans as spending, tax tracking, CSV). [COMPLETE]
- Support, source, Privacy page, App Intro replay, maintainer contact, all from one configuration (02 §6.26). [COMPLETE]
- Open-source licences with search. [COMPLETE]
- Release notes page. [STUB/PLANNED]

### 2.18 Keyboard and Command Palette
- Command palette (Ctrl or Cmd K): jump to any Workspace, report, tool, account (including closed), switch Book, toggle theme, download entries CSV, New entry; fuzzy filter with hidden synonyms; arrow keys and Enter. [COMPLETE]
- N opens a new entry outside text fields; Alt 1 to Alt 5 open the Workspaces. [COMPLETE]
- Escape clears a selection or closes the top page; arrow keys, Home and End move in segmented controls and chart switchers. [COMPLETE]

---

## 3. Key User Flows

Rules referenced are in 02; flows show only the steps and the visible outcome.

### F1. First run and onboarding
1. Open the app in a browser; the welcome screen shows three points and "Get Started".
2. Tap Get Started; the app lands on Overview.
3. A blocking prompt asks for the Main Currency; nothing is saved until confirmed (02 §4.1.8).
4. The Default Account is created in that currency (02 §6.18).
5. Optionally open Settings and sign in with Google to turn on Sync (F12).
6. The user adds a first Account, then a first entry.

### F2. Add an expense
1. Press N or tap New Entry; the editor opens on Expense.
2. Type the amount (calculations allowed); the sign and colour show Outflow.
3. Choose Account (Primary preselected), type a title; a Saved Title may fill the Category.
4. Pick Category and Subcategory; Book follows the account unless changed.
5. Save (or Save and add another); a toast confirms, and says so if the entry landed in another Book.
6. The entry appears in Entries under its day, with the daily net updated.

### F3. Add income in a business Book with tax
1. With the Tax switch on and a Tax Rate available, open New Entry and choose Income.
2. Enter the amount, Account, and an Income Category; set Book to the business Book.
3. In the Tax section pick the Tax Rate (or Custom percent); the preview shows pre-tax and tax inside the amount (02 §4.9.4).
4. Save; the entry is counted as tax collected in the business Book's report.
5. If the date sits in a filed Tax Period, a warning asks before saving (F13).

### F4. Transfer between same-currency accounts
1. Open the source Account details and tap Transfer, or choose Transfer mode in the editor.
2. Pick the target (only open accounts of the same currency are listed), amount, date, optional title and note.
3. Save; two linked halves appear (Outflow and Inflow) and both balances move.
4. Transfers never appear in Income or Expense totals (02 §4.4.6).

### F5. Schedule a recurring bill and resolve it when due
1. New Entry, Expense, fill the bill; open Schedule, set repeat (for example every 1 month) and choose Repeating (paid by hand) or Subscription (auto-paid).
2. Save; the entry waits as Scheduled and shows under Scheduled and the Calendar.
3. When due it appears in the Overview attention strip.
4. Tap Mark paid (optionally change the paid amount) or Skip; the next occurrence is created (02 §4.10).
5. Undo is offered for a few seconds. A Subscription is paid by itself when auto-pay is on.

### F6. Set a budget and track it
1. Plan, New budget: name, amount, Side, schedule (for example Monthly), categories in scope, optionally accounts.
2. Save; the Budget is pinned to Overview.
3. As entries are added, the progress meter moves through normal, warning (75 to 99%) and over (100% or more).
4. Open the Budget for remaining or spent, pace line, category donut and the period's entries.
5. Optionally set Category Limits (amount or percent) and review History for past periods.

### F7. Create a goal and contribute
1. Plan, New goal: name, target amount, currency, optional target date (a monthly pace hint appears).
2. Save; open the Goal and tap Add Contribution, which opens a prefilled entry linked to the Goal.
3. Save; Saved and Remaining update.
4. Optionally set a Recurring contribution (frequency, amount or split what is left); it stops when the Goal is reached (02 §4.7.3).

### F8. Record and pay down a loan
1. Plan, Loans, New loan: Lent or Borrowed, name, amount, source, where the money started, plan (Flexible or Installments).
2. Save; a Principal entry is written, and for Installments the waiting payments appear.
3. Open the loan and tap Record Payment (Collect or Pay): amount (not above what is left), account or "Not from any account", date.
4. Balance Left and progress update; Undo is offered.
5. To end early, tap Forgive remaining and choose whether it counts as income or expense. A settled loan can be archived (02 §4.8).

### F9. Correct an account balance
1. Accounts, open the account, tap Correct balance.
2. Type the real counted balance (negative switch if needed), date and optional title.
3. Tap Update total balance; a Balance Correction entry for the difference is recorded, and a toast shows the new balance. If it already matches, the toast says so and nothing is written.
4. To change it later, delete the correction and correct again (02 §4.3.10).

### F10. Close or merge an account
1. Open the account, tap Close.
2. If it has scheduled entries, choose per entry: move to another same-currency account, or Stop.
3. Confirm; the account becomes read-only history, the Primary moves to the Default Account if needed, and an Undo toast appears for a few seconds.
4. To merge instead, tap Merge into, pick an open same-currency account, confirm; entries move and the source is removed (02 §4.3.9).
5. If deletion is wanted but the account is in use, "Why can't I delete?" explains and offers close, merge or show entries.

### F11. Filter and save a custom report and export CSV
1. Reports, Custom Report.
2. Open Filters: set period, Book, type, tax, currency, accounts, categories, text, amount range; Apply.
3. Switch between List, Breakdown, Compare and Trend; set Group by.
4. Tap Save Report, name it; it appears as a chip on the Reports hub and syncs to other Devices.
5. Tap CSV to download the current view (02 §4.16.4).

### F12. File a tax period
1. Reports, Tax tab; choose the year and a quarter, month or custom range.
2. Review collected, paid, net owed or refundable per currency, and the Book breakdown.
3. Tap CSV to export the figures for the return.
4. After filing externally, tap "Mark as filed", enter the filing date and a confirmation or note, save.
5. The period shows Filed; later edits inside it warn first (02 §4.9.12). "Unmark" reverses the record.

### F13. Sign in and sync a second device
1. On Device A, Settings, Sync and Backup, Sign in with Google; grant sign-in and both Drive permissions (02 §5.1).
2. Sync status shows uploading, then up to date.
3. On Device B (new browser), sign in with the same Google account; a brand-new Device adopts the Drive data.
4. If Device B already holds data, choose Combine or Replace with my Drive data; Sync stays paused until chosen.
5. Edits on either Device appear on the other within the check interval (02 §5.3.3).
6. If a Device is tied to another account it refuses, and offers "Sign in as that account" or Clear This Device.

### F14. Restore from Drive
1. Settings, Sync and Backup, Backups; pick a Drive Backup (or choose a file) and tap Restore.
2. Type RESTORE to confirm.
3. The app saves a Safety Backup, replaces this Device's data and uploads it as the new starting point (02 §5.4.5).
4. Other Devices show "Your data was restored from a Backup" and adopt it, keeping their own look-and-feel preferences.

### F15. Delete and recover from Recently Deleted
1. Delete an entry (editor or list); a 5-second Undo toast appears.
2. Later, Settings, Workspace Tools, Recently Deleted; find the item (kind badge and summary).
3. Tap Restore; if its account, Category, Goal, Loan or Budget is gone or closed, a dialog offers a fix (for example restore to the Default Account).
4. Or Delete forever, or Empty now; the choice applies on every Device.

### F16. Import CSV
1. Settings, Data and Backup, Import (or the palette); choose the file.
2. For a bank file, map date, amount, category, title, note and account columns; choose decimal comma or date format if needed.
3. The Import Check lists accounts to match (existing or new), new categories with a guessed Kind, new business Books, dropped links, counts and skipped rows with reasons.
4. Adjust matches and Kinds, then accept; everything saves together or nothing does (02 §5.5.14 to 15).
5. A summary shows what was added and what was skipped as duplicates.

---

## 4. Non-Functional Requirements

### 4.1 Offline and local-first
- Each Device keeps a full copy in browser storage; the app works fully when signed out, offline, or with Sync paused or blocked (02 §5.2).
- Sync, Backups and Attachment upload need network and Google sign-in; offline shows "Google Drive is unavailable while offline" and blocks restore.
- Fonts and assets ship with the app; first paint never waits on an outside host.
- Installed home-screen app and browser tab on one phone are separate Devices.

### 4.2 Privacy and local-first data
- No server database; the login server holds only an encrypted cookie in the user's browser and never sees entries (02 §5.1).
- Data lives in the browser and the user's own hidden Drive app folder; nothing goes to third parties.
- A public privacy page must match the requested Google permissions.
- One Device is tied to one Google account; no silent cross-account merge.
- Contact and branding details live in one configuration.

### 4.3 Performance
No numeric frame or load budgets are set in the notes; the stated goals and fixed values are:
- No stutter on web; theme switching and actions never redraw the whole app; only the active Workspace is mounted; sub-pages mount on demand.
- No endless animation, background blur or timer-driven redraws. Page transition 150 ms.
- Ledgers must handle large data: tables are virtualised; CSV limits of 50 MB and 200,000 rows are a design ceiling for lists.
- Upload on every save, with other-Device checks every 30 s visible and 5 min hidden (02 §5.3.3); save retry and notice throttle 30 s; Undo window 5 s.
- Type check, lint and tests fast enough to run on every change (build-side goal).

### 4.4 Responsive (desktop and mobile browsers)
- Wide layout from 928 px: single top bar (max width 1472 px); narrow layout below: compact bar, Book switch on its own row, bottom tab bar with 44 px targets and safe-area inset.
- Content centred in a 1440 px frame; Overview two columns from 992 px; page padding 16 px, 24 px from 820 px.
- Tables become stacked cards on narrow screens; hover-only controls also show on touch.
- Density modes Comfortable and Compact; no mobile-only features.

### 4.5 Accessibility and keyboard
- Targets at least 44 by 44 px; visible 3 px focus ring on keyboard focus; on/off settings are switches with a role and label; checkboxes only for multi-row selection.
- Contrast: form-field edges at least 3:1; text on accent at least 4.5:1, both Light and Dark.
- Never colour alone: money sign and wording, budget status icon plus stripe plus badge, current tab underline plus bold.
- Reduced motion respected; charts have a text summary for screen readers; the active tab is announced as current.
- Full keyboard use: palette, N, Alt 1 to 5, Escape, arrow keys in segmented controls; dialogs close on Escape and focus the safe button.
- Tabular figures on every money, percent and date column.

### 4.6 Reliability and data safety
- Every write is tracked, retried, and reported; storage failure stops the app with guidance rather than running in memory.
- One tab writes at a time (02 §5.2.5).
- Deletes are recoverable (Recently Deleted, Undo); mass deletes from another Device pause behind the brake; risky actions take a Safety Backup first (02 §5.3.10, 5.4).
- Imports and bulk edits are all-or-nothing.
- Integrity is enforced by app rules; orphans go to Needs Attention (02 §4.11).
- A Device on a newer schema stops and asks to reload rather than corrupt data.

### 4.7 Format longevity
- Formats are written to still open ten years on: CSV v1 round-trips losslessly; Backups carry a format version; after launch every change is additive only (02 §5.7).
- Every version reads older data and ignores unknown newer fields.
- Colours, IDs and preferences have fixed types; money is whole minor units.
- Version stays 0.1.0 until the first release fully on the new code, then 1.0.0.

---

## 5. Open Questions

Product-level only; everything else is in 02 §6.

1. **Numeric performance budgets.** None exist. Example: "ledger of 50,000 entries scrolls at 60 frames per second and opens in under 2 seconds." Suggested default: set budgets before build and test them.
2. **Accessibility target.** Contrast and focus rules exist, but no named standard. Example: "meets WCAG 2.2 AA." Suggested default: AA.
3. **Deep links.** Does the address change with the screen? Example: a bookmarked Custom Report URL. Suggested default: real addresses per Workspace and report, no data in the address.
4. **Installable app and offline start.** A home-screen tip banner existed; offline cold start was not specified. Suggested default: installable, loads offline once visited.
5. **Where Subscriptions and Recurring burn live.** Reached from Reports hub, Overview and palette. Example: move into Plan. Suggested default: keep under Entries, link from Overview and Reports.
6. **Goal quick deposits.** Design shows fixed amounts with a dollar sign. Example: configurable per Goal. Suggested default: per-Goal presets, no fixed currency.
7. **Saved Report limit.** Is there a limit? Suggested default: keep 200.
8. **Dashboard widgets.** Saved Reports "can feed a widget" but no widget design exists. Suggested default: pinned Saved Reports show a total strip on Overview.
9. **Activity Log scope.** Records changed and deleted entries; not stated whether it syncs or how long it is kept. Suggested default: local per Device, 90 days.
10. **Business Book management UI.** Book creation, rename and archive have no screen described. Suggested default: a Books list under Workspace Tools.
11. **Tax Rate management UI.** Named Tax Rates and a default are modelled; no screen. Suggested default: a Tax Rates list in Settings, shown only when the Tax switch is on.
12. **Sharing with an accountant.** Only CSV leaves the app. Suggested default: out of scope; CSV by email.
13. **Changelog.** Page is a placeholder. Suggested default: ship a short release-notes page at 1.0.0, omit before.
14. **Import entry points.** Import had no screen; where does it live. Suggested default: Settings, Data and Backup, plus the palette.
15. **Report print.** Deferred with PDF. Suggested default: no print stylesheet in 1.0.0.

---

## Appendix: Screens left out

Not features; not built.
- Exchange Rates page in Workspace Tools and the palette: conflicts with the no-conversion rule.
- "Display and FX" options on the account list page: foreign-exchange display is out.
- A plain Plan list page (budgets list with "Edit budgets", "Edit goals and loans"): replaced by the Plan Workspace.
- A plain Entries list page and its settings dialogs ("Auto Pay Entries", "Monthly Spending Summary", "Balance Transfer Tab"): replaced by the Entries Workspace and Settings.
- Numbered-route navigation and the 23-page eager stack: replaced by five Workspaces plus pages on demand.
- Dual-Book and tax combined toggle, and the "Unassigned" Book: no such concept.
- Norman principles button in the top bar: principles live in About only.
- Debug and Diagnostics page and Log page (developer tools behind flags): not a product feature.
- Database-file Backup restore: replaced by the versioned Backup (02 §5.4).
- "Remove this device from sync" and "Join again" wording: replaced by Clear This Device and Start Again.
