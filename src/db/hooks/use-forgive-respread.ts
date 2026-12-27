import type { LoanId } from '@/domain';

import type { LoanAction } from '../repositories/loan-action-core';
import {
  forgiveLoan,
  type ForgiveLoanInput,
  lendMore,
  type LendMoreInput,
  respreadLoan,
  type RespreadLoanInput,
} from '../repositories/loan-actions-repository';
import { type SaveKey, saveKeys } from '../save/save-keys';
import { LEDGER_REFRESH } from './ledger-refresh';
import { landedPayments, planActionIfNotLanded, planIfNotLanded } from './plan-if-not-landed';
import { useReadThenWrite } from './read-then-write';
import {
  landOrPlanAgain,
  lateHearers,
  type OnLate,
  ownKey,
  type PaymentResult,
  planLoanAction,
} from './use-loan-actions';

/**
 * An action on a Loan that asks nothing first. When the Loan changed before it was written, nothing
 * is, and it is planned again on the Loan as it is. `onLate` hears what became of one the Save
 * Tracker kept, as in `usePayLoan`.
 */
function useGuardedLoanAction<Input extends { readonly loanId: LoanId }>(
  run: LoanAction<Input>,
  keyOf: (id: LoanId) => SaveKey,
  onLate?: OnLate,
  ifNotLanded: typeof planIfNotLanded = planActionIfNotLanded,
) {
  const plan = planLoanAction<Input>(run, ({ loanId }) => keyOf(loanId));
  return useReadThenWrite<Input, PaymentResult>(
    async (client, input, now) => {
      const landedBefore = landedPayments(client, input.loanId);
      const { key, statements, result } = await plan(client, input, now);
      return {
        key,
        statements,
        result: result.kind === 'done' ? { ...result, landedBefore } : result,
      };
    },
    LEDGER_REFRESH,
    landOrPlanAgain(plan, ifNotLanded),
    ...lateHearers(onLate),
  );
}

/** Forgive what is left (stories 86, 87); `left-changed` when that is not `left` any more. */
export const useForgiveLoan = (onLate?: OnLate) =>
  useGuardedLoanAction<ForgiveLoanInput>(forgiveLoan, saveKeys.loanForgive, onLate);

/** Respread the waiting Installments over what is left (story 90); `already-respread` when they are. */
export const useRespreadLoan = (onLate?: OnLate) =>
  useGuardedLoanAction<RespreadLoanInput>(respreadLoan, saveKeys.loanRespread, onLate);

/**
 * Borrow or lend more on a Flexible Loan (story 85). It says an amount, so it goes the way of a
 * payment: several can wait at once, each with a save key of its own, and one is never written on
 * a Loan that changed its side or currency since the person saw it.
 */
export const useLendMore = (onLate?: OnLate) =>
  useGuardedLoanAction<LendMoreInput>(lendMore, ownKey, onLate, planIfNotLanded);
