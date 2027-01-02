import type { CivilDate } from '../dates/civil-date';
import type { Entry, ScheduleKind } from '../entries/entry';
import {
  isDueBy,
  loanPassSteps,
  nextRefused,
  payGroup,
  type PayContext,
  waitingGroups,
} from './batch-pay';
import { type AutoPaySettings } from './auto-pay-settings';
import {
  autoPaidOn,
  goalStopDropped,
  isInstallment,
  type LoanStep,
  type ResolutionPlan,
  stopAtGoal,
} from './resolution';
import { resolutionBlock } from './resolution-block';
import { SERIES_PERIOD_CAP } from './recurrence';

/** Passes in one run; what is left waits for the next run. */
export const AUTO_PAY_PASS_CAP = 50;

/** Whether Auto-pay pays rows of `kind`: the Upcoming, Repeating or Subscriptions switch (02 §4.10.7). */
export function autoPaySwitchedOn(settings: AutoPaySettings, kind: ScheduleKind | null): boolean {
  if (kind === 'upcoming') return settings.upcoming;
  if (kind === 'repeating') return settings.repeating;
  return kind === 'subscription' && settings.subscriptions;
}

/**
 * What one auto-pay run pays (02 §4.10.7): switched-on kinds, not blocked, due today or earlier,
 * without a group whose next occurrence would be refused (`nextRefused`).
 * `paid` counts Entries (a Transfer is one).
 *
 * Two caps, both kept (02 rule 6):
 * - `SERIES_PERIOD_CAP` limits each Series to that many periods per run. A pass walks every
 *   Series in turn, paying each next occurrence still due, until the Series is up to date or has
 *   used its budget (tracked per Series across passes).
 * - `AUTO_PAY_PASS_CAP` limits the passes. Only a Series that hit its cap is carried into the
 *   next pass, and it has no budget left this run, so a later pass normally pays nothing and the
 *   loop stops. A run where no Series hits its cap is one pass. The pass cap is a safety net, not
 *   the limit that decides what gets paid.
 *
 * Installments pay through the loan rule, never as plans: `loans` is the first pass (the oldest due
 * Installment of each Loan, when the Upcoming switch is on); the caller pays them and asks
 * `loanPassSteps` again until none is left (owner decision 3). `paid` counts plans only.
 *
 * What is left stays waiting for the next run.
 *
 * Each step is stamped `after-source` and fitted to `states`: a next row that is stored already
 * ends the walk of its Series (if it is due, it is in `waiting` and is paid from there, once), and
 * one that a person deleted is not made again.
 *
 * `goalStops` counts the series `stopAtGoal` ended in this run (owner text 25): each payment is
 * planned without the Goal check, then `stopAtGoal` applies it once, so the count is the stop
 * decision itself. `onGoalStop` hears each such plan, so a caller can count only those stored.
 */
export function planAutoPay(
  waiting: readonly Entry[],
  ctx: PayContext &
    Required<Pick<PayContext, 'states'>> & {
      settings: AutoPaySettings;
      today: CivilDate;
      onGoalStop?: (plan: ResolutionPlan) => void;
    },
): { plans: ResolutionPlan[]; loans: LoanStep[]; paid: number; goalStops: number } {
  const plans: ResolutionPlan[] = [];
  let goalStops = 0;
  const pay = (rows: readonly Entry[], paidOn: CivilDate): ResolutionPlan | null => {
    const { fallbackId, now, states } = ctx;
    const given = payGroup(rows, paidOn, { fallbackId, now, states, stamp: 'after-source' });
    // Before the Goal is asked: it counts every payment it hears of.
    if (nextRefused(given, ctx.accounts)) return null;
    const plan = stopAtGoal(given, ctx.goalReached);
    if (goalStopDropped(given, plan)) {
      goalStops += 1;
      ctx.onGoalStop?.(plan);
    }
    return plan;
  };
  const stillDue = (rows: readonly Entry[]) => isDueBy(rows, ctx.today);
  let frontier = waitingGroups(waiting).filter(
    (rows) =>
      !rows.some(isInstallment) &&
      autoPaySwitchedOn(ctx.settings, rows[0]?.scheduleKind ?? null) &&
      stillDue(rows) &&
      resolutionBlock(rows, ctx) === null,
  );
  // Periods paid so far this run, per Series (the first row's id before the walk is the key).
  const budget = new Map<string, number>();
  for (let pass = 0; pass < AUTO_PAY_PASS_CAP && frontier.length > 0; pass += 1) {
    const paidBefore = plans.length;
    const left: Entry[][] = [];
    for (const start of frontier) {
      const key = start[0]?.seriesId ?? start[0]?.id ?? '';
      let rows: readonly Entry[] = start;
      let used = budget.get(key) ?? 0;
      while (used < SERIES_PERIOD_CAP) {
        const dueOn = rows[0]?.dueOn ?? null;
        if (dueOn === null) break;
        const plan = pay(rows, autoPaidOn(dueOn, ctx.today, ctx.settings.originalDay));
        if (plan === null) break;
        plans.push(plan);
        used += 1;
        if (plan.next.length === 0 || !stillDue(plan.next)) break;
        rows = plan.next;
        if (used >= SERIES_PERIOD_CAP) left.push([...rows]);
      }
      budget.set(key, used);
    }
    if (plans.length === paidBefore) break;
    frontier = left;
  }
  const loans = loanPassSteps(waiting, {
    ...ctx,
    originalDay: ctx.settings.originalDay,
    eligible: (kind) => autoPaySwitchedOn(ctx.settings, kind),
  });
  return { plans, loans, paid: plans.length, goalStops };
}
