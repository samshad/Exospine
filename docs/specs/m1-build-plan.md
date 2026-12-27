# M1 Build Plan

The fixed plan for building spec [#3](https://github.com/samshad/Exospine/issues/3). It names every folder, file and exported symbol, so that nobody implementing a ticket has to decide where something goes or what it is called.

**If a ticket and this plan disagree, stop and report it. Do not pick one.** If something is missing from the plan, add the smallest thing that fits the patterns here and say so in the handoff.

## 1. Order of work

| Wave | Tickets                | Runs in parallel | Branch                      |
| ---- | ---------------------- | ---------------- | --------------------------- |
| 1    | #4, #5 (domain)        | yes, 2 worktrees | `spec/m1-domain`            |
| 2    | #6, #7 (domain)        | yes, 2 worktrees | `spec/m1-domain`            |
| 3    | #8 (database opens)    | no               | `spec/m1-storage-first-run` |
| 4    | #9 (welcome page)      | no               | `spec/m1-storage-first-run` |
| 5    | #11, #12 (gate, shell) | yes, 2 worktrees | `spec/m1-storage-first-run` |
| 6    | #13 (Save Tracker)     | no               | `spec/m1-save-safety`       |
| 7    | #14 (tab ownership)    | no               | `spec/m1-save-safety`       |
| 8    | #15 (manual checklist) | owner            | none                        |

Three pull requests, one per branch, each merged before the next branch is cut from `master`. #8 does not depend on the domain tickets, so waves 1 and 3 may run at the same time if the owner wants; the branches do not touch the same files.

Every ticket runs in its own worktree under `.worktrees/<ticket-slug>`, branched from its `spec/` branch (AGENTS.md). Sonnet writes, Opus reviews and merges into the `spec/` branch, the orchestrator opens the PR. A retro runs before each PR is opened.

## 2. Rules that apply to every ticket

- **Errors are values.** Domain and database functions that can refuse return `Result<T, E>` (below). They never throw for a bad input. `E` is a string union of reason codes; screens turn codes into sentences.
- **Brands, not bare numbers.** `MinorUnits`, `CurrencyCode`, `CivilDate`, `UtcMillis`, `TaxRate`, `BookId`, `AccountId` are branded types, created only by their parser or constructor.
- **No `Date.now()`, time zone or `navigator` inside `src/domain/`.** Callers pass the instant and zone in.
- **Whole-number math uses `bigint` inside a calculation** and converts back to `number` only after a range check. An amount can be 2^53 − 1 and a rate 99,999, so the product does not fit a `number`.
- **One file, one topic, under 250 lines.** Tests sit in `__tests__/` next to the code, named `<file>.test.ts`.
- **Shared files are append only.** `index.ts` barrels, `migrations.ts`, `query-keys.ts` and `routes.ts` hold one line per area, sorted A to Z ([`DELIVERY.md` §4](../DELIVERY.md#4-shared-files-that-many-teams-touch)).
- **Every folder exports through the layer's `index.ts`.** Other layers import `@/domain` and `@/db`, never a deep path. The one exception is `@/db/testing`, which only test files import.
- **SQL names are `snake_case`; TypeScript names are `camelCase`.** Booleans are stored as `0`/`1`, instants as integer UTC milliseconds, Civil Dates as `YYYY-MM-DD` text, money as integer Minor Units.
- **UI basics in every screen ticket:** real buttons and links, a visible label or accessible name on every control, keyboard reachable, landmarks labelled, colours only from the existing theme tokens.

## 3. Domain layer: `src/domain/`

```
src/domain/
  index.ts                  Re-exports everything below
  result.ts                 Result, ok, err
  money/
    money.ts                Money, MinorUnits, MoneyTotal, arithmetic
    currency-code.ts        CurrencyCode, parseCurrencyCode
    iso-currencies.ts       ISO_CURRENCIES data (split a-m / n-z if over 250 lines)
    region-currencies.ts    REGION_CURRENCY data, currencyForRegion
    currency-registry.ts    CurrencyInfo, CustomCurrency, createCurrencyRegistry
    amount-text.ts          parseAmount, formatAmount
    rounding.ts             divideRoundHalfAwayFromZero
  dates/
    civil-date.ts           CivilDate and its functions
    instant.ts              UtcMillis, todayIn
  books/
    book.ts                 Book, BookId, HOME_BOOK_ID, bookOrHome, bookForNewEntry
    book-scope.ts           BookScope, isInBookScope, hasActiveBusinessBook
  accounts/
    account.ts              Account, AccountId, AccountType, DEFAULT_ACCOUNT_ID
    account-guards.ts       AccountAction, checkAccountAction
  tax/
    tax-rate.ts             TaxRate, parseTaxRate, formatTaxRate
    inclusive-tax.ts        inclusiveTax, preTaxAmount
  entries/
    entry-facts.ts          Direction, CategoryKind, EntryStatus, EntryKind, CountableEntry
    refund.ts               isRefund, sideOf
    counting.ts             CountingPolicy, countsToward, incomeExpenseTotals, balanceMovement
```

### Ticket 1 (#4): Money and the currency table

```ts
// result.ts
type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
ok(value); err(error);

// money/currency-code.ts
type CurrencyCode = string & { readonly __brand: 'CurrencyCode' };
parseCurrencyCode(text: string): Result<CurrencyCode, 'invalid-currency-code'>;
// trims, upper-cases, requires 2 to 10 letters or digits

// money/money.ts
type MinorUnits = number & { readonly __brand: 'MinorUnits' };
const MAX_MINOR_UNITS = Number.MAX_SAFE_INTEGER;
interface Money { readonly amount: MinorUnits; readonly currency: CurrencyCode }
interface MoneyTotal { readonly amount: number; readonly currency: CurrencyCode } // signed
type MoneyError = 'not-whole' | 'negative' | 'too-large' | 'currency-mismatch';
minorUnits(n: number): Result<MinorUnits, MoneyError>;
money(n: number, currency: CurrencyCode): Result<Money, MoneyError>;
addMoney(a: Money, b: Money): Result<Money, MoneyError>;
signedAmount(m: Money, direction: Direction): MoneyTotal; // inflow +, outflow −
addTotals(a: MoneyTotal, b: MoneyTotal): Result<MoneyTotal, MoneyError>;
sameCurrency(a, b): boolean;

// money/currency-registry.ts
interface CurrencyInfo { code: CurrencyCode; name: string; exponent: number; isCustom: boolean }
interface CustomCurrency { code: string; name: string; symbol: string; exponent: number }
type CurrencyError = 'unknown-currency' | 'invalid-currency-code' | 'invalid-exponent' | 'duplicate-code';
interface CurrencyRegistry {
  find(code: CurrencyCode): Result<CurrencyInfo, 'unknown-currency'>;
  all(): readonly CurrencyInfo[];           // ISO first (A to Z), then custom
  search(text: string): readonly CurrencyInfo[]; // code or name, case-insensitive
}
createCurrencyRegistry(custom?: readonly CustomCurrency[]): Result<CurrencyRegistry, CurrencyError>;

// money/region-currencies.ts
currencyForRegion(region: string): CurrencyCode | undefined; // 'BD' -> BDT

// money/amount-text.ts
type AmountError = 'empty' | 'not-a-number' | 'too-many-decimals' | 'negative' | 'too-large';
interface NumberMarks { decimal: string; thousands: string } // default '.' and ','
parseAmount(text: string, currency: CurrencyInfo, marks?: NumberMarks): Result<MinorUnits, AmountError>;
formatAmount(amount: number, currency: CurrencyInfo, marks?: NumberMarks): string; // exact decimals, no symbol

// money/rounding.ts
divideRoundHalfAwayFromZero(numerator: bigint, denominator: bigint): bigint;
```

Notes: `Direction` is imported from `entries/entry-facts.ts`; Ticket 1 creates that file with the `Direction` type only, and Ticket 4 adds the rest. `ISO_CURRENCIES` holds the active ISO 4217 codes with English names and exponents. `search` is what the Main Currency picker calls. `parseAmount` ignores thousands marks and surrounding spaces, and refuses a sign.

### Ticket 2 (#5): Civil Dates

```ts
// dates/civil-date.ts
type CivilDate = string & { readonly __brand: 'CivilDate' }; // 'YYYY-MM-DD'
parseCivilDate(text: string): Result<CivilDate, 'invalid-date'>;
civilDate(year: number, month: number, day: number): Result<CivilDate, 'invalid-date'>;
civilDateParts(d: CivilDate): { year: number; month: number; day: number };
compareCivilDates(a: CivilDate, b: CivilDate): -1 | 0 | 1;
addDays(d: CivilDate, days: number): CivilDate;
isWithin(d: CivilDate, from: CivilDate, to: CivilDate): boolean; // inclusive

// dates/instant.ts
type UtcMillis = number & { readonly __brand: 'UtcMillis' };
utcMillis(n: number): UtcMillis;
todayIn(now: UtcMillis, timeZone: string): CivilDate; // Intl.DateTimeFormat, no caching
```

Date arithmetic uses UTC day numbers, never local `Date` getters. The device clock and zone are read in `src/shared/lib/device-clock.ts` (`deviceNow()`, `deviceTimeZone()`), which Ticket 2 also adds; they return plain values.

### Ticket 3 (#6): Book fallback and Closed Account guards

```ts
// books/book.ts
type BookId = string & { readonly __brand: 'BookId' };
const HOME_BOOK_ID = 'home' as BookId;
type BookKind = 'personal' | 'business' | 'unknown';
interface Book { id: BookId; name: string; kind: BookKind; colour: number | null; icon: string | null;
  sortOrder: number; isDefault: boolean; isArchived: boolean }
bookOrHome(id: BookId | null | undefined): BookId;
isActiveBook(book: Book | undefined): boolean;
bookForNewEntry(input: { accountDefaultBook: Book | undefined; viewedBook: Book | undefined }): BookId;

// books/book-scope.ts
type BookScope = { kind: 'all' } | { kind: 'one'; bookId: BookId } | { kind: 'all-except'; bookId: BookId };
isInBookScope(entryBook: BookId | null | undefined, scope: BookScope): boolean;
hasActiveBusinessBook(books: readonly Book[]): boolean;

// accounts/account.ts
type AccountId = string & { readonly __brand: 'AccountId' };
const DEFAULT_ACCOUNT_ID = 'default' as AccountId;
const DEFAULT_ACCOUNT_NAME = 'Cash';
type AccountType = 'checking' | 'savings' | 'credit-card' | 'cash' | 'digital-wallet' | 'investment' | 'other';
interface Account { id: AccountId; name: string; type: AccountType; last4: string | null; currency: CurrencyCode;
  defaultBookId: BookId | null; colour: number | null; sortOrder: number; isDefault: boolean; isClosed: boolean }

// accounts/account-guards.ts
type AccountAction = 'add-entry' | 'move-entry-off' | 'transfer' | 'balance-correction'
  | 'change-attachment' | 'rename' | 'close';
type AccountRefusal = 'account-closed' | 'default-account' | 'primary-account' | 'already-closed';
checkAccountAction(account: Account, action: AccountAction, ctx: { isPrimary: boolean }):
  Result<true, AccountRefusal>;
```

Ticket 3 uses `CurrencyCode` from Ticket 1, so it starts after Ticket 1 is merged into the `spec/` branch.

### Ticket 4 (#7): Inclusive tax, Refund netting and Counting Policies

```ts
// tax/tax-rate.ts
type TaxRate = number & { readonly __brand: 'TaxRate' }; // thousandths of a percent, 0..99_999
parseTaxRate(text: string): Result<TaxRate, 'invalid-rate' | 'too-many-decimals' | 'out-of-range'>;
taxRateFromThousandths(n: number): Result<TaxRate, 'out-of-range'>;
formatTaxRate(rate: TaxRate): string; // '14.975', '15'

// tax/inclusive-tax.ts
inclusiveTax(amount: MinorUnits, rate: TaxRate): MinorUnits;
// = divideRoundHalfAwayFromZero(amount * rate, 100_000 + rate), all bigint
preTaxAmount(amount: MinorUnits, tax: MinorUnits): Result<MinorUnits, 'tax-exceeds-amount'>;

// entries/entry-facts.ts
type Direction = 'inflow' | 'outflow';
type CategoryKind = 'income' | 'expense';
type EntryStatus = 'posted' | 'scheduled' | 'skipped';
type EntryKind = 'standard' | 'transfer' | 'balance-correction';
interface CountableEntry { amount: MinorUnits; currency: CurrencyCode; direction: Direction;
  status: EntryStatus; kind: EntryKind; categoryKind: CategoryKind | null; tax: MinorUnits | null }

// entries/refund.ts
sideOf(entry: CountableEntry): CategoryKind | null; // null for transfers, corrections, no category
isRefund(entry: CountableEntry): boolean;

// entries/counting.ts
type CountingPolicy = 'realized' | 'scheduled' | 'balance';
countsToward(entry: CountableEntry, policy: CountingPolicy): boolean;
interface SideTotals { income: number; expense: number; net: number; incomeTax: number; expenseTax: number }
incomeExpenseTotals(entries: readonly CountableEntry[], policy: CountingPolicy): Map<CurrencyCode, SideTotals>;
balanceMovement(entries: readonly CountableEntry[]): Map<CurrencyCode, number>; // posted only, every kind
```

`incomeExpenseTotals` never includes a Transfer or Balance Correction under any policy. Under `balance` it counts the same Entries as `realized`; the extra reach of `balance` is `balanceMovement`. A Refund subtracts both its amount and its tax from its Side. These functions are the reference for the rule: later SQL aggregates must return the same numbers and are tested against them.

## 4. Database layer: `src/db/`

```
src/db/
  index.ts                     Public API (below)
  client/
    db-client.ts               DbClient, SqlValue, Statement, DbError
    worker-protocol.ts         Message types between main thread and worker
    worker-client.ts           createWorkerClient(): DbClient
  worker/
    db-worker.ts               Worker entry: installs opfs-sahpool, opens, answers messages
    retry-open.ts              Retries opening the storage when another tab still holds it
    pool-options.ts            Options for the opfs-sahpool open (kept on every attempt)
    sqlite-engine.ts           createEngine(db): runs query/transaction on an oo1.DB
  testing/
    memory-client.ts           createMemoryClient(): Promise<DbClient> (':memory:', Node)
    memory-storage.ts          createMemoryStorage(): KeyValueStore in a Map (tests only)
    fake-tabs.ts               createFakeBrowser() (locks, channel), fixedOwnership() (tests only)
    fakes.ts                   Fake storage, lock and channel ports
  schema/
    migrate.ts                 migrate(client), Migration, FORMAT_VERSION
    migrations.ts              MIGRATIONS list (one line per migration, append only)
    0100-core.ts               Migration `0100-core`
  repositories/
    books-repository.ts
    accounts-repository.ts
    settings-repository.ts
    device-preferences-repository.ts
    first-run-repository.ts
  save/
    save-tracker.ts            createSaveTracker, the two local storage keys, readCount
    save-state.ts              SaveState type
    save-keys.ts               saveKeys, SaveKey (typed keys for `write`)
    ports.ts                   KeyValueStore, LockPort, ChannelPort
  tabs/
    tab-ownership.ts           createTabOwnership (deps: locks, channel, reload, optional tabId)
    tab-messages.ts            Message types and timing constants
    browser-ports.ts           navigator.locks and BroadcastChannel adapters
  startup/
    start-database.ts          startDatabase(deps): Promise<StartupResult>
    storage-support.ts         checkStorageSupport()
  hooks/
    database-context.ts        DatabaseContext, useDatabase (DatabaseProvider.tsx holds DatabaseProvider)
    query-keys.ts              queryKeys (one spread per area, append only)
    query-keys/                One file per area: preferences, settings, accounts, books
    use-device-preference.ts
    use-main-currency.ts
    use-accounts.ts
    use-books.ts
    use-save-state.ts
```

### Ticket 5 (#8): Database opens, or the app says why not

```ts
// client/db-client.ts
type SqlValue = string | number | null;
interface Statement {
  sql: string;
  params?: readonly SqlValue[];
}
type DbError = { kind: 'storage'; reason: string } | { kind: 'not-owner' };
interface DbClient {
  query<Row extends Record<string, SqlValue>>(
    sql: string,
    params?: readonly SqlValue[],
  ): Promise<Row[]>;
  transaction(statements: readonly Statement[]): Promise<void>; // all or nothing
  close(): Promise<void>;
}
```

Repositories run on the main thread and send SQL through `DbClient`. The worker and the test client both wrap an `oo1.DB` with the same `sqlite-engine.ts`, so tests exercise the real SQL. The test client lives in `src/db/testing/` and is imported only by tests; test files that use it start with `// @vitest-environment node` unless they also render React.

```ts
// schema/migrate.ts
interface Migration { id: string; statements: readonly string[] } // id 'NNNN-name'
migrate(client: DbClient): Promise<Result<readonly string[], 'newer-schema' | 'migration-failed'>>;
```

Applied ids are recorded in `schema_migrations (id TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`, which `migrate` creates if missing (ADR 0008). `migrate` applies every listed migration that is not recorded, in id order, each in one transaction that also records its id, and returns the ids it applied. `PRAGMA user_version` holds only the format version (1). A recorded id the app does not list, or a higher format version, gives `newer-schema`. Migration `0100-core` (`0100-core.ts`):

```sql
CREATE TABLE books (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL,
  colour INTEGER, icon TEXT, sort_order INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0, is_archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
INSERT INTO books (id, name, kind, is_default, created_at, updated_at)
  VALUES ('home', 'Home', 'personal', 1, 0, 0);

CREATE TABLE accounts (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, account_type TEXT NOT NULL DEFAULT 'other',
  last4 TEXT, currency TEXT NOT NULL, default_book_id TEXT, colour INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0, is_default INTEGER NOT NULL DEFAULT 0,
  is_closed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);

CREATE TABLE synced_settings (
  key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL);

CREATE TABLE device_preferences (
  key TEXT PRIMARY KEY, value TEXT NOT NULL);
```

Every synced table carries `id`, `created_at` and `updated_at` from day one, because Sync (M5) merges per row by "updated at". No foreign keys: Sync can deliver rows in any order.

```ts
// startup/start-database.ts
interface Database { client: DbClient; preferences: ReadonlyMap<string, string> }
type StartupResult =
  | { kind: 'ready'; database: Database }
  | { kind: 'parked' }
  | { kind: 'storage-failure'; reason: string };
interface StartupDeps {
  checkSupport(): Promise<Result<true, string>>;
  takeOwnership(): Promise<'active' | 'parked'>; // Ticket 5: always 'active'
  openClient(): Promise<DbClient>;
  requestPersistence(): Promise<void>;
}
startDatabase(deps: StartupDeps): Promise<StartupResult>;
browserStartupDeps(): StartupDeps;
```

Order inside `startDatabase`: `checkSupport`, `takeOwnership`, `openClient`, `SELECT 1`, `migrate`, load device preferences, `requestPersistence`. Any throw or failed `Result` becomes `storage-failure` with the raw message. Ownership comes before open because `opfs-sahpool` can only be held by one tab; a second tab that tried to open first would look like a storage failure.

```ts
// hooks/database-context.ts + hooks/DatabaseProvider.tsx
DatabaseProvider({ database, children }); useDatabase(): Database;
// hooks/query-keys.ts
queryKeys = { devicePreference: (key) => [...], mainCurrency: [...], accounts: [...], books: [...] };
// hooks/use-device-preference.ts  (the round-trip proof for this ticket)
useDevicePreference(key: DevicePreferenceKey): UseQueryResult<string | null>;
useSetDevicePreference(): UseMutationResult<void, DbError, { key: DevicePreferenceKey; value: string }>;
```

App side of this ticket: `src/app/providers/BootGate.tsx` calls `startDatabase` once and renders `StorageFailurePage`, or the children inside `DatabaseProvider`. `App` takes an optional `start` prop (`() => Promise<StartupResult>`, default `browserStartupDeps`-based) so tests can pass a memory-backed start. Add `src/app/pages/StorageFailurePage.tsx` and `src/app/__tests__/helpers/render-app.tsx` (`renderApp({ path, seed, start })`), which every later app test uses.

Public API added to `src/db/index.ts`: the types above, `startDatabase`, `browserStartupDeps`, `DatabaseProvider`, `useDatabase`, the hooks, and `queryKeys`.

### Ticket 6 (#9): Welcome page and first-run routing

- Device preference key: `onboardingDone`, value `'1'`. Keys are a union type `DevicePreferenceKey` in `device-preferences-repository.ts`.
- `src/app/router/FirstRunGate.tsx`: a layout component at the root route. It reads the preference and renders `OnboardingPage` or `<Outlet />`. Ticket 7 adds the Main Currency step to this same component. No redirects: the address stays what the user typed.
- `src/app/pages/OnboardingPage.tsx`: props `{ mode: 'first-run' | 'review'; onDone(): void }`. The `/onboarding` route renders it in `review` mode ("Done" goes back).
- Value rows (final text): "Private by default: your Accounts and Entries stay on this device." / "Every currency, exact to the last unit: nothing is converted or rounded." / "Home and business in one place, kept apart by Books."

### Ticket 7 (#11): Main Currency gate creates the "Cash" account

```ts
// repositories/settings-repository.ts
type SyncedSettingKey = 'mainCurrency'; // grows in later milestones
getMainCurrency(client): Promise<CurrencyCode | null>;
setMainCurrencyStatement(code: CurrencyCode, now: UtcMillis): Statement; // upsert, never deletes

// repositories/accounts-repository.ts
listAccounts(client): Promise<Account[]>;
createDefaultAccountStatement(currency: CurrencyCode, now: UtcMillis): Statement; // INSERT OR IGNORE

// repositories/first-run-repository.ts
confirmMainCurrency(client, code: CurrencyCode, now: UtcMillis): Promise<void>;
// one transaction: setMainCurrencyStatement + createDefaultAccountStatement

// hooks
useMainCurrency(): UseQueryResult<CurrencyCode | null>;
useConfirmMainCurrency(): UseMutationResult<void, DbError, CurrencyCode>; // invalidates mainCurrency, accounts
useAccounts(): UseQueryResult<Account[]>;
```

Rows are mapped to domain types in the repository (`rowToAccount`), which is the only place that knows column names.

App side: `src/app/pages/MainCurrencyPage.tsx` (page, under 250 lines), `src/components/domain/CurrencyPicker.tsx` (search box plus list, props only: `{ currencies, value, onChange }`; exported from `src/components/domain/index.ts`, because the Account editor and Settings reuse it later), `src/app/pages/main-currency/device-currency.ts` (`guessDeviceCurrency(languages: readonly string[]): CurrencyCode | undefined`, using `new Intl.Locale(tag).region` without `maximize()`, then `currencyForRegion`). `FirstRunGate` renders the page while `useMainCurrency` is `null`. Search calls `CurrencyRegistry.search`.

### Ticket 8 (#12): App Shell, real addresses and the Book switcher

```
src/app/layouts/
  AppShell.tsx          Chooses wide or narrow, renders bars, banner slot and <Outlet />
  TopBar.tsx            Brand, Workspace tabs (wide), Book switcher (wide)
  BottomTabBar.tsx      Workspace tabs (narrow), 44 px targets, safe-area inset
  BookSwitcher.tsx      Props: { books, scope, onChange }; renders nothing without a business Book
src/app/state/
  book-scope-store.ts   Zustand: { scope: BookScope; setScope }
src/shared/hooks/
  use-media-query.ts    useMediaQuery(query: string): boolean
src/db/repositories/books-repository.ts   listBooks(client): Promise<Book[]>
src/db/hooks/use-books.ts                 useBooks(): UseQueryResult<Book[]>
```

The wide breakpoint is the constant `WIDE_LAYOUT_QUERY = '(min-width: 928px)'` in `AppShell.tsx`; layout is chosen in JavaScript with `useMediaQuery` so tests can switch it. If the viewed Book becomes archived, the store falls back to `{ kind: 'all' }`. Tests seed business Books through the memory client; there is no create-Book screen.

### Ticket 9 (#13): Save Tracker and the unsaved-changes banner

```ts
// save/ports.ts
interface KeyValueStore { get(key: string): string | null; set(key: string, value: string): void; remove(key: string): void;
  onChange(listener: (key: string) => void): () => void } // window `storage` event

// save/save-state.ts
interface SaveState { status: 'idle' | 'busy' | 'failing'; unsavedCount: number; lostFromLastSession: number;
  stopped: boolean; failedSinceIdle: boolean }

// save/save-keys.ts
type SaveKey = `preference:${string}` | 'setting:mainCurrency';
const saveKeys: { preference(key: string): SaveKey; mainCurrency: SaveKey };

// save/save-tracker.ts
const RETRY_MS = 30_000; const NOTICE_MS = 30_000;
interface WriteResult { saved: boolean; stopped?: true } // stopped: refused after stop(), counted as lost
interface SaveTracker {
  write(key: SaveKey, statements: readonly Statement[]): Promise<WriteResult>;
  flush(): Promise<boolean>;            // used by tab handoff
  stop(): void;                         // no more writes (ownership lost)
  dismissLost(): void;
  getState(): SaveState;
  subscribe(listener: () => void): () => void;
  onNotice(listener: () => void): () => void; // at most once per NOTICE_MS
}
createSaveTracker(deps: { client: DbClient; storage: KeyValueStore }): SaveTracker;
```

- `key` names the thing being changed (for example `setting:mainCurrency`, `preference:onboardingDone`). A newer write with the same key replaces a pending one; that is "the newest unsaved copy".
- Local storage keys: `exospine.unsavedCount` (mirrors `unsavedCount` on every change) and `exospine.lostCount`. At creation the tracker adds any stored `unsavedCount` to `lostCount`, resets `unsavedCount` to 0 and exposes the sum as `lostFromLastSession`. `dismissLost` removes `lostCount`.
- Timers are plain `setTimeout`; tests use Vitest fake timers.
- `Database` gains `tracker: SaveTracker`. Every mutation hook calls `tracker.write` instead of `client.transaction`; `client.transaction` is no longer exported from `@/db`.
- `hooks/use-save-state.ts`: `useSaveState(): SaveState` via `useSyncExternalStore`.
- App: `src/app/layouts/SaveBanner.tsx` (rendered by `AppShell` above the page, `role="status"`), and `src/app/providers/use-leave-warning.ts` (`beforeunload` while `unsavedCount > 0`). The notice uses the existing toast (`sonner`).

### Ticket 10 (#14): One tab at a time

```ts
// save/ports.ts (added)
interface LockPort {
  tryAcquire(name: string): Promise<LockHandle | null>;
  steal(name: string): Promise<LockHandle>;
}
interface LockHandle { release(): void; onLost(listener: () => void): void }
interface ChannelPort { post(message: TabMessage): void; onMessage(listener: (m: TabMessage) => void): () => void; close(): void }

// tabs/tab-messages.ts
type TabMessage = { type: 'active-here'; tabId: string } | { type: 'please-yield'; tabId: string }
  | { type: 'yielded'; tabId: string } | { type: 'who-is-active'; tabId: string };
const TIMINGS = { reloadGraceMs: 1000, announceWaitMs: 1000, firstCheckMs: 500,
  silenceMs: 10_000, claimMs: 300, yieldWaitMs: 3000 };

// tabs/tab-ownership.ts
type OwnershipState = 'checking' | 'active' | 'parked' | 'lost';
interface TabOwnership {
  start(): Promise<'active' | 'parked'>;
  useHere(): Promise<void>;                    // from a Parked Tab
  onYieldRequested(handler: () => Promise<void>): void; // Active Tab: flush, then release
  getState(): OwnershipState; subscribe(listener: () => void): () => void;
}
createTabOwnership(deps: { locks: LockPort; channel: ChannelPort; reload(): void }): TabOwnership;
```

- Lock name `exospine-db`; channel name `exospine-tabs`.
- `start` replaces the stub `takeOwnership` in `StartupDeps`.
- Active Tab on `please-yield`: `tracker.flush()`, `tracker.stop()`, `client.close()`, release the lock, post `yielded`, then `reload()` after `reloadGraceMs`. It reloads as a Parked Tab.
- Parked Tab on `useHere`: post `please-yield`, wait for `yielded` up to `yieldWaitMs`, then `steal` the lock and `reload()`. The reload starts normally and becomes the Active Tab; the Save Tracker's stored count shows any loss.
- A Parked Tab that hears nothing for `silenceMs` tries `tryAcquire`; on success it reloads and becomes active.
- On `onLost`, the tracker stops and the tab reloads after `reloadGraceMs`.
- App: `src/app/pages/ParkedTabPage.tsx`; `BootGate` renders it for `{ kind: 'parked' }`.

## 5. App layer summary: `src/app/`

```
App.tsx                         Providers, BootGate, RouterProvider; optional `start` prop
providers/AppProviders.tsx      Query client, tooltips, toasts (exists)
providers/BootGate.tsx          Startup result -> failure page, parked page, or the app
providers/use-leave-warning.ts
providers/use-save-notice.ts    Toast when a save fails (once per 30 seconds)
router/routes.ts                '/', '/onboarding', five Workspaces, not-found
router/workspaces.ts            (exists)
router/FirstRunGate.tsx         Onboarding -> Main Currency -> <Outlet />
layouts/                        AppShell, TopBar, BottomTabBar, BookSwitcher, SaveBanner
pages/                          OnboardingPage, MainCurrencyPage, StorageFailurePage,
                                ParkedTabPage, NotFoundPage, WorkspacePlaceholderPage
pages/main-currency/            device-currency
state/book-scope-store.ts
__tests__/helpers/render-app.tsx
```

What the user sees is decided in this order, top wins: Storage Failure, Parked Tab, Onboarding, Main Currency gate, App Shell.

## 6. Test map

| Seam                   | Where                      | Runs against                         |
| ---------------------- | -------------------------- | ------------------------------------ |
| Domain exports         | `src/domain/**/__tests__/` | Pure functions                       |
| Database client        | `src/db/**/__tests__/`     | `createMemoryClient()`, fake ports   |
| Rendered app at router | `src/app/__tests__/`       | `renderApp()` with a memory database |

Verified on 2026-12-12: the installed `@sqlite.org/sqlite-wasm` opens `:memory:` under Node and runs SQL, so seam 2 needs no new package.
