import {
  type Account,
  type AccountId,
  anyTooLarge,
  accountLabel,
  type BookScope,
  bySortOrder,
  type Category,
  type CategoryId,
  EMPTY_FILTER,
  type EntryFilter,
  isInBookScope,
  type Period,
  type SummaryBlock,
} from '@/domain';
import type { LoadState } from '@/shared/lib/load-status';

/** What the Summary headline shows: Expense ("Total spending") or Net ("Net total"). */
export type SummaryMode = 'income-expense' | 'net';

/** What Summary keeps for this tab's session under its history key (ADR 0018): the headline switch. */
export interface SummarySession {
  readonly mode: SummaryMode;
}

export const EMPTY_SUMMARY_SESSION: SummarySession = { mode: 'income-expense' };

export function isSummarySession(value: unknown): value is SummarySession {
  return (
    typeof value === 'object' &&
    value !== null &&
    'mode' in value &&
    (value.mode === 'income-expense' || value.mode === 'net')
  );
}

export const isEmptySummarySession = (session: SummarySession): boolean =>
  session.mode === EMPTY_SUMMARY_SESSION.mode;

/** The ids of a `?accounts=` or `?categories=` value, in order, without repeats; none for no value. */
export function idsOfParam(value: string | null): string[] {
  return [...new Set((value ?? '').split(',').filter((id) => id !== ''))];
}

/** The entries of `list` whose id the address names, in the list's order: ids that do not exist drop out. */
export function knownIds<Id extends string>(
  wanted: readonly string[],
  list: readonly { readonly id: Id }[],
): Id[] {
  return list.filter((item) => wanted.includes(item.id)).map((item) => item.id);
}

/** One chip: an Account or a main Category the person can narrow Summary to. */
export interface SummaryChip<Id extends string> {
  readonly id: Id;
  readonly label: string;
  /** A closed Account used in the period; the View tags it. */
  readonly closed: boolean;
}

/**
 * Open Accounts of the Book scope in Account order, then closed ones with Entries in the period
 * (or already chosen in the address), tagged.
 */
export function accountChips(
  accounts: readonly Account[],
  scope: BookScope,
  used: readonly AccountId[],
  chosen: readonly AccountId[],
): SummaryChip<AccountId>[] {
  const chip = (account: Account): SummaryChip<AccountId> => ({
    id: account.id,
    label: accountLabel(account),
    closed: account.isClosed,
  });
  return [
    ...accounts.filter((a) => !a.isClosed && isInBookScope(a.defaultBookId, scope)).map(chip),
    ...accounts
      .filter((a) => a.isClosed && (used.includes(a.id) || chosen.includes(a.id)))
      .map(chip),
  ];
}

/**
 * Main Categories of both kinds (a main Category covers its Subcategories), Expense first, each kind
 * in `bySortOrder`; an archived one only when it has Entries in the period or is already chosen.
 */
export function categoryChips(
  categories: readonly Category[],
  used: readonly CategoryId[],
  chosen: readonly CategoryId[],
): SummaryChip<CategoryId>[] {
  const shown = categories
    .filter(
      (c) => c.parentId === null && (!c.isArchived || used.includes(c.id) || chosen.includes(c.id)),
    )
    .toSorted(bySortOrder);
  return [
    ...shown.filter((c) => c.kind === 'expense'),
    ...shown.filter((c) => c.kind !== 'expense'),
  ].map((c) => ({ id: c.id, label: c.name, closed: false }));
}

/** With more Category chips than this, only the used and the chosen ones show until asked for. */
const MOST_CATEGORY_CHIPS = 12;

/** The ids of the Category chips that show while the row is closed; null: the row does not close. */
export function idsWhileClosed(
  chips: readonly SummaryChip<CategoryId>[],
  used: readonly CategoryId[],
  chosen: readonly CategoryId[],
): CategoryId[] | null {
  if (chips.length <= MOST_CATEGORY_CHIPS) return null;
  const ids = chips.map((chip) => chip.id).filter((id) => used.includes(id) || chosen.includes(id));
  return ids.length < chips.length ? ids : null;
}

/** The filter Summary reads: the period's days and the chosen chips; none chosen means every one. */
export function summaryFilter(
  period: Period,
  accountIds: readonly AccountId[],
  categoryIds: readonly CategoryId[],
): EntryFilter {
  return { ...EMPTY_FILTER, from: period.from, to: period.to, accountIds, categoryIds };
}

/** True when any figure of any block is too large to count. */
export function blocksTooLarge(blocks: readonly SummaryBlock[]): boolean {
  return blocks.some((block) =>
    anyTooLarge([
      block.income,
      block.expense,
      block.net,
      block.lent,
      block.borrowed,
      block.overdueIn,
      block.overdueOut,
      block.dueLaterIn,
      block.dueLaterOut,
      block.taxPayments ?? null,
      block.taxRefunds ?? null,
    ]),
  );
}

/**
 * The filter of the too-large notice's link: the one the figures read, without its dates while Lent or
 * Borrowed is too large, since those count from before the period.
 */
export function largestFilter(filter: EntryFilter, blocks: readonly SummaryBlock[]): EntryFilter {
  const loansTooLarge = blocks.some((block) => anyTooLarge([block.lent, block.borrowed]));
  return loansTooLarge ? { ...filter, from: null, to: null } : filter;
}

/** One chip row. */
export interface ChipRow<Id extends string> {
  readonly chips: readonly SummaryChip<Id>[];
  readonly chosen: readonly Id[];
  /** The ids that show until the person asks for all; null or absent: every chip shows. */
  readonly whileClosed?: readonly Id[] | null;
  readonly onToggle: (id: Id) => void;
  readonly onClear: () => void;
}

/** What the Summary screen shows and can do, under the period picker. */
export interface SummaryData extends LoadState {
  readonly accounts: ChipRow<AccountId>;
  readonly categories: ChipRow<CategoryId>;
  readonly mode: SummaryMode;
  readonly onMode: (mode: SummaryMode) => void;
  /** One block per currency, the Main Currency first, then A to Z. */
  readonly blocks: readonly SummaryBlock[];
  /** Shown under the waiting rows while the period holds today. */
  readonly showNote: boolean;
  /** The Books the figures count. */
  readonly scope: BookScope;
  /** What the too-large notice's link opens (`largestFilter`). */
  readonly filter: EntryFilter;
  readonly tooLarge: boolean;
  /** "Download CSV": the file of the blocks shown, or a toast when there are none. */
  readonly download: () => void;
}
