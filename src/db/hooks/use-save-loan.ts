import {
  answerLoanEdit,
  checkLoanEdit,
  countedCategoryFor,
  type Entry,
  financedStarts,
  startRowTax,
  startRowAccount,
  startRowAmount,
  type Loan,
  type LoanEditRefusal,
  type SentLoanEdit,
  type UtcMillis,
  utcMillis,
} from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient } from '../client/db-client';
import {
  type LoanEditBasis,
  loanEditMarked,
  loanEditStatements,
  readLoanEdit,
} from '../repositories/loan-save-repository';
import { countedCategoryChanged } from '../repositories/loan-category-statements';
import { readLoanPaidRows } from '../repositories/loan-writes-repository';
import { saveKeys } from '../save/save-keys';
import { LEDGER_REFRESH } from './ledger-refresh';
import { newEntryId } from './new-entry-id';
import { MAX_PLANS } from './plan-if-not-landed';
import type { PlannedWrite } from './planned-write';
import { useReadThenWrite } from './read-then-write';
import type { LoanFormInput } from './use-loan-writes';

/** What a Loan edit rests on from its first plan to its last. */
interface SentEdit extends Pick<SentLoanEdit, 'first' | 'written'> {
  readonly kind: 'sent';
  /** One id for all plans of one edit: its Delete Markers prove that it landed. */
  readonly groupId: string;
}

/**
 * What became of a Loan edit. A refusal is a result, so that a kept edit can tell it too.
 * `unproved`: after `onUnchecked` was told, the Loan was changed or gone, so the edit may have
 * landed before that.
 */
export type LoanSaveResult =
  | { readonly kind: 'saved' | 'unproved' }
  | { readonly kind: 'refused'; readonly refusal: LoanEditRefusal };

const SAVED: LoanSaveResult = { kind: 'saved' };
const refused = (refusal: LoanEditRefusal): LoanSaveResult => ({ kind: 'refused', refusal });

/** The batch of one plan; `written` is the Loan as the check gave it, never the form's. */
function plannedEdit(
  basis: LoanEditBasis,
  { startOn, tax }: LoanFormInput,
  sent: Omit<SentEdit, 'kind'>,
  now: UtcMillis,
): PlannedWrite<LoanSaveResult | SentEdit> {
  const loan = sent.written;
  return {
    key: saveKeys.loan(loan.id),
    statements: loanEditStatements(
      basis,
      { loan, startOn, ...(tax && { tax }) },
      { groupId: sent.groupId, nextId: newEntryId, now },
    ),
    result: { kind: 'sent', ...sent },
  };
}

/** The Principal rows as this edit leaves them: only the start row changes. */
function principalsAfter(
  { principals, rows, lists, read }: LoanEditBasis,
  { startOn, tax }: LoanFormInput,
  loan: Loan,
): Entry[] {
  return principals.map((row) => {
    if (row.id !== rows.first?.id) return row;
    const stored = { ...row, amount: rows.first.amount };
    const amount = startRowAmount(loan.principal, read.sums.loan.principal, stored.amount);
    const after = startRowTax({ loan, books: lists.books, amount, wished: tax, stored });
    return {
      ...row,
      ...(after.ok ? after.value : {}),
      amount,
      occurredOn: startOn,
      accountId: startRowAccount(loan, read.sums.loan, rows.first, lists.accounts),
      currency: loan.currency,
      bookId: loan.bookId,
    };
  });
}

/**
 * The rows a filed return may hold (ADR 0046): the paid payments, which a new counted Category
 * moves, and the start row with tax, before and after (ADR 0056).
 */
async function filedPart(
  client: ReadClient,
  basis: LoanEditBasis,
  wish: LoanFormInput,
  loan: Loan,
) {
  const current = basis.read.sums.loan;
  const paid = countedCategoryChanged(current, loan) ? await readLoanPaidRows(client, loan.id) : [];
  const next = principalsAfter(basis, wish, loan);
  const { books } = basis.lists;
  const financed = {
    before: financedStarts([current], basis.principals, books),
    after: financedStarts([loan], next, books),
  };
  const taxed = financed.before.size > 0 || financed.after.size > 0;
  if (paid.length === 0 && !taxed) return null;
  const categoryId = countedCategoryFor(loan);
  const starts = taxed ? basis.principals : [];
  return {
    verb: 'save' as const,
    before: [...paid, ...starts],
    after: [
      ...paid.map((row) => ({ ...row, categoryId, subcategoryId: null })),
      ...(taxed ? next : []),
    ],
    total: paid.length + (taxed ? 1 : 0),
    financed,
  };
}

/**
 * Saves an edited Loan: its rows follow it, in the same batch. It is checked on the Loan as stored
 * before every plan, and read back after every write: one that was held back is planned again,
 * `MAX_PLANS` times at most, and never after `onUnchecked` was told. `onLate` hears what became of
 * an edit that the Save Tracker kept.
 */
export function useSaveLoan(
  onLate?: (result: LoanSaveResult, saidUnchecked: boolean) => void,
  onUnchecked?: () => void,
): UseMutationResult<LoanSaveResult | SentEdit, DbError, LoanFormInput> {
  return useReadThenWrite<LoanFormInput, LoanSaveResult | SentEdit>(
    async (client, wish, now) => {
      const basis = await readLoanEdit(client, wish.loan.id);
      const nothing = { key: saveKeys.loan(wish.loan.id), statements: [] };
      if (basis === null) return { ...nothing, result: refused({ reason: 'gone' }) };
      const checked = checkLoanEdit(wish, basis.read, basis.lists);
      if (!checked.ok) return { ...nothing, result: refused(checked.error) };
      const sent = { groupId: newId(), first: basis.read, written: checked.value };
      const filed = await filedPart(client, basis, wish, checked.value);
      return { ...plannedEdit(basis, wish, sent, now), ...(filed === null ? {} : { filed }) };
    },
    LEDGER_REFRESH,
    async (client, wish, sent, { again, notWritten, plans, saidUnchecked, write }) => {
      if (sent.kind !== 'sent') return sent;
      const { groupId, first, written } = sent;
      const [basis, ownMarker] = await again(() =>
        Promise.all([readLoanEdit(client, wish.loan.id), loanEditMarked(client, groupId)]),
      );
      const lists = basis?.lists ?? { accounts: [], books: [] };
      const next = answerLoanEdit({ wish, first, written, ownMarker }, basis?.read ?? null, lists);
      if (next.answer === 'landed') return SAVED;
      // Only a Loan that is as first read proves that the edit did not land.
      const proved = next.answer === 'plan' || !['changed', 'gone'].includes(next.refusal.reason);
      if (saidUnchecked() && !proved) return { kind: 'unproved' };
      notWritten();
      if (next.answer === 'refused') return refused(next.refusal);
      if (basis === null || saidUnchecked() || plans() >= MAX_PLANS) {
        return refused({ reason: 'changed' });
      }
      const replanned = { groupId, first, written: next.loan };
      return write(plannedEdit(basis, wish, replanned, utcMillis(deviceNow())));
    },
    // Always given: a kept edit that was held back must be checked again even when nobody listens.
    (result, saidUnchecked) => {
      if (result.kind !== 'sent') onLate?.(result, saidUnchecked);
    },
    () => onUnchecked?.(),
  );
}
