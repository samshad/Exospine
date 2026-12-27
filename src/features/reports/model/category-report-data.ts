import {
  addMonths,
  type BookScope,
  type CategoryId,
  type CategoryKind,
  type CategoryMonthGroup,
  type CivilDate,
  categoryCurrencies,
  type CurrencyCode,
  EMPTY_FILTER,
  filterToSearch,
  isBookScope,
  LOOK_BACKS,
  type LookBack,
  periodOf,
} from '@/domain';

export type ShareChartKind = 'strip' | 'boxes' | 'pie' | 'bars';
export type CategoryHistoryKind = 'bar' | 'line';

/** What the Category report keeps for this tab's session under its history key (ADR 0018). */
export interface CategorySession {
  readonly kind: CategoryKind;
  readonly lookBack: LookBack;
  readonly scope: BookScope | null;
  readonly currency: CurrencyCode | null;
  readonly chart: ShareChartKind;
  readonly selected: CategoryId | null;
  readonly history: CategoryHistoryKind;
}

export const EMPTY_CATEGORY_SESSION: CategorySession = {
  kind: 'expense',
  lookBack: 12,
  scope: null,
  currency: null,
  chart: 'strip',
  selected: null,
  history: 'bar',
};

const CHARTS: readonly unknown[] = ['strip', 'boxes', 'pie', 'bars'];

export function isCategorySession(value: unknown): value is CategorySession {
  if (typeof value !== 'object' || value === null) return false;
  const v: Partial<Record<string, unknown>> = { ...value };
  return (
    (v.kind === 'expense' || v.kind === 'income') &&
    LOOK_BACKS.some((n) => n === v.lookBack) &&
    (v.scope === null || isBookScope(v.scope)) &&
    (v.currency === null || typeof v.currency === 'string') &&
    CHARTS.includes(v.chart) &&
    (v.selected === null || typeof v.selected === 'string') &&
    (v.history === 'bar' || v.history === 'line')
  );
}

export const isEmptyCategorySession = (session: CategorySession): boolean =>
  JSON.stringify(session) === JSON.stringify(EMPTY_CATEGORY_SESSION);

/** The Entries list of one Category in the shown month and currency (the figure's own Entries). */
export function categoryEntriesHref(
  month: CivilDate,
  currency: CurrencyCode,
  id: CategoryId,
): string {
  const { from, to } = periodOf('month', month);
  const filter = { ...EMPTY_FILTER, from, to, categoryIds: [id], currencies: [currency] };
  return `/entries?${filterToSearch(filter)}`;
}

/** The read window: `lookBack` months before the shown month through its last day. */
export function categoryWindow(
  month: CivilDate,
  lookBack: LookBack,
): { from: CivilDate; to: CivilDate } {
  return { from: addMonths(month, -lookBack), to: periodOf('month', month).to ?? month };
}

/** The session's currency when the window has rows in it, else the one with most Entries; null with none. */
export function chosenCurrency(
  preferred: CurrencyCode | null,
  groups: readonly CategoryMonthGroup[],
  kind: CategoryKind,
): CurrencyCode | null {
  const found = categoryCurrencies(groups, kind);
  return preferred !== null && found.includes(preferred) ? preferred : (found[0] ?? null);
}
