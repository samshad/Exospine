import type { CivilDate } from '../dates/civil-date';
import { clampedMinorUnits, isTooLarge, type TotalAmount } from '../money/total-amount';
import { err, ok, type Result } from '../result';
import { planDay, splitInstallments, type Installment } from './installment-split';
import {
  removeAllInstallments,
  type InstallmentChange,
  type WaitingInstallment,
} from './installment-changes';
import { firstDueBeforeStart, type Loan } from './loan';
import { loanInterval, type LoanSums } from './loan-edit-plan';

export interface ArchivePlan {
  /** An Installments Loan loses its waiting Installments for good; a Flexible Loan keeps them. */
  readonly changes: readonly InstallmentChange[];
  /** The count stored for a later restore; null for a Flexible Loan. */
  readonly archivedInstallmentCount: number | null;
}

/**
 * Archive (02 §4.8.12, story 91): hides and unpins. An Installments Loan deletes its waiting
 * Installments for good and stores their count; a Flexible Loan keeps its scheduled payments.
 * There is no Undo (plan §10 item 12). The count is also what the dialog's "<N>" says.
 */
export function planArchive(
  loan: Pick<Loan, 'isArchived' | 'planKind'>,
  waiting: readonly WaitingInstallment[],
): Result<ArchivePlan, 'archived'> {
  if (loan.isArchived) return err('archived');
  if (loan.planKind !== 'installments') return ok({ changes: [], archivedInstallmentCount: null });
  return ok({
    changes: removeAllInstallments(waiting),
    archivedInstallmentCount: waiting.length,
  });
}

/**
 * The count a Loan remembers after an edit. An archived Loan has no waiting Installments, so a new
 * count or plan kind goes here for a later restore: the new total less the payments made, or null
 * for a Loan turned Flexible. Every other edit leaves the count as it is.
 */
export function editedArchivedCount(
  { loan, paymentsMade }: Pick<LoanSums, 'loan' | 'paymentsMade'>,
  next: Pick<Loan, 'planKind' | 'installmentCount'>,
): number | null {
  const samePlan =
    loan.planKind === next.planKind && loan.installmentCount === next.installmentCount;
  if (!loan.isArchived || samePlan) return loan.archivedInstallmentCount;
  if (next.planKind !== 'installments' || next.installmentCount === null) return null;
  return Math.max(0, next.installmentCount - paymentsMade);
}

/** Whether a restore asks "Turn the plan back on?": the Loan remembers a plan (a count above 0). */
export function restoreAsksForPlan(loan: Pick<Loan, 'archivedInstallmentCount'>): boolean {
  return !!loan.archivedInstallmentCount;
}

/** The Loan fields a restore writes. */
export type RestorePatch = Pick<
  Loan,
  | 'isArchived'
  | 'isPinned'
  | 'planKind'
  | 'installmentCount'
  | 'archivedInstallmentCount'
  | 'installmentPaymentAmount'
> & {
  /** Set only when no payment was made, so a later fix respreads from the new first date. */
  readonly firstDueDate?: CivilDate;
};

export interface RestorePlan {
  readonly patch: RestorePatch;
  /** The new waiting Installments when the plan is turned back on. */
  readonly created: readonly Installment[];
}

/**
 * Restore (02 §4.8.12, story 92): pins again. With the plan turned back on and the Loan holding a
 * stored count, what is left is spread over that count from `firstOn` on the Loan's interval;
 * when that cannot be done (nothing left, too many for the amount, a bad schedule) or the plan is
 * left off, the Loan becomes Flexible. With no payment made `firstOn` becomes the First due date,
 * so it may not be before `startOn` (null: no Principal row, nothing to compare). The stored
 * amount paid each time is used and kept with the plan, and cleared on a Flexible Loan.
 */
export function planRestore(
  loan: Pick<
    Loan,
    | 'isArchived'
    | 'archivedInstallmentCount'
    | 'intervalCount'
    | 'intervalUnit'
    | 'firstDueDate'
    | 'installmentPaymentAmount'
  >,
  input: {
    remaining: TotalAmount;
    startOn: CivilDate | null;
    firstOn: CivilDate;
    withPlan: boolean;
    paymentsMade: number;
  },
): Result<RestorePlan, 'not-archived' | 'first-due-before-start'> {
  if (!loan.isArchived) return err('not-archived');
  const base = { isArchived: false, isPinned: true, archivedInstallmentCount: null } as const;
  const count = loan.archivedInstallmentCount;
  const interval = loanInterval(loan);
  // With no payment made `firstOn` is the new First due date, so the plan keeps its own day.
  const dayOfMonth = input.paymentsMade > 0 ? planDay(loan, interval.unit, input.firstOn) : null;
  const split =
    input.withPlan && count !== null && !isTooLarge(input.remaining)
      ? splitInstallments({
          remaining: clampedMinorUnits(BigInt(input.remaining)),
          count,
          ...interval,
          firstOn: input.firstOn,
          dayOfMonth,
          payEach: loan.installmentPaymentAmount,
        })
      : null;
  if (!split?.ok) {
    const flexible = { planKind: 'flexible', installmentCount: null } as const;
    return ok({ patch: { ...base, ...flexible, installmentPaymentAmount: null }, created: [] });
  }
  // A plan turned back on is a Flexible Loan turned Installments, to the rule of the Start date.
  const early =
    input.startOn !== null &&
    firstDueBeforeStart(
      { planKind: 'installments', firstDueDate: input.firstOn },
      {
        startDate: input.startOn,
        stored: {
          planKind: 'flexible',
          paymentsMade: input.paymentsMade,
          firstDueDate: null,
          startDate: input.startOn,
        },
      },
    );
  if (early) return err('first-due-before-start');
  return ok({
    patch: {
      ...base,
      planKind: 'installments',
      installmentPaymentAmount: loan.installmentPaymentAmount,
      // The stored count means total payments (FXC-b), so payments already made count again.
      installmentCount: input.paymentsMade + split.value.length,
      ...(input.paymentsMade === 0 ? { firstDueDate: input.firstOn } : {}),
    },
    created: split.value,
  });
}
