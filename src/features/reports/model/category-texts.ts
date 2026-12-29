import {
  formatMonthName,
  type CivilDate,
  type CategoryKind,
  LOOK_BACKS,
  type LookBack,
  INCOME_TEXT,
} from '@/domain';
import { EARNED_TEXT, SPENDING_TEXT, SPENT_TEXT } from '@/shared/lib/common-texts';

/** The Category report's words (docs/srs/03 §2.6.4; plan §5 and non-spec texts). */
export const CATEGORY_KICKER_TEXT = 'Benchmarks';
export const CATEGORY_TITLE_TEXT = 'Category Report';
export const CATEGORY_BODY_TEXT = 'Benchmarks & Rolling Averages';
export const CATEGORY_TEXT = 'Category';
export const BIGGEST_TILE_TEXT = 'Biggest category';
export const MOST_ABOVE_TILE_TEXT = 'Most above average';
export const NONE_TEXT = 'None';
export const OTHER_TEXT = 'Other';
export const KIND_SWITCH_LABEL = 'Report kind';
export const LOOK_BACK_SWITCH_LABEL = 'Look-back';
export const BENCHMARKS_HEADING_TEXT = 'Category Benchmarks · Current vs Rolling Average';
export const BENCHMARKS_HINT_TEXT = 'Tap a category for history · Open ↗ for matching entries';
export const THIS_PERIOD_TEXT = 'This period';
export const NEW_TEXT = 'new';
export const NO_CHANGE_TEXT = '–';
export const SAME_TEXT = 'same';
export const NO_AVERAGE_TEXT = 'No prior average';
export const OPEN_TEXT = 'Open ↗';
export const VIEW_ENTRIES_TEXT = 'View Entries';
export const HISTORY_TEXT = 'Monthly History';
export const CURRENT_TEXT = 'Current';
export const AVERAGE_TEXT = 'Average';
export const CATEGORY_ERROR_TITLE_TEXT = 'Report unavailable';
export const CATEGORY_ERROR_TEXT = 'The category report could not be loaded.';

export const KIND_OPTIONS = [
  { value: 'expense', label: SPENDING_TEXT },
  { value: 'income', label: INCOME_TEXT },
] as const satisfies readonly { value: CategoryKind; label: string }[];

const LOOK_BACK_LABELS: Readonly<Record<LookBack, string>> = {
  3: '3 mo',
  6: '6 mo',
  12: '1 yr',
  24: '2 yr',
};

export const lookBackOptions = (): readonly { value: `${LookBack}`; label: string }[] =>
  LOOK_BACKS.map((value) => ({
    value: String(value) as `${LookBack}`,
    label: LOOK_BACK_LABELS[value],
  }));

export const SHARE_CHART_OPTIONS = [
  { value: 'strip', label: 'Strip' },
  { value: 'boxes', label: 'Boxes' },
  { value: 'pie', label: 'Pie' },
  { value: 'bars', label: 'Bars' },
] as const;

const side = <T>(kind: CategoryKind, expense: T, income: T): T =>
  kind === 'expense' ? expense : income;

/** "vs last 12 months". */
export const vsCaption = (lookBack: LookBack): string => `vs last ${String(lookBack)} months`;
/** "Spent" or "Earned": the pie centre, and the start of the total tile. */
export const pieCentreText = (kind: CategoryKind): string => side(kind, SPENT_TEXT, EARNED_TEXT);
/** "Spent in March" or "Earned in March". */
export const totalTileTitle = (kind: CategoryKind, month: CivilDate): string =>
  `${pieCentreText(kind)} in ${formatMonthName(month)}`;
export const shareTitle = (kind: CategoryKind): string =>
  side(kind, 'Where the money goes', 'Where income comes from');
/** "Average (1 yr)". */
export const averageLegend = (lookBack: LookBack): string =>
  `Average (${LOOK_BACK_LABELS[lookBack]})`;
export const averagePerMonth = (amount: string): string => `avg ${amount}/mo`;
export const aboveText = (name: string, amount: string): string => `${name} · ${amount} above`;
export const inspectName = (name: string): string => `Inspect ${name} entries`;
/** "$354.00 in Mar · 83% of spending". */
export const detailSummary = (
  amount: string,
  mon: string,
  share: string,
  kind: CategoryKind,
): string => `${amount} in ${mon} · ${share} of ${side(kind, 'spending', 'income')}`;
export const insideTitle = (name: string): string => `Inside ${name}`;
export const moreText = (count: number): string => `${String(count)} more`;
export const averageReference = (amount: string): string => `${AVERAGE_TEXT} ${amount}`;
export const showZeroText = (count: number, month: CivilDate): string =>
  `Show ${String(count)} more with zero in ${formatMonthName(month)}`;
export const hideZeroText = (count: number, month: CivilDate): string =>
  `Hide ${String(count)} with zero in ${formatMonthName(month)}`;

export const emptyTitle = (kind: CategoryKind): string =>
  side(kind, 'No spending in this window', 'No income in this window');
export const emptyHint = (kind: CategoryKind, month: CivilDate, lookBack: LookBack): string =>
  `No ${side(kind, 'spending', 'income')} recorded in ${formatMonthName(month)} or the preceding ${String(lookBack)} months.`;

/** "18% above", "12% below", "same", "new" or "–" (D5). */
export function changeText(
  change: { kind: 'new' } | { kind: 'none' } | { kind: 'percent'; value: number },
): string {
  if (change.kind === 'new') return NEW_TEXT;
  if (change.kind === 'none') return NO_CHANGE_TEXT;
  if (change.value === 0) return SAME_TEXT;
  return `${String(Math.abs(change.value))}% ${change.value > 0 ? 'above' : 'below'}`;
}
