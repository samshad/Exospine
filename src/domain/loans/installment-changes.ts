import type { CivilDate } from '../dates/civil-date';
import { compareCivilDates } from '../dates/civil-date';
import type { Entry, EntryId } from '../entries/entry';
import type { MinorUnits } from '../money/money';
import { clampedMinorUnits } from '../money/total-amount';
import { dueDateOf } from '../schedule/waiting-window';
import { interestToFit, loanPartOf, moneyOf } from './loan-part';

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

/** What a plan does to one waiting Installment: a new amount and interest, or `null` to remove it. */
export type InstallmentChange =
  | { readonly id: EntryId; readonly amount: null }
  | { readonly id: EntryId; readonly amount: MinorUnits; readonly interest: MinorUnits | null };

/** The latest due date first; of equal dates, the later one in the list. */
function latestFirst(waiting: readonly WaitingInstallment[]): WaitingInstallment[] {
  return waiting
    .map((row, index) => ({ row, index }))
    .sort((a, b) => compareCivilDates(b.row.dueOn, a.row.dueOn) || b.index - a.index)
    .map(({ row }) => row);
}

/** A waiting row with a new Loan part: `extra` comes off its amount, down to no less than that part. */
function changed(
  row: WaitingInstallment,
  part: bigint,
  extra: bigint,
  payEach: MinorUnits | null,
): InstallmentChange {
  const loanPart = clampedMinorUnits(part);
  const below = BigInt(row.amount) - extra;
  const kept = payEach === null || below > BigInt(payEach) ? payEach : clampedMinorUnits(below);
  const amount = kept !== null && kept > loanPart ? kept : loanPart;
  // The interest is what the amount has above its Loan part.
  const interest = interestToFit(amount, loanPart) as MinorUnits | null;
  return { id: row.id, amount, interest };
}

/**
 * Moves a difference in the Loan part onto the last waiting Installment (02 §4.8.7, plan 3.3).
 * `delta` above zero is more owed: it is added to the last Installment (nothing changes when none
 * waits: it stays owed). `delta` below zero is less owed: it is trimmed from the last
 * Installments, and one that reaches zero is removed. `extra`, between zero and `-delta`, is the
 * money that comes off the amount of the row that stays; `payEach` is what its amount goes up to.
 */
export function shiftLastInstallment(
  waiting: readonly WaitingInstallment[],
  shift: { readonly delta: number; readonly extra: number; readonly payEach: MinorUnits | null },
): InstallmentChange[] {
  const { delta, payEach } = shift;
  const changes: InstallmentChange[] = [];
  let trim = BigInt(-delta);
  let extra = BigInt(shift.extra);
  for (const row of latestFirst(waiting)) {
    if (trim === 0n) break;
    const part = BigInt(loanPartOf(moneyOf(row)));
    if (trim > 0n && part <= trim) {
      changes.push({ id: row.id, amount: null });
      trim -= part;
      extra = extra > part ? extra - part : 0n;
    } else {
      changes.push(changed(row, part - trim, extra, payEach));
      break;
    }
  }
  return changes;
}

/** Removes every waiting Installment (a settling payment, forgiveness). */
export function removeAllInstallments(waiting: readonly WaitingInstallment[]): InstallmentChange[] {
  return waiting.map((row) => ({ id: row.id, amount: null }));
}
