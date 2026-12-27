import type { Entry } from '../entries/entry';
import {
  addToSum,
  isTooLarge,
  totalFromSum,
  type RunningSum,
  type TotalAmount,
} from '../money/total-amount';
import type { Goal } from './goal';

/** The Entry facts Saved needs. */
export type GoalEntry = Pick<
  Entry,
  'goalId' | 'goalTakesOut' | 'kind' | 'status' | 'direction' | 'currency' | 'amount'
>;

/** True when the Entry is a Transfer that takes money out of its Goal (ADR 0057). */
export function takesOutByTransfer(entry: Pick<Entry, 'kind' | 'goalTakesOut'>): boolean {
  return entry.kind === 'transfer' && entry.goalTakesOut;
}

/**
 * What a Transfer made from an Entry starts on: taking out when the Entry is tied to a Goal and its
 * money goes out, else adding. The person can change it (ADR 0057).
 */
export function takesOutWhenTurned(turned: {
  readonly goalId: string | null;
  readonly direction: Entry['direction'];
}): boolean {
  return turned.goalId !== null && turned.direction === 'outflow';
}

type CountedFacts = Pick<Entry, 'kind' | 'direction' | 'goalTakesOut'>;

/**
 * True for the rows a Goal counts: any Standard Entry, and one half of a Transfer, the outgoing
 * half when it takes out, else the incoming one (ADR 0057). Its direction gives the sign.
 */
function countsForGoal(entry: CountedFacts): boolean {
  if (entry.kind === 'standard') return true;
  if (entry.kind !== 'transfer') return false;
  return entry.direction === (entry.goalTakesOut ? 'outflow' : 'inflow');
}

/** True when the Entry adds to the Goal. */
export function addsToGoal(entry: CountedFacts): boolean {
  return countsForGoal(entry) && entry.direction === 'inflow';
}

/**
 * Saved (02 §4.7.1, ADR 0033 and 0057): Posted Entries linked to the Goal in its currency. A
 * Standard inflow adds and a Standard outflow (a Withdrawal) subtracts; a linked Transfer counts
 * once, adding or taking out. Scheduled, Skipped, other-currency and other-kind Entries never
 * count.
 */
export function goalSaved(
  goal: Pick<Goal, 'id' | 'currency'>,
  entries: readonly GoalEntry[],
): TotalAmount {
  let sum: RunningSum = 0n;
  for (const entry of entries) {
    if (entry.goalId !== goal.id || entry.status !== 'posted') continue;
    if (entry.currency !== goal.currency) continue;
    if (countsForGoal(entry)) sum = addToSum(sum, entry.amount, entry.direction === 'outflow');
  }
  return totalFromSum(sum);
}

/** Target minus Saved, never below zero; too large when Saved is. */
export function goalRemaining(goal: Pick<Goal, 'targetAmount'>, saved: TotalAmount): TotalAmount {
  if (isTooLarge(saved)) return saved;
  return Math.max(0, goal.targetAmount - saved);
}

/** Reached when Saved is at least the Target (the exact Target counts). A too-large Saved is not read as Reached. */
export function goalReached(goal: Pick<Goal, 'targetAmount'>, saved: TotalAmount): boolean {
  return !isTooLarge(saved) && saved >= goal.targetAmount;
}
