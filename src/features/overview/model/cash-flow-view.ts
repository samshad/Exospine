import { DAILY_TEXT } from '@/shared/lib/common-texts';
import { nextSegmentIndex } from '@/shared/lib/segment-keys';

import type { CashFlowRow } from './cash-flow';
import type { DailyCharts } from './daily-cash-flow';

/** The two views of the cash-flow card. */
export type CashFlowView = 'income-spending' | 'daily';

export const DEFAULT_CASH_FLOW_VIEW: CashFlowView = 'income-spending';

/** The toggle's choices, in order: today's rows, then the daily chart. */
export const CASH_FLOW_VIEW_OPTIONS: readonly { value: CashFlowView; label: string }[] = [
  { value: 'income-spending', label: 'Income vs spending' },
  { value: 'daily', label: DAILY_TEXT },
];

/** The accessible name of the toggle group. */
export const CASH_FLOW_VIEW_LABEL = 'Cash flow view';

export const isCashFlowView = (value: unknown): value is CashFlowView =>
  CASH_FLOW_VIEW_OPTIONS.some((option) => option.value === value);

/** The view a key moves to (the shared segment keys: arrows wrap, Home and End jump); null for any other key. */
export function viewAfterKey(view: CashFlowView, key: string): CashFlowView | null {
  const at = CASH_FLOW_VIEW_OPTIONS.findIndex((option) => option.value === view);
  const next = nextSegmentIndex(key, at, CASH_FLOW_VIEW_OPTIONS.length);
  return next === null ? null : (CASH_FLOW_VIEW_OPTIONS[next]?.value ?? null);
}

/** What the cash-flow card shows: its title, the shown view and the data of both views. */
export interface CashFlowCardData {
  readonly title: string;
  /** The month's rows; undefined while the totals load. */
  readonly rows: CashFlowRow[] | undefined;
  readonly view: CashFlowView;
  readonly onView: (view: CashFlowView) => void;
  readonly daily: DailyCharts;
}
