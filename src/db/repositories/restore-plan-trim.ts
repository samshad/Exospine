import {
  type Entry,
  type EntryId,
  isWaitingInstallment,
  type Loan,
  type LoanId,
  type MinorUnits,
  type RecentlyDeletedItem,
  restoreStamp,
  trimmedInstallments,
  type UtcMillis,
} from '@/domain';
import { newId } from '@/shared/lib/new-id';

import type { ReadClient, Statement } from '../client/db-client';
import { changesWhileAsRead } from './loan-action-core';
import { listUnusedLoanEntries } from './loan-delete-repository';
import { getLoan } from './loans-repository';
import { loanRowsOf } from './recently-deleted-undo-loans';

/** Items from Recently Deleted as they may come back beside the payment plans of their Loans. */
export interface WithinPlans {
  /** What comes back; the amount of an Installment can be lower than it was. */
  readonly items: readonly RecentlyDeletedItem[];
  /** Installments with nothing left to ask for: they stay in Recently Deleted. */
  readonly stays: readonly RecentlyDeletedItem[];
  /** What the Installments that wait already lose, for the same write (`guardedBackStatements`). */
  readonly trims: readonly Statement[];
}

/** A Loan and its Entries as they stand just before the items come back. */
interface LoanBefore {
  readonly loan: Loan;
  readonly rows: readonly Entry[];
}

/** The Loan as it is stored now; null when it is not live. */
export async function liveLoan(client: ReadClient, loanId: LoanId): Promise<LoanBefore | null> {
  const [current, rows] = await Promise.all([
    getLoan(client, loanId),
    listUnusedLoanEntries(client, loanId),
  ]);
  return current === null ? null : { loan: current.loan, rows };
}

/** The Loan that comes back in the same write, with the stamp its rows then carry. */
function comingLoan(linked: RecentlyDeletedItem | undefined, now: UtcMillis): LoanBefore | null {
  if (linked?.payload.type !== 'loan') return null;
  const updatedAt = restoreStamp(linked.deletedAt, now);
  const { loan, entries } = linked.payload;
  return { loan, rows: entries.map((row) => ({ ...row, updatedAt })) };
}

/**
 * What the plan of one Loan loses when `coming` comes back: new amounts by Entry id, null for none.
 * A Loan with two plans has its own repair, so there the coming Installments count as there already:
 * they come back whole and take nothing from the others. One plan has one `createdAt`, as in
 * `otherPlanRows`.
 */
function trimOneLoan({ loan, rows }: LoanBefore, coming: readonly Entry[], now: UtcMillis) {
  const live = new Map(rows.map((row) => [row.id, row]));
  // Of two Installments due on one day, the later written one is trimmed first.
  const after = [...rows, ...coming.filter(({ id }) => !live.has(id))].sort(
    (a, b) => a.createdAt - b.createdAt,
  );
  const plans = new Set(after.filter(isWaitingInstallment).map((row) => row.createdAt));
  const before =
    plans.size > 1 ? after.filter((row) => live.has(row.id) || isWaitingInstallment(row)) : rows;
  const changes = trimmedInstallments(loan, before, after);
  const waiting = changes.filter(({ id }) => live.has(id));
  return {
    amounts: changes
      .filter(({ id }) => !live.has(id))
      .map(({ id, amount }) => [id, amount] as const),
    trims: changesWhileAsRead(loan.id, live, waiting, newId(), now),
  };
}

const withAmount = (item: RecentlyDeletedItem, amount: MinorUnits): RecentlyDeletedItem =>
  item.payload.type === 'entry'
    ? { ...item, payload: { type: 'entry', entry: { ...item.payload.entry, amount } } }
    : item;

/**
 * What may come back of `items`, so that no payment plan asks for more beyond what is left than it
 * does now (#663): the last Installments give way, coming or waiting. Read the stamps of the Loans
 * BEFORE this (`readLoansOf`). `linked` is what comes back with them ("Restore both"), `only` the
 * Loans to look at when not all of them.
 */
export async function withinPlans(
  client: ReadClient,
  items: readonly RecentlyDeletedItem[],
  now: UtcMillis,
  { linked, only }: { linked?: RecentlyDeletedItem | undefined; only?: ReadonlySet<string> } = {},
): Promise<WithinPlans> {
  const rows = loanRowsOf(items);
  const loanIds = [...new Set(rows.flatMap(({ loanId }) => loanId ?? []))].filter(
    (id) => only?.has(id) ?? true,
  );
  const withThem = comingLoan(linked, now);
  const perLoan = await Promise.all(
    loanIds.map(async (loanId) => {
      const before =
        withThem?.loan.id === loanId ? withThem : await liveLoan(client, loanId as LoanId);
      const coming = rows.filter((row) => row.loanId === loanId);
      return before === null ? { amounts: [], trims: [] } : trimOneLoan(before, coming, now);
    }),
  );
  const amounts = new Map<string, MinorUnits | null>(
    perLoan.flatMap((one): (readonly [EntryId, MinorUnits | null])[] => one.amounts),
  );
  return {
    items: items.flatMap((item) => {
      const amount = amounts.get(item.itemId);
      if (amount === undefined) return [item];
      return amount === null ? [] : [withAmount(item, amount)];
    }),
    stays: items.filter((item) => amounts.get(item.itemId) === null),
    trims: perLoan.flatMap(({ trims }) => trims),
  };
}
