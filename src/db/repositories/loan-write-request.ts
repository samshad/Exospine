import {
  type CategoryId,
  checkLoanRowEdit,
  type Entry,
  err,
  installmentPaid,
  type Loan,
  type LoanId,
  loanUndoOf,
  type LoanWriteRequest,
  type LoanWriteRefusal,
  nextStamp,
  ok,
  paymentCategoryFor,
  planPayment,
  planRowEditFollow,
  removingPaid,
  type Result,
  type UtcMillis,
  waitingOf,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { getEntry } from './entries-repository';
import type { EntryEditFields } from './entry-columns';
import {
  type LoanAction,
  type LoanContext,
  NOTHING_WRITTEN,
  type Planned,
  runAction,
} from './loan-action-core';
import { interestCategoryOnce } from './loan-category-statements';
import { categoryExists, holds } from './loan-guards';
import { type SqlFragment, wherePart } from './sql-fragment';

/** A request the Loan cannot honour; the save fails whole, nothing is written. */
export class LoanWriteRefused extends Error {
  readonly reason: LoanWriteRefusal;
  /** A stored Entry was changed: the person reads other words than for a new one. */
  readonly ofChange: boolean;
  constructor(reason: LoanWriteRefusal, ofChange = false) {
    super(`The Loan write was refused: ${reason}.`);
    this.reason = reason;
    this.ofChange = ofChange;
  }
}

type LoanPayRequest = Extract<LoanWriteRequest, { readonly type: 'loan-pay' }>;

/** The payment rule for the editor's row; its Account may have been closed since the press. */
const planLinked = (
  { amount, interest, date, today, accountId }: LoanPayRequest,
  { current, waiting: rows, accounts }: LoanContext,
  interestCategoryId: CategoryId | null,
) => {
  const { loan, remaining, startDate } = current;
  const waiting = waitingOf(rows);
  const paying = installmentPaid(waiting);
  const to = { amount, interest, interestCategoryId, date, today, accountId, accounts };
  const plan = planPayment({ loan, remaining, startDate, waiting, paying, ...to });
  if (!plan.ok) return plan;
  return ok({ ...plan.value, changes: removingPaid(plan.value.changes, paying), paying });
};

/** At the write too: closing or deleting an Account leaves the Loan as it was read. */
const accountUsable = ({ accountId }: LoanPayRequest, { currency }: Entry): SqlFragment | null =>
  accountId === null
    ? null
    : {
        sql: 'EXISTS (SELECT 1 FROM accounts WHERE id = ? AND is_closed = 0 AND currency = ?)',
        params: [accountId, currency],
      };

/** The interest Category chosen now; null when none was, or it is not there any more. */
const stillThere = async (client: ReadClient, chosen: CategoryId | null | undefined) =>
  chosen && (await holds(client, categoryExists(chosen))) ? chosen : null;

/** What the planned payment row gives the Loan's rows of this save. */
type Given = Pick<Entry, 'categoryId'> &
  Partial<Pick<Entry, 'subcategoryId' | 'loanInterestAmount'>>;

/** The Loan's rows with the Category it counts now (it may have changed since the press, ADR 0036) and the interest. */
const withCategory = (
  rows: readonly Entry[],
  loanId: LoanId,
  { categoryId, subcategoryId = null, loanInterestAmount = null }: Given,
) =>
  rows.map((row) =>
    row.loanId === loanId ? { ...row, categoryId, subcategoryId, loanInterestAmount } : row,
  );

/** `needs`, and for the first interest of a Loan with no interest Category, what gives it the row's. */
function withFirstCategory(loan: Loan, row: Given, needs: SqlFragment | null, now: UtcMillis) {
  const first = loan.interestCategoryId === null && row.loanInterestAmount ? row.categoryId : null;
  if (first === null) return { needs };
  return {
    needs: wherePart(needs, categoryExists(first)),
    after: [interestCategoryOnce(loan.id, first, now)],
  };
}

/** A new Entry linked to a Loan as a payment, with all that is saved with it. */
export interface LinkedEntry {
  readonly pay: LoanPayRequest;
  readonly entry: Entry;
  /** The next occurrence, if any. */
  readonly next: readonly Entry[];
  /** What it teaches the Saved Titles; each ends in a WHERE clause. */
  readonly learned: readonly Statement[];
}

/**
 * The whole save of a new Entry linked to a Loan, all of it or nothing, guarded as every Loan
 * action is, and only on a Loan with the Entry's currency and side. Planned again it is the same
 * Entry, with its own id and time. Stored already (its answer was lost, and the person pressed
 * again), it writes nothing: a new plan would pay one more Installment with the same money.
 */
export const saveLinked: LoanAction<LinkedEntry> = async (client, linked, env) => {
  const { pay, entry, next, learned } = linked;
  const chosen = await stillThere(client, pay.interestCategoryId);
  const outcome = await runAction(
    client,
    { loanId: pay.loanId, seen: entry },
    { ...env, now: entry.updatedAt },
    (context) => {
      const plan = planLinked(pay, context, chosen);
      if (!plan.ok) return plan;
      const { changes, settles, paying, row } = plan.value;
      const created = withCategory([entry, ...next], pay.loanId, row);
      const { loan } = context.current;
      const given = withFirstCategory(loan, row, accountUsable(pay, entry), entry.updatedAt);
      return ok({ created, changes, settles, paying, ...given, beside: learned });
    },
  );
  // Asked after the reads of the plan, so one that landed during them counts too.
  if ((await getEntry(client, entry.id)) === null) return outcome;
  const undo = loanUndoOf({ created: [entry], changedBefore: [], removed: [] }, entry.updatedAt);
  return ok({ ...NOTHING_WRITTEN, undo, created: [entry] });
};

/** A stored Entry that is linked to a Loan and changed, or gets its link, with all that is saved with it. */
export interface LinkedEdit extends Omit<LinkedEntry, 'pay'> {
  readonly request: LoanWriteRequest;
  readonly fields: EntryEditFields;
  /** Hears the row that this plan rests on; false when somebody else wrote it. */
  readonly restsOn: (stored: Entry) => boolean;
}

/**
 * The fields an edit writes: the editor's, and for a payment with interest, on the stored row or
 * the new one, the interest, Category and Subcategory too. `stored` is the row the plan reads.
 */
export function linkedEditFields(
  request: LoanWriteRequest,
  stored: Entry,
  entry: Entry,
  fields: EntryEditFields,
): EntryEditFields {
  const interest =
    request.type === 'loan-pay' && stored.loanId === null
      ? request.interest
      : entry.loanInterestAmount;
  if (entry.kind !== 'loan-payment' || !(stored.loanInterestAmount || interest)) return fields;
  const [first, ...others] = fields;
  const added = (['loanInterestAmount', 'categoryId', 'subcategoryId'] as const).filter(
    (field) => !fields.includes(field),
  );
  return [first, ...others, ...added];
}

/**
 * The row a changed row takes its interest and Category from. A payment with interest, stored or
 * new, takes them from the new interest (the Loan's Category, else the `chosen` one), and keeps its
 * Subcategory only under the same Category. Every other row keeps what is stored.
 */
function editedRow(
  stored: Entry,
  next: Entry,
  loan: Loan,
  chosen: CategoryId | null,
): Result<Entry, 'interest-category-required'> {
  const interest = next.loanInterestAmount === 0 ? null : next.loanInterestAmount;
  if (next.kind !== 'loan-payment' || !(stored.loanInterestAmount || interest)) return ok(stored);
  const categoryId = paymentCategoryFor(loan, interest, chosen);
  if (interest !== null && categoryId === null) return err('interest-category-required');
  const subcategoryId = categoryId === stored.categoryId ? stored.subcategoryId : null;
  return ok({ ...stored, loanInterestAmount: interest, categoryId, subcategoryId });
}

/** The limits of a changed row on the Loan as it is now, and how the Installments follow it (ADR 0035). */
function planChange(
  stored: Entry,
  next: Entry,
  { current, waiting }: LoanContext,
  chosen: CategoryId | null,
): Result<
  Pick<Planned, 'changes' | 'settles' | 'paying'> & { readonly row: Entry },
  'above-remaining' | 'before-start' | 'amount' | 'interest-category-required'
> {
  const { loan, remaining, startDate } = current;
  const refusal = checkLoanRowEdit(stored, next, {
    startRowId: null,
    startDate: startDate ?? next.occurredOn,
    remaining,
    isArchived: loan.isArchived,
  });
  if (refusal?.reason === 'above-limit') return err('above-remaining');
  if (refusal?.reason === 'before-start') return err('before-start');
  if (refusal !== null) return err('amount');
  const row = editedRow(stored, next, loan, chosen);
  if (!row.ok) return row;
  return ok({
    changes: planRowEditFollow({
      stored,
      next,
      waiting: waitingOf(waiting),
      remaining,
      payEach: loan.installmentPaymentAmount,
    }),
    settles: false,
    paying: null,
    row: row.value,
  });
}

/**
 * The same for a stored Entry: the row is written only while it, the Loan and all the Loan's
 * Entries are as read, and the rest only with it. The row as it is stored now decides: linked to
 * this Loan already it is a change, with no link a new payment, with another one it is refused.
 */
export const saveLinkedEdit: LoanAction<LinkedEdit> = async (client, linked, env) => {
  const { request, entry, next, learned, fields, restsOn } = linked;
  const { loanId } = request;
  const stored = await getEntry(client, entry.id);
  if (stored === null) return err('gone');
  const isChange = stored.loanId === loanId && stored.kind === entry.kind;
  const pay = request.type === 'loan-pay' && stored.loanId === null ? request : null;
  if (!restsOn(stored) || (!isChange && pay === null)) {
    return ok({ ...NOTHING_WRITTEN, notRecorded: 'loan-changed' });
  }
  const chosen = await stillThere(client, request.interestCategoryId);
  const outcome = await runAction(
    client,
    { loanId, seen: pay === null ? null : entry },
    { ...env, now: entry.updatedAt },
    (context) => {
      const plan =
        pay === null
          ? planChange(stored, entry, context, chosen)
          : planLinked(pay, context, chosen);
      if (!plan.ok) return plan;
      const { changes, settles, paying, row } = plan.value;
      const [first, ...others] = withCategory([entry, ...next], loanId, row);
      if (first === undefined) return err('gone');
      const written = { ...first, updatedAt: nextStamp(entry.updatedAt, stored.updatedAt) };
      const sent = linkedEditFields(request, stored, entry, fields);
      const edit = { base: stored.updatedAt, fields: sent };
      const { loan } = context.current;
      const usable = pay === null ? null : accountUsable(pay, entry);
      return ok({
        created: [written, ...others],
        changes,
        settles,
        paying,
        ...withFirstCategory(loan, row, usable, entry.updatedAt),
        edit,
        beside: learned,
      });
    },
  );
  if (outcome.ok) return outcome;
  // A refusal has no guard: one that mixes the row with a later Loan is planned again.
  const now = await getEntry(client, entry.id);
  return now === null || now.updatedAt === stored.updatedAt
    ? outcome
    : saveLinkedEdit(client, linked, env);
};
