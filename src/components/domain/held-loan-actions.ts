import type { LoanId } from '@/domain';
import { createHeldSaves } from '@/shared/hooks/use-held-saves';

/** A payment, or Lend more or Borrow more, of one Loan. */
type HeldLoanAction = `${'pay' | 'more'}:${LoanId}`;

/**
 * Loan payments and Lend more or Borrow more that are not surely settled (#663), by action and
 * Loan. Record payment, Mark paid, Pay now, Pay all due and Auto-pay hold their Loan here (a run
 * holds each of its payments in turn, through `runHolds`); the Loan's own dialogs wait for it,
 * since they pay whatever Installment is next, and Pay all due and Auto-pay leave the Loan out
 * (`heldInstallments`). The Undo of a Loan action holds both (`holdLoanUndo`). A save in the Entry
 * editor that links an Entry to a Loan takes its next Installment, so it waits and holds too.
 * Lifetime: from the press until it settles; module-level so it outlives the dialog and the page.
 */
export const heldLoanActions = createHeldSaves<HeldLoanAction>();
