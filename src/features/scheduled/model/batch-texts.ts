import type { UndoRefusal } from '@/domain';

export const PAY_ALL_TEXT = 'Pay all due';
export const PAY_NOW_TEXT = 'Pay now';

const count = (n: number): string => String(n);

/**
 * "Paid 3 entries." / "Paid 1 entry." + " 2 could not be paid." (Q13, ADR 0019), then how a run
 * that wrote this much stopped early.
 */
export function paidBatchText(
  paid: number,
  notPaid: number,
  stopped?: { readonly kept: boolean; readonly left: boolean },
): string {
  const lead = paid === 1 ? 'Paid 1 entry.' : `Paid ${count(paid)} entries.`;
  const parts = [lead];
  if (notPaid > 0) parts.push(`${count(notPaid)} could not be paid.`);
  if (stopped?.kept === true) parts.push('1 more is still being saved.');
  else if (stopped?.left === true) parts.push('Stopped early.');
  if (stopped?.left === true) parts.push('Check what is still due.');
  return parts.join(' ');
}

const REFUSED_TEXT: Readonly<Record<UndoRefusal, (n: number) => string>> = {
  changed: (n) => `${count(n)} changed since.`,
  'account-closed': (n) =>
    n === 1 ? '1 is on a closed account.' : `${count(n)} are on a closed account.`,
  'next-has-links': (n) =>
    n === 1
      ? '1 has attachments or needs attention.'
      : `${count(n)} have attachments or need attention.`,
};

/** What an Undo of a batch did, counting the loan payments it took back (Pay all due, rule 15). */
export interface UndoneCount {
  readonly undone: number;
  readonly refused: readonly { reason: UndoRefusal; count: number }[];
}

/** The batch's undone count plus its loan payments: one a loan Undo refused counts as "changed since". */
export function withLoanUndos(
  done: UndoneCount,
  loans: { readonly undone: number; readonly refused: number },
): UndoneCount {
  const refused = done.refused.filter((item) => item.reason !== 'changed');
  const changed =
    (done.refused.find((item) => item.reason === 'changed')?.count ?? 0) + loans.refused;
  return {
    undone: done.undone + loans.undone,
    refused: [...(changed > 0 ? [{ reason: 'changed' as const, count: changed }] : []), ...refused],
  };
}

/** What an Undo of a batch did when each of its writes may also be kept or fail. */
export interface BatchUndone extends UndoneCount {
  /** Not undone yet: the Save Tracker holds them. */
  readonly kept: number;
  /** Failed for good, so still paid. */
  readonly failed: number;
  /** A loan Undo was sent but could not be checked; it is in no count. */
  readonly loanUnchecked: boolean;
  /** The bills Undo was sent but could not be checked; its rows are out of `undone`. */
  readonly billsUnchecked: boolean;
}

/** "Undid 4. 1 is still being saved. 1 stays paid. 1 changed since." (F4, O7). */
export function undidText(
  undone: number,
  refused: readonly { reason: UndoRefusal; count: number }[],
  missed: { readonly kept: number; readonly failed: number } = { kept: 0, failed: 0 },
): string {
  const { kept, failed } = missed;
  const parts = [`Undid ${count(undone)}.`];
  if (kept > 0) parts.push(`${count(kept)} ${kept === 1 ? 'is' : 'are'} still being saved.`);
  if (failed > 0) parts.push(`${count(failed)} ${failed === 1 ? 'stays' : 'stay'} paid.`);
  return [...parts, ...refused.map((item) => REFUSED_TEXT[item.reason](item.count))].join(' ');
}
