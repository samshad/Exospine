import type { InstallmentChange, WaitingInstallment } from '../installment-changes';
import { splitInstallments } from '../installment-split';
import { extraPaid, loanPartOf, moneyOf } from '../loan-part';
import { installmentPaid, planPayment } from '../pay-plan';
import { day, loan, m, waiting } from './loan-fixtures';

export const lent = (principal: number, payEach: number | null) =>
  loan({
    principal: m(principal),
    planKind: 'installments',
    startMode: 'account',
    interestCategoryId: 'interest' as never,
    installmentPaymentAmount: payEach === null ? null : m(payEach),
  });

export const newPlan = (principal: number, count: number, payEach: number | null) => {
  const split = splitInstallments({
    remaining: m(principal),
    count,
    every: 1,
    unit: 'monthly',
    firstOn: day('2026-01-31'),
    payEach: payEach === null ? null : m(payEach),
  });
  if (!split.ok) return null;
  return split.value.map((one, i) => ({
    ...waiting(`i${String(i + 1)}`, one.dueOn, one.amount),
    interest: one.interest,
  }));
};

export const apply = (
  rows: readonly WaitingInstallment[],
  changes: readonly InstallmentChange[],
): WaitingInstallment[] => {
  const byId = new Map(changes.map((one) => [one.id, one]));
  return rows.flatMap((row) => {
    const change = byId.get(row.id);
    if (change === undefined) return [row];
    if (change.amount === null) return [];
    return [{ ...row, amount: change.amount, interest: change.interest }];
  });
};

export const loanParts = (rows: readonly WaitingInstallment[]) =>
  rows.reduce((total, row) => total + loanPartOf(moneyOf(row)), 0);

export const shown = (row: WaitingInstallment | undefined) =>
  row === undefined ? null : [row.amount, row.interest, loanPartOf(moneyOf(row))];

export interface Situation {
  readonly rows: WaitingInstallment[];
  readonly remaining: number;
}

/** Pays the soonest waiting Installment: what waits and what is left after. */
export function pay(
  of: ReturnType<typeof lent>,
  { rows, remaining }: Situation,
  amount: number,
  interest: number,
) {
  const paying = installmentPaid(rows);
  const paid = rows.find((row) => row.id === paying);
  const plan = planPayment({
    loan: of,
    remaining,
    amount,
    interest,
    date: day('2026-02-01'),
    today: day('2026-02-01'),
    accountId: null,
    waiting: rows,
    paying,
  });
  if (!plan.ok) throw new Error(plan.error);
  const planned = paid === undefined ? null : moneyOf(paid);
  return {
    rows: apply(
      rows.filter((row) => row !== paid),
      plan.value.changes,
    ),
    remaining: plan.value.remainingAfter,
    settles: plan.value.settles,
    delta:
      (planned === null ? 0 : loanPartOf(planned)) -
      loanPartOf({ amount: m(amount), loanInterestAmount: m(interest) }),
    extra: extraPaid({ amount: m(amount), loanInterestAmount: m(interest) }, planned),
  };
}

/** $10,000.00 over 12 at $880.00. */
export const DOLLARS = lent(1000000, 88000);
export const start = (): Situation => ({
  rows: newPlan(1000000, 12, 88000) ?? [],
  remaining: 1000000,
});
