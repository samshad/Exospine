/** How many Installments an edit of a Loan makes: the one rule of the save, the preview and the check. */
import { mostThatSplit } from './installment-split';
import type { Loan, StoredPlan } from './loan';

/** The Loan fields a plan follows: a change in any of them respreads the waiting Installments. */
export const PLAN_FIELDS = [
  'planKind',
  'installmentCount',
  'intervalCount',
  'intervalUnit',
  'firstDueDate',
  'installmentPaymentAmount',
] as const;

type PlanFields = Pick<Loan, (typeof PLAN_FIELDS)[number]>;

/** A save changed a field of `PLAN_FIELDS`. */
export const planFieldsChanged = (before: PlanFields, next: PlanFields): boolean =>
  PLAN_FIELDS.some((field) => before[field] !== next[field]);

/** What an edit says about the count. */
export type PlanCount = Pick<Loan, 'planKind' | 'installmentCount'>;

/** What the saved Loan says about it. */
type CountedPlan = Pick<
  StoredPlan,
  'planKind' | 'installmentCount' | 'paymentsMade' | 'waiting' | 'restores'
>;

/** The saved Loan's count, with the `waiting` Installments a save finds. */
export const countedPlanOf = (
  { loan, paymentsMade }: { readonly loan: Loan; readonly paymentsMade: number },
  waiting: number,
): CountedPlan => ({
  planKind: loan.planKind,
  installmentCount: loan.installmentCount,
  paymentsMade,
  waiting,
  restores: loan.isArchived ? (loan.archivedInstallmentCount ?? 0) : null,
});

/** The person set the count: another number, or a Flexible Loan turned Installments. */
export const countChosen = (
  stored: Pick<StoredPlan, 'planKind' | 'installmentCount'>,
  next: PlanCount,
): boolean =>
  stored.planKind !== 'installments' || next.installmentCount !== stored.installmentCount;

/**
 * How many Installments an edit makes over `left`, above zero; null for no count. A count the
 * person chose means total payments: what it leaves after those made, also when that is none or
 * more than `left` can fill. One they did not choose never drops the plan: the most that can be
 * filled, up to the highest of what that count leaves, how many wait and one. For an archived Loan
 * it is what a restore spreads over, as it stands: none, or more than `left` can fill, is no plan.
 */
export function editInstallmentCount(
  stored: CountedPlan,
  next: PlanCount,
  left: bigint,
): number | null {
  if (next.installmentCount === null) return null;
  const toMake = next.installmentCount - stored.paymentsMade;
  if (countChosen(stored, next)) return toMake;
  return stored.restores ?? mostThatSplit(left, Math.max(toMake, stored.waiting, 1));
}
