import {
  type AmountBasis,
  entryDescription,
  type Account,
  type AccountId,
  type Budget,
  type CurrencyCode,
  type Goal,
  type Loan,
  type SummaryRow,
  type Book,
  type BookScope,
  categoryPathLabel,
  type Category,
  type CategoryHelp,
  civilDateParts,
  type CivilDate,
  EMPTY_FILTER,
  type Entry,
  type EntryId,
  type EntryFilter,
  filterFromSearch,
  filterToSearch,
  isBookScope,
  kindOf,
  labelFor,
  type ListRow,
  type NumberMarks,
  type Period,
  periodOf,
  stampBounds,
} from '@/domain';

import { isEmptySession, isSession, type ListSession } from '@/shared/lib/list-session';
import type { LoadState } from '@/shared/lib/load-status';

import type { LedgerAccount, LedgerCsv } from './ledger-owner';
import { ledgerTaxFigures, type LedgerTaxFigures } from './ledger-tax';

/**
 * The Filters panel part of a report's session: its choices as an address string, and the amounts as
 * typed (ADR 0018). It is a list session whose text is named `panel`, so it is checked as one.
 */
export interface PanelSession extends Pick<ListSession, 'minAmount' | 'maxAmount' | 'typedMarks'> {
  readonly panel: string;
}

export const EMPTY_PANEL_SESSION: PanelSession = { panel: '', minAmount: '', maxAmount: '' };

/** True when a stored value holds the panel part: three strings. */
export function isPanelSession(value: unknown): value is PanelSession {
  return (
    typeof value === 'object' &&
    value !== null &&
    'panel' in value &&
    isSession({ ...value, search: value.panel })
  );
}

export function isEmptyPanelSession({ panel, minAmount, maxAmount }: PanelSession): boolean {
  return isEmptySession({ search: panel, minAmount, maxAmount });
}

/**
 * What the ledger keeps for this tab's session under its history key: the Book (null = follow the
 * top bar) and the panel part.
 */
export interface LedgerSession extends PanelSession {
  readonly scope: BookScope | null;
  /** The amounts the totals and cards show; none reads as Full Total. */
  readonly basis?: AmountBasis;
}

export const EMPTY_LEDGER_SESSION: LedgerSession = { scope: null, ...EMPTY_PANEL_SESSION };

/** True when a stored value is a ledger session: the panel part, a valid Book scope or null, and a known basis if any. */
export function isLedgerSession(value: unknown): value is LedgerSession {
  return (
    isPanelSession(value) &&
    'scope' in value &&
    (value.scope === null || isBookScope(value.scope)) &&
    (!('basis' in value) || value.basis === 'full' || value.basis === 'pre-tax')
  );
}

export function isEmptyLedgerSession(session: LedgerSession): boolean {
  // Pre-tax counts: an empty session is dropped, and the choice with it.
  return session.scope === null && session.basis !== 'pre-tax' && isEmptyPanelSession(session);
}

/**
 * The Filters-panel choices a session holds (no dates, search, Side or Sort live in it). One Account's
 * ledger (`oneAccount`) drops stored Account choices: its Account comes from the address alone.
 * Paid status is always dropped: reports read Posted Entries only, so an edited session or address
 * cannot bring in waiting rows.
 */
export function panelFilterOf(session: PanelSession, oneAccount = false): EntryFilter {
  const held = filterFromSearch(session.panel);
  return {
    ...EMPTY_FILTER,
    ...held,
    statuses: [],
    accountIds: oneAccount ? [] : (held.accountIds ?? []),
    from: null,
    to: null,
    side: 'all',
    sort: 'newest',
    minAmount: session.minAmount,
    maxAmount: session.maxAmount,
  };
}

/**
 * The session after the person applies the Filters panel, its bounds typed in `marks`; the rest of
 * the session stays.
 */
export function sessionWithPanel<T extends PanelSession>(
  session: T,
  applied: EntryFilter,
  marks: NumberMarks,
): T {
  return stampBounds(
    {
      ...session,
      panel: filterToSearch({ ...applied, from: null, to: null, side: 'all', sort: 'newest' }),
      minAmount: applied.minAmount,
      maxAmount: applied.maxAmount,
    },
    marks,
  );
}

/** The first day of the month `period` names (read from `?month=`), else of the month holding today. */
export function ledgerMonth(period: Period | null, today: CivilDate): CivilDate {
  const chosen = period?.kind === 'month' ? period.from : null;
  return chosen ?? periodOf('month', today).from ?? today;
}

/**
 * The filter the ledger reads: the panel choices, the month's days and oldest first (D5). One Account's
 * ledger (`accountId` given) reads only that Account, whatever the panel holds for Accounts.
 */
export function ledgerFilter(
  panel: EntryFilter,
  month: CivilDate,
  accountId: AccountId | null = null,
): EntryFilter {
  const { from, to } = periodOf('month', month);
  const accountIds = accountId === null ? panel.accountIds : [accountId];
  return { ...panel, from, to, accountIds, sort: 'oldest' };
}

/** A stored Book that no longer exists falls back to the top bar's scope; no stored Book follows it. */
export function ledgerScope(
  stored: BookScope | null,
  topBar: BookScope,
  books: readonly Book[] | undefined,
): BookScope {
  if (stored === null) return topBar;
  if (stored.kind === 'all') return stored;
  if (books === undefined) return topBar;
  return books.some((book) => book.id === stored.bookId) ? stored : topBar;
}

/** One line of the ledger, as the table and the cards show it. */
export interface LedgerRow extends LedgerTaxFigures {
  readonly key: string;
  readonly entry: Entry;
  /** Day of the month. */
  readonly day: number;
  readonly description: string;
  readonly account: string;
  /** "From → To" for a paired Transfer, which shows an unsigned amount. */
  readonly pair: { readonly fromName: string; readonly toName: string } | null;
  readonly categoryName: string | null;
  readonly tag: string | null;
}

/** The ledger lines of the paired rows: a paired Transfer is one line standing for its From half. */
export function ledgerRows(
  rows: readonly ListRow[],
  labels: ReadonlyMap<AccountId, string>,
  categories: readonly Category[],
  /** The row tag the Entries screens show, handed in from the shared UI blocks. */
  tagOf: (entry: Entry) => string | null,
  /** The financed starts among the rows (`financedStarts`). */
  financed: ReadonlySet<EntryId> = new Set(),
): LedgerRow[] {
  const categoryKind = kindOf(categories);
  return rows.map((row) => {
    const entry = row.type === 'transfer' ? row.from : row.entry;
    const pair =
      row.type === 'transfer'
        ? {
            fromName: labelFor(row.from.accountId, labels),
            toName: labelFor(row.to.accountId, labels),
          }
        : null;
    const categoryName =
      pair === null ? categoryPathLabel(entry.categoryId, entry.subcategoryId, categories) : null;
    return {
      ...ledgerTaxFigures(entry, categoryKind(entry), financed.has(entry.id)),
      key: entry.id,
      entry,
      day: civilDateParts(entry.occurredOn).day,
      description: pair === null ? entryDescription(entry, categoryName) : entry.title,
      account:
        pair === null ? labelFor(entry.accountId, labels) : `${pair.fromName} → ${pair.toName}`,
      pair,
      categoryName,
      tag: tagOf(entry),
    };
  });
}

/** Everything the Filters panel is fed with, as the Entries page feeds it. */
export interface LedgerPanel {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** The panel choices in force (ids that no longer exist dropped). */
  readonly filter: EntryFilter;
  readonly categories: readonly Category[];
  readonly help: CategoryHelp;
  readonly budgets: readonly Budget[];
  readonly goals: readonly Goal[];
  readonly loans: readonly Loan[];
  readonly accounts: readonly Account[];
  readonly currencies: readonly CurrencyCode[];
  readonly onApply: (applied: EntryFilter) => void;
  /** One Account's ledger offers no Account choice. */
  readonly hideAccounts: boolean;
  /** Whether "Taxed only" is offered. */
  readonly showTaxedOnly: boolean;
}

/** What the Monthly Ledger screen shows and can do. */
export interface MonthlyLedgerData extends LoadState {
  /** First day of the shown month. */
  readonly month: CivilDate;
  /** Entries in the month, a paired Transfer counting 2. */
  readonly count: number;
  readonly rows: readonly LedgerRow[];
  /** Tax is on: the tax columns, the card lines and the basis switch show. */
  readonly taxOn: boolean;
  /** Full Total while Tax is off, whatever the session keeps. */
  readonly basis: AmountBasis;
  readonly pickBasis: (basis: AmountBasis) => void;
  readonly summary: readonly SummaryRow[];
  /** A total is too large to show; the notice's link keeps `filter`. */
  readonly tooLarge: boolean;
  readonly filter: EntryFilter;
  readonly wide: boolean;
  readonly hasMore: boolean;
  readonly loadMore: () => void;
  readonly books: readonly Book[];
  readonly scope: BookScope;
  /** How many Filters-panel kinds are on. */
  readonly filtersCount: number;
  readonly panel: LedgerPanel;
  readonly previousMonth: () => void;
  readonly nextMonth: () => void;
  /** Takes the first day of the picked month. */
  readonly pickMonth: (month: CivilDate) => void;
  readonly switchBook: (scope: BookScope) => void;
  readonly openEntry: (id: string) => void;
  /** Set for one Account's ledger (no Book switch); null for the all-Accounts ledger. */
  readonly account: LedgerAccount | null;
  readonly csv: LedgerCsv;
  /** True until the Tax setting is known: "Download CSV" waits for it. */
  readonly csvShut: boolean;
}
