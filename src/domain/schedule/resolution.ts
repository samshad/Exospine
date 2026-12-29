import type { AccountId } from '../accounts/account';
import { compareCivilDates, type CivilDate } from '../dates/civil-date';
import { type UtcMillis, utcMillis } from '../dates/instant';
import { type Entry, type EntryId, parseEntryId } from '../entries/entry';
import { takesOutByTransfer } from '../goals/progress';
import { isWaitingInstallment } from '../loans/installment-changes';
import { type LoanId, parseLoanId } from '../loans/loan';
import type { MoneySide } from '../loans/loan-fit';
import type { MinorUnits } from '../money/money';
import { taxAtPaidAmount } from '../tax/paid-tax';
import { nextIdOf, type NextStates, settleNext } from './next-id';
import type { ResolutionUndo } from './resolution-undo';
import { nextDueOn, seriesAnchor } from './recurrence';
import { repeatsInSeries } from './reschedule';

/** The amount columns of an Entry: the planned amount, its tax and its equivalent (story 39). */
type AmountField =
  | 'amount'
  | 'taxRateId'
  | 'taxLabel'
  | 'taxRate'
  | 'taxAmount'
  | 'taxIsManual'
  | 'equivalentAmount'
  | 'equivalentCurrency';

function amountFieldsOf(row: Entry): Pick<Entry, AmountField> {
  return {
    amount: row.amount,
    taxRateId: row.taxRateId,
    taxLabel: row.taxLabel,
    taxRate: row.taxRate,
    taxAmount: row.taxAmount,
    taxIsManual: row.taxIsManual,
    equivalentAmount: row.equivalentAmount,
    equivalentCurrency: row.equivalentCurrency,
  };
}

export type ResolveAction = 'pay' | 'skip';

/**
 * The columns a resolution writes (plan §5.2). The Due date is written as it was read, so a row
 * stored without one keeps the date it was due on once it is no longer waiting (#696).
 */
export const RESOLUTION_FIELDS = [
  'status',
  'occurredOn',
  'nextOccurrenceCreated',
  'dueOn',
] as const;

/** `before` are the rows as given (what Undo restores), `rows` after, `next` the new waiting rows. */
export interface ResolutionPlan {
  readonly before: readonly Entry[];
  readonly rows: readonly Entry[];
  readonly next: readonly Entry[];
}

/** The paid date from the editor: the Date field, or today when it is after today (Q10). */
export function editorPaidOn(date: CivilDate, today: CivilDate): CivilDate {
  return compareCivilDates(date, today) > 0 ? today : date;
}

/** The paid date of an auto-paid row: its Due date when "Mark as paid on original day" is on. */
export function autoPaidOn(dueOn: CivilDate, today: CivilDate, originalDay: boolean): CivilDate {
  return originalDay ? dueOn : today;
}

/**
 * The next waiting occurrence of `row`: a new row on `dueOn`, in the same Series, with the Series
 * date empty (its Due date is the Series date) and the Series day kept. `source` supplies the
 * amount and everything else; `row` the Series.
 */
export function nextOccurrence(
  source: Entry,
  row: Entry,
  ctx: { id: EntryId; dueOn: CivilDate; transferGroup: string | null; now: UtcMillis },
): Entry {
  return {
    ...source,
    id: ctx.id,
    status: 'scheduled',
    occurredOn: ctx.dueOn,
    timeOfDay: null,
    dueOn: ctx.dueOn,
    scheduleKind: row.scheduleKind,
    repeatEvery: row.repeatEvery,
    repeatUnit: row.repeatUnit,
    repeatEndOn: row.repeatEndOn,
    nextOccurrenceCreated: false,
    seriesId: row.seriesId,
    seriesOn: null,
    seriesDay: row.seriesDay,
    transferGroup: ctx.transferGroup,
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
}

/** The next due date of a Repeating or Subscription row, counted from its Series date. */
export function nextDueDate(row: Entry): CivilDate | null {
  if (!repeatsInSeries(row)) return null;
  if (row.nextOccurrenceCreated) return null;
  const anchor = seriesAnchor(row);
  return anchor === null ? null : nextDueOn(row, anchor);
}

/**
 * Whether paying `paid` (rows of one Goal) makes that Goal Reached (02 §4.7.3). The caller knows
 * Saved and the Target; it is asked once per paid row group, in the order the rows are paid.
 */
export type GoalReachedCheck = (goalId: string, paid: readonly Entry[]) => boolean;

/** A linked series with no end date ends with its Goal; an end date keeps it going (story 42). */
export function goalSeriesCanStop(row: Pick<Entry, 'goalId' | 'repeatEndOn'>): boolean {
  return row.goalId !== null && row.repeatEndOn === null;
}

/**
 * Drops the next occurrence of a paid series whose Goal this payment reached. Every paid row of a
 * Goal is reported to `reached`, so it can keep a running total; only a series with no end date
 * and a next occurrence is stopped. Its rows then carry `nextOccurrenceCreated` as saved. A
 * Transfer that takes out is reported too, so the total goes down, and is never stopped (#704).
 */
export function stopAtGoal(
  plan: ResolutionPlan,
  reached: GoalReachedCheck | undefined,
): ResolutionPlan {
  const first = plan.rows[0];
  if (reached === undefined || first === undefined || first.goalId === null) return plan;
  if (first.status !== 'posted' || !reached(first.goalId, plan.rows)) return plan;
  if (takesOutByTransfer(first)) return plan;
  if (plan.next.length === 0 || !goalSeriesCanStop(first)) return plan;
  return {
    ...plan,
    rows: plan.rows.map((row) => ({ ...row, nextOccurrenceCreated: false })),
    next: [],
  };
}

/** The mark on the Undo record of a payment whose Goal stop dropped the next occurrence (B21). */
export interface GoalStopMark {
  readonly goalStopped?: true;
}

/**
 * The Undo record of a written payment, marked when `stopAtGoal` turned `given` into `stopped` by
 * dropping its next occurrence. Only the write knows this; the toast reads the mark, never infers it.
 */
export function markGoalStop(
  undo: ResolutionUndo,
  given: ResolutionPlan,
  stopped: ResolutionPlan,
): ResolutionUndo & GoalStopMark {
  return goalStopDropped(given, stopped) ? { ...undo, goalStopped: true } : undo;
}

/** Whether `stopAtGoal` turned `given` into `stopped`: it dropped the next occurrence. */
export function goalStopDropped(given: ResolutionPlan, stopped: ResolutionPlan): boolean {
  return stopped.next.length < given.next.length;
}

/** Whether this resolution ended its series because it reached the Goal (owner text 25). */
export function seriesStoppedAtGoal(undo: ResolutionUndo & GoalStopMark): boolean {
  return undo.goalStopped === true;
}

export interface ResolutionContext {
  readonly action: ResolveAction;
  readonly paidOn: CivilDate;
  /**
   * The paid amount, kept for the next one only `fromNowOn`. A Transfer is between Accounts of
   * one currency and both halves move one amount (02 §4.4.6), so it applies to every row.
   */
  readonly amount: MinorUnits | null;
  /** True when the later ones take the paid amount, false when they keep the planned one. */
  readonly fromNowOn: boolean;
  /**
   * The rows as saved, matched by id: a skipped row keeps its saved date and amount columns, and
   * when the later ones keep the plan they take every amount column from these.
   */
  readonly planned?: readonly Entry[];
  /** A random id, used only where the one worked out from a row passes 64 characters. */
  readonly fallbackId: () => string;
  readonly now: UtcMillis;
  /**
   * `after-source` (Auto-pay) stamps the paid rows, and the rows made from them, 1 ms after the
   * newest row that was paid, so a change made by a person wins. A press takes `now`.
   */
  readonly stamp: 'now' | 'after-source';
  /** What is stored under the next ids; a press leaves it out, and its write settles the plan. */
  readonly states?: NextStates;
  /** Asks whether this payment reached the Goal of a linked series (M3.3a); none means never. */
  readonly goalReached?: GoalReachedCheck;
}

/**
 * What paying or skipping a waiting row writes: status `posted` or `skipped`, the paid date for
 * pay, the Due date kept (a skipped row keeps its saved date), both Transfer halves, and the next
 * occurrence of a Repeating or Subscription row (none after the end date or when one was already
 * made; 02 §4.10.2 to .4).
 */
export function planResolution(rows: readonly Entry[], ctx: ResolutionContext): ResolutionPlan {
  const first = rows[0];
  const nextDue = first === undefined ? null : nextDueDate(first);
  // One stamp for both halves of a Transfer: a half stamped before a marker that a merge left on
  // the next ids would read as deleted by a person (`settleNext`).
  const stamp =
    ctx.stamp === 'after-source'
      ? utcMillis(rows.reduce((newest, row) => Math.max(newest, row.updatedAt), 0) + 1)
      : ctx.now;
  // A skipped row stays on its due date, even when the Date field was edited (story 41).
  const savedOf = (row: Entry) => ctx.planned?.find((one) => one.id === row.id);
  // A skipped row keeps the stored amount, tax and Equivalent: nothing was paid (story 41).
  const settled = rows.map((row) => ({
    ...row,
    ...(ctx.action === 'skip'
      ? amountFieldsOf(savedOf(row) ?? row)
      : ctx.amount !== null && {
          amount: ctx.amount,
          ...taxAtPaidAmount(row, ctx.amount),
        }),
    status: ctx.action === 'pay' ? ('posted' as const) : ('skipped' as const),
    occurredOn: ctx.action === 'pay' ? ctx.paidOn : (savedOf(row)?.occurredOn ?? row.occurredOn),
    nextOccurrenceCreated: nextDue !== null || row.nextOccurrenceCreated,
    // A press is stamped by its write (`stampPlan`).
    ...(ctx.stamp === 'after-source' && { updatedAt: stamp }),
  }));
  const group = first === undefined ? null : nextGroupOf(first.transferGroup, ctx.fallbackId);
  const next =
    nextDue === null
      ? []
      : rows.map((row, index) => {
          const planned = savedOf(row);
          const source = ctx.fromNowOn
            ? (settled[index] ?? row)
            : planned !== undefined
              ? { ...row, ...amountFieldsOf(planned) }
              : row;
          return nextOccurrence(source, row, {
            id: nextEntryId(row.id, ctx.fallbackId),
            dueOn: nextDue,
            transferGroup: row.transferGroup === null ? null : group,
            now: stamp,
          });
        });
  const plan = { before: rows, rows: settled, next };
  const fitted = ctx.states === undefined ? plan : settleNext(plan, ctx.states, ctx.stamp);
  return stopAtGoal(fitted, ctx.goalReached);
}

export function nextGroupOf(group: string | null, fallbackId: () => string): string | null {
  return group === null ? null : (nextIdOf(group) ?? fallbackId());
}

export function nextEntryId(id: EntryId, fallbackId: () => string): EntryId {
  const made = parseEntryId(nextIdOf(id) ?? fallbackId());
  if (!made.ok) throw new Error('fallbackId gave an id that is not an Entry id');
  return made.value;
}

/** A waiting Installment: a scheduled Loan payment, which only the loan rule pays (02 §4.8.7). */
export const isInstallment = (row: Entry): boolean =>
  isWaitingInstallment(row) && row.loanId !== null;

/**
 * One Installment paid through the loan rule (`payLoan`): on `paidOn`, for `amount`, from the
 * row's own Account (null: No account). The Loan plans the rest (shortfall, trimming, refusals).
 */
export interface LoanStep {
  readonly step: 'loan';
  readonly rowId: EntryId;
  readonly loanId: LoanId;
  readonly amount: number;
  /** The row's own interest: zero for none, and when it is above the amount. */
  readonly interest: number;
  readonly paidOn: CivilDate;
  readonly accountId: AccountId | null;
  /** The currency and side of the row, as the person saw it. */
  readonly seen: MoneySide;
}

/** The loan step that pays `row` on `paidOn` for `amount` (the row's own when null); null when it is no Installment. */
export function loanStepOf(
  row: Entry,
  paidOn: CivilDate,
  amount: MinorUnits | null,
): LoanStep | null {
  const loanId = row.loanId === null ? null : parseLoanId(row.loanId);
  if (!isInstallment(row) || !loanId?.ok) return null;
  const paid = amount ?? row.amount;
  const interest = row.loanInterestAmount ?? 0;
  return {
    step: 'loan',
    rowId: row.id,
    loanId: loanId.value,
    amount: paid,
    interest: interest > paid ? 0 : interest,
    paidOn,
    accountId: row.accountId,
    seen: { currency: row.currency, direction: row.direction },
  };
}
