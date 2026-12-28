import {
  type Budget,
  budgetEnded,
  type BudgetPeriod,
  type BudgetTotals,
  budgetPercent,
  budgetProgress,
  type BudgetProgress,
  type CivilDate,
  EMPTY_FILTER,
  filterToSearch,
  currentPeriodIndex,
  formatCivilDate,
  formatDateRange,
  isOpenEndedPeriod,
  isRepeatingBudget,
  isTooLarge,
  isWarningTone,
  negateTotal,
  paceOf,
  todayMarker,
  type PercentPrecision,
  periodAt,
  ratioOf,
  type BudgetTotalDisplay,
  type ProgressBand,
  type ProgressStatus,
  type TotalAmount,
} from '@/domain';
import { SCHEDULED_TEXT } from '@/shared/lib/common-texts';

import {
  CURRENT_PERIOD_TEXT,
  daysText,
  HERO_LABEL,
  PAST_PERIOD_TEXT,
  REFUND_NOTE,
} from './budget-detail-text';

/** The period to show: `offset` periods before the current one (0 is the current one), clamped to the first. */
export interface ShownPeriod {
  readonly period: BudgetPeriod | null;
  readonly offset: number;
}

/** The `?period` number of an address search (`null` when absent or not a whole number from 0). */
export function periodOffsetOf(search: string): number | null {
  const raw = new URLSearchParams(search).get('period');
  return raw !== null && /^\d{1,6}$/.test(raw) ? Number(raw) : null;
}

/** Period 0 is the current one (stories 57, 58); a larger number steps back, never before the first period. */
export function shownPeriod(budget: Budget, today: CivilDate, offset: number): ShownPeriod {
  const current = currentPeriodIndex(budget, today);
  const clamped = Math.min(offset, current);
  return { period: periodAt(budget, current - clamped), offset: clamped };
}

/** The stepper's range: "Dec 1, 2026 – Dec 31, 2026", or just the start for a Budget with no end. */
export function periodRange(period: BudgetPeriod): string {
  return isOpenEndedPeriod(period)
    ? formatCivilDate(period.from)
    : formatDateRange(period.from, period.to);
}

/** "Show all": the Entries page with this Budget and the shown period's dates (03 line 648); the page keeps its own statuses. */
export function showAllPath(budget: Budget, period: BudgetPeriod): string {
  const to = isOpenEndedPeriod(period) ? null : period.to;
  return `/entries?${filterToSearch({ ...EMPTY_FILTER, budgetIds: [budget.id], from: period.from, to })}`;
}

/**
 * The header line: "From Dec 1, 2026 – Dec 31, 2026" (story 48), "From Dec 1, 2026" with no end
 * (§10 item 8), "On Dec 1, 2026" for a period of one day.
 */
export const rangeText = (period: BudgetPeriod): string =>
  `${period.from === period.to ? 'On' : 'From'} ${periodRange(period)}`;

export interface StepperModel {
  readonly range: string;
  readonly caption: string;
  readonly canPrevious: boolean;
  readonly canNext: boolean;
}

/** The sticky stepper of a repeating Budget (§10 item 11): its text and which arrows work; never past today. */
export function stepperOf(
  budget: Budget,
  shown: ShownPeriod,
  today: CivilDate,
): StepperModel | null {
  const { period, offset } = shown;
  if (period === null || !isRepeatingBudget(budget)) return null;
  return {
    range: periodRange(period),
    caption: offset === 0 && !budgetEnded(budget, today) ? CURRENT_PERIOD_TEXT : PAST_PERIOD_TEXT,
    canPrevious: periodAt(budget, period.index - 1) !== null,
    canNext: offset > 0,
  };
}

export interface HeroModel {
  readonly label: string;
  /** What the big number shows; positive once over, and red (`exceeded`) only for an Expense Budget (`remainingFigure`). */
  readonly lead: TotalAmount;
  readonly exceeded: boolean;
  readonly toggleTo: BudgetTotalDisplay;
}

export interface MetricModel {
  readonly key: 'spent' | 'remaining' | 'budget' | 'scheduled';
  readonly label: string;
  readonly value: TotalAmount;
  readonly red: boolean;
}

/** A pace line: text, the amount, text. */
export interface PaceLine {
  readonly before: string;
  readonly amount: number;
  readonly after: string;
}

export interface DetailBody {
  readonly hero: HeroModel;
  readonly status: ProgressStatus | null;
  readonly band: ProgressBand | null;
  /** False when the over band is good news (an Income Budget): same bar and badge, no red. */
  readonly warning: boolean;
  readonly ratio: number | null;
  /** The share the badge shows, floored to the Percentage precision; format it for display. */
  readonly percent: number | null;
  readonly scheduledRatio: number | null;
  readonly markerRatio: number | null;
  readonly metrics: readonly MetricModel[];
  readonly pace: PaceLine | null;
  readonly refundNote: string | null;
}

const BUDGET_METRIC = 'Budget';

const overLabel = (side: Budget['side']): string =>
  side === 'income' ? HERO_LABEL.overIncome : HERO_LABEL.overExpense;
/** "Spent" for an Expense Budget, "Earned" for an Income one. */
export const spentLabel = (side: Budget['side']): string =>
  side === 'income' ? HERO_LABEL.spentIncome : HERO_LABEL.spentExpense;

/** Remaining, or Overspent / Exceeded as a positive overshoot once over (the detail's metric and the History card's line). */
export function remainingFigure(
  budget: Budget,
  progress: BudgetProgress,
): { label: string; value: TotalAmount; red: boolean } {
  const over = progress.overspent;
  return {
    label: over ? overLabel(budget.side) : HERO_LABEL.remaining,
    value: over ? negateTotal(progress.remaining) : progress.remaining,
    red: isWarningTone(budget.side, over),
  };
}

function paceLine(
  budget: Budget,
  period: BudgetPeriod,
  today: CivilDate,
  realized: TotalAmount,
): PaceLine | null {
  const pace = paceOf(budget, period, today, realized);
  const left = (days: number) => ` \u00b7 ${daysText(days)} left`;
  switch (pace.kind) {
    case 'none':
      return null;
    case 'remaining':
      return {
        before: '',
        amount: pace.perDay,
        after: `/day remaining for ${daysText(pace.daysLeft)}`,
      };
    case 'needed':
      return {
        before: '',
        amount: pace.perDay,
        after: `/day needed for ${daysText(pace.daysLeft)}`,
      };
    case 'over':
      return { before: 'Over by ', amount: pace.amount, after: left(pace.daysLeft) };
    case 'above':
      return {
        before: '',
        amount: pace.amount,
        after: ` above target${left(pace.daysLeft)}`,
      };
  }
}

function heroOf(
  budget: Budget,
  progress: BudgetProgress,
  realized: TotalAmount,
  display: BudgetTotalDisplay,
): HeroModel {
  if (display === 'spent') {
    return {
      label: spentLabel(budget.side),
      lead: realized,
      exceeded: false,
      toggleTo: 'remaining',
    };
  }
  const remaining = remainingFigure(budget, progress);
  return {
    label: remaining.label,
    lead: remaining.value,
    exceeded: remaining.red,
    toggleTo: 'spent',
  };
}

function metricsOf(budget: Budget, progress: BudgetProgress, totals: BudgetTotals): MetricModel[] {
  const metrics: MetricModel[] = [
    { key: 'spent', label: spentLabel(budget.side), value: totals.realized, red: false },
    { key: 'remaining', ...remainingFigure(budget, progress) },
    { key: 'budget', label: BUDGET_METRIC, value: budget.amount, red: false },
  ];
  // Scheduled shows only when something is waiting (03 §2.5.3).
  if (isTooLarge(totals.scheduled) || totals.scheduled > 0) {
    metrics.push({ key: 'scheduled', label: SCHEDULED_TEXT, value: totals.scheduled, red: false });
  }
  return metrics;
}

/** Everything the hero, metrics and pace line show once the totals have loaded (stories 49 to 53, 61). */
export function detailBody(input: {
  budget: Budget;
  period: BudgetPeriod;
  today: CivilDate;
  totals: BudgetTotals;
  display: BudgetTotalDisplay;
  precision: PercentPrecision;
}): DetailBody {
  const { budget, period, today, totals, display, precision } = input;
  const progress = budgetProgress(budget, totals.realized);
  const waiting = ratioOf(budget, totals.scheduled);
  return {
    hero: heroOf(budget, progress, totals.realized, display),
    status: progress.status,
    band: progress.band,
    warning: isWarningTone(budget.side, progress.band === 'over'),
    ratio: progress.ratio,
    percent: budgetPercent(progress, precision),
    scheduledRatio: waiting === 0 ? null : waiting,
    markerRatio: todayMarker(period, today),
    metrics: metricsOf(budget, progress, totals),
    pace: paceLine(budget, period, today, totals.realized),
    refundNote: progress.refundNote ? REFUND_NOTE[budget.side] : null,
  };
}
