import type { Account } from '../accounts/account';
import { accountMissing } from '../accounts/account-guards';
import type { CivilDate } from '../dates/civil-date';
import type { UtcMillis } from '../dates/instant';
import { isRightTransfer } from '../entries/transfer-halves';
import { transferUnits } from '../entries/transfer-units';
import type { Entry, EntryId, ScheduleKind } from '../entries/entry';
import {
  autoPaidOn,
  type GoalReachedCheck,
  isInstallment,
  type LoanStep,
  loanStepOf,
  planResolution,
  type ResolutionContext,
  type ResolutionPlan,
} from './resolution';
import type { NextStates } from './next-id';
import { resolutionBlock, type ResolutionBlockContext } from './resolution-block';
import { compareWaiting, dueDateOf, waitingWindow } from './waiting-window';

export interface PayContext extends ResolutionBlockContext {
  /** A random id, used only where the one worked out from a row passes 64 characters. */
  readonly fallbackId: () => string;
  readonly now: UtcMillis;
  /** What is stored under the next ids; a press leaves it out, and its write settles the plan. */
  readonly states?: NextStates;
  /** Set where the Goal's Saved is known (the auto-pay run); the UI paths are checked at the write. */
  readonly goalReached?: GoalReachedCheck;
}

/** Waiting rows as one group per Entry, or per Transfer (both halves, by `transferGroup`), in list order. */
export function waitingGroups(waiting: readonly Entry[]): Entry[][] {
  return transferUnits(waiting.filter((row) => row.status === 'scheduled'));
}

/** Whether the group is due on `today` or earlier (overdue or due today, `waitingWindow`). */
export function isDueBy(rows: readonly Entry[], today: CivilDate): boolean {
  const due = rows[0]?.dueOn ?? null;
  return due !== null && waitingWindow(due, today) !== 'due-later';
}

/** Pays a group on `paidOn`, with its next occurrence (`planResolution`). */
export function payGroup(
  rows: readonly Entry[],
  paidOn: CivilDate,
  ctx: Pick<PayContext, 'fallbackId' | 'now' | 'goalReached' | 'states'> &
    Pick<ResolutionContext, 'stamp'>,
): ResolutionPlan {
  return planResolution(rows, {
    action: 'pay',
    paidOn,
    amount: null,
    fromNowOn: false,
    fallbackId: ctx.fallbackId,
    now: ctx.now,
    stamp: ctx.stamp,
    ...(ctx.states === undefined ? {} : { states: ctx.states }),
    ...(ctx.goalReached === undefined ? {} : { goalReached: ctx.goalReached }),
  });
}

/**
 * Whether the next occurrence of a payment would be refused when it is written: on a deleted
 * Account, or a wrong Transfer (`db/worker/ledger-check.ts`). A run is one write, so such a group
 * is left out, or nothing else would be paid either. One half alone is allowed.
 */
export function nextRefused({ next }: ResolutionPlan, accounts: readonly Account[]): boolean {
  if (next.some((row) => accountMissing(row, accounts))) return true;
  const [half, pair, third] = next;
  if (half === undefined || pair === undefined) return false;
  return third !== undefined || !isRightTransfer(half, pair);
}

/**
 * One pass over the waiting Installments (owner decision 3): the oldest due one of each Loan,
 * not blocked, not in `skip` (refused earlier), of an eligible kind, dated by `originalDay`
 * (its Due date, else today). The caller pays them and asks again until none is left.
 */
export function loanPassSteps(
  waiting: readonly Entry[],
  ctx: ResolutionBlockContext & {
    today: CivilDate;
    originalDay: boolean;
    eligible: (kind: ScheduleKind | null) => boolean;
    skip?: ReadonlySet<EntryId>;
  },
): LoanStep[] {
  const oldest = new Map<string, Entry>();
  for (const row of waiting) {
    if (!isInstallment(row) || !ctx.eligible(row.scheduleKind) || !isDueBy([row], ctx.today))
      continue;
    if (ctx.skip?.has(row.id) === true || resolutionBlock([row], ctx) !== null) continue;
    const best = oldest.get(row.loanId ?? '');
    if (best === undefined || compareWaiting(row, best) < 0) oldest.set(row.loanId ?? '', row);
  }
  return [...oldest.values()].flatMap((row) => {
    const step = loanStepOf(row, autoPaidOn(dueDateOf(row), ctx.today, ctx.originalDay), null);
    return step === null ? [] : [step];
  });
}

/** How many due Installments of an eligible kind a Closed Account or an archived record blocks. */
function blockedInstallments(
  waiting: readonly Entry[],
  ctx: ResolutionBlockContext & {
    today: CivilDate;
    eligible: (kind: ScheduleKind | null) => boolean;
  },
): number {
  return waiting.filter(
    (row) =>
      isInstallment(row) &&
      ctx.eligible(row.scheduleKind) &&
      isDueBy([row], ctx.today) &&
      resolutionBlock([row], ctx) !== null,
  ).length;
}

/**
 * "Pay all due" and "Pay Subscriptions": every waiting Entry or Transfer of the given kinds that
 * is due today or earlier is paid today (Q13). Those a Closed Account, an archived Book, Category
 * or Subcategory, or being a Balance Correction blocks, or whose next occurrence would be refused,
 * are left waiting and counted.
 */
export function planBatchPay(
  waiting: readonly Entry[],
  ctx: PayContext & {
    today: CivilDate;
    kinds: readonly ScheduleKind[];
    /** Installments to leave out; the caller counts them. */
    skip?: ReadonlySet<EntryId>;
  },
): { plans: ResolutionPlan[]; loans: LoanStep[]; blocked: number } {
  const plans: ResolutionPlan[] = [];
  const eligible = (kind: ScheduleKind | null) => kind !== null && ctx.kinds.includes(kind);
  // Installments pay through the loan rule: the first pass of steps here, the rest asked for later.
  const loans = loanPassSteps(waiting, { ...ctx, originalDay: false, eligible });
  let blocked = blockedInstallments(waiting, { ...ctx, eligible });
  for (const rows of waitingGroups(waiting)) {
    const kind = rows[0]?.scheduleKind ?? null;
    if (rows.some(isInstallment)) continue;
    if (kind === null || !ctx.kinds.includes(kind) || !isDueBy(rows, ctx.today)) continue;
    if (resolutionBlock(rows, ctx) !== null) {
      blocked += 1;
      continue;
    }
    const plan = payGroup(rows, ctx.today, { ...ctx, stamp: 'now' });
    if (nextRefused(plan, ctx.accounts)) blocked += 1;
    else plans.push(plan);
  }
  return { plans, loans, blocked };
}
