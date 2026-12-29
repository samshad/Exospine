import {
  BALANCE_CORRECTION_TITLE,
  DEFAULT_MARKS,
  EMPTY_FILTER,
  ENTRY_STATUS_LABELS,
  EXPENSE_TEXT,
  formatCivilDate,
  formatDateRange,
  INCOME_TEXT,
  isAmountSyntax,
  SCHEDULE_KIND_LABELS,
  TRANSFER_TEXT,
  type AccountId,
  type BudgetId,
  type CategoryId,
  type CivilDate,
  type EntryFilter,
  type EntryFilterType,
  type EntrySide,
  type GoalId,
  type LoanId,
  type NumberMarks,
} from '@/domain';
import {
  budgetChipText,
  goalChipText,
  loanChipText,
  NO_GOAL_TEXT,
  NO_LOAN_TEXT,
} from '@/shared/lib/chip-text';
import { CATEGORIES_TEXT, LOAN_TEXT, NO_SUBCATEGORY_TEXT } from '@/shared/lib/common-texts';

import { isAmountText } from './panel-draft';

export interface FilterNames {
  readonly accounts: ReadonlyMap<AccountId, string>;
  readonly categories: ReadonlyMap<CategoryId, string>;
  readonly budgets: ReadonlyMap<BudgetId, string>;
  readonly goals: ReadonlyMap<GoalId, string>;
  readonly loans: ReadonlyMap<LoanId, string>;
}

export interface FilterChip {
  readonly key: string;
  readonly label: string;
  /** The filter with just this chip's choice removed. */
  readonly remove: (filter: EntryFilter) => EntryFilter;
}

/** The panel's "No budget" choice, in the panel and in the chip. */
export const NO_BUDGET_TEXT = 'No budget';

/** The panel's two amount fields, and the chips of a bound that is not used. */
export const MINIMUM_TEXT = 'Minimum';
export const MAXIMUM_TEXT = 'Maximum';

/** The panel's switch for Entries with tax, and its chip. */
export const TAXED_ONLY_TEXT = 'Taxed only';

/** The words for each Entry type, in the panel's Type choices and in the chip. */
export const TYPE_LABELS: Record<EntryFilterType, string> = {
  normal: 'Normal',
  upcoming: SCHEDULE_KIND_LABELS.upcoming,
  repeating: SCHEDULE_KIND_LABELS.repeating,
  subscription: SCHEDULE_KIND_LABELS.subscription,
  transfer: TRANSFER_TEXT,
  'balance-correction': BALANCE_CORRECTION_TITLE,
  loan: LOAN_TEXT,
  'tax-settlement': 'Tax payments',
};

/** The Type choices of the Entries toolbar and the Report Filters panel. */
export const SIDE_OPTIONS: readonly { value: EntrySide; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'income', label: INCOME_TEXT },
  { value: 'expense', label: EXPENSE_TEXT },
];

export const DIRECTION_LABELS = { inflow: 'Money in', outflow: 'Money out' } as const;

/** "[from] – [to]", "From [from]" or "Until [to]"; null when no date is set. */
export function dateRangeLabel(from: CivilDate | null, to: CivilDate | null): string | null {
  if (from !== null && to !== null) return formatDateRange(from, to);
  if (from !== null) return `From ${formatCivilDate(from)}`;
  if (to !== null) return `Until ${formatCivilDate(to)}`;
  return null;
}

/** A bound as the person typed it, or '' when it does not read with their marks (the match ignores it too). */
export function readableBound(text: string, marks: NumberMarks): string {
  return isAmountSyntax(text, marks) ? text.trim() : '';
}

/** The chip for typed text the match ignores because it does not read. */
export const notUsedText = (name: string, typed: string): string =>
  `${name} not used: ${typed.trim()}`;

/** The "not used" chip of a bound; null when the bound reads or is blank. */
export const unreadBoundLabel = (name: string, text: string, marks: NumberMarks): string | null =>
  isAmountText(text, marks) ? null : notUsedText(name, text);

/** The × of the amount chip: clears the bounds it names and keeps one that has its own "not used" chip. */
export function withoutReadBounds<F extends Pick<EntryFilter, 'minAmount' | 'maxAmount'>>(
  filter: F,
  marks: NumberMarks,
): F {
  const { minAmount, maxAmount } = filter;
  return {
    ...filter,
    minAmount: isAmountText(minAmount, marks) ? '' : minAmount,
    maxAmount: isAmountText(maxAmount, marks) ? '' : maxAmount,
  };
}

/** The chip for a search text. */
export const searchChipLabel = (text: string): string => `Search: ${text.trim()}`;

/** The chip for chosen Categories: "Categories: <names>", or "Not: <names>" for "Not these categories". */
export const categoriesChipLabel = (names: string, notThese: boolean): string =>
  `${notThese ? 'Not' : CATEGORIES_TEXT}: ${names}`;

/** A bound no currency can read is ignored by the match, so this chip leaves it out; it gets its own. */
function amountLabel(min: string, max: string, marks: NumberMarks): string | null {
  const lo = readableBound(min, marks);
  const hi = readableBound(max, marks);
  if (lo !== '' && hi !== '') return `${lo} \u2013 ${hi}`;
  if (lo !== '') return `from ${lo}`;
  if (hi !== '') return `up to ${hi}`;
  return null;
}

function namesOf<K>(ids: readonly K[], names: ReadonlyMap<K, string>): string {
  return ids
    .map((id) => names.get(id) ?? '')
    .filter((n) => n !== '')
    .join(', ');
}

/** One chip per active filter, in the order they sit on the toolbar and panel. Side is the toolbar switch, not a chip. */
export function filterChips(
  filter: EntryFilter,
  names: FilterNames,
  marks: NumberMarks = DEFAULT_MARKS,
): FilterChip[] {
  const chips: FilterChip[] = [];
  const add = (key: string, label: string, remove: (f: EntryFilter) => EntryFilter) => {
    chips.push({ key, label, remove });
  };

  if (filter.search.trim() !== '') {
    add('search', searchChipLabel(filter.search), (f) => ({ ...f, search: '' }));
  }
  const dates = dateRangeLabel(filter.from, filter.to);
  if (dates !== null) {
    add('dates', `Dates: ${dates}`, (f) => ({
      ...f,
      from: null,
      to: null,
    }));
  }
  if (filter.categoryIds.length > 0) {
    const list = namesOf(filter.categoryIds, names.categories);
    add('categories', categoriesChipLabel(list, filter.notTheseCategories), (f) => ({
      ...f,
      categoryIds: [],
      notTheseCategories: false,
      subcategoryIds: [],
      noSubcategory: false,
    }));
  }
  if (filter.subcategoryIds.length > 0) {
    add(
      'subcategories',
      `Subcategories: ${namesOf(filter.subcategoryIds, names.categories)}`,
      (f) => ({
        ...f,
        subcategoryIds: [],
      }),
    );
  }
  if (filter.noSubcategory) {
    add('no-subcategory', NO_SUBCATEGORY_TEXT, (f) => ({ ...f, noSubcategory: false }));
  }
  const amount = amountLabel(filter.minAmount, filter.maxAmount, marks);
  if (amount !== null) {
    add('amount', `Amount: ${amount}`, (f) => withoutReadBounds(f, marks));
  }
  const minUnread = unreadBoundLabel(MINIMUM_TEXT, filter.minAmount, marks);
  if (minUnread !== null) add('min-unread', minUnread, (f) => ({ ...f, minAmount: '' }));
  const maxUnread = unreadBoundLabel(MAXIMUM_TEXT, filter.maxAmount, marks);
  if (maxUnread !== null) add('max-unread', maxUnread, (f) => ({ ...f, maxAmount: '' }));
  if (filter.accountIds.length > 0) {
    add('accounts', `Accounts: ${namesOf(filter.accountIds, names.accounts)}`, (f) => ({
      ...f,
      accountIds: [],
    }));
  }
  const linked = <K extends string>(
    key: string,
    ids: readonly K[],
    none: boolean,
    names: ReadonlyMap<K, string>,
    noneText: string,
    text: (list: string) => string,
    remove: (f: EntryFilter) => EntryFilter,
  ) => {
    if (ids.length === 0 && !none) return;
    const picked = namesOf(ids, names);
    add(key, text([picked, none ? noneText : ''].filter((n) => n !== '').join(', ')), remove);
  };
  linked(
    'budgets',
    filter.budgetIds,
    filter.noBudget,
    names.budgets,
    NO_BUDGET_TEXT,
    budgetChipText,
    (f) => ({
      ...f,
      budgetIds: [],
      noBudget: false,
    }),
  );
  linked('goals', filter.goalIds, filter.noGoal, names.goals, NO_GOAL_TEXT, goalChipText, (f) => ({
    ...f,
    goalIds: [],
    noGoal: false,
  }));
  linked('loans', filter.loanIds, filter.noLoan, names.loans, NO_LOAN_TEXT, loanChipText, (f) => ({
    ...f,
    loanIds: [],
    noLoan: false,
  }));
  if (filter.directions.length > 0) {
    const list = filter.directions.map((d) => DIRECTION_LABELS[d]).join(', ');
    add('directions', `Direction: ${list}`, (f) => ({ ...f, directions: EMPTY_FILTER.directions }));
  }
  if (filter.statuses.length > 0) {
    const list = filter.statuses.map((s) => ENTRY_STATUS_LABELS[s]).join(', ');
    add('statuses', `Status: ${list}`, (f) => ({ ...f, statuses: [] }));
  }
  if (filter.types.length > 0) {
    add('types', `Type: ${filter.types.map((t) => TYPE_LABELS[t]).join(', ')}`, (f) => ({
      ...f,
      types: [],
    }));
  }
  if (filter.currencies.length > 0) {
    add('currencies', `Currency: ${filter.currencies.join(', ')}`, (f) => ({
      ...f,
      currencies: [],
    }));
  }
  if (filter.taxedOnly) {
    add('taxed', TAXED_ONLY_TEXT, (f) => ({ ...f, taxedOnly: false }));
  }
  return chips;
}
