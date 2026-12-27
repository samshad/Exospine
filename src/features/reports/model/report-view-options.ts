import {
  type BreakdownBlock,
  BREAKDOWN_KEYS,
  type BreakdownKey,
  type BreakdownRowKey,
  type ReportViewSettings,
} from '@/domain';
import { MAIN_CATEGORY_TEXT, MONTH_TEXT, YEAR_TEXT } from '@/shared/lib/common-texts';

import { NONE_TEXT } from './category-texts';
import type { CompareData } from './compare-view';
import {
  ACCOUNT_KEY_TEXT,
  BOOK_KEY_TEXT,
  BREAKDOWN_HELP_TEXT,
  BREAKDOWN_VIEW_TEXT,
  COMPARE_HELP_TEXT,
  COMPARE_VIEW_TEXT,
  LIST_HELP_TEXT,
  LIST_VIEW_TEXT,
  QUARTER_TEXT,
  SUBCATEGORY_TEXT,
  TAX_RATE_TEXT,
  TREND_HELP_TEXT,
  TREND_VIEW_TEXT,
} from './report-view-texts';
import type { TrendData } from './trend-view';

export type ShownView = ReportViewSettings['view'];

/** What the view switch, the view's own controls and the Breakdown rows need (rules 10 to 13). */
export interface ReportViewsData {
  readonly shown: ShownView;
  /** The stored settings. */
  readonly settings: ReportViewSettings;
  /** The keys the report reads: Tax rate shows as Main category while Tax is off. */
  readonly groupBy: BreakdownKey;
  readonly thenBy: BreakdownKey | 'none';
  readonly taxOn: boolean;
  readonly blocks: readonly BreakdownBlock[];
  readonly label: (key: BreakdownRowKey) => string;
  /** A Breakdown row figure is too large while the tiles show no notice: Breakdown shows the one. */
  readonly rowNotice: boolean;
  /** Compare's sides, notes and figures; null while another view shows. */
  readonly compare: CompareData | null;
  /** Trend's mode, Show by and charts; null while another view shows. */
  readonly trend: TrendData | null;
  readonly onView: (next: ReportViewSettings) => void;
}

/** The views this screen shows, in the switch's order. */
export const VIEW_OPTIONS: readonly { value: ShownView; label: string }[] = [
  { value: 'list', label: LIST_VIEW_TEXT },
  { value: 'breakdown', label: BREAKDOWN_VIEW_TEXT },
  { value: 'compare', label: COMPARE_VIEW_TEXT },
  { value: 'trend', label: TREND_VIEW_TEXT },
];

const VIEW_HELP: Record<ShownView, string> = {
  list: LIST_HELP_TEXT,
  breakdown: BREAKDOWN_HELP_TEXT,
  compare: COMPARE_HELP_TEXT,
  trend: TREND_HELP_TEXT,
};

/** The line under the view switch for the shown view. */
export const viewHelp = (view: ShownView): string => VIEW_HELP[view];

const KEY_LABELS: Record<BreakdownKey, string> = {
  'main-category': MAIN_CATEGORY_TEXT,
  subcategory: SUBCATEGORY_TEXT,
  account: ACCOUNT_KEY_TEXT,
  book: BOOK_KEY_TEXT,
  month: MONTH_TEXT,
  quarter: QUARTER_TEXT,
  year: YEAR_TEXT,
  'tax-rate': TAX_RATE_TEXT,
};

/** The Group by choices: Tax rate only while Tax is on. */
export function groupByOptions(taxOn: boolean): readonly { value: BreakdownKey; label: string }[] {
  return BREAKDOWN_KEYS.filter((key) => taxOn || key !== 'tax-rate').map((value) => ({
    value,
    label: KEY_LABELS[value],
  }));
}

/** The Then by choices: None, then every Group by choice but the one already grouped by. */
export function thenByOptions(
  groupBy: BreakdownKey,
  taxOn: boolean,
): readonly { value: BreakdownKey | 'none'; label: string }[] {
  return [
    { value: 'none', label: NONE_TEXT },
    ...groupByOptions(taxOn).filter((option) => option.value !== groupBy),
  ];
}

/** A new Group by: a Then by equal to it (the stored one, even if Tax hides it) becomes None (D44). */
export function withGroupBy(view: ReportViewSettings, groupBy: BreakdownKey): ReportViewSettings {
  return { ...view, groupBy, thenBy: view.thenBy === groupBy ? 'none' : view.thenBy };
}
