import {
  type CivilDate,
  type EntryId,
  financedStarts,
  type Loan,
  type LoanId,
  type StartTax,
  startRowTax,
  type UtcMillis,
  utcMillis,
} from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { listBooks } from '../repositories/books-repository';
import { holds } from '../repositories/loan-guards';
import { principalEntry } from '../repositories/loan-statements';
import {
  archiveWhenUnchanged,
  type LoanSwitchBasis,
  type LoanSwitchPlan,
  readLoanSwitch,
  restoreWhenUnchanged,
} from '../repositories/loan-switch-repository';
import {
  createLoanStatements,
  reorderLoansStatements,
} from '../repositories/loan-writes-repository';
import { saveKeys } from '../save/save-keys';
import { LEDGER_REFRESH } from './ledger-refresh';
import { newEntryId } from './new-entry-id';
import { MAX_PLANS } from './plan-if-not-landed';
import {
  type ReorderRowsInput,
  type UnaskedWrite,
  useRowReorder,
  voidWrite,
} from './planned-write';
import { useReadThenWrite } from './read-then-write';

/** A Loan write moves Entries, so it refreshes what an Entry write refreshes (Loan lists included). */
const REFRESH = LEDGER_REFRESH;

/** For a screen that says nothing; a kept Archive or Restore is still checked. */
const UNHEARD: LateLoanSwitch = { onLate: () => undefined, onUnchecked: () => undefined };

export interface LoanFormInput {
  readonly loan: Loan;
  /** The form's Start date: the date of the first Principal row. */
  readonly startOn: CivilDate;
  /** The tax of the start row; left out, a saved one is kept and a new Loan has none. */
  readonly tax?: StartTax;
  /** Of an edit: the row the form spoke of, null for none. The form always says it. */
  readonly startRowId?: string | null;
}

export interface RestoreLoanInput {
  readonly loanId: LoanId;
  readonly firstOn: CivilDate;
  readonly withPlan: boolean;
}

export type ReorderLoansInput = ReorderRowsInput<Loan, LoanId>;

/** Creates a Loan with its Principal row and waiting Installments in one batch (stories 75, 76). */
export function useCreateLoan(): UseMutationResult<void, DbError, LoanFormInput> {
  return useReadThenWrite<LoanFormInput, ReturnType<typeof voidWrite>['result']>(
    async (client, { loan, startOn, tax }, now) => {
      const books = tax === undefined ? [] : await listBooks(client);
      const wished = { loan, books, amount: loan.principal, wished: tax, stored: null };
      const checked = startRowTax(wished);
      if (!checked.ok) throw new Error('The tax is larger than the amount.');
      const rowId = newEntryId();
      // The first row made is the start row.
      const spare = [rowId];
      const nextId = (): EntryId => spare.pop() ?? newEntryId();
      const statements = createLoanStatements(loan, startOn, nextId, now, checked.value);
      const write = voidWrite(saveKeys.loan(loan.id), statements);
      const row = principalEntry(loan, rowId, startOn, now, checked.value);
      const after = financedStarts([loan], [row], books);
      if (after.size === 0) return write;
      const financed = { before: new Set<EntryId>(), after };
      return { ...write, filed: { verb: 'save', before: [], after: [row], total: 1, financed } };
    },
    REFRESH,
  );
}

/** What an Archive or Restore was written on. */
interface SentLoanSwitch extends Pick<LoanSwitchPlan, 'proof'> {
  readonly kind: 'sent';
  readonly readAt: UtcMillis;
}

/**
 * `refused`: nothing was written, because the Loan was changed meanwhile or, for a Restore, because
 * its rows do not take the first due date. `unproved`: the Loan was changed meanwhile, and nothing
 * tells whether this one had landed before that change.
 */
export type LoanSwitchResult = { readonly kind: 'done' | 'refused' | 'unproved' } | SentLoanSwitch;

/** What became of an Archive or Restore that the Save Tracker kept. */
export interface LateLoanSwitch {
  readonly onLate: (result: LoanSwitchResult, saidUnchecked: boolean) => void;
  readonly onUnchecked: () => void;
}

/**
 * Archive or Restore. It is read back after every write: one that was held back, because the Loan
 * was saved in between, is planned again on the Loan as it is. One that landed is never written
 * again over a newer one; when nothing can prove that it did not land, it is told as `unproved`.
 */
function loanSwitch<Input>(
  toArchived: boolean,
  idOf: (input: Input) => LoanId,
  planOn: (basis: LoanSwitchBasis, input: Input, now: UtcMillis) => LoanSwitchPlan,
  late: LateLoanSwitch,
): Parameters<typeof useReadThenWrite<Input, LoanSwitchResult>> {
  const planned = (
    basis: LoanSwitchBasis | null,
    input: Input,
    now: UtcMillis,
  ): UnaskedWrite<LoanSwitchResult> => {
    // One key per Loan: an archive or restore replaces an unsaved earlier one (the last tap wins).
    const key = saveKeys.loanAction(idOf(input));
    const plan = basis === null ? null : planOn(basis, input, now);
    if (basis === null || plan === null || plan.statements.length === 0) {
      return { key, statements: [], result: { kind: plan?.refused ? 'refused' : 'done' } };
    }
    const { statements, proof } = plan;
    return { key, statements, result: { kind: 'sent', proof, readAt: basis.asRead.updatedAt } };
  };
  return [
    async (client, input, now) => planned(await readLoanSwitch(client, idOf(input)), input, now),
    REFRESH,
    async (client, input, sent, { again, notWritten, plans, saidUnchecked, write }) => {
      if (sent.kind !== 'sent') return sent;
      const { proof, readAt } = sent;
      const [basis, landed] = await again(() =>
        Promise.all([
          readLoanSwitch(client, idOf(input)),
          proof === null ? false : holds(client, proof),
        ]),
      );
      if (landed || basis === null || basis.current.loan.isArchived === toArchived) {
        return { kind: 'done' };
      }
      const provedNotLanded = proof !== null || basis.asRead.updatedAt === readAt;
      if (!provedNotLanded && saidUnchecked()) return { kind: 'done' };
      notWritten();
      if (!provedNotLanded) return { kind: 'unproved' };
      if (saidUnchecked() || plans() >= MAX_PLANS) return { kind: 'refused' };
      return write(planned(basis, input, utcMillis(deviceNow())));
    },
    late.onLate,
    late.onUnchecked,
  ];
}

/** Archives a Loan; an Installments Loan loses its waiting Installments for good. There is no Undo. */
export function useArchiveLoan(late: LateLoanSwitch = UNHEARD) {
  return useReadThenWrite(
    ...loanSwitch<LoanId>(
      true,
      (loanId) => loanId,
      (basis, _, now) => archiveWhenUnchanged(basis, newId(), now),
      late,
    ),
  );
}

/** Restores an archived Loan, with its plan turned back on or as Flexible (story 92). */
export function useRestoreLoan(late: LateLoanSwitch = UNHEARD) {
  return useReadThenWrite(
    ...loanSwitch<RestoreLoanInput>(
      false,
      ({ loanId }) => loanId,
      (basis, input, now) => restoreWhenUnchanged(basis, input, newId(), newEntryId, now),
      late,
    ),
  );
}

/** Saves a drag to a new Manage order. */
export function useReorderLoans(): UseMutationResult<void, DbError, ReorderLoansInput> {
  return useRowReorder(
    saveKeys.loanOrder,
    (input: ReorderLoansInput, now) => reorderLoansStatements(input.current, input.orderedIds, now),
    REFRESH,
  );
}
