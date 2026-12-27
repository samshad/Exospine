<p align="center">
  <img src="public/og-card.png" alt="Exospine — The backbone of your finances" width="760" />
</p>

# Exospine Finance

A local-first web app for personal and small-business money. Track daily spending, keep Home and Business Books apart, plan bills and budgets, and keep tax totals ready for tax time, all stored in SQLite inside your browser.

🌐 **Live app:** [exospine.app](https://exospine.app). Works offline after the first visit. Web-only and not installable on purpose: it runs in a browser tab.

> **Data and privacy:** Your money data stays in your browser's SQLite database. There is no server database and there are no ads. Clearing site data (or browser cleanup, such as on Safari) deletes it, so a downloaded Backup file (`exospine-backup-<date>.json`) is your only copy outside the browser until Sync is built. Visits are counted with Cloudflare Web Analytics, and Cloudflare may receive connection error reports.

---

## 🎯 What Exospine Is For

Day-to-day money rarely stays in one bucket. People log receipts, match bank files, separate household spending from side-business expenses, hold more than one currency, and keep their numbers ready for tax time. Exospine handles those everyday jobs in one browser app, keeping your data on your own Device.

---

## ✨ How It Is Different

| Kind of tool          | What is typical                                                            | What Exospine does                                                                              |
| --------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Spreadsheets**      | You build and maintain your own formulas, schedules, filters, and tax sums | Built-in categories, Saved Titles, Scheduled Entries, Budgets, and Tax Reports                  |
| **Bank-linked apps**  | Connect to bank logins and keep your ledger on a vendor server             | No bank login and no server database; bank CSV import with column mapping and full JSON Backups |
| **Accounting suites** | Built around full company bookkeeping, separate from personal money        | Home and any number of Business Books in one switcher, with inclusive receipt tax               |

### Core money rules

- 🔢 **Whole minor units:** Money is stored as unsigned integers (cents, yen, and so on) plus inflow or outflow. No floating-point money math.
- 💱 **No currency conversion:** Currencies are never mixed or converted. Totals stay per currency. Main Currency sets display order only, and an Equivalent is typed by hand for reference.
- 📅 **Civil Dates (`YYYY-MM-DD`):** Accounting dates have no time zone, so a date never shifts when you travel.
- 🗂️ **Home and Business Books:** Anything without a Book belongs to Home. Book controls appear only when an active Business Book exists.

---

## 🧩 Main Features

### ✅ Built Today (M1 to M4)

- 📊 **Overview:** Per-currency totals, Due Strip (overdue and due-today bills with one-tap pay or skip), Tax Chip for the next period, recurring burn, Budgets, and Goals & Loans cards.
- 🧾 **Entries & schedules:** Expense, income, Transfer, refund, and calculator-style amounts; filters and bulk edits; Calendar, Scheduled, Subscriptions, and auto-pay switches.
- 🏦 **Accounts & Books:** Accounts in one currency each (with balance correction, close, and merge), Home and Business Books, two-level Categories (with archive and merge), and Saved Titles.
- 🎯 **Plan:** Automatic or manual Budgets with category limits, Goals fed by linked entries, and Loans (lent, borrowed, or no-account, with installments, forgive, and respread).
- 📈 **Reports & tax:** Tax, Monthly Ledger, Account Year, Category, Summary, Custom, and Saved reports; reusable Tax Rates, hand-entered receipt tax, recorded tax periods (mark periods you filed elsewhere, with guards against accidental edits), and tax payment or refund records.
- 🛡️ **Data safety & CSV:** CSV export, bank CSV import with column mapping, Recently Deleted recovery, and Backup/restore (`exospine-backup-<date>.json`, restore asks you to type `RESTORE`) with a 14-day reminder.

### 🗺️ Planned Next (Not Built Yet)

- ☁️ **M5 (Auth, Sync & Backups):** Google sign-in, Google Drive Sync across Devices, Drive Backups, Needs Attention queue, and Entry attachments.
- 🎨 **M6 (Polish & Accessibility):** Atelier visual pass and theme modes, command palette and keyboard shortcuts, WCAG 2.2 AA audit, About/Help/Licences pages, and Activity log.

---

## 🚀 How To Use It

### Everyday flow

```mermaid
flowchart LR
  Log["1. Log an entry"] --> Due["2. Pay what is due"]
  Due --> Month["3. Look at the month"]
  Month --> Tax["4. Review tax totals"]
  Tax --> Backup["5. Download a Backup"]
```

### Use the web app

1. Open [exospine.app](https://exospine.app) in a current Chrome, Edge, Firefox, or Safari browser.
2. Click **Get Started** and pick your Main Currency. This creates your starting Cash Default Account and Starter Categories.
3. Log entries from **Entries** or **Overview**, and add Accounts, Business Books, Budgets, Goals, Loans, or Tax Rates as needed.
4. Open **Settings → Data & Backup** regularly to download `exospine-backup-<date>.json` (restoring asks you to type `RESTORE`).

### Run locally (development)

#### Requirements

- Node.js 26 or later (see [`.nvmrc`](.nvmrc))
- npm
- A current version of Chrome, Edge, Firefox or Safari

#### Setup

```bash
git clone https://github.com/samshad/Exospine.git
cd Exospine
npm install
```

#### Run

```bash
npm run dev       # start the dev server (http://localhost:5173)
npm run build     # build for production into dist/
npm run preview   # serve the production build locally
```

#### Check

```bash
npm run check         # typecheck, lint, tests and build (must pass before any PR)
npm test              # run the tests once
npm run test:watch    # run the tests in watch mode
npm run lint          # lint with zero warnings allowed
npm run format        # format the code with Prettier
```

---

## 🏗️ Architecture, Design & Flow

### Layered architecture

Imports only point downward, features never import each other, and SQLite stays inside `src/db/`. Each feature splits into Container (`hooks/`), ViewModel (`model/`), and View (`components/`).

```mermaid
flowchart TB
  App["src/app/ (Shell, Router, Providers, Zustand UI State)"]
  subgraph Feature["src/features/* (Isolated Feature)"]
    Page["Feature Page (index.ts)"]
    Hooks["hooks/ (Container)"]
    Model["model/ (ViewModel)"]
    Comp["components/ (View)"]
    Page --> Hooks
    Page --> Model
    Page --> Comp
  end
  DomainUI["src/components/domain/ (Reusable Domain Blocks)"]
  UI["src/components/ui/ (Radix / shadcn Primitives)"]
  DB["src/db/ (Repositories, Migrations, Query Hooks, Save Tracker)"]
  Worker["SQLite WASM Web Worker (OPFS opfs-sahpool)"]
  Domain["src/domain/ (Pure Money, Date, Tax and Rule Engine)"]
  Shared["src/shared/ (Generic Utilities)"]

  App --> Page
  Hooks --> DB
  Hooks --> Model
  Comp --> DomainUI
  DomainUI --> UI
  DomainUI --> Domain
  Model --> Domain
  DB --> Worker
  DB --> Domain
  DB --> Shared
  UI --> Shared
```

### Runtime and data flow

Every local write runs inside one ACID SQLite transaction (`BEGIN ... COMMIT`) in the Web Worker. Ledger rows never sit in global React state: filtering, totals, and pagination run in SQL, and long lists are virtualised. The Save Tracker retries failed writes every 30 s and keeps the unsaved count across reloads, while the single-tab lock lets one Active Tab own writes at a time (other tabs show **Use here**).

```mermaid
flowchart LR
  User["User Action"] --> View["Feature View and Container"]
  View --> Hooks["src/db/ Hooks and Save Tracker"]
  Hooks --> Lock["Single-Tab Lock (Active Tab)"]
  Lock --> Worker["SQLite Web Worker (OPFS)"]
  Worker -->|"ACID commit and query invalidation"| Cache["TanStack Query Cache"]
  Cache --> View
  Worker <-->|"Export or Restore JSON"| Backup["exospine-backup-DATE.json"]
```

### Stack and guardrails

| Concern               | Choice                                                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------------------- |
| **Core & UI**         | React, TypeScript (strict), Vite, Tailwind CSS, Radix / shadcn primitives, Lucide icons, React Router     |
| **State & data**      | TanStack Query (over SQLite), Zustand (shared UI state), TanStack Table & Virtual, Zod                    |
| **Local storage**     | `@sqlite.org/sqlite-wasm` (`opfs-sahpool` VFS in a Web Worker, no `COOP`/`COEP` headers)                  |
| **Hosting & quality** | Static files on Cloudflare, Vitest, React Testing Library, Playwright, ESLint boundaries, jscpd, Prettier |

- `npm run check` enforces typechecking, zero-warning lint, layer and feature boundaries, a 250-line file cap, SQL-in-repositories-only, duplicate detection, and a main-bundle size guard. Schema changes stay additive-only from format v1.

---

## ⚖️ Licence

Exospine Finance is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0). If you modify it and run it as a service for others, you must share the modified source code under the same licence.
