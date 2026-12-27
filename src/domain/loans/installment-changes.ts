import type { CivilDate } from '../dates/civil-date';
import { compareCivilDates } from '../dates/civil-date';
import type { Entry, EntryId } from '../entries/entry';
import type { MinorUnits } from '../money/money';
import { clampedMinorUnits } from '../money/total-amount';
import { dueDateOf } from '../schedule/waiting-window';

/** A waiting Installment: a Scheduled loan payment not yet posted. */
export interface WaitingInstallment {
  readonly id: EntryId;
  readonly dueOn: CivilDate;
  /** The full amount, interest included. */
  readonly amount: MinorUnits;
  readonly interest: MinorUnits | null;
}

/** The waiting Installments as the plans see them. */
export const waitingOf = (rows: readonly Entry[]): WaitingInstallment[] =>
  rows.map((row) => ({
    id: row.id,
    dueOn: dueDateOf(row),
    amount: row.amount,
    interest: row.loanInterestAmount,
  }));

/** A Scheduled loan payment: an Installment that has not been paid yet. */
export function isWaitingInstallment(entry: Pick<Entry, 'kind' | 'status'>): boolean {
  return entry.kind === 'loan-payment' && entry.status === 'scheduled';
}

/** What a plan does to one waiting Installment: a new amount, or `null` to remove it. */
export interface InstallmentChange {
  readonly id: EntryId;
  readonly amount: MinorUnits | null;
}

/** The latest due date first; of equal dates, the later one in the list. */
function latestFirst(waiting: readonly WaitingInstallment[]): WaitingInstallment[] {
  return waiting
    .map((row, index) => ({ row, index }))
    .sort((a, b) => compareCivilDates(b.row.dueOn, a.row.dueOn) || b.index - a.index)
    .map(({ row }) => row);
}

/**
 * Moves an amount difference onto the last waiting Installment (02 §4.8.7, plan §3 rules 10, 12).
 * `delta` above zero is more owed: it is added to the last Installment (nothing changes when none
 * waits: it stays owed). `delta` below zero is less owed: it is trimmed from the last Installments,
 * and one that reaches zero is removed.
 */
export function shiftLastInstallment(
  waiting: readonly WaitingInstallment[],
  delta: number,
): InstallmentChange[] {
  const [last] = latestFirst(waiting);
  if (delta > 0) {
    if (last === undefined) return [];
    return [{ id: last.id, amount: clampedMinorUnits(BigInt(last.amount) + BigInt(delta)) }];
  }
  let trim = BigInt(-delta);
  const changes: InstallmentChange[] = [];
  for (const row of latestFirst(waiting)) {
    if (trim <= 0n) break;
    const amount = BigInt(row.amount);
    if (amount <= trim) {
      changes.push({ id: row.id, amount: null });
      trim -= amount;
    } else {
      changes.push({ id: row.id, amount: clampedMinorUnits(amount - trim) });
      trim = 0n;
    }
  }
  return changes;
}

/** Removes every waiting Installment (a settling payment, forgiveness). */
export function removeAllInstallments(waiting: readonly WaitingInstallment[]): InstallmentChange[] {
  return waiting.map((row) => ({ id: row.id, amount: null }));
}
