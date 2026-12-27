import { type LoanUndoRefusal, loanUndoRefusedText } from '@/domain';

/** The outcome of an Undo: `done`, or the plain reason it cannot happen (stories 88, 89). */
export type LoanUndoOutcome =
  { readonly kind: 'done' } | { readonly kind: 'refused'; readonly reason: LoanUndoRefusal };

/** What to say after an Undo (non-spec text 17), or null when it was done and the screen shows the result. */
export const loanUndoOutcomeText = (outcome: LoanUndoOutcome): string | null =>
  outcome.kind === 'done' ? null : loanUndoRefusedText(outcome.reason);
