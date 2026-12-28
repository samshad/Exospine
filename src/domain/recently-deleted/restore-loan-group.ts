import type { Entry } from '../entries/entry';
import { loanRemaining } from '../loans/loan-amounts';
import { loanPartOf } from '../loans/loan-part';
import { addTotalAmounts, sumTotals, type TotalAmount } from '../money/total-amount';
import {
  loanMismatch,
  type LoanRestoreFacts,
  type LoanRestoreStop,
  loanRuleRefusal,
  compareStarts,
  startOf,
  stopsLoanTax,
} from './restore-loan';
import { otherPlanRows } from './restore-loan-plans';

/**
 * How the rows come back. `undo`: the person takes back what they just did, so an archived Loan
 * takes its paid, forgiven and lend or borrow more rows back too, and a row dated before the lend
 * row that is left comes back. A waiting Installment never comes back to an archived Loan: Archive
 * removes those, so the Loan was archived since.
 */
export type LoanRowsReturn = 'undo' | 'restore';

/** Lend and borrow more rows raise what is left, so they go first; waiting Installments use none of it, so they go last. */
function turn(entry: Entry): number {
  if (entry.kind === 'loan-principal') return 0;
  return entry.status === 'posted' ? 1 : 2;
}

/** The facts once `entry` is back. The first lend row replaces the Loan's own Principal, which stood in for it. */
function withRow(facts: LoanRestoreFacts, entry: Entry): LoanRestoreFacts {
  if (entry.status !== 'posted') return facts;
  let { started, paid, forgiven, start } = facts;
  if (entry.kind === 'loan-principal') {
    started = start === null ? entry.amount : addTotalAmounts(started, entry.amount);
    const back = startOf(entry);
    if (start === null || compareStarts(back, start) < 0) start = back;
  } else if (entry.kind === 'loan-payment') paid = addTotalAmounts(paid, loanPartOf(entry));
  else forgiven = addTotalAmounts(forgiven, entry.amount);
  const remaining = loanRemaining(started, paid, forgiven);
  return { ...facts, started, paid, forgiven, start, remaining };
}

/** What all lend or borrow more rows of one Loan in the group lend together; one that no longer matches the Loan stays out. */
const lentByGroup = (entries: readonly Entry[], loan: LoanRestoreFacts['loan']): TotalAmount =>
  sumTotals(
    entries
      .filter((row) => row.loanId === loan.id && row.kind === 'loan-principal')
      .filter((row) => row.status === 'posted' && loanMismatch(row, loan) === null)
      .map((row) => row.amount),
  );

/** Why one row of one Loan is refused beside the rows that already came back, or null. */
function refusalBeside(
  entry: Entry,
  facts: LoanRestoreFacts,
  usedByGroup: boolean,
  way: LoanRowsReturn,
  lent: TotalAmount,
): LoanRestoreStop | null {
  const { loan, start } = facts;
  const ignoresArchive = way === 'undo' && entry.status === 'posted';
  // A lend or borrow more row is never too early: it may be the start itself. An Undo puts back
  // what was there a moment ago, so no date stops it.
  const ignoresDate = way === 'undo' || entry.kind === 'loan-principal';
  const checked: LoanRestoreFacts = {
    ...facts,
    loan: ignoresArchive ? { ...loan, isArchived: false } : loan,
    start: start !== null && ignoresDate ? { ...start, date: entry.occurredOn } : start,
  };
  const reason = loanRuleRefusal(entry, checked, lent);
  if (reason !== null) return reason === 'settled' && usedByGroup ? 'above-limit' : reason;
  // The real facts: `checked` may have another start date.
  return way === 'restore' && stopsLoanTax(entry, facts) ? 'tax-not-counted' : null;
}

/**
 * The Loan rows of `entries` that cannot come back when all of them come back in one write, by Entry
 * id with the reason. Each row is checked against what is left beside the rows before it, so
 * together they never pay more than was lent. The waiting Installments of a Loan are then checked
 * together against a second payment plan (`otherPlanRows`). Entries without a Loan are left out.
 * `deletedAt` is when each row was deleted, by Entry id: an Undo reads it.
 */
export function loanRowsRefused(
  entries: readonly Entry[],
  loans: readonly LoanRestoreFacts[],
  way: LoanRowsReturn,
  deletedAt: ReadonlyMap<string, number> = new Map(),
): ReadonlyMap<string, LoanRestoreStop> {
  const refused = new Map<string, LoanRestoreStop>();
  const running = new Map<string, LoanRestoreFacts>(loans.map((facts) => [facts.loan.id, facts]));
  const lent = new Map<string, TotalAmount>(
    loans.map(({ loan }) => [loan.id, lentByGroup(entries, loan)]),
  );
  const usedByGroup = new Set<string>();
  for (const entry of [...entries].sort((a, b) => turn(a) - turn(b))) {
    if (entry.loanId === null) continue;
    const facts = running.get(entry.loanId);
    const reason =
      facts === undefined
        ? 'gone'
        : refusalBeside(
            entry,
            facts,
            usedByGroup.has(entry.loanId),
            way,
            lent.get(entry.loanId) ?? 0,
          );
    if (reason !== null) refused.set(entry.id, reason);
    else if (facts !== undefined) {
      running.set(entry.loanId, withRow(facts, entry));
      if (turn(entry) === 1) usedByGroup.add(entry.loanId);
    }
  }
  const back = entries.filter((row) => turn(row) === 2 && !refused.has(row.id));
  for (const [loanId, facts] of running) {
    const rows = back.filter((row) => row.loanId === loanId);
    const others = otherPlanRows(rows, facts, way === 'undo' ? deletedAt : undefined);
    for (const row of others) refused.set(row.id, 'other-plan');
  }
  return refused;
}
