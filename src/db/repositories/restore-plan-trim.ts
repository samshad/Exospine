import {
  type Entry,
  type EntryId,
  isWaitingInstallment,
  type Loan,
  type LoanId,
  paymentCategoryFor,
  type RecentlyDeletedItem,
  restoreStamp,
  trimmedInstallments,
  type UtcMillis,
} from '@/domain';
import { newId } from '@/shared/lib/new-id';

import type { ReadClient, Statement } from '../client/db-client';
import { changesWhileAsRead } from './loan-action-core';
import { interestCategoryOnce } from './loan-category-statements';
import { listUnusedLoanEntries } from './loan-delete-repository';
import { getLoan } from './loans-repository';
import { loanRowsOf } from './recently-deleted-undo-loans';

/** Items from Recently Deleted as they may come back beside the payment plans of their Loans. */
export interface WithinPlans {
  /** What comes back; an Installment can be lower, with other interest. */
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

/** What a trim changes of a row that comes back. */
type Fitted = Pick<Entry, 'amount' | 'loanInterestAmount' | 'categoryId'>;

/**
 * The Category an Account Loan takes back with the first coming row that has interest, when its own
 * was cleared while that row was deleted.
 */
function categoryComingBack(loan: Loan, coming: readonly Entry[]) {
  if (loan.startMode === 'none' || loan.interestCategoryId !== null) return null;
  return coming.find((row) => row.loanInterestAmount !== null && row.categoryId !== null)
    ?.categoryId;
}

/**
 * What the plan of one Loan loses when `coming` comes back: new figures by Entry id, null for none.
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
  const category = categoryComingBack(
    loan,
    coming.filter(({ id }) => !live.has(id)),
  );
  const planned = category ? { ...loan, interestCategoryId: category } : loan;
  const changes = trimmedInstallments(planned, before, after);
  const waiting = changes.filter(({ id }) => live.has(id));
  const fitted = changes.flatMap((change): (readonly [EntryId, Fitted | null])[] => {
    if (live.has(change.id)) return [];
    if (change.amount === null) return [[change.id, null]];
    const { id, amount, interest } = change;
    const categoryId = paymentCategoryFor(planned, interest);
    return [[id, { amount, loanInterestAmount: interest, categoryId }]];
  });
  const trims = changesWhileAsRead(planned, live, waiting, newId(), now);
  return {
    fitted,
    trims: category ? [...trims, interestCategoryOnce(loan.id, category, now)] : trims,
  };
}

/** The item with its new figures; the Subcategory stays only under the same Category. */
function withFitted(item: RecentlyDeletedItem, fitted: Fitted): RecentlyDeletedItem {
  if (item.payload.type !== 'entry') return item;
  const { entry } = item.payload;
  const subcategoryId = fitted.categoryId === entry.categoryId ? entry.subcategoryId : null;
  return { ...item, payload: { type: 'entry', entry: { ...entry, ...fitted, subcategoryId } } };
}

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
      return before === null ? { fitted: [], trims: [] } : trimOneLoan(before, coming, now);
    }),
  );
  const figures = new Map<string, Fitted | null>(perLoan.flatMap((one) => one.fitted));
  return {
    items: items.flatMap((item) => {
      const fitted = figures.get(item.itemId);
      if (fitted === undefined) return [item];
      return fitted === null ? [] : [withFitted(item, fitted)];
    }),
    stays: items.filter((item) => figures.get(item.itemId) === null),
    trims: perLoan.flatMap(({ trims }) => trims),
  };
}
