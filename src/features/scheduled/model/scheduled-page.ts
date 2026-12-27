import type { LoadStatus } from '@/shared/lib/load-status';
import {
  type AccountId,
  accountLabels,
  type Book,
  BLOCK_MARKER_TEXT,
  categoryPathLabel,
  type CivilDate,
  compareWaiting,
  dueDateOf,
  type Entry,
  labelFor,
  type ListRow,
  mayHaveSchedule,
  pairTransferRows,
  type ResolveAction,
  resolutionBlock,
  type ResolutionBlockContext,
  waitingWindow,
  type WaitingWindow,
} from '@/domain';

import {
  dueText,
  GROUP_HEADING,
  NOTHING_OVERDUE_TEXT,
  NOTHING_SCHEDULED_TEXT,
} from './scheduled-texts';

/** One waiting Entry or Transfer, ready for a row. */
export interface WaitingItem {
  /** The Entry the row stands for (a Transfer's From half); a tap opens it. */
  readonly entry: Entry;
  /** Every half the row's actions write: the Entry, or a Transfer's From and To halves. */
  readonly halves: readonly Entry[];
  readonly accountName: string;
  readonly categoryName: string | null;
  readonly pair: { readonly fromName: string; readonly toName: string } | null;
  readonly dueText: string;
  /** "Archived book" and the like; null when unblocked or on a Closed Account. */
  readonly marker: string | null;
  /** On a Closed Account (story 72), or a kind that is never paid: shown, with no actions. */
  readonly readOnly: boolean;
}

/** What the Scheduled page shows: load state, the groups and what to say when none is shown. */
export interface ScheduledPageData {
  readonly status: LoadStatus;
  readonly retry: () => void;
  readonly groups: readonly ScheduledGroup[];
  readonly books: readonly Book[];
  readonly emptyText: string;
  /** Pay now / Receive or Skip on one row. */
  readonly onResolve: (item: WaitingItem, action: ResolveAction) => void;
  /** "Pay all due": every row due today or earlier. */
  readonly payAll: () => void;
  readonly payAllDisabled: boolean;
}

export interface ScheduledGroup {
  readonly window: WaitingWindow;
  readonly heading: string;
  readonly items: readonly WaitingItem[];
}

/** What the page looks rows up in: the shape the resolution block reads. */
export type ScheduledLookups = ResolutionBlockContext;

const halvesOf = (row: ListRow): readonly Entry[] =>
  row.type === 'transfer' ? [row.from, row.to] : [row.entry];

/** The Entry a row stands for: a Transfer's From half. */
const primaryOf = (row: ListRow): Entry => (row.type === 'transfer' ? row.from : row.entry);

function itemOf(
  row: ListRow,
  lookups: ScheduledLookups,
  labels: ReadonlyMap<AccountId, string>,
): WaitingItem {
  const entry = primaryOf(row);
  const halves = halvesOf(row);
  const block = resolutionBlock(halves, lookups);
  return {
    entry,
    halves,
    accountName: row.type === 'transfer' ? '' : labelFor(entry.accountId, labels),
    categoryName:
      row.type === 'transfer'
        ? null
        : categoryPathLabel(entry.categoryId, entry.subcategoryId, lookups.categories),
    pair:
      row.type === 'transfer'
        ? {
            fromName: labelFor(row.from.accountId, labels),
            toName: labelFor(row.to.accountId, labels),
          }
        : null,
    dueText: dueText(dueDateOf(entry)),
    marker: block === null || block === 'account-closed' ? null : BLOCK_MARKER_TEXT[block],
    readOnly:
      block === 'account-closed' ||
      block === 'balance-correction' ||
      block === 'tax-payment' ||
      block === 'loan-row',
  };
}

const WINDOWS: readonly WaitingWindow[] = ['overdue', 'due-today', 'due-later'];

/**
 * Waiting Entries under "Overdue", "Due today" and "Due later" against `today`, one row per Entry
 * or Transfer, Due date first (02 §4.10.1). Empty groups are left out. The overdue-only view
 * narrows the query (`dueBy`), so only Overdue rows reach here.
 */
export function buildScheduledGroups(
  entries: readonly Entry[],
  today: CivilDate,
  lookups: ScheduledLookups,
): ScheduledGroup[] {
  const labels = accountLabels(lookups.accounts);
  const rows = pairTransferRows([...entries].sort(compareWaiting));
  return WINDOWS.map((window) => ({
    window,
    heading: GROUP_HEADING[window],
    items: rows
      .filter((row) => waitingWindow(dueDateOf(primaryOf(row)), today) === window)
      .map((row) => itemOf(row, lookups, labels)),
  })).filter((group) => group.items.length > 0);
}

/** Whether the row can ever be paid: its kind may have a schedule. */
export const canFallDue = (item: WaitingItem): boolean => mayHaveSchedule(item.entry.kind);

/** Whether any payable row is due today or earlier, so "Pay all due" has something to pay. */
export function hasDueRows(groups: readonly ScheduledGroup[]): boolean {
  return groups.some((group) => group.window !== 'due-later' && group.items.some(canFallDue));
}

/** What an empty page says. */
export function emptyText(overdueOnly: boolean): string {
  return overdueOnly ? NOTHING_OVERDUE_TEXT : NOTHING_SCHEDULED_TEXT;
}
