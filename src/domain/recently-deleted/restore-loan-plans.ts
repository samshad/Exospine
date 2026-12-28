import type { Entry } from '../entries/entry';
import { loanPartOf, moneyOf } from '../loans/loan-part';
import { isTooLarge, sumTotals } from '../money/total-amount';
import type { LoanRestoreFacts } from './restore-loan';

/**
 * The waiting Installments of one Loan among `rows` that would come back beside another payment
 * plan, when all that would wait is more than `facts` leaves (its paid, forgiven and lend rows of
 * the same write counted already).
 *
 * Every plan is written with one `createdAt`, so the same `createdAt` is the same plan, whatever the
 * device clock did. Known limit: two plans made in the very same millisecond read as one.
 *
 * The plan that waits now stays; when none waits, the newest plan among `rows` comes back.
 *
 * `deletedAt` (by Entry id) is given for an Undo. It puts back what was there a moment ago, also on
 * a Loan that had two plans already, so only a plan made or put back since the delete stops it.
 * Known limit: not when the device clock was set back in between.
 */
export function otherPlanRows(
  rows: readonly Entry[],
  facts: Pick<LoanRestoreFacts, 'waiting' | 'remaining'>,
  deletedAt?: ReadonlyMap<string, number>,
): readonly Entry[] {
  const { waiting, remaining } = facts;
  const total = sumTotals([...waiting.map(moneyOf), ...rows].map(loanPartOf));
  const tooMuch = !isTooLarge(remaining) && (isTooLarge(total) || total > remaining);
  if (!tooMuch) return [];
  const live = new Set<number>(waiting.map((row) => row.createdAt));
  if (deletedAt !== undefined) {
    return rows.filter(
      (row) =>
        !live.has(row.createdAt) &&
        waiting.some((other) => other.updatedAt > (deletedAt.get(row.id) ?? 0)),
    );
  }
  if (live.size === 0) live.add(rows.reduce((last, row) => Math.max(last, row.createdAt), 0));
  return rows.filter((row) => !live.has(row.createdAt));
}
