# 03 - UI Blueprint

Exospine Finance. Technology-agnostic. Canonical terms come from 02 (System and Domain Spec); validation rules that live there are cited as "02 §x.y". Status tags show how settled each part was when this was written, as evidence only: **[COMPLETE]** layout, controls, texts and states known; **[PARTIAL]** some parts known only at label level; **[STUB/PLANNED]** designed or decided, not built. Every screen is built regardless of tag.

Conventions: quoted text is exact on-screen wording (wording gaps are listed in Open Questions). Money is always per currency and never converted or added across currencies. Amounts show a minus sign (U+2212) for outflow and a plus sign for inflow; colour is never the only signal. "Toast" = brief message at the screen edge. Texts in square brackets are variables.

---

## 1. Navigation Architecture

### 1.1 App shell

Layers, top to bottom:
1. Top bar (only after onboarding is done).
2. Banners, stacked, each shown only when it applies: newer version available, large-deletion brake, first sign-in choice, data erased elsewhere, restored from Backup, Needs Attention, home-screen tip.
3. Current page (fills the rest).
4. Bottom tab bar (narrow screens only).
5. Overlays: toast, loading bar, loading progress.

Before onboarding is done only the onboarding page shows, with no bars.

Persistent across all pages: top bar (and bottom bar when narrow), banners, Book switch, theme choice, command palette. Only the active Workspace is mounted; pushed pages mount on open and unmount on close. Scroll position is kept per Workspace.

Wide top bar (window 928 px or wider), one row, max width 1472, centred:

```
[badge Exospine] [Overview][Entries][Accounts][Plan][Reports]   ...   [All|Home|Business] [sync!] [Search] [+ New Entry] [theme] [gear]
```

| Element | Behaviour |
|---|---|
| Brand | Badge, plus word "Exospine" at 1160 px or wider. Click goes to Overview. |
| Five Workspace tabs | Current tab: tinted pill, accent underline, bold text (not colour alone); marked as the current page for assistive tech. |
| Book switch | See 1.5. |
| Sync problem button | Appears only when there is a sync problem; opens Data & Backup. |
| Search | Label "Search" at 1240 px or wider, icon only below. Tooltip "Search and commands (Ctrl K)" (Cmd K on Mac). |
| New Entry | Label "New Entry" at 1060 px or wider, icon only below. Tooltip "New entry (N)". |
| Theme button | Tooltip "Switch to light theme" or "Switch to dark theme". |
| Settings gear | Tooltip "Settings". Highlighted for every page in the Settings area (see 1.3). |

Narrow top bar (under 928 px):
- Row 1: brand (word "Exospine" only at 360 px or wider), sync problem button, search icon, New Entry (label at 460 px or wider), theme, settings gear.
- Row 2: Book switch, full width, "All Books" as first option. Hidden when no business Book exists.
- No tabs in the top bar. The five tabs sit in the bottom bar: icon plus label, same selected style, minimum target 44 x 44 px, inset for device safe areas.

Page header (shared by every pushed page): back arrow (tooltip "Back", only when the page can close), small uppercase kicker, serif title, optional subtitle, optional badge, actions that wrap to a new row when space runs out, thin divider below.

Modal behaviour: editors (Entry, Budget, Goal, Loan, Category) float as a card over the page beneath, which stays visible around the card. Every other pushed page covers the page beneath. Pages fade in and out in 150 ms (no fade under reduced motion).

### 1.2 Route hierarchy

The paths below are the proposed ones. The app opens on `/overview`; the first run opens `/onboarding`.

```
/onboarding                                  first run only; also re-openable from About
/overview                                    Workspace: Overview
/entries                                     Workspace: Entries (search and list)
    ?filter=...                              preset Entry Filter
    /entries/new                             Entry editor (modal route; optional prefill params)
    /entries/:entryId                        Entry editor, existing entry (modal route)
    /entries/calendar                        Calendar
    /entries/scheduled                       Scheduled (upcoming and overdue)
    /entries/scheduled?overdue=1             Scheduled, overdue only
    /entries/subscriptions                   Subscriptions
/accounts                                    Workspace: Accounts
    /accounts/new                            Account editor, new
    /accounts/manage                         Manage and reorder accounts
    /accounts/:accountId                     Account details
    /accounts/:accountId/edit                Account editor
    /accounts/:accountId/year-ledger         Account year ledger (also under Reports)
/plan                                        Workspace: Plan
    /plan/budgets                            Manage budgets
    /plan/budgets/new                        Budget editor (modal route)
    /plan/budgets/:budgetId                  Budget detail (?period=<index>)
    /plan/budgets/:budgetId/edit             Budget editor (modal route)
    /plan/budgets/:budgetId/history          Budget history
    /plan/budgets/:budgetId/limits           Category limits
    /plan/goals                              Manage goals and loans, Goals tab
    /plan/goals/new | /plan/goals/:goalId/edit   Goal editor (modal route)
    /plan/goals/:goalId                      Goal detail
    /plan/loans                              Loans list (?filter=lent|borrowed)
    /plan/loans/manage                       Manage goals and loans, Loans tab
    /plan/loans/new | /plan/loans/:loanId/edit   Loan editor (modal route)
    /plan/loans/:loanId                      Loan detail
/reports                                     Workspace: Reports hub (tab chosen by ?tab=)
    /reports/tax                             Tax report (tab; standalone page too)
    /reports/monthly-ledger                  Monthly ledger (?month=YYYY-MM&account=)
    /reports/account-year                    Account year ledger (?account=&year=)
    /reports/category                        Category report
    /reports/summary                         Summary (?accounts=)
    /reports/custom                          Custom report (new)
    /reports/custom/:savedReportId           Custom report (saved)
/settings                                    Settings
    /settings/formatting                     Formatting & Regional
    /settings/categories                     Manage Categories
        /settings/categories/new | /:categoryId   Category editor (modal route)
    /settings/saved-titles                   Saved Titles
    /settings/activity                       Activity log
    /settings/recently-deleted               Recently Deleted
    /settings/data-backup                    Data & Backup (tabs: Sync, Backups)
    /settings/data-backup/import             Import (CSV)
    /settings/needs-attention                Needs Attention
    /settings/about                          About
        /settings/about/changelog            Changelog
        /settings/about/licences             Open-source licences
```

### 1.3 Global navigation items, in order

1. Overview
2. Entries
3. Accounts
4. Plan
5. Reports
6. (separate, right side) Settings gear

Switching to the Workspace already shown scrolls it to the top. Switching to another Workspace closes everything above the Workspaces. Pages in the Settings area (Settings, Manage Categories, Saved Titles, Activity log, Formatting, Changelog, About, Licences, Data & Backup) all light up the Settings gear; other pages keep the highlight of the Workspace beneath them.

Back: first clears the Entry selection, then closes the top page, then goes to Overview. It never leaves the app. Escape does the same but does nothing more at a Workspace root.

### 1.4 Command palette (Ctrl K / Cmd K) [COMPLETE]

Centred dialog, 600 px wide, opened from anywhere once onboarded. Only one can be open.

```
+--------------------------------------------------+
| Command palette                              [x]  |
| Jump to a view, report, account or book, or run   |
| an action. Ctrl K opens this anywhere.            |
| Filter commands: [Type to filter_______________] |
| [icon] New entry                           [N]    |
| [icon] Search entries                      ...    |
|  (list max ~380 px tall, scrolls)                 |
+--------------------------------------------------+
```

- Search field label "Filter commands", hint "Type to filter"; focused on open.
- Empty result: "Nothing matches. Try a page, report or account name."
- Matching: plain substring ranks first; letters found in order rank after. Each command also matches hidden extra words (Recently Deleted matches "trash", "restore", "undo").
- Row: icon, label, grey hint chip at right ("N", "View", "Report", "Tool", "Book", "Theme", "Export", "Account", "Closed account").
- Enter or click runs and closes. Close tooltip "Close command palette".
- Commands, in order: New entry (N); Search entries; Go to Overview, Entries, Accounts, Plan, Reports ("View"); every report ("Report": Monthly Ledger, Tax Report, Account Year Ledger, Category Report, Custom Report, Recurring Burn which opens Subscriptions); Tools ("Tool": Calendar, Scheduled, Subscriptions, Loans, Summary, Categories, Saved Titles, Activity log); Recently Deleted; Goals (opens Plan); Settings; About; Book commands "Show all books", "Show the Home book", "Show the Business book" (only when Book controls show); Switch to light/dark theme; Download CSV of entries; one row per account ("Account" or "Closed account"), opening its details over Accounts.
- There is no exchange-rates command (see Open Questions).

### 1.5 Book switcher [COMPLETE]

Segmented pill: "All" | "Home" | "Business" (label "All Books" at 1240 px or wider and always in the narrow row). The Business option shows the Book's name when exactly one active business Book exists, else "Business". Shown only while at least one active business Book exists (02 §4.2.8); there is no setting for it. It sets the Book scope for Overview, Accounts, Entries, Plan and report defaults. Choosing is instant and saved on this Device.

### 1.6 Keyboard shortcuts

| Keys | Action | Condition |
|---|---|---|
| Ctrl K / Cmd K | Open command palette | Onboarding done |
| N | New Entry | No page covers the Workspace; not typing in a text field; no Ctrl, Cmd or Alt held |
| Alt 1 to Alt 5 | Overview, Entries, Accounts, Plan, Reports | Ignored while an editor, dialog, panel or text field has focus |
| Escape | Clear Entry selection, else close top page; closes dialogs | Does nothing more at a Workspace root |
| Browser Back | Same as Escape but ends at Overview | |
| Left / Right | Move active choice in segmented controls and chart switchers (wraps) | Focus in the control |
| Home / End | First / last choice in segmented controls | Focus in the control |
| Up / Down | Move active row in command palette | Palette open |
| Enter | Run active palette row | Palette open |
| Escape (Entries page) | Clear row selection | Selection active |
| Escape / Back (Onboarding) | Close | Only when opened from Settings |

Focus ring: 3 px high-contrast outline with 3 to 4 px offset on keyboard focus only.

---

## 2. Screen-by-Screen Blueprint

Common patterns (stated once):
- Loading: most screens show a blank area (no spinner) until data arrives; where a loading bar exists it is named.
- Delete of any item moves it to Recently Deleted (02 §4.12), so delete confirmations say so.
- Discard guard: closing an editor with unsaved edits asks "Discard changes?" (texts under Entry editor; other editors use the same pattern, wording to confirm).
- Closed Account entries are read-only (02 §4.3.5).

### 2.1 Onboarding and global dialogs

#### 2.1.1 Onboarding [COMPLETE]
Purpose: first screen of a new install; explains the app in three points and starts it.

Layout (centred, no bars): app icon; title "Welcome to Exospine"; three value rows (icon, title, one line); button.

| Control | Position | Action |
|---|---|---|
| Value row "Private on-device storage" | Centre | Text: "Your accounts and entries stay on your device — no cloud account required." |
| Value row "Budgets & goals" | Centre | Text: "Track spending limits, savings goals, and loans in one calm view." |
| Value row "CSV & HST ready" | Centre | Text: "Import bank statements, export clean CSVs, and stay ready for HST filing." |
| "Get Started" | Bottom | First run: marks onboarding done and opens Overview. Reads "Done" and closes the page when opened from About. |
| Close (tooltip "Close") | Corner | Only when opened from About. |

No account creation step. Escape and Back close the page only when opened from About.

#### 2.1.2 Main Currency prompt [COMPLETE]
Purpose: blocking prompt asking for the Main Currency before the first Entry (02 §4.1.8).
- Shown as a gate on Overview until chosen. Title "Choose your Main Currency". Body: "Your totals are shown in this currency. Nothing is converted: Accounts and entries keep their own currencies. Your first Account starts in it too, and you can change it later in Settings."
- Fields: currency picker (required). Default: the currency of the first Account when data exists, else the device currency. Nothing is saved until the user confirms.
- The custom-currency form (Code, Name, Symbol, Minor digits) is reached from the picker; field rules in 02 §2.14, §4.17.

#### 2.1.3 Storage failure page [STUB/PLANNED]
Full page "Exospine can't open its storage" with tips (use a normal window, free space, try another browser), an expandable raw reason and a "Reload" button (02 §5.2.2).

#### 2.1.4 Banners [PARTIAL]
Each banner has a message and an action; texts known only from 02: "Your data was restored from a Backup" (dismiss); large-deletion brake "[Device] deleted N items. Apply this here too?" (Apply / Keep them); newer-schema notice "Newer schema version N detected in X (supported: M)" with reload; Needs Attention count (opens Needs Attention); first sign-in choice (Combine / Replace with my Drive data); Drive erased elsewhere (Clear This Device / Start Again). See 02 §5.3.

---

### 2.2 Overview

#### 2.2.1 Overview [COMPLETE]
Purpose: one-glance view of balances, this month's cash flow, budgets, goals and recent entries in the chosen Book scope.

```
[Attention strip: overdue / due today / move items]            (only when needed)
THURSDAY, DECEMBER 12, 2026 · [time zone]           [Monthly Journal] [+ New Entry]
Your Money Overview
Scope: [book or account label] · Each currency kept separate
+------------------------------------------+  +------------------------+
| Balances                    Accounts →   |  | Budgets     Open Plan →|
| [tile per currency]                      |  | rows...                |
| [Month] Cashflow  [scope badge]          |  +------------------------+
| daily bars + income vs spending          |  | Goals & Loans Manage → |
| Recurring burn (hidden if none)          |  | rows...                |
| Recent Activity            See all →     |  +------------------------+
+------------------------------------------+
   main column ~62%                              side column ~38%
```
Two columns at 992 px or wider; one column (main, then side) below.

| Control | Position | Action |
|---|---|---|
| "Accounts →" | Balances heading | Opens Accounts |
| Balance tile (per currency) | Balances strip | Shows that currency's total; tags "Primary" and "Filtered"; line "N active account(s)" plus " · N closed" when any |
| "Monthly Journal" (outlined) | Header right | Opens Monthly ledger, all accounts, current month |
| "+ New Entry" (filled) | Header right | Opens Entry editor, new |
| Cash-flow card views | Main column | Switchable views (arrow keys and buttons); daily bars and income vs spending split per currency |
| Recurring burn card | Main column | Tap opens Subscriptions; title built from totals |
| "See all →" | Recent Activity heading | Opens Entries |
| Recent Activity row | Main column | Opens Entry editor |
| "Open Plan →" / "Manage →" | Side card headings | Opens Plan / Manage goals and loans |
| Budget or goal row | Side column | Opens that Budget or Goal/Loan detail |
| Attention row action | Attention strip | Marks the item paid (label depends on the item, e.g. "Mark paid"; for a Transfer asks which account to use) |
| "Skip" (tooltip "Skip this occurrence") | Attention row | Skips one occurrence (02 §4.10.3) |
| Attention row tap | Attention strip | Opens its Entry |
| "+N more" | Attention strip | Shown when more items than fit |
| Tax chip | Attention area | Shows tax status for the current Tax Period; only when the Tax switch is on; business Books only (02 §4.9) |

Title is 34 px (26 px under 600 px). Scope follows the Book switch.

States:
- Cash flow empty: "No entries this month."; loading: blank space about 120 px tall.
- Budgets: "No budgets yet. Make one in Plan." / "Nothing pinned. Pin one in Plan." / "Your pinned budgets have ended. Pin one in Plan."; overflow "+N more in Plan".
- Goals and Loans: "No goals or loans yet." / "Nothing to show here right now." / "Nothing pinned. Pin one in Plan."
- Recent Activity: "No entries in the last two months."
- Attention strip: "Bills current" when nothing is due; "No overdue payables" for the payables line.
- Balance strip note: "Separate currencies: Each currency shows its own total and is never mixed together."

---

### 2.3 Entries module

#### 2.3.1 Entries (search and list) [COMPLETE]
Purpose: find, filter, sort, select and bulk-edit Entries.

```
< Back   FILTERED ENTRIES
Entries                                                   [New Entry]
[Search by name, note, account, or category…  x] [Date range] [More filters (n)]
[All|Income|Expense] [Taxed only] [Sort ▾] [Download CSV] [Reset]
chips: [Search: …  x] [Dates: … x] [Book: … x] ...
[ N selected · Edit | Duplicate | Copy to [Default] | Category | Account | Delete | Clear ]
Today · Dec 12                                              Net: …
  title · account ••1234 · category                    −12.00
Yesterday · Dec 11 ...
```
Title is 28 px. Back arrow only when opened from another page.

| Control | Position | Action |
|---|---|---|
| Search field | Toolbar | Placeholder "Search by name, note, account, or category…"; "Clear search" button; syntax in 02 §4.4.15 |
| "Date range" | Toolbar | Label shows the range once set; opens range picker |
| "More filters" | Toolbar | Opens Filters panel; shows count of active filters |
| Side switch | Toolbar | "All" / "Income" / "Expense" |
| "Taxed only" toggle | Toolbar | Only when Tax switch is on |
| Sort button | Toolbar | Tooltip "Sort: [current]"; options "Newest first", "Oldest first", "Largest amount", "Smallest amount", "Title A–Z" |
| Download CSV | Toolbar | Exports the current filtered list, file `entries_[date].csv`, label "Exporting CSV…" while busy; when nothing matches: "No entries match the active filters." (02 §5.5.4) |
| "Reset" (text) | Toolbar | Clears filters; shown when any is set |
| Filter chip | Chip row | Each has "Remove filter: [label]"; tapping the row opens the panel ("Filter: [label]. Open filters"). Labels: "Search: …", "Dates: …", "Book: …", "Taxed only", "Amount: from …" / "up to …" / "… – …", "Type: …", "Currency: …", "Budget: …", "Goal: …", "Loan: …", "Title: …", "Notes: …", "No subcategory" |
| Row | List | Opens Entry editor; while a selection exists, toggles the row (checkboxes always visible on touch) |
| "New Entry" (filled) | Header right | Opens Entry editor |

Body: sorted by date shows day groups with headers ("Today · [date]", "Yesterday · [date]" or full date) and each group's net per currency; any other sort shows one flat list. Row: title, account (with last four digits, or "No account" / "Unknown account"), category, amount coloured by direction (plus sign on income), tags such as "Planned"; Transfer rows show both accounts with a paired-link indicator. Order per 02 §4.4.14.

Selection bar (above list, appears with selection): "[N] selected" (+ " · Read-only archive constraint" when a Closed Account is included).

| Action | Rule |
|---|---|
| "Edit" | Enabled only with exactly one selected; otherwise "Select 1 entry to edit" |
| "Duplicate" | Copies each selected entry |
| "Copy to [Default Account name]" | Blocked for Closed-Account entries: "Closed accounts are read-only history." |
| "Category" | Dialog "Change category · [N] of [M]"; "No subcategory"; "Subcategory of [category]"; refund prompt "Make refunds?" / "[N] entry will become a refund of [category]." (plural: "[N] entries will become refunds of [category].") with Cancel and "Change?"; toast "[N] changed to [category]" (02 §4.4.10) |
| "Account" | Moves selection to another same-currency open account; blocked for Closed Accounts (02 §4.4.7) |
| "Delete" | No confirmation. Closed Account in selection: warning toast "Closed accounts are read-only history." and nothing deleted. Nothing deletable: warning toast "Nothing deleted" with count note. Entries in a filed Tax Period: confirm "Change a filed return?" with "Delete anyway". Success: toast "Deleted [N entries and M transfers (both sides)]" with "Undo" for about 5 seconds (a Transfer counts once, both halves go). Undo failure: "Couldn't undo. The entries are in Recently Deleted." |
| "Clear" | Clears selection (Escape too) |
| "Saving…" | Status shown while a bulk action runs |

Empty: filters on, no match: "No entries match your current filters." / "Try clearing the search text or one of the filters." with "Reset Filters". No entries at all: "No entries yet." / "Add an expense, income, or transfer to get started." with "New Entry".

Filters panel (side panel on wide screens, bottom drawer on narrow) [COMPLETE]: title "Filters", subtitle "Narrow the entries by what they hold.", close tooltip "Close entry filters". Combination rule: AND across kinds, OR within a kind (02 §4.4.16).

| Section | Fields |
|---|---|
| Categories | Multi-select; switch "Not these categories"; Subcategories multi-select with "No subcategory" |
| Amount | "Minimum", "Maximum" number fields; placeholders "Lowest [amount]", "Highest [amount]" |
| Accounts | Multi-select with a "none" option |
| Book | "All Books", "Business", "Home" (shown when Book controls show) |
| Side / Direction | Side: "Incoming", "Outgoing"; Direction: "Income", "Expense" (see Open Questions) |
| Entry type | Expense, Income, Normal, Upcoming, Repeating, Subscription, Loan, Balance correction |
| Paid status | Paid, Not paid, Skipped |
| Currency | One or more codes |
| Budgets / Goals / Loans | Multi-select each, each with "No budget" / "No goal" / "No loan" |
| "Taxed only" | Switch (Tax switch on) |
| "Title contains" | Text; placeholder "rent, hydro"; help "Separate words with commas to match any one." |
| "Notes contain" | Text; placeholder "march"; help "Type rent && march to find both words, or rent || lease to find either." |

Buttons: "Reset", "Cancel", "Apply".

#### 2.3.2 Entry editor [COMPLETE]
Purpose: the one editor for new and existing Entries of every kind. Opens as a card over the page beneath (max width 640 on wide screens; full screen on narrow). Title "New entry" or "Edit entry" with a close button. Load failure: "Could not open the entry. Try again." with "Close".

```
New entry                                                    [x]
[Expense | Income | Transfer]
(context chips: Contributing to: [goal] · Payment for: [loan] · Budget: [budget])
Amount                          [ USD  0.00 ]        (large)
[ ] This is a refund
Date  [Dec 12, 2026]  [Today][Yesterday][Use original date][Edit time]
Title (optional)   [Add a title, or leave blank]
Account  [dropdown]        (Transfer: From / To)
Category chips ... [more]      Subcategory chips: [No subcategory] ...
Book [Home|Business]
Tax ...   Links ...   Schedule ...   > More options
[resolution bar when scheduled]
[Cancel] [Save & add another] [Save]            Delete · Duplicate
```

Sections top to bottom (each appears only when it applies):

| # | Section | Fields and behaviour |
|---|---|---|
| 1 | Mode | Segmented "Expense" / "Income" / "Transfer" (Transfer only where allowed). Fixed text for an existing Transfer ("Transfer"), Balance Correction ("Balance correction") or loan row (the loan's label). Sign and colour flip live. |
| 2 | Context chips | "Contributing to: [goal]", "Payment for: [loan]", "Budget: [budget]"; for loan-linked entries "Loan: [name]". Shown only while the link stands. |
| 3 | Amount | Label "Amount"; required; large input with currency code and symbol; hint "Use [mark] for decimals"; accepts calculator input (plus, minus, multiply "×" or "x", divide "÷" or "/", parentheses); shows "= [total]" while calculating; opens a "Calculator" dialog. Error: "Enter an amount above zero". Balance Correction: amount locked, note "To change the amount, delete this correction and use Correct balance again." Loan rows: capped by loan limit messages. Foreign-currency entries: optional field "[CUR] Equivalent (optional)" (02 §4.1.6). |
| 4 | "This is a refund" | Switch; flips the direction of the amount. |
| 5 | Date | Label "Date"; buttons "Today", "Yesterday", "Use original date" (existing entries), "Edit time" (reveals time). Default today. |
| 6 | "Title (optional)" | Text, max 500; placeholder "Add a title, or leave blank". Saved Title suggestions appear while typing (02 §4.14.3). |
| 7 | Account | Label "Account" ("From" for Transfers); dropdown of open accounts. First option "Not from any account" where an Entry may have none. Transfer note: "Only [CUR] accounts are shown." Error: "Choose an account". Transfer: second dropdown "To"; error "Choose an account to move the money to". Closed accounts are not offered. |
| 8 | Category | Chips for main categories plus a way to open the full picker dialog (search field "Search categories"; list; empty "No categories found"; close tooltip "Close category picker"). Required for Standard entries. Error: "Choose a category". Hidden for Transfers. |
| 9 | Subcategory | Chips: "No subcategory" plus each subcategory of the chosen category. |
| 10 | "Book" | Segmented "Home" / "Business" (list of Books when several business Books exist). For Transfers the row reads "From Book and To Book". Default per 02 §4.2.4. |
| 11 | Filed-period banner | When the date falls in a filed Tax Period (see Tax). |
| 12 | Tax (label from the Tax Rate) | Only when the Tax switch is on; never on Transfers, Balance Corrections or loan rows (02 §4.9.2). See below. |
| 13 | Links | Budget, Goal and Loan pickers; only items fitting the Entry's currency and kind are listed. Budget chip: "Manual Budget" or the Budget's name, plus "Exclude from Budget". Goal chip: "Goal" or "Contributing to". Loan chip: "Loan" or "Payment for". Notice "Some links no longer fit this account and were removed." when links were dropped. |
| 14 | Schedule | Label "Schedule"; shown for repeating or upcoming entries. See below. |
| 15 | "More options" | Collapsible; shows a summary when collapsed. Contains Note (label "Note (optional)", placeholder "Add a note", max 5000), Attachments, link list. |
| 16 | Resolution bar | Scheduled entries: "Waiting to be paid" or "Waiting to be received"; buttons "Mark paid" (or "Receive") and "Skip" (02 §4.10). |
| 17 | Footer | See below. |

Schedule section:

| Field | Type | Rule / error |
|---|---|---|
| "Every" | whole number | 1 to 1000 (02 §2.4). Error "Enter a repeat length of 1 or more" |
| Unit | "Days" / "Weeks" / "Months" / "Years" | Preview line shown |
| End date | button: "No end date" (default), "Ends [date]", "Clear end date" | Error "The end date is before the start date" |
| "Mark upcoming" | switch | Note "This date is in the future." |

Tax section (label "Tax"; the tax name comes from the Tax Rate):
- Total line "[Tax word] Amount", or "Amount: [total]".
- "Edit [tax]" overrides (hand-entered); "Use calculated" returns to the calculated figure.
- Rate choices: the standard rates, "No tax", "Custom %". Custom field error: "Enter a tax rate from 0 to 99.99%." Note when the amount changed by hand: "Check the tax. The amount changed."
- Before an amount: "Enter amount to preview the tax". With no tax: "No tax applied". Preview line: "Pre-[tax] [amount] · [effect] [tax amount]". Included-rate note: "[rate]% Included".
- Filed-period warning: "This date falls in a filed period ([period titles]). Saving will change a filed return."
- Formula and rules: 02 §4.9.3 to 4.9.6.

Attachments (inside More options; label "Attachments"):
- Buttons "File", "Photo", "Add attachment". Without Google sign-in: "Sign in to Google in Settings to attach files".
- Each attachment has controls "Open [name]", "Preview [name]", "Remove [name]".
- Remove confirm: title "Remove attachment?"; text 'Remove "[name]" from this entry? The file stays in Drive.'; Cancel and "Remove".
- Limit message: "This note has no room for another attachment link. The file stays in Drive." (limits: 02 §2.5).

Footer buttons, in order: Cancel (reads "Close" for read-only entries); "Copy to [Default Account name]" (filled; Closed-Account entries); "Save & add another" (outlined; new entries only); "Save" (filled). Existing entries also show "Delete" (red text) and "Duplicate" (text). All disabled while saving or loading. Pressing Save on an invalid form shows the errors instead of saving. Save is disabled until amount above zero and Category valid, with the missing-field helper text.

Validation summary (02 §4.4): amount above zero; Category required for Standard; Account required except loan kinds; Transfer needs a "To" account on the same currency; repeat length 1 or more; end date not before start; tax rate 0 to 99.99%.

Read-only and locked states:
- Closed Account: "[Account] is a Closed Account. Its entries are read-only history." When copying is possible, adds "...to [default account] to keep working with it."
- Transfer with missing half: "The other side of this transfer is missing, so it can't be edited. Delete it from the list."
- Transfer with one half on a Closed Account: "One side of this transfer is on a Closed Account. Closed accounts are read-only history, so this transfer is locked."

Loan limit messages (loan payment and forgiveness rows): "Only [left] is left to pay on [loan], so this can be no less than [limit]." / "Only [left] is left on [loan], so this can forgive at most [limit]." / "Only [left] is left on [loan], so this payment can be at most [limit]." / loan-linked rows: "Change this on the Loan page."

Dialogs in the editor:

| Dialog | Title | Text | Buttons |
|---|---|---|---|
| Discard changes | "Discard changes?" | "You have unsaved changes in this [entry]." | "Discard", "Keep Editing" (autofocus) |
| Duplicate discard | "Discard changes?" | "The copy is made from the saved entry. Your unsaved changes in this entry will be discarded." | "Discard and duplicate", "Keep Editing" |
| Filed return | "Change a filed return?" | "This entry is dated inside [period titles], which you already filed. [Saving or deleting] changes that return." | "Go back", "[action] anyway" |
| Repeat date move | "Move which ones?" | "This [entry or transfer] repeats." | "Only this one", "This and later ones" (02 §4.10.8) |
| Delete | "Delete entry?" / "Delete transfer?" | "This entry will move to Recently Deleted." / "Both halves of this transfer will move to Recently Deleted." | Cancel, "Delete" (red) |

Toasts: "Saved."; "Saved in [book]" (entry lands in another Book); "Entry saved" (after Save & add another); "Entry saved; N attachment change(s) could not be saved"; "Saved. The attachment could not be added."; "The entry is gone." (deleted elsewhere while open); "Could not delete this entry."; copy results "Copied N entries to [account]", "Not copied." with reason note, "Copied to [account]. The original stays in the closed account.", "Could not copy this entry."

#### 2.3.3 Calendar [COMPLETE]
Purpose: each day's Entries and planned items in a month grid.

```
< Back   LEDGER & SCHEDULE
Calendar                                                   [New Entry]
[ December 2026 ▾ ] [<] [>] [Today]   [USD][CAD]   Tap a day to inspect · double-tap to add
 Mon Tue Wed ...
 [day: number, dots for planned, small income/spending amounts]
Selected day card: Today / date · totals · rows · [New Entry]
```

| Control | Position | Action |
|---|---|---|
| Month label | Month row | Opens month picker |
| "Previous month" / "Next month" arrows | Month row | Step one month |
| "Today" (outlined) | Month row | Jump to today |
| Currency chips | Month card | One per currency in the month, when more than one |
| Day cell tap | Grid | Selects the day, shows its detail |
| Day cell double-tap | Grid | Opens Entry editor on that date |
| Entry row (day card) | Day card | Opens Entry editor; Transfers count once |
| "New Entry" (filled) | Header and day card | Adds an Entry on the selected day with the current time |

Cell words: "Income", "Spending", "Transfer", "Foreign currency", "Planned". Selected day has a frame; today is marked. Empty day: "No entries recorded on this date." Loading: empty cells. Embedded mode: grid alone, without the header. Opened with a date range: only days in that range show.

#### 2.3.4 Scheduled (upcoming and overdue) [PARTIAL]
Purpose: list of Scheduled Entries waiting to be paid or skipped, with overdue first (02 §4.10.1).
Layout: page header (title "Scheduled"); list sorted by due date; overdue-only variant.

| Control | Position | Action |
|---|---|---|
| "Add Scheduled" | Header | Opens Entry editor with the Schedule section open |
| "Pay Upcoming" | Header | Pays all due entries at once |
| Row "Skip" | Row | Skips the occurrence |
| Row pay action ("Pay now") | Row | Marks paid (02 §4.10.2) |
| Row tap | Row | Opens Entry editor |

Empty and loading texts not recorded (see Open Questions).

#### 2.3.5 Subscriptions [PARTIAL]
Purpose: list of Subscription and Repeating Entries by weight, per currency, with the next 12 months of renewals ("Recurring Burn"; monthly equivalent rule 02 §4.6.9).
Controls known: per-row "Skip"; "Pay Subscriptions". Entry from Reports hub button "Subscriptions", Overview recurring-burn card, command palette. Layout beyond that is not specified.

---

### 2.4 Accounts module

#### 2.4.1 Accounts list [COMPLETE]
Purpose: all Accounts, grouped active and closed, with a per-currency filter and quick actions.

```
YOUR ACCOUNTS
Accounts                                      [Manage & Reorder] [Add Account]
Each currency stays separate. Closed accounts stay saved for your entries.
[USD][CAD][EUR]  [Show all currencies]   Showing [CUR] accounts.
Active Accounts   Click any account to see its entries.
[card][card][card] ...  (grid; column count follows width)
Archived / Closed Accounts   (only when any)
Closed accounts are read-only so your past entries stay safe. You can still view entries or copy them to [Default Account name].
[card] ...
```
Title is 28 px; "Active Accounts" heading 20 px display font. Wide-layout flag at 820 px.

Book scope: Home shows accounts whose default Book is Home or none; Business shows the others; All shows everything.

Account card: name; currency badge (upper-case code); badges "Primary" (tooltip to be reworded, see Open Questions), "Default Account", "Closed · Read-only", Book badge for business accounts; last four "•••• 1234" or "Direct"; balance; "N recorded entries" ("entry" for one); closed cards read "Read-only history — copy entries to [Default Account name] in Entries."

| Control | Position | Action |
|---|---|---|
| Whole card tap | Card | Opens Entries filtered to this account |
| "View Entries" (list icon) | Card | Entries filtered to this account |
| "Year Ledger" (chart icon) | Card | Account year ledger |
| "Details" | Card (open only) | Account details |
| "Edit" (open) / "Info" (closed) | Card | Account editor |
| "Close account" | Card (open only) | Close flow; disabled on the Default Account, tooltip explains it must stay open |
| Primary toggle (icon) | Card | Tooltip "Primary account" when already primary, else "Make primary account" |
| Currency chips | Filter row | Toggle filter; "Show all currencies" clears |
| "Manage & Reorder" (outlined) | Header | Opens Manage accounts |
| "Add Account" (filled) | Header | Opens Account editor, new |

Empty: filtered none: title "No accounts in this currency", text "Clear the currency filter to inspect all active and closed accounts.", button "Show all currencies". None at all: title "No accounts yet", text "Create an account for chequing, credit cards, or foreign currency balances.", button "Add Account". Default Account name fallback: "Cash".

#### 2.4.2 Account details [COMPLETE]
Purpose: one Account's balance, totals, categories, Entries and actions.

Regions, top to bottom:
1. Header: kicker "Account", title = account name; right "New Entry" (filled; hidden when closed).
2. Period bar: Month, Year, All time, Cycle, Custom; previous and next arrows (tooltips by kind, e.g. "Previous month"); "Cycle settings" icon when Cycle is chosen (opens scrollable "Cycle" dialog).
3. Balance hero: large balance, label "Balance".
4. Action row (outlined buttons).
5. Totals: Income, Expense, Net; Balance corrections; Lent, Borrowed, Upcoming, Overdue (each tap opens the matching Entries or Loans list).
6. Categories: heading "Categories"; segmented "Spending" / "Income"; rows with amount and share percent; empty "No spending in this period" / "No income in this period"; tap a row filters Entries by that category; "Clear filter" undoes.
7. Entries: heading "Entries", "Clear filter" when a category is picked; day groups ("Today · [date]", "Yesterday · [date]", date; "Net: [amount]"); row tags Transfer, Balance correction, Loan, Loan payment, Forgiven, Entry; Refund rows read "Sales refund" or "Purchase refund"; sub-category after a dot; row tap opens Entry editor; empty "No entries found".

Action buttons, in order:

| Button | Condition | Action |
|---|---|---|
| "Edit account" ("Account info" when closed) | Always | Account editor |
| "Year ledger" | Always | Account year ledger |
| "Correct balance" | Open | Correct balance dialog |
| "Transfer" | Open | Transfer dialog |
| "Merge into…" | Open, not Default | Merge picker, then confirm (02 §4.3.9) |
| "Close" | Open, not Default | Close flow |
| "Delete" | Open, not Default, unused | Delete confirm |
| "Why can't I delete?" | Open, not Default, in use | Can't-delete dialog |
| Note "[Name] is your built-in account and can't be closed or deleted." | Default Account, open | Replaces Close, Merge, Delete |

Dialogs:
- Delete confirm: title 'Delete "[name]"?'; text "Nothing uses [name]. It moves to Recently Deleted, where you can restore it."; Cancel and "Delete" (red). Failure toast "Could not delete account" (plus reason). On success returns to the opener.
- Merge confirm: title 'Merge into "[target]"?'; text "Every entry on [source] moves to [target], and [source] is removed." plus, when Transfers sit between them, "[N] transfer(s) between [source] and [target] will be removed." and ends "This can't be undone."; Cancel and "Merge" (red). Failure "Could not merge accounts" (plus reason).
- Purge failure toast: "Could not delete entries".

Totals and entries wait for data (no spinner).

#### 2.4.3 Close account flow [COMPLETE]
Purpose: close an Account permanently, first moving or stopping its scheduled Entries (02 §4.3.6, 4.3.7).
1. No scheduled entries: confirm dialog, title 'Close "[name]"?', text "Balance: [amount]. A closed account takes no new entries; its past entries stay as read-only history. You can undo this for a few seconds." Cancel and "Close" (red).
2. Scheduled entries exist: Close dialog (below).
3. If the Account was the Primary Account, the Primary Account moves to the Default Account.
4. Toast "Closed [name]." (warning tone, lock icon) with "Undo" for a few seconds; Undo reopens and restores the Primary Account if it moved.
5. Failure toasts (red): "Couldn't close [name]. Nothing was changed." / "Couldn't undo. [name] stays closed."

Close dialog (520 px wide; scrolls when long): title 'Close "[name]"?'; text "Balance: [amount]. It has upcoming entries. Move each to another account, or stop it. A closed account takes no new entries; its past entries stay as read-only history. You can undo this for a few seconds." One block per scheduled Entry: title (or "Untitled"), then "[amount], due [date]", then a dropdown: "Move to [account name]" for each same-currency open account (excluding the other half of any Transfer) and "Stop" (always). Default choice: first move target, else "Stop". Buttons Cancel and "Close" (red).

#### 2.4.4 Can't-delete dialog [COMPLETE]
Title: Can't delete "[name]". Message lists what uses the Account with counts: entry/entries, upcoming entry/entries, budget(s), loan(s), deleted entry/entries in Recently Deleted, deleted item(s) in Recently Deleted; ends "uses it." or "use it." (e.g. "3 entries, 1 budget uses it."). When only deleted Entries block: "N deleted entries are waiting in Recently Deleted." ("is" for one) and note "Deleting them for good also removes any deleted transfer with another account, from both accounts."
Buttons (each closes the dialog, then acts; shown only when available): Cancel; "Delete them for good" (filled; only-deleted-entries case; failure toast "Could not delete entries"); "Close account"; "Merge into…"; "Show entries" (Entries for the Account, all time).

#### 2.4.5 Merge picker [COMPLETE]
Dialog titled Merge "[source]" into. Lists open same-currency Accounts; tapping one returns it. Empty: "No other open [CUR] accounts to merge into."

#### 2.4.6 Transfer dialog [COMPLETE]
Purpose: move money between two same-currency Accounts. Dialog 520 px wide; title "Transfer"; note "From [source name]".

| Field | Type | Required | Rule / text |
|---|---|---|---|
| "To" | pick one from list of other open same-currency accounts | yes | None: "No other open [CUR] Account to move money to." Load failure: "Couldn't load the accounts." (or reason) |
| "Amount" | money, prefix currency code (e.g. "USD ") | yes | Above zero; same calculator input as Entry editor |
| "Date" | date | yes | Defaults to today; long date with year; saving stamps time of day when the date is today |
| "Title (optional)" | text | no | max 500 |
| "Note (optional)" | text | no | max 5000 |

Error line (red): "Couldn't save the transfer." (or reason). Buttons Cancel and "Transfer" (filled); "Transfer" enabled only when a To account is chosen, amount above zero, accounts loaded, nothing saving; no message otherwise. Rules: 02 §4.4.6.

#### 2.4.7 Correct balance dialog [COMPLETE]
Purpose: set an Account to a counted balance by recording the gap (02 §4.3.10). Dialog 520 px wide; title "Correct balance"; status note = account name.

Content: current balance (large); the real balance you type (large, via amount pad); difference shown as "Net" (labels for the three amounts unconfirmed, see Open Questions); "Negative amount" switch (starts following the sign of the current balance); "Title (optional)"; Date (same field as Entry editor); pad button "Update total balance"; Cancel at left. Error line: "Couldn't save the correction." (or reason).
Outcomes: toast "Updated total balance — [new balance]"; or "Balance already matches" (nothing written).

#### 2.4.8 Account editor [PARTIAL]
Purpose: add or edit an Account (fields 02 §2.2). Known pieces: add/edit form; duplicate-account prompt; opening-balance dialog; discard prompt; amount pad. Delete from the editor may pop several pages. Closed accounts open as "Account info" (read-only).

| Field | Type | Required | Rule |
|---|---|---|---|
| Name | text | yes | trimmed |
| Account type | choice | yes | default Other |
| Last 4 digits | text | no | |
| Currency | choice | yes | locked once used (02 §4.1.9) |
| Default Book | choice | no | active Books only |
| Colour | swatches | no | |
| Opening balance | money | no | opening-balance dialog; wording not recorded |

Error texts not recorded (see Open Questions).

#### 2.4.9 Manage accounts [PARTIAL]
Purpose: reorder, edit and add Accounts. Known: list with "Add Account", reorder by drag, "Edit". It may carry "Account Display" options; there is no FX part (no conversion).

---

### 2.5 Plan module

#### 2.5.1 Plan (Workspace) [PARTIAL]
Purpose: entry point for Budgets, Goals and Loans, grouped by Book, with progress. Only its links and design intent are recorded.

Regions: Budgets grouped by Book with progress meters (0 to 74% normal; 75 to 99% warning with icon, striped bar and % badge; 100%+ over; 02 §4.6.6); savings Goals with quick deposits (fixed amounts and "custom", toast feedback); pinned items; past Budgets; archived items; Loans link.

| Control | Action |
|---|---|
| "Edit budgets" | Manage budgets |
| "Edit goals & loans" | Manage goals and loans |
| "See all loans" | Loans list |
| Budget / Goal / Loan row | Opens its detail |

Budget total display ("Remaining" or "Spent") and Goal total display ("Show total saved on Goals") follow the shared preferences set in Settings.

#### 2.5.2 Manage budgets [COMPLETE]
Purpose: list, search, reorder, archive, restore and delete Budgets.

Regions: header (kicker "Plan", title "Manage budgets", subtitle "Search, reorder, archive, or remove your budgets.", button "New budget"); display card "Budget total display" with switch "Remaining" | "Spent"; search field (hint "Search budgets..."; "Clear search"; device Back clears search first); "Active budgets" section with hint "Drag to reorder"; "Archived budgets" section.

| Control | Position | Action |
|---|---|---|
| Active row | List | Opens Budget detail; shows name, scope text ("All categories" or count), progress and status |
| Edit icon (tooltip "Edit budget") | Row | Budget editor |
| Archive icon (tooltip "Archive budget") | Row | Archives |
| Delete icon (tooltip "Delete budget", red) | Row | Delete confirm (see Budget editor) |
| Archived row: "Edit", "Restore" (outlined), delete icon | List | As named |
| Drag handle | Active rows | Reorders; saved |

Empty: no match: "No budgets match "[search]"" / "Try a different search term or clear the filter." / "Clear search". None: "No budgets yet" / "Create a budget to track spending or income over time." / "New budget".

#### 2.5.3 Budget detail [COMPLETE]
Purpose: one Budget for one period: progress against the limit, category breakdown, trajectory, Entries. One scrolling column, max width about 960.

```
Expense budget                       [History] [Category limits] [Edit] [New Entry]
Groceries            (Archived)
From Dec 1 – Dec 31
[ < Previous period | Dec 1 – Dec 31 · Current period | Next period > ]  (sticky)
Hero: Remaining / Overspent    status [On track|Over|Reached]
      big number          of [limit]
      [progress bar with ghost + today marker]
      Spent | Remaining | Budget | Scheduled
      pace line
Category breakdown (donut + rows)
Spending trajectory (chart)
Entries (shared list)
```

| Control | Position | Action |
|---|---|---|
| "History" (outlined) | Header | Budget history; only for repeating Budgets when the stepper is not showing |
| "Category limits" | Header | Category limits page |
| "Edit" | Header | Budget editor |
| "New Entry" (filled) | Header | Entry editor with this Budget preselected (manual Budgets prefill the link) and income flag for income Budgets |
| Period stepper arrows | Sticky bar | Tooltips "Previous period" / "Next period" (disabled on the current period; cannot step past today). Shown only when opened from History or viewing a past period; caption "Current period" or "Past period" |
| Hero headline | Hero | Tap switches between "Remaining"/"Overspent" ("Exceeded" for income) and "Spent"/"Earned"; choice saved and shared with Plan and Overview |
| Breakdown toggles | Breakdown card | "Show subcategories" / "Group by category"; "Show <N> empty categories with limits" / "Hide empty categories" |
| Chip "Clear filter · <name>" (or "Uncategorised") | Breakdown card | Clears category filter |
| Breakdown row | Breakdown card | Tap filters Entries to that category (tap again clears) |
| Trajectory toggles | Trajectory card | "Cumulative" / "Daily"; "Prior periods" (two before; hidden for custom-range Budgets); "To today" / "Full period" |
| "Show all" | Entries heading | Clears category filter; also a link to Entries with the same filter |
| Entries page action "Remove from this budget" | Entries list | Toast "Removed <N> entry/entries from this budget." (02 §4.4.11) |

Hero details: badge "Archived" (grey) in header; metrics "Spent"/"Earned", "Remaining"/"Overspent" (red when over), "Budget", "Scheduled" (only above 0). Status badge only when the Budget has a status: "On track" (neutral), "Over" (red), "Reached" (green). Pace line (active period only): "<amount>/day remaining for <N> day(s)"; income under target "<amount>/day needed for <N> day(s)"; over "Over by <amount> · <N> day(s) left"; income over "<amount> above target · <N> day(s) left". Breakdown rows: name, "<N> entries" or "No entries", "· N% of spent/earned", "Limit <amount>". Donut centre label "Spent" or "Earned". Trajectory title "Spending trajectory" / "Earning trajectory". Counting rules: 02 §4.6.1 to 4.6.3.

States: loading and not-found show a blank page (no error text; see Open Questions).

#### 2.5.4 Budget editor [COMPLETE]
Purpose: create or edit a Budget. Modal card, max width 640. Title "New budget" or "Edit budget". Edit only: "Delete" (red, top left; absent when the route blocks delete). A status note under the title shows the schedule problem. Cancel is guarded by the discard prompt (wording to confirm).

| # | Field | Type | Required | Rule / error |
|---|---|---|---|---|
| 1 | "Budget name" | text, capitalised words, autofocus, hint "e.g. Groceries" | yes | "Enter a budget name" (after first touch; blank or spaces) |
| 2 | "Amount" | decimal money with currency code prefix | yes | "Enter an amount above zero" (after first touch). Note: 02 §2.6 allows zero; the editor requires above zero |
| 3 | "Side" | segmented "Expense" / "Income" | yes | On a saved Budget with Category Limits, confirm: title "Switch to an Income budget?" / "Switch to an Expense budget?"; text "This budget has <N> Category Limit(s) for the other Side. Review them after saving."; "Keep editing" / "Switch" |
| 4 | "Book" | choice list | when Book controls show or the saved Budget is not in Home | keeps stored Book |
| 5 | "Schedule" | preset pills "Ongoing (no date limit)", "Monthly", "Weekly", "Every 2 weeks", "Yearly", "One-time dates", "Custom repeat" | yes | Custom repeat: "Every" + number + "Days"/"Weeks"/"Months"/"Years"; maximum per unit (days 1000, weeks 500, months 100, years 10; 02 §4.6.5). Out of range: status note "Repeat length is out of range". Date fields "Starts" (one-time) or "First period starts" (repeating) and "Ends"; end before start: "The end date is before the start date". Both block Save. |
| 6 | Categories (hidden for manual Budgets) | mode "All" / "Only selected" / "All except" plus category picker | no | None picked: "Nothing picked yet: every category counts." |
| 7 | Currency | pills of codes (upper case) | yes | On change: "Category Limits keep their amounts in the new currency." |
| 8 | Accounts | account picker | no | Shows "All <CUR> accounts" when none chosen; only open accounts of that currency (closed only if already chosen) |
| 9 | "Entries that count" | three switches: "Goal contributions", "Loan entries" (note "Loan payments marked Count as Spending always count."), "Balance corrections" | no | 02 §4.6.1 |
| 10 | "More options" (collapsible; summary "Using defaults" or overrides such as "Manual budget", "Automatic budget", "Custom color", "Not on Overview", "Goal contributions included", "Loan entries included", "Balance corrections included") | "Tracking mode" segmented "Automatic" / "Manual" (locked after creation; full note wording unrecorded); "Accent color" swatches; "Show on Overview" switch | no | |
| 11 | Manage (edit only) | "Category Limits (<N>)" button (opens Category limits); "Archive" or "Restore" button | | |

Footer: "Cancel" (outlined), "Save" (filled; disabled until valid or while saving). Other validation: 02 §4.6.4.

Delete confirm: title "Delete budget?", subtitle = Budget name, text "Move this budget to Recently Deleted? You can restore it from Recently Deleted before it is permanently removed.", buttons cancel ("Keep") and "Delete budget". Toasts: 'Moved "<name>" to Recently Deleted' / 'Could not delete "<name>"'.
Load error: title as above, text "Could not open the budget. Try again.", "Close". Blank until the form is ready.

#### 2.5.5 Budget history [COMPLETE]
Purpose: past periods of one Budget with a trend chart, watched-category summaries and period cards.

Regions: header (kicker "Income budget"/"Expense budget", title "History", "Archived" badge, buttons "Edit" and "Watch categories" or "Watch categories (<N>)"); sticky "Period trend" card; "Watched categories" card (when any); period cards (two columns wide, one narrow); "Load more periods".

| Control | Action |
|---|---|
| Chart type switch | Line or bar (saved) |
| Chart point hover or tap | Highlights that period's card |
| Watched categories card | Opens Watch categories panel |
| Period card | Opens that period in Budget detail |
| "Load more periods" | Adds 5 periods (wide) or 3 (narrow) |

Period trend: series "Earned"/"Spent" plus one line per watched category; reference line "Budget limit"; legend shown when categories are watched. Watched summary rows "avg earned"/"avg spent". Period card: dates, "Current period" tag, "Earned"/"Spent", "Remaining"/"Exceeded"/"Overspent", progress bar, status colour.
Watch categories panel: title "Watch categories"; close (tooltip "Close"); search "Search categories"; main categories with check marks; empty "No categories found"; "Clear" (outlined) and "Done" (filled); choice saved per Budget.
States: blank body while loading; no empty or error text recorded.

#### 2.5.6 Category limits [COMPLETE]
Purpose: set each category's (and subcategory's) limit in one Budget, as amount or percent (02 §4.6.7, 4.6.8).

Regions: header (kicker, title "Category limits", segmented "Amount" | "Percent"; switching converts every stored limit, spinner while converting); sticky summary "Allocated · <sum> / <target>" (target = Budget amount, or "100%") with progress bar labelled "Allocated category limits", red when over; one card per main category in scope; empty "No categories in this budget's scope."

Category card: main row (name, limit text; "No limit" if zero; Percent mode shows "x% of ..."; tap to edit); collapse arrow (tooltips "Collapse subcategories" / "Expand subcategories"); when expanded, "Subcategories" heading and rows (tap to edit); subcategory total over the parent target shows a red state.

Limit dialog: title "Category limit", subtitle = category name; field "Limit amount" or "Limit (<CUR>)" (Amount mode) / "Limit percent" (Percent mode); hint "0"; helper "Enter 0 to remove this category limit."; buttons "Remove limit" (red-style, only if a limit exists), "Cancel", "Save" (disabled while saving or invalid).
Validation: blank counts as 0; not a number or below 0: "Enter a valid amount of 0 or more."; percent above 1000: "Percent cannot exceed 1000%."; saving 0 removes the limit.

#### 2.5.7 Manage goals and loans [COMPLETE]
Purpose: one list for Goals or Loans with switch, search, reorder, archive and delete.

Regions: header (kicker "Plan", title "Manage goals & loans", subtitle "Search, reorder, archive, or remove your goals and loans.", button "New goal" or "New loan" per tab); controls card (segmented "Goals" | "Loans", clears search on change; search "Search goals..." / "Search loans..."; "Clear search"); "Active goals"/"Active loans" with hint "Drag to reorder"; "Archived goals"/"Archived loans" with "Unarchive" per row.

| Row element | Detail |
|---|---|
| Status line (Goal) | "<N>% of <target>", "Completed", or the target amount while loading |
| Status line (Loan) | "To pay <amount>", "To collect <amount>", "All settled" |
| Badges | Book name, "Settled" (Loans) |
| Row tap | Opens the editor |
| Archive icon | Tooltip "Archive goal" / "Archive loan". Goals archive at once; Loans open the archive dialog; restoring a Loan opens "Turn the plan back on?" |
| Delete icon (red) | Tooltip "Delete goal" / "Delete loan"; opens the delete dialog |

Empty: no match: 'No goals match "<search>"' / 'No loans match "<search>"' with "Clear search". None: "No goals yet" / "No loans yet" with "New goal" / "New loan".

#### 2.5.8 Goal or Loan detail [COMPLETE]
Purpose: one Goal or Loan: progress, Entries, main actions. Loading: header (kicker "Loan" or "Goal") with a placeholder hero. Missing item: header only.

Header actions, in order, only those that apply:

| Action | Condition | Result |
|---|---|---|
| "Restore" | Archived Loans | "Turn the plan back on?" dialog |
| "Edit" | Always | Goal or Loan editor |
| "Lend more" / "Borrow more" | Flexible Loans | Add-more dialog; toast "Lent more recorded" / "Borrowed more recorded" with "Undo" |
| "Forgive remaining" (outlined) | Loan not settled | Forgive dialog |
| "Record Payment" (filled) | Loans | Pay dialog |
| "Add Contribution" (filled) | Goals | Entry editor with the Goal linked (income flag for income Goals) |

Hero card: tap the headline to switch total / left. Goal: "Saved" / "Remaining", target label "Target". Lent Loan: "Collected" / "Balance Left", "Original Loan". Borrowed Loan: "Paid" / "Balance Left", "Original Loan". Percent badge "<N>%"; progress bar labelled with the name, target marker when reached; metric row total, left, target; deadline status when a target date exists (text unrecorded).
Ran-out banner (Installment Loans with balance left and nothing scheduled): "<amount> left, nothing scheduled" with "Add payment" and "Forgive remaining".
Entries: count line with loading bar; shared Entries list. Goals: page action "Remove from this goal". Empty: Loans "No entries found"; Goals button "Recurring contribution".
Rules: 02 §4.7 and §4.8.

#### 2.5.9 Loan pay and add-more dialog [COMPLETE]
Two modes share one dialog.

| | Pay mode | Add-more mode |
|---|---|---|
| Opened from | "Record Payment", "Add payment" | "Lend more", "Borrow more" |
| Title | "Collect payment" (Lent) / "Pay loan" (Borrowed) | "Lend more" / "Borrow more" |
| Submit | "Collect" / "Pay" | same as title |

Fields: "Amount" (required; pay mode capped at balance left, error "Only <amount> left"); Account picker labelled "Deposit to" (Lent, pay), "Pay from" (Borrowed, pay), "Lend from" (Lent, add-more), "Put into" (Borrowed, add-more), with option "Not from any account"; "Date" (date picker; not in the future for payments, 02 §4.8.7).
Errors: empty amount "Enter a payment amount." (pay) / "Enter an amount." (add-more); amount not above zero is invalid with no separate text; save failure shown under the amount; load failure "Could not load this loan." (or reason); settled "This loan is already settled." Buttons Cancel (outlined) and submit (disabled while saving or invalid); spinner while loading.

#### 2.5.10 Forgive remaining dialog [COMPLETE]
Title "Forgive remaining", subtitle = Loan name. Text: "Records one no-account entry for what is left and settles this loan with no account balance change." (names the amount when known). Field "Counting": segmented "Not counted" | "Count as Income" (Borrowed) or "Count as Expense" (Lent). Field "Category": picker of that kind; none: "Add an Income category first" (or Expense). Error box shows the save error. Buttons "Cancel" and "Forgive remaining" (disabled until valid). Rule: 02 §4.8.8.

#### 2.5.11 Loan archive and restore dialogs [COMPLETE]
- Archive: title "Archive loan?", subtitle Loan name; text "Archiving removes <N> unpaid upcoming installment(s). Paid history stays intact, and any remaining balance still counts in You owe / You're owed."; "Cancel", "Archive loan".
- Restore: title "Turn the plan back on?", subtitle Loan name; text "Spread what's left over <N> installment(s) ..."; date field "First due date"; buttons "Cancel", "Restore without plan", "Turn plan back on". Rule: 02 §4.8.12.

#### 2.5.12 Goal or Loan delete / archive dialog [COMPLETE]
Title "Archive goal?" or "Delete goal?" (Loans: "loan"), subtitle name. Body depends on content: a Goal with Entries warns that deleting changes past totals (full text unrecorded); a Goal without Entries but with deleted Entries in Recently Deleted shows a similar warning; otherwise "This permanently deletes the goal."; Loan with unpaid installments uses the archive text above; archive-only text "Its Entries stay and count the same way, so past totals don't change. Only the goal is deleted." Buttons "Cancel" and "Delete goal" (or "Archive goal"). Toasts 'Archived "<name>"' / 'Deleted "<name>"'. Rules: 02 §4.7.4, §4.8.13.

#### 2.5.13 Recurring contribution dialog [COMPLETE]
Purpose: repeated savings into a Goal. Title "Recurring contribution"; note "<goal name> · <amount> left".

| Field | Type | Required | Rule |
|---|---|---|---|
| "Repeats" | choice: "Weekly", "Every 2 weeks", "Monthly", "Yearly" | yes | |
| "Work it out from" | segmented "Amount per contribution" / "Split what's left" | yes | |
| "Number of contributions" (split) or "Amount per contribution" (amount) | number / money | yes | |
| "Account" | picker | yes | None fits: "No open Account uses <CUR>, this Goal's currency. Open or add one to set this up." |
| "Category" | income category picker | yes | None: "No income Category yet. Add one in Categories to ..." (rest unrecorded) |
| "First contribution" | date | yes | |

Notes: "This Goal is already reached." (nothing left); load failure "Could not load this Goal. Close and try again." Buttons "Cancel" and "Save" (enabled when plan, account and category are set). Saving creates the planned Entries (02 §4.7.3).

#### 2.5.14 Goal editor [COMPLETE]
Title "New goal" or "Edit goal"; shared editor frame with discard guard. Top actions: Delete (edit), "Archive"/"Restore", "Recurring contribution" (edit only; disabled while unsaved edits).

| Field | Type | Required | Rule / error |
|---|---|---|---|
| Icon ("Choose icon", with colour) | picker | no | |
| "Goal name" | text, hint "e.g. Emergency fund" | yes | "Enter a goal name" |
| "Target amount" | money | yes | "Enter an amount above zero" |
| "Currency" | pills | when more than one possible | Locked once the Goal has contributions: "Currency is locked because this goal has contributions." |
| Target date | optional date | no | "Pick a target date that is not in the past" (a stored past date is not an error until changed). Changing it restarts the start date from today |
| "More options" (collapsible) | colour, icon, "Show on Overview" switch | no | |

Pace hint under the date (once saved amount has loaded and target and date are set): "About <amount>/mo for <N> month(s)"; "That date has passed, so there is no monthly pace to show."; "Nothing left to save: this goal is already reached."
Save disabled while invalid or saving. Load error: "Could not open the goal. Try again." with "Close".

#### 2.5.15 Loan editor [COMPLETE]
Title "New loan" or "Edit loan". Top actions as Goal editor. Fields (02 §2.9, §4.8):

| # | Field | Type | Required | Rule / error / text |
|---|---|---|---|---|
| 1 | "Lent or borrowed" | segmented "Lent" / "Borrowed" | yes | Locked once the Loan has money |
| 2 | "Loan name" | text, hint "e.g. Loan to Sam, E-bike financing" | yes | "Enter a loan name" |
| 3 | "Loan amount" | money | yes | New: "Enter an amount above zero". Edit: "Enter at least what was already paid or forgiven". Loan put into an account and saved: read-only with note "To borrow or lend more, use the loan page." |
| 4 | "Source", "Product" | text with suggestion pills from earlier values | no | hints "Who it came from or went to (optional)", "Name this product" |
| 5 | "Where the money started" | segmented "Put into an account" / "Didn't enter an account" | yes | Locked once payments exist |
| 6 | Account picker or Currency pills | | yes | Note "This loan has payments, so it stays in this account." Account note "Add an account to put the money into one." when no open account exists |
| 7 | "Book" | segmented | when Book controls show | |
| 8 | "Count payments under" (only when no account) | segmented list of categories | yes | "Choose a category". Notes "These payments count as Income." (Lent) / "These payments count as Expense." (Borrowed); none: "There is no category for these payments yet. Add one first." |
| 9 | Lock note (edit with payments) | | | "Lent or borrowed, where the money started, the account and the currency are fixed once a loan has payments." |
| 10 | "How it's repaid" | segmented "Flexible" / "Installments" | yes | |
| 11 | More options | "Start date", "Target date" (Flexible only), colour, icon, "Show on Overview" | no | |

Flexible: optional target date, error "The target date is before the start date". Installments: "Term (optional)" pills of common month counts ("<N> months") and "Custom" ("Number of months", error "Enter 1 or more months"); payment field "Expected monthly repayment" (Lent) / "Monthly payment" (Borrowed) with "Recalculate"; "Number of payments" (error "Enter the number of payments"); "First due date"; "Every" + number (default 1) + unit (hint "Enter how often a payment is due"); preview text; note "Past payments stay as recorded; upcoming installments will update."
Load error note: "Couldn't read this loan's details. Close the editor and open it again." Save blocked on any validation failure.

#### 2.5.16 Loans list [COMPLETE]
Header (kicker "Plan", title "Loans", subtitle "Money you lent or borrowed.", button "Loan" opens Loan editor). Totals card, one line per currency: "You owe <amount> · You're owed <amount>"; none: "Nothing owed either way". Segmented "All" | "Lent" | "Borrowed". Search "Search loans...". Loan cards: name (one line); badges "Lent" (green) / "Borrowed" (red), Book name, "Settled"; right side remaining amount and status ("To pay", "To collect", "All settled"); tap opens Loan detail. Empty: "No loans yet" or "No loans match". Scope follows the Book switch; archived Loans count in totals (02 §4.8.12).

---

### 2.6 Reports module

Every report below has a CSV download control (02 §4.16.4). File names use the pattern in each entry.

#### 2.6.1 Reports hub [COMPLETE]
Purpose: one place for reports; four report views in one screen plus links to Custom and Saved reports.

Regions: header (kicker "REPORTS & TAX SUMMARY", title "Reports & CRA HST", subtitle "Tax summaries, monthly spending lists, yearly balances, and category breakdowns."); quick buttons "Subscriptions" and "Custom Report"; saved-report chips (first 4; "All saved (<N>)" chip when more); segmented tab row; the chosen report below.

| Control | Action |
|---|---|
| "Subscriptions" | Opens Subscriptions |
| "Custom Report" | Opens a new Custom report |
| Saved report chip | Opens that Saved Report |
| "All saved (<N>)" | Saved list dialog: title "Saved Custom Reports", subtitle "Open any saved report."; tap a row to open |
| Tabs (arrow keys move) | "HST Report (CRA)", "Monthly Ledger", "Account Year", "Category" |

Default tab: Tax report when the Tax switch is on, else Monthly Ledger; turning tax off while on the Tax tab switches to Monthly Ledger. Only the chosen report is built. The Tax tab is hidden when tax is off.

#### 2.6.2 Monthly ledger (Monthly Journal) [COMPLETE]
Purpose: a month of Entries as a notebook-style journal with totals. File name "Monthly-Ledger".

Regions: header (kicker "Monthly Journal", title "Monthly Notebook Ledger"; for one account subtitle "[Account] · [Month Year]"); toolbar (wraps); heading; body.

| Control | Position | Action |
|---|---|---|
| Month label | Toolbar | Opens month picker |
| "Previous month" / "Next month" | Toolbar | Step |
| Amount basis switch "Full Total" / "Pre-HST" | Toolbar | Only when the Tax switch is on; amounts include tax unless Pre-tax is chosen |
| Book switch "All Books" / "Business" / "Home" | Toolbar | Only in the all-accounts view when Book controls show |
| "Filters" ("Filters (N)") | Toolbar | Opens filter panel |
| "Download CSV" | Toolbar | Exports the month |
| Row | Body | Opens Entry editor |

Heading: "[Month Year] Monthly Spending List (N entries, with tax)" or "(N entries, before tax)". Body: wide screens a scrolling virtualised table (columns per 02 §4.16.3: Day, Description, Account, Pre-tax, Tax paid, Tax collected, Total); narrow screens a card list.
States: empty title "No entries in [Month Year]", text "Switch months, broaden book filters, or add an entry to populate the notebook journal."; error title "Ledger unavailable", text "The monthly ledger could not be loaded."

#### 2.6.3 Account year ledger [COMPLETE]
Purpose: one Account's month-end balances across a year with a curve and trajectory (02 §4.3.12). File name "Account-Year-Ledger-[account name]".

Regions: header, standalone only (kicker "Annual Balance Curve", title "Account Year Ledger", subtitle "View monthly closing balances & curve for the year."); toolbar card; chart card; stats; monthly table.

| Control | Action |
|---|---|
| Account field (label "Select Account") | Picker with groups "Open Accounts" and "Archived / Closed Accounts"; close tooltip "Close account picker" |
| Year label | Opens picker titled "Select Year" (close tooltip "Close year picker") |
| "Previous year" / "Next year" | Step |
| "Download CSV" | Exports |
| Chart switcher | Balance curve / "12-Month Balance Trajectory"; readout label "Balance"; text summary for screen readers |
| Table row | Opens Monthly ledger for that month and Account |

Chart card heading "Annual Balance Curve", subtitle "[Year] Monthly Balance Curve — [account] · End of [month]". Stats: "Opened [Year] at [amount]"; "YTD change [amount]" (signed); "Year Low" and "Year High" with month and amount; "▲ High: [months] ([amount])"; "▼ Low: [months] ([amount])". Table: one row per month (closing balance and change), tags "▲ Highest" and "▼ Lowest", row text "no activity recorded" or "first activity in [Month]". A table is always available as the text alternative to the chart.
States: no accounts: "No accounts available" / "Create an account to inspect its monthly closing balances and trajectory."; error "Ledger unavailable" / "The annual ledger could not be loaded."; no months elapsed: "No months elapsed in [Year]" / "Select the current or a prior year to inspect closing balances."; loading blank.

#### 2.6.4 Category report [COMPLETE]
Purpose: where the money goes this month compared with each category's rolling average. File name "Category-Report-Spending" or "Category-Report-Income" (plus currency if picked).

Header: kicker "Benchmarks" (body: "Benchmarks & Rolling Averages"), title "Category Report", action "Download CSV". Controls, in order:

| # | Control | Detail |
|---|---|---|
| 1 | Month stepper | Label month and year with caption "vs last <N> months"; arrows "Previous month" / "Next month"; label opens month/year picker |
| 2 | Segmented "Spending" / "Income" | Switches report kind |
| 3 | Look-back "3 mo", "6 mo", "1 yr", "2 yr" | Default 1 yr (12 months) |
| 4 | Book "All Books", "Business", "Home" | Only when Book controls show; follows global Book scope |
| 5 | Currency (upper-case codes) | Shown when more than one currency appears; currency with most rows first; resets when the picked currency has no rows |

Changing Book, look-back or kind re-queries.
Summary tiles: "Spent in <Month>" / "Earned in <Month>"; "Biggest category"; "Most above average".
Share card: title "Where the money goes" / "Where income comes from"; chart switch "Strip" (default, compact split bar), "Boxes" (treemap), "Pie" (donut, centre "Spent"/"Earned"), "Bars"; tapping a part selects the category; grey "Other" part when small items group.
Benchmarks list: heading "Category Benchmarks · Current vs Rolling Average"; hint "Tap a category for history · Open ↗ for matching entries"; legend "This period" and "Average (<look-back>)"; each row: current bar, average bar, change label ("new" if nothing before, "–" if none, else percent change in words); average text "avg <amount>/mo" or "No prior average"; tap expands subcategories; action "Inspect <name> entries" opens matching Entries; toggle "Show <N> more with zero in <Month>" / "Hide <N> with zero in <Month>".
Category detail card (when selected): heading = name; line "<amount> in <Mon> · <N>% of spending (or income)"; "View Entries" (outlined); chart switch "Bar" | "Line", label "Monthly History"; line chart with reference line "Average" plus amount; hover readout "Current" and "Average"; section "Inside <name>" with parts and "<N> more".
States: empty "No spending in this window" / "No income in this window", text "No spending recorded in <Month> or the preceding <N> months." (or "income"); error "Report unavailable" / "The category report could not be loaded."; loading blank. Rule: Balance Corrections never included (02 §4.4.17).

#### 2.6.5 Tax report (HST report) [COMPLETE]
Purpose: indirect tax by quarter and month: collected, paid (input tax credit), net owed or refund, filing status, Book breakdown, Entry list; input for filing (02 §4.9). Standalone page (kicker "CRA TAXATION & ITC", title "HST Report", back button) or embedded in the Reports hub. File name "HST". The wording here uses CRA and HST; see Open Questions for a generic label.

Tax-off guard: title "Tax is off"; text "Turn on Tax to see CRA quarterly Input Tax Credit (ITC) summaries and HST CSV filings."; button "Turn on Tax" then toast "Tax turned on.".

```
[Year < 2026 >]  [Q1][Q2][Q3][Q4]  [Full Year 2026] [Pick custom date range]
  quarter tiles "Q1 2026" + "Net <amount>" + status chip;  month tiles
[Business|Home|Unassigned] [Category breakdown ◻] [Download CSV] [Filters]  [badge + Clear extra filters]
-- per currency --
 note line
 tiles: HST Collected (Sales) | Less: HST Paid (ITC) | Net Owed to CRA | HST Paid | HST on Income
 donuts: taxable vs exempt | collected vs paid
 Book Breakdown   Income breakdown   Expense breakdown   (category rows)
 Filing section
 Taxable & ITC Entries list
```

| Control | Action |
|---|---|
| Year arrows | Tooltips "Previous year" / "Next year" |
| Quarter tiles "Q1 <year>"... | Select the quarter; show "Net <amount>" when data exists and a filing status chip (values unrecorded) |
| Month tiles | Select the month |
| "Full Year <year>" | Select the year |
| "Pick custom date range" | Date range picker |
| Book segmented | Business, Home, Unassigned (see Open Questions) |
| Switch "Category breakdown" | Shows tax by category |
| "Download CSV" | Exports |
| "Filters" | Filter panel; period and type fixed here |
| "Clear extra filters" | Shown with a filter-summary badge when extra filters are set |
| Entry row | Opens Entry editor |

Per-currency section (badge shows the currency when more than one): note "Business book only · Tax is included in the total price" (when only the Business Book counts) or "Tax is included in the total price". Tiles:
- "HST Collected (Sales)": "On taxable Business sales" or "No taxable Business sales".
- "Less: HST Paid (ITC)": "Business purchases (claimable back)" or "No Business ITCs in this period".
- "Net Owed to CRA" (or "Refundable from CRA" if negative, "Net Tax Balanced" if zero): "Collected − ITC Credits".
- "HST Paid": "Tax paid on purchases (not claimable)".
- "HST on Income": "Not reported to CRA".
Charts: donut "Taxable Pre-HST" vs "Exempt / Non-HST", centre "Revenue" and "Total Revenue: <amount>", empty "No income to split in this period."; donut "HST Collected" vs "ITC Paid", centre "Net Owed" or "Refund" with "Net owed <amount>" / "Refund <amount>" / "Net balanced". Each chart has a text equivalent.
Book breakdown: heading "Book Breakdown (Business vs Home vs Unassigned)"; note "Only Business book HST counts for CRA. Home and Unassigned are not claimable."; rows "Business Book", "Home Book (Personal)", "Unassigned Book" with entry count, collected, paid (ITC), net HST, HST paid, HST on income. Income breakdown: "With HST (pre-HST)", "Without HST (Exempt)", "Total Income". Expense breakdown: "Before HST", "HST Paid (ITC)" (CRA view) or "HST Paid", "Total Expenses".
Entries list "Taxable & ITC Entries" (CRA view) or "HST Entries", with count badge; row: Book badge, rate badge ("HST 13%"), refund badge, "Pre-HST"; income "Collected" (business) or "HST"; expense "ITC" (business) or "HST Paid".

Filing section (selected period): heading "Filed with CRA on <date>" or "Ready to file <name> with CRA?"; notes "Filing confirmation unlocks once this period begins." (future), "Record the filing date and CRA confirmation number to lock the period status badge." (not filed), "CRA return recorded. Quarter status badge reflects Filed." (filed); buttons "Mark <name> as Filed", "Edit Filing", "Unmark".

| Dialog | Content |
|---|---|
| Mark / edit filing | Title "Mark <period> as Filed" or "Edit CRA Filing (<period>)"; subtitle date range; field "Filing date: <date>" (date, required, default today); field "CRA confirmation # or note (optional)" (hint "e.g. CRA Confirmation #RT-88421"); buttons "Cancel" and "Mark Filed" ("Save Changes" when editing); failure "Could not save filing: <error>". Fields: 02 §2.11 |
| Unmark confirm | Title "Unmark CRA filing?"; "Keep filed" and "Unmark filing"; toasts "CRA filing status cleared." / "Could not unmark filing: <error>" |

States: load failure "Could not load HST report data for this period."; none: "No paid entries in <period name>" / "Switch periods above or widen Book / Filter restrictions."; loading a spacer only.

#### 2.6.6 Custom report [COMPLETE]
Purpose: build any report from Entries: filter, then view as list, breakdown, comparison or trend; save it (02 §4.16). Group and compare internals only skimmed.

Header: back (tooltip "Back"); kicker "CUSTOM ANALYTICS"; title = saved report name or "Custom Report". Actions: "CSV"; "Filters" (opens filter panel); "Save Report" (unsaved) opens the name dialog; "Save Changes" (saved, changed); "Rename" (saved); "Delete" (saved).

View bar:

| Control | Detail |
|---|---|
| View segmented | "List" / "Breakdown" / "Compare" / "Trend" |
| Period stepper | Arrows (tooltips "Previous period" / "Next period"; disabled for "All time"); centre label period title or "All time"; click opens filter panel. Presets: Today, This week, This month, Last month, This quarter, Last quarter, This year, Last year, Year to date, All time, Custom |
| "Group by" / "Then by" | Dropdowns: "Main category", "Subcategory", "Account", "Book", "Month", "Quarter", "Year", "HST rate" ("Then by" adds "None") |
| Trend mode | "Income & expenses" / "Net only" / "HST" |
| Compare kind | "Period vs period" / "Business vs Home"; period pickers "A" and "B" with "Swap periods"; notes "The period filter is ignored; the two selected periods are compared." / "The book filter is ignored; Business and Home books are compared." |

A badge with the filter summary shows when filters apply. Results: totals tiles per currency (Income, Expense, Net, HST collected, HST paid, Net HST; Net and Net HST bold; currency heading when several); List (entries by day with headers); Breakdown (grouped rows); Compare (two sides with differences); Trend (chart by period). States: empty "No entries match."; error "The report could not be loaded."; loading blank.

Dialogs:
- Save name: title "Save report" or "Rename report"; field "Report name" (required, hint "e.g. Q4 Clinic Expenses"); "Cancel" and "Save" (disabled while blank). Toasts: 'Saved report "<name>".'; "Limit of 200 saved reports reached."; 'Updated "<name>".'
- Delete confirm: title "Delete report?"; text '"<name>" will be removed from saved reports. Your entries remain untouched.'; Cancel and Delete.

Report filter panel [COMPLETE]: title "Report Filters", subtitle "Filter entries by period, book, tax, accounts, or amount."

| Section | Fields |
|---|---|
| "Period" | Presets above plus Custom (date range picker) |
| "Book" | "All books", "Business", "Home", "Unassigned" |
| "Type" | "All", "Income", "Expense" |
| "HST" | "Any", "With HST", "Without HST", "Specific rate" ("Rate (%)", hint "e.g. 13 or 14"; choosing it without a number blocks Apply) |
| "Currency" | "All" or each code |
| "Accounts" | Account chips (closed accounts shown if chosen) |
| "Categories", "Subcategories" | Category picker |
| "Name or note contains" | Field "Search text", hint "Merchant or note keyword" |
| "Amount (ignoring sign)" | "Minimum", "Maximum" numbers; invalid entries ignored |

Buttons "reset" (to defaults), "cancel", "apply". Last filters and view are remembered per screen on this Device; a Saved Report keeps its own.

#### 2.6.7 Summary [COMPLETE]
Purpose: totals per currency across Accounts and categories; never added across currencies (02 §4.16.2).

Regions: header (kicker "Overview", title "Summary", subtitle "Every currency on its own, never added together."); period bar (Month, Year, All time, Cycle, Custom; arrows; "Cycle settings" opens scrollable "Cycle" dialog); account chips ("All accounts" + one per account, toggle; empty selection means all); category chips ("All categories" + one per category; strip shows "All" when none); mode segmented "Income & expenses" / "Net total"; one block per currency: headline "Total spending" or "Net total", rows Income, Expense, Net, Lent, Borrowed, Upcoming, Overdue. Empty: "Nothing to summarise" / "No entries match these Accounts yet." Summary can open narrowed to chosen accounts. CSV: summary flavour (02 §4.16.4).

#### 2.6.8 Saved Reports [PARTIAL]
Saved Reports appear as chips and in the saved list dialog (see Reports hub), and may feed a dashboard widget. Behaviour of a dashboard widget is not specified.

---

### 2.7 Settings area

#### 2.7.1 Settings [COMPLETE; Appearance card PARTIAL]
Purpose: all settings on one page. Header: kicker "Workspace Preferences", title "Settings", subtitle "Appearance, entries, plan, tax, backup, and workspace tools."

Layout: from about 880 px two columns (left: Appearance, Tax, Data & Backup; right: Entries, Plan, Workspace Tools, About; full-width Danger zone below). Narrow: one column in order Appearance, Tax, Data & Backup, Entries, Plan, Workspace Tools, About, Danger zone.

| Card | Controls |
|---|---|
| Appearance [PARTIAL] | Theme mode (Light, Dark, System), accent swatches (Emerald default, Slate, Gold, Indigo), density (Comfortable, Compact); link to Formatting & Regional. Device-only (02 §2.18). Wording unrecorded |
| Tax | Switch "Tax" (synced); subtitle "Shows HST fields, the HST report, tax chips and missing-CAD markers. Books are not affected." Heading "Default HST Rate": chips "14% NS", "13% ON", "5% AB / GST", "15% Atlantic", and "Custom…" (or "Custom (<rate>%)" when not a preset); tapping a preset saves at once with a short "Saved" flash. Custom dialog: title "Custom Default HST Rate", subtitle "Applied automatically to new taxable entries.", field "HST / GST Rate (%)", error "Enter a percentage from 0 to 99.99", buttons "cancel" and "Save Rate" (disabled while invalid). Tax Rate management (name, label, rate, default) per 02 §2.10 |
| Entries | "Scheduled entries" (caption "Synced across your devices"): switch "Auto-mark scheduled entries paid" ("Automatically post scheduled and subscription entries on their due date."); switch "Use original due date when auto-marking paid" ("Keep the scheduled entry's due date instead of today's date.", shown only when the first is on). "Display" (caption "Saved on this device only"): "Show overdue attention strip on Overview" ("Shows unpaid scheduled entries at the top of Overview."); "Highlight paired transfers" ("Shows both sides of a transfer together instead of listing them as spending."); "Show daily net subtotals" ("Shows daily money in and out for each day.") |
| Plan (caption "Saved on this device only") | "Show total spent on Budgets" ("Show total spent instead of remaining amount."); "Show total saved on Goals" ("Show total saved instead of remaining target.") |
| Data & Backup | Status badge ("Sign-in expired", "Google Drive Offline", "Google Drive Synced", "Local Storage"); line "Synced as <email>" or "Local workspace · <N> account(s)"; button "Export Full Ledger CSV" (export dialog); row "Sync & Backup" ("Sync your Devices and save or restore Backups") opens Data & Backup; Google sign-in button in the sign-in area |
| Workspace Tools (badge "Utilities") | "Manage Categories" ("Groups, subcategories & icons"); "Saved Merchant Titles" ("Auto-title rules & defaults"); "Activity Log" ("Modified & deleted entries"); "Recently Deleted" ("Restore anything you deleted") |
| About | Heading "About Exospine"; text "Version, answers to common questions, support links, and open-source licences."; button "Open About" |
| Danger zone | "Clear This Device" ("Remove your data from this device only"); "Erase All Data" ("Erase your Google Drive data and this device"); each opens its own confirm flow (wording unrecorded; type-to-confirm per 02 §5.3.12 and §5.4.5) |

All on/off settings are switches (role "switch" with a label), not checkboxes. Switch: track 48 x 28, hit target at least 48 x 44. There is no Books switch (02 §2.17), no exchange-rates tile, no debug tile in production.

#### 2.7.2 Formatting & Regional [COMPLETE]
Header: kicker "Settings", title "Formatting & Regional", subtitle "Main currency, number format, short numbers, percentages, clock, and week start." Every change saves at once with a "Saved" tick. Settings are synced (02 §2.17). Sections:

| # | Section | Control |
|---|---|---|
| 0 | Main Currency | Currency picker (02 §4.1.8) |
| 1 | Number format | Chips "System", "1,234.56", "1.234,56", "1 234,56", and "Custom…" / "Custom (<thousands> / <decimal>)" ("none" when thousands separator is empty) |
| 2 | "Preview" card | Sample amount in the chosen style |
| 3 | "Symbol position" | "Before" / "After" |
| 4 | "Short numbers" | Switch |
| 5 | "Percentage precision" | "0 decimals" / "1 decimal" / "2 decimals" |
| 6 | "Time format" | "System" / "12-hour" / "24-hour" |
| 7 | "First day of week" | "System (<detected day>)" / "Sunday" / "Monday" |

Custom number format dialog: title "Custom number format", subtitle "Choose single-character separators for amounts."; fields "Thousands separator", "Decimal separator" (one character each, not a digit or sign; message text unrecorded); live preview; "Cancel" and "Save" (enabled when both valid).

#### 2.7.3 Manage Categories and Category editor [PARTIAL / COMPLETE]
Manage Categories list [PARTIAL]: category list with edit, merge, and "transfer all entries to another category" (Category Merge, 02 §4.5.6); archived categories shown separately. Texts unrecorded.

Category editor [COMPLETE]: modal. Title "New category", "New subcategory", "Edit category" or "Edit subcategory". Status note "Enter a category name" or "Choose a parent category" blocks Save.

| # | Field | Type | Required | Rule / text |
|---|---|---|---|---|
| 1 | Icon ("Choose icon"), "Category name" | picker, text (hint "e.g. Groceries") | name yes | Choosing an icon may suggest a name if still empty or untouched |
| 2 | "Category type" | segmented "Main Category" / "Subcategory" | yes | Only when creating and not opened from a parent |
| 3 | "Parent category" | picker: "Select a category" or name; dialog title "Select parent category", subtitle "Choose the main category for this subcategory" | yes for subcategory | |
| 4 | "Category kind" | segmented "Expense" / "Income" | yes | Change on a saved category runs the kind-switch check |
| 5 | "Color" | swatches | no | |
| 6 | "Subcategories" (main, saved only) | "Add subcategory"; rows with drag handle (hint "Drag to reorder <name>") and delete icon (tooltip "Delete subcategory <name>") | | |

Balance Correction category is special: cannot be deleted, some fields hidden. Actions: "Delete" (edit only; opens category delete dialog with merge or transfer options, unrecorded); "Actions" menu: "Merge Category"/"Merge Subcategory", "Make Main Category", "Make Subcategory"; "Cancel", "Save" (disabled while saving). Toast "Subcategory Created: <name> → <parent>".
Kind-switch dialog (when entries are affected): title 'Switch "<name>" to Income?' (or Expense); lines only where they apply: "<N> entry/entries will be counted as a Sales refund / Purchase refund"; "<N> refund(s) will be counted as Income / Expense"; "Includes <N> scheduled entry/entries"; "<N> subcategory/subcategories will also switch to ..."; "<N> budget(s) reference this category"; final "Past Income, Expense, and HST totals will update. Account balances and net won't change."; buttons "Cancel" and "Switch to Income" (or Expense). Refused when covered entries sit in a filed Tax Period (02 §4.5.2).

#### 2.7.4 Saved Titles [PARTIAL]
Purpose: list and edit Saved Titles (pattern, match mode, category, subcategory; 02 §2.12, §4.14). Known: title list; "Automatically Add Titles" switch; "Delete Title?" confirm; separate add/edit page reachable only from this list. Texts otherwise unrecorded.

#### 2.7.5 Activity log [PARTIAL]
Log of modified and deleted Entries with a "Recently Deleted" button. Texts unrecorded.

#### 2.7.6 Recently Deleted [COMPLETE]
Purpose: restore or permanently delete deleted items (02 §4.12). Header: kicker "Workspace Tool", title "Recently Deleted", subtitle "Entries you deleted stay here for <N> days, on every device. Restore one to bring it back everywhere."

| Control | Action |
|---|---|
| "Keep for" choice | "<N> days" (7, 15, 30). Lowering when items would expire asks "Keep items for <N> days?" with "Apply & delete" |
| "Empty now" | Confirm "Empty Recently Deleted?" with "Empty now"; toast "Recently Deleted emptied"; failure "Could not empty: <error>" |
| Item card | Kind badge, title, short summary. Tap on a compound item opens a contents dialog (title = summary, contained rows, "Cancel", "Restore") |
| "Restore" (outlined) | Restores; failure toast "Could not restore: <error>"; success toast names the kind |
| "Delete forever" (red) | Confirm title "Delete forever?" with "Delete forever" and cancel; toast "Deleted forever: <title>"; failure "Could not delete: <error>" |

Restore conflict dialogs (each with own title and buttons):
- "Cannot restore transfer" ("Both accounts for this transfer are closed, so neither half can be restored."; OK).
- "Account is closed": "Move to Default Account" or "Restore to Default Account".
- "Restore open half only?": "Restore open half only".
- "Account is in Recently Deleted": "Restore both" or a secondary.
- "Original account is gone": restore to Default Account or restore open half only.
- "Category is in Recently Deleted": "Restore both" or "Choose category".
- "Choose replacement category": "Pick an existing category for this entry." (or "The original category was permanently deleted.").
- "Subcategory is in Recently Deleted": "Restore both" or "Restore without subcategory".
- "<Goal|Loan|Budget> is in Recently Deleted": "Restore both" or "Restore without <goal|loan|budget>".
- "Restore into filed HST period?": text "This entry's date falls inside a filed HST period (<periods>). Restoring it may change your recorded figures for that period." Buttons "Cancel" and "Restore anyway".
Empty: "Nothing was deleted lately." Loading blank.

#### 2.7.7 Data & Backup (Sync and Backups) [PARTIAL]
Purpose: sign in to Google, see Sync status, manage Backups, import and export. Reached from the Settings Data & Backup card and the sync problem button; the Backups tab is also opened directly. The structure is from 02 §5.1, §5.3, §5.4.

Regions: sign-in state (checking, signed in, signed in but offline, sign-in expired, local only); Sync status line (not signed in; uploading; up to date with time of last upload; N saves waiting; offline with N saves waiting; sign-in expired; newer version on another Device; paused by the brake; first-sign-in choice needed; removed from Sync; Drive erased on another Device); pinned pause and save-failure notices; Backups list; import and export actions.

| Control | Action |
|---|---|
| Google sign-in / sign-out | Sign-in and tie rules 02 §5.1; refusal modal with "Sign in as <account>" and "Clear This Device" |
| "Back up to Drive now" | Manual Backup |
| Backup row: "Restore", "Download", "Delete" | Delete confirm "This permanently deletes this snapshot from Google Drive." |
| "Restore from a file" | Restore flow; user types RESTORE (02 §5.4.5) |
| "Export Full Ledger CSV" | Full export (02 §5.5) |
| "Import CSV" | Opens Import |
| Sync prompts | Clear This Device / Start Again; Combine / Replace with my Drive data; brake Apply / Keep them |

Messages: "Couldn't load Drive Backups" + Retry; "Couldn't back up to Google Drive: <error>"; "Couldn't restore backup: <error>"; "Backup restored"; "Couldn't download backup: <error>"; "Couldn't delete backup: <error>"; "Unsupported file"; offline "Google Drive is unavailable while offline".

#### 2.7.8 Import (CSV) and Import Check [STUB/PLANNED]
Purpose: bring Entries in from a v1 file, an earlier Exospine file, or a bank file (02 §5.5). Planned from day one (02 §6.30).
Flow: choose file; column mapping (date, amount, category, title, note, account; decimal comma option; date-format option; debit/credit column); Import Check page showing accounts to match (existing or new), new categories with a guessed Kind (editable), new business Books, links dropped and why, counts (entries to save, already present, into closed accounts, archived categories, archived Books, transfers missing a half, rows skipped with "Row N: ..." reasons); button to save, all-or-nothing. Limits 50 MB, 200,000 rows. Error texts per 02 §5.5.

#### 2.7.9 Needs Attention [STUB/PLANNED]
Purpose: list of Entries with a broken link or state, each with fixes (02 §4.11). Rows show reason (missing account, missing category, missing Book, closed account, account currency changed, filed tax period) and the allowed fixes: reassign Account, change currency to the Account's, reassign Category/Subcategory, reassign Book, move to Default Account, delete, or "leave as is" (only for closed account and filed tax period). The choice applies on every Device. Banner count opens this page.

#### 2.7.10 About [COMPLETE]
Header: kicker "Settings", title "About <app name>". Layout: identity card on top; wide: FAQ card (wider, left) and links plus maintainer cards (right); narrow: stacked.

| Card | Content |
|---|---|
| Identity | Logo and version; action "Copy version <version>" then toast "Copied <version>"; licence label |
| FAQ ("How Exospine Works", badge "<N> Topics", 7 topics) | Rows expand to show the answer. Questions: "Why are currencies like CAD, USD, and EUR never added together?"; "How do Business and Home Books work across shared cards?"; "Why can't I edit or delete a Closed Account's old entries directly?"; "What happens if I delete an Entry or other item by mistake?"; "When does a Loan payment Count as Spending?"; "How does Exospine track Canadian CRA HST?"; "What does a CSV file need to import, and how does export work?" |
| Support & Links | "Support" (contact email, opens mail); "GitHub Source" (opens browser); "Privacy" ("How Exospine handles your data"; opens privacy page); "Changelog"; "App Intro" (reopens Onboarding); "Open-Source Licences" |
| Maintainer | Name with subtitle "Maintainer · <email>"; opens mail |

Contact details and links come from one config file. The design-philosophy card with the seven design principles lives here, never in the top bar.

#### 2.7.11 Changelog [STUB/PLANNED]
Header: kicker "About", title "Changelog", subtitle "<app name> release notes." Body card: "Release notes coming soon" / "Changelog details for <app name> will be published here in a future update."

#### 2.7.12 Open-source licences [COMPLETE]
Header: kicker "About", title "Open-Source Licences", subtitle "Loading…", "Unavailable", or a count line. Search "Search packages" (hint "Search packages..."); package rows expand to show licence text. Notices: "The licences could not be loaded. Close this page and open it again." / "No open-source licences are registered." / 'No package matches "<search>".'

---

## 3. Responsive Behavior

Breakpoints (window width):

| Width | Change |
|---|---|
| 360 px | Narrow top bar shows word "Exospine" |
| 460 px | Narrow top bar shows "New Entry" label |
| 600 px | Overview title 26 px (else 34) |
| 640 px | Page header title 26 px (else 32) |
| 700 px | Content centred in a 1440 px frame on wide windows, at least 16 px side margin |
| 820 px | Page side padding 16 to 24; Accounts wide-layout flag |
| about 880 px | Settings goes to two columns |
| 928 px | Shell switches: top bar wide (tabs inline, one row) above; compact two-row bar plus bottom tab bar below |
| 992 px | Overview two columns (main about 62%, side about 38%); one column below |
| 1060 px | Wide top bar "New Entry" label |
| 1160 px | Wide top bar wordmark |
| 1240 px | "Search" label and "All Books" label |
| 1472 px | Top bar max width |

How things adapt below 928 px:
- Shell: tabs move to a persistent bottom bar (44 px targets, safe-area inset); Book switch wraps to its own full-width row; labels collapse to icons.
- Tables: the Monthly ledger table becomes stacked cards; other wide lists use single-column rows.
- Dashboards: Overview collapses to one column (main, then side); Accounts grid reduces columns; Settings becomes one column.
- Editors and dialogs: Entry editor and other editors go full width; 520 px dialogs shrink to fit; filter panels become bottom drawers; hover-only controls also appear on touch.
- Charts: keep a text summary or table alternative; legends wrap; Budget history cards switch from two columns to one.
- Page headers: actions wrap onto a new row.
- Density: Comfortable or Compact (device preference) scales padding at every size (see Section 4).

Web only: no native app layouts.

---

## 4. Visual Design Tokens (Reference Only)

> **REPLACEABLE.** Everything in this section is the "Atelier" look, kept as a reference. It is not a requirement. Replace freely, as long as the accessibility rules in Section 2 and the contrast rules below still hold.

### 4.1 Colour roles

| Role | Light | Dark | Use |
|---|---|---|---|
| canvas | #FAF9F6 | #0D0F12 | page background |
| surface | #FFFFFF | #16191F | cards, ledger groups, dialogs |
| elevated | #F3F1EC | #1E222A | nested wells, hover, secondary panels |
| sunken | #EAE6DC | #252A34 | switch OFF track, segmented track, striped bar background |
| hairline | #E4E0D8 | #2A2F3A | 1 px card borders, table gridlines, dividers |
| fieldEdge | #78736A | #7E8494 | input borders, OFF switch border (at least 3:1) |
| ink | #16161A | #F3F4F6 | headings, numbers, body |
| inkMuted | #58565E | #A6ACB8 | captions, axis ticks, secondary text |
| header glass | rgba(250, 249, 246, 0.94) | rgba(13, 15, 18, 0.94) | top bar background; no blur |
| inflow ink / soft | #0A7A4B / #E6F6EE | #4ADE80 / #0E2B1E | positive; always with plus sign or wording |
| outflow ink / soft | #B8324B / #FBECEF | #FB7185 / #33141C | expense and over; always with U+2212 minus |
| warning ink / soft | #9A5800 / #FDF3E1 | #FBBF24 / #30220A | budget 75 to 99%; pair with icon, striped meter, % badge |
| editorial gold rule | #9E6B14 | #F5C469 | used sparingly (e.g. Primary Account mark) |

Accent presets (default Emerald). Columns: accent / accentHover / accentOn / accentSoft / accentInk.

| Preset | Mode | accent | accentHover | accentOn | accentSoft | accentInk |
|---|---|---|---|---|---|---|
| Emerald (default) | light | #0F6E56 | #0B5945 | #FFFFFF | #E6F3EF | #0B5441 |
| Emerald | dark | #34D399 | #4ADEAC | #07241B | #102B23 | #6EE7B7 |
| Slate | light | #1E4E79 | #173D60 | #FFFFFF | #EAF1F8 | #163B5C |
| Slate | dark | #7EB6E8 | #96C5EE | #091D31 | #152436 | #93C5FD |
| Gold | light | #7D520A | #644006 | #FFFFFF | #FBF4E4 | #724908 |
| Gold | dark | #F5C469 | #F7D188 | #241803 | #2C2210 | #FCD34D |
| Indigo | light | #3F3B96 | #322E7D | #FFFFFF | #EEEEFF | #353185 |
| Indigo | dark | #A5A2FA | #B8B5FC | #14123D | #1E1D3B | #C4B5FD |

Contrast rules: accentOn over accent at least 4.5:1; accentInk over accentSoft at least 4.5:1, both modes. Never colour alone: budgets and money signs also use icon, pattern or text.

### 4.2 Typography

| Role | Font | Detail |
|---|---|---|
| Display serif | Fraunces, variable, weights 600 and 700, optical size | letter spacing -0.02em, line height 1.15; view titles, hero net figure, brand wordmark, account currency hero figures. Bundled (open licence) |
| UI and body sans | Plus Jakarta Sans | weights 400, 700, 800 (500 and 600 optional); letter spacing 0; line height 1.45 to 1.55; nav, buttons, cards, labels, ledger rows, settings, dialogs |
| Tabular figures | mandatory | every money figure, percentage badge, date column and tax column |

Known sizes (px): Overview title 34 (26 under 600 px); page header title 32 (26 under 640 px); Accounts and Entries titles 28; section headings such as "Active Accounts" 20. A full type scale is not defined (see Open Questions). Fonts load from local files, not an external CDN.

### 4.3 Spacing and density

| Token | Comfortable (default) | Compact |
|---|---|---|
| Card padding | 20 px (14 mobile, 22 desktop) | 12 to 17 px |
| Row padding vertical | 12 px | 8 px |
| Row padding horizontal | 16 px | 12 px |
| Section gap | 20 px | 16 px |
| Page side padding | 16 px (24 at 820 px or wider) | same |

Minimum touch target 44 x 44 px.

### 4.4 Radii

| Token | Value | Use |
|---|---|---|
| radiusSm | 8 px | buttons, inputs, small badges |
| radiusMd | 14 px | cards, tab strip, summary wells |
| radiusLg | 20 px | hero cards, dialogs, modals |
| radiusPill | 999 px | Book pill, switches, filter chips, status badges |

### 4.5 Elevation

- Cards and panels: 1 px hairline border, flat, no shadow.
- Floating surfaces (command palette, dialogs, popovers): hairline border plus shadow offset (0, 12), blur 24, opacity at most 0.14 light and 0.36 dark. No backdrop blur, no outer-blur shadows.

### 4.6 Motion

- Page transition 150 ms ease-out fade or subtle slide; none under reduced motion.
- Button press feedback: scale 0.985.
- Switch thumb slides 20 px; no slide under reduced motion.
- Undo toast lasts 5 seconds with a countdown bar.
- Banned: always-running animations, periodic timers in navigation, long (300 ms and above) page fades.

### 4.7 Controls and focus

- Focus ring: 3 px solid, high contrast, 3 to 4 px offset, keyboard focus only.
- Switch: track 48 x 28, pill radius; OFF fill sunken with 1.5 px fieldEdge border; ON fill accent with 1.5 px accent border; thumb 20 x 20, inset 2.5 px; thumb OFF inkMuted (ink on hover), ON accentOn.
- Selected tab: tinted pill, accent underline, bold text.

### 4.8 Iconography and brand

Simple line-style icons with a text label or tooltip on every icon-only button. Brand: mark badge plus the word "Exospine" in the display serif; three mark variants (colour, mono ink, white). No design-principles button in the top bar.

---

## 5. Open Questions

UI-only. Domain questions are in 02 §6 (Book controls and tax switch, §6.1; Exchange Rates removal, §6.2; Primary vs Default Account wording, §6.3; Workspace name, §6.5; tax wording, §6.21; Unassigned Book, §6.22; backup format, §6.23; accessibility priority, §6.33).

1. **No exchange-rates screen.** Design docs list an "Exchange Rates" page under Workspace Tools and in the command palette. Omitted here by the owner rule (no currency conversion; 02 §5.6). Default: omit.
2. **Entries workspace shape.** Design docs describe Entries with sub-tabs Ledger, Calendar, Scheduled; the other shape is an Entries page with Calendar and Scheduled as separate tool pages. Default: Entries page plus Calendar and Scheduled as pages under `/entries`.
3. **Plan workspace layout.** The layout is only known by its links. Design docs add quick deposits (fixed amounts shown as examples with a currency symbol). Default: build from Section 2.5.1 and treat amounts as examples.
4. **Book switch with several business Books.** The pill shows only All, Home, Business. With two or more business Books "Business" is ambiguous. Options: a dropdown listing each Book; or "Business" means all business Books. Default: dropdown listing Books when more than one business Book exists.
5. **Book visibility rule wording.** Notes say the switch shows when "more than one book exists"; 02 §4.2.8 says when an active business Book exists. Same effect. Default: 02 wording.
6. **Tax wording.** Screens quote "HST", "CRA", "ITC". 02 §6.21 says show the Tax Rate's own label. Default: keep CRA and HST wording only where the Tax Rate label or region is HST; otherwise use the label.
7. **Primary badge tooltip.** One text calls Primary a "main backup account", mixing Primary and Default Account. Default: Primary badge tooltip "Preselected for new entries"; Default Account badge tooltip "Built-in; can't be closed or deleted. Closed accounts' entries can be copied here." (02 §6.3).
8. **Correct balance labels.** Short labels for the three amounts (current, real, difference) are not defined; "Net" is the only known label. Default: "Current balance", "Counted balance", "Net".
9. **Loading states.** Most screens show blank areas without spinners. Default: skeleton or blank for under 300 ms, then a skeleton.
10. **Missing empty or error texts:** Budget detail not found; Budget history with no periods; Scheduled; Subscriptions; Activity log; Saved Titles; Account editor errors; discard prompt for non-Entry editors; Goal/Loan deadline status text; HST filing status chip values; custom number separator error; category delete dialog; Danger zone confirms. Default: write them in the same plain style when built.
11. **Entry delete confirmation.** Bulk delete from Entries has no confirmation but has Undo; the single-Entry editor confirms. Default: keep both (Undo on bulk, confirm in editor).
12. **Side and Direction labels in the filter panel.** One draft lists Side ("Incoming", "Outgoing") and Direction ("Income", "Expense"), which look swapped against 02 (Direction = Inflow/Outflow; Side = Income/Expense). Default: Side: Income, Expense; Direction: Inflow, Outflow.
13. **"Taxed only" in two places.** Toolbar toggle and Filters panel switch. Default: one control, in the Filters panel, mirrored as a chip.
14. **Budget amount zero.** 02 §2.6 allows an amount of zero; the editor demands above zero. Default: editor rule (above zero) for new Budgets.
15. **Tax report Book split.** Includes "Unassigned" Book; 02 §6.22 says do not build. Default: Business and Home only; remove "Unassigned" from the Tax report, Custom report and report filter Book options.
16. **Settings Tax card.** Default HST Rate preset chips (14% NS, 13% ON, 5% AB / GST, 15% Atlantic) are Canadian examples; 02 §6.20 drops a default HST rate setting. Default: replace with Tax Rate management list (name, label, rate, default).
17. **Settings Tax subtitle** mentions "missing-CAD markers", a leftover of currency-specific logic. Default: reword to "missing tax marker" or drop.
18. **Monthly ledger columns** differ between docs (02 §6.37). Default: columns in 02 §4.16.3.
19. **Type scale** sizes beyond the known title sizes are undefined. Default: define a scale in the visual design pass.
20. **Appearance card** (theme, accent, density) wording is not specified. Default: labels as in Section 2.7.1.
21. **Account editor and Manage accounts** were read at label level only. Default: build from the fields in 02 §2.2 and the actions listed here.
22. **Routes.** The paths in 1.2 are proposed. There are no numeric routes.
23. **Onboarding vs Main Currency.** Onboarding has no currency step; the Main Currency prompt gates Overview. 02 §6.18 creates the Default Account when Main Currency is set. Default: first run shows Onboarding, then the Main Currency prompt before anything else.
24. **Keyboard shortcut N** is documented as "New Entry"; a few dialogs also close on Escape while others do not. Default: every dialog closes on Escape unless it holds unsaved edits, in which case the discard prompt shows.
25. **Dashboard widgets from Saved Reports** have no screen description. Default: out of scope until specified.

---

## Appendix: Screens left out

These are not built:

- A plain transactions list: replaced by the Entries page (2.3.1).
- A Plan list as a separate screen: folded into Plan (2.5.1).
- Debug page ("Debug & Diagnostics", "Debug Flags"): developer tool, only reachable with debug flags; not part of the product.
- Log page: developer tool; not part of the product.
- Exchange rates page and the "Display & FX" account options: removed by the no-conversion rule.
- A numeric route table (pages opened by number): replaced by the paths in 1.2.
- Settings dialogs on a transactions list ("Auto Pay Entries", "Monthly Spending Summary", "Balance Transfer Tab"): replaced by the Settings Entries card.
- Helper pages with no route of their own (entry-filter defaults, budget spend-display saver, goal/loan editor wrapper): not screens.
