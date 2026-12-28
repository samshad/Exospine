import { describe, expect, it } from 'vitest';

import { forAll, type Random } from '../../../test/property';
import { installmentShares, splitInstallments } from '../installment-split';
import { loanPartOf, moneyOf } from '../loan-part';
import { installmentPaid, planPayment } from '../pay-plan';
import type { WaitingInstallment } from '../installment-changes';
import { day, loan, m, waiting } from './loan-fixtures';

const principalOf = (r: Random) =>
  r.pick([r.int(1, 500), r.int(1, 100_000), r.int(1, 1_000_000_000)]);

// Mostly short plans: a long one is one date per Installment.
const countOf = (r: Random) => r.pick([r.int(1, 24), r.int(1, 24), r.int(1, 24), r.int(1, 360)]);

const split = (remaining: number, count: number, payEach: number | null = null) =>
  splitInstallments({
    remaining: m(remaining),
    count,
    every: 1,
    unit: 'monthly',
    firstOn: day('2026-01-31'),
    payEach: payEach === null ? null : m(payEach),
  });

/** The nearest whole share, half up, and what is left for the last one, counted apart. */
function expected(principal: number, count: number) {
  const share = Math.floor((2 * principal + count) / (2 * count));
  return { share, last: principal - share * (count - 1) };
}

const sum = (rows: readonly { readonly amount: number }[]) =>
  rows.reduce((total, row) => total + row.amount, 0);

describe('an installment split, over random amounts and counts', () => {
  it('adds up to the principal, or is refused only when a share would be under one', () => {
    let refused = 0;
    forAll(201, 500, (r) => {
      const principal = principalOf(r);
      const count = countOf(r);
      const where = `principal ${String(principal)}, count ${String(count)}`;
      const { share, last } = expected(principal, count);
      const result = split(principal, count);

      expect(result.ok, where).toBe(share >= 1 && last >= 1);
      if (!result.ok) {
        refused += 1;
        expect(result.error, where).toBe('count');
        expect(installmentShares(BigInt(principal), count), where).toBeNull();
        return;
      }
      const shares = result.value.map((row) => row.amount);
      expect(shares, where).toEqual([...Array<number>(count - 1).fill(share), last]);
      expect(
        shares.every((one) => Number.isInteger(one) && one >= 1),
        where,
      ).toBe(true);
      expect(sum(result.value), where).toBe(principal);
      expect(Math.abs(last - share), where).toBeLessThan(count);
    });
    expect(refused).toBeGreaterThan(0);
  });

  it('keeps the Loan parts equal to what was split, for any amount paid each time', () => {
    let withInterest = 0;
    forAll(203, 500, (r) => {
      const principal = principalOf(r);
      const count = countOf(r);
      const { share } = expected(principal, count);
      const payEach = Math.max(1, r.pick([r.int(1, 2 * share + 2), share, share + 1]));
      const result = split(principal, count, payEach);
      if (!result.ok) return;
      const where = [principal, count, payEach].join(' ');
      const rows = result.value;
      expect(
        rows.reduce((total, row) => total + loanPartOf(moneyOf(row)), 0),
        where,
      ).toBe(principal);
      for (const row of rows) {
        expect(row.interest === null || row.interest > 0, where).toBe(true);
        expect(row.amount, where).toBe(Math.max(payEach, loanPartOf(moneyOf(row))));
      }
      withInterest += rows.some((row) => row.interest !== null) ? 1 : 0;
    });
    expect(withInterest).toBeGreaterThan(0);
  });

  it('keeps the waiting ones equal to what is left, payment after payment', () => {
    forAll(202, 500, (r) => {
      const principal = r.pick([r.int(1, 500), r.int(1, 1_000_000_000)]);
      const planned = split(principal, r.int(1, 12));
      if (!planned.ok) return;
      let rows: WaitingInstallment[] = planned.value.map((one, i) =>
        waiting(`i${String(i)}`, one.dueOn, one.amount),
      );
      let remaining = principal;
      let paid = 0;
      for (let turn = 0; turn < 20 && remaining > 0; turn += 1) {
        const next = rows[0]?.amount ?? remaining;
        const amount = r.pick([
          Math.min(next, remaining),
          r.int(1, Math.min(next, remaining)),
          r.int(1, remaining),
          remaining,
        ]);
        const paying = r.bool() ? installmentPaid(rows) : null;
        const othersWait = rows.some((row) => row.id !== paying);
        const where = `principal ${String(principal)}, turn ${String(turn)}, pays ${String(amount)}`;
        const plan = planPayment({
          loan: loan({ principal: m(principal), planKind: 'installments', startMode: 'account' }),
          remaining,
          amount,
          date: day('2026-02-01'),
          today: day('2026-02-01'),
          accountId: null,
          waiting: rows,
          paying,
        });
        if (!plan.ok) throw new Error(`${where}: refused, ${plan.error}`);

        paid += amount;
        remaining = plan.value.remainingAfter;
        expect(remaining + paid, where).toBe(principal);
        const changes = new Map(plan.value.changes.map((one) => [one.id, one.amount]));
        rows = rows.flatMap((row) => {
          const changed = changes.has(row.id) ? changes.get(row.id) : row.amount;
          return row.id === paying || changed === null || changed === undefined
            ? []
            : [{ ...row, amount: changed }];
        });
        expect(plan.value.settles, where).toBe(remaining === 0);
        // With no other one waiting, what is left stays owed outside the plan.
        if (plan.value.settles) expect(rows, where).toEqual([]);
        else if (othersWait) expect(sum(rows), where).toBe(remaining);
      }
    });
  });
});
