import {
  type Budget,
  budgetPercent,
  type BudgetProgress,
  isTooLarge,
  isWarningTone,
  type PercentPrecision,
  type PeriodRow,
  type ProgressBand,
  type ProgressStatus,
  type TotalAmount,
} from '@/domain';

import { periodRange, remainingFigure, spentLabel } from './budget-detail-data';
import { budgetPath } from './budget-text';

/** Periods listed on first load; "Load more periods" adds 5 wide or 3 narrow (plan §10 item 1). */
export const HISTORY_FIRST_COUNT = 12;
export const historyStep = (wide: boolean): number => (wide ? 5 : 3);

export interface HistoryCard {
  readonly key: string;
  /** The detail address of this period (`?period=<offset>`). */
  readonly to: string;
  readonly range: string;
  readonly current: boolean;
  readonly spentLabel: string;
  readonly spent: TotalAmount;
  readonly remainingLabel: string;
  readonly remaining: TotalAmount;
  readonly red: boolean;
  /** Meter and status are left out when an amount is too large to compare. */
  readonly meter: {
    readonly ratio: number | null;
    readonly band: ProgressBand | null;
    readonly warning: boolean;
    readonly percent: number | null;
    readonly status: ProgressStatus | null;
  } | null;
}

function meterOf(
  budget: Budget,
  progress: BudgetProgress,
  total: TotalAmount,
  precision: PercentPrecision,
) {
  if (isTooLarge(total) || isTooLarge(budget.amount)) return null;
  return {
    ratio: progress.ratio,
    band: progress.band,
    warning: isWarningTone(budget.side, progress.band === 'over'),
    percent: budgetPercent(progress, precision),
    status: progress.status,
  };
}

/** One card per period row, newest first (stories 102, 103). */
export function historyCards(
  budget: Budget,
  rows: readonly PeriodRow[],
  precision: PercentPrecision,
): HistoryCard[] {
  return rows.map((row) => {
    const remaining = remainingFigure(budget, row.progress);
    return {
      key: String(row.period.index),
      to: `${budgetPath(budget.id)}?period=${String(row.offset)}`,
      range: periodRange(row.period),
      current: row.current,
      spentLabel: spentLabel(budget.side),
      spent: row.total,
      remainingLabel: remaining.label,
      remaining: remaining.value,
      red: remaining.red,
      meter: meterOf(budget, row.progress, row.total, precision),
    };
  });
}
