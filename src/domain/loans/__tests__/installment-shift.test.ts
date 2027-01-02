import { describe, expect, it } from 'vitest';

import { forAll, type Random } from '../../../test/property';
import type { WaitingInstallment } from '../installment-changes';
import { extraPaid, loanPartOf, moneyOf } from '../loan-part';
import { installmentPaid, planPayment } from '../pay-plan';
import {
  apply,
  DOLLARS,
  lent,
  loanParts,
  newPlan,
  pay,
  shown,
  type Situation,
  start,
} from './installment-shift-fixtures';
import { day, m } from './loan-fixtures';

describe('the plan after a payment (plan 3.3)', () => {
  it('starts with $880.00 rows, $833.33 of Loan part each but the last', () => {
    const { rows } = start();
    expect(shown(rows[0])).toEqual([88000, 4667, 83333]);
    expect(shown(rows.at(-1))).toEqual([88000, 4663, 83337]);
  });

  it.each([
    ['exact', 88000, 4667, 0, 0, [88000, 4663, 83337], 916667],
    ['more interest', 88000, 8800, 4133, 0, [88000, 530, 87470], 920800],
    ['less interest', 88000, 0, -4667, 0, [88000, 9330, 78670], 912000],
    ['less money', 80000, 4667, 8000, 0, [91337, null, 91337], 924667],
    ['more money', 150000, 4667, -62000, 62000, [26000, 4663, 21337], 854667],
    ['a late fee in the payment', 92000, 8667, 0, 0, [88000, 4663, 83337], 916667],
    ['more money, all interest', 100000, 16667, 0, 0, [88000, 4663, 83337], 916667],
    ['more money, part interest', 100000, 10000, -6667, 6667, [81333, 4663, 76670], 910000],
    ['more money, no interest', 100000, 0, -16667, 12000, [76000, 9330, 66670], 900000],
    ['interest only', 88000, 88000, 83333, 0, [166670, null, 166670], 1000000],
  ] as const)('%s', (_, amount, interest, delta, extra, last, left) => {
    const after = pay(DOLLARS, start(), amount, interest);
    expect([after.delta, after.extra]).toEqual([delta, extra]);
    expect(after.rows).toHaveLength(11);
    expect(shown(after.rows.at(-1))).toEqual(last);
    // The other ten stay as they were.
    expect(after.rows.slice(0, -1)).toEqual(start().rows.slice(1, -1));
    expect(after.remaining).toBe(left);
    expect(loanParts(after.rows)).toBe(left);
  });

  it('settles early: every waiting row is removed', () => {
    const after = pay(DOLLARS, start(), 1004667, 4667);
    expect(after).toMatchObject({ rows: [], remaining: 0, settles: true });
  });

  it('takes more money than the last row holds from the row before it', () => {
    const after = pay(DOLLARS, start(), 188000, 4667);
    expect(after.delta).toBe(-100000);
    expect(after.rows).toHaveLength(10);
    expect(shown(after.rows.at(-1))).toEqual([71337, 4667, 66670]);
    expect(after.remaining).toBe(816667);
    expect(loanParts(after.rows)).toBe(816667);
  });

  it('keeps the amount before a last row that takes all the extra money (#966, gap 2)', () => {
    const { rows, remaining } = start();
    // Installment 12 is in Recently Deleted while the first one is paid with 1,500.00.
    const first = pay(DOLLARS, { rows: rows.slice(0, -1), remaining }, 150000, 4667);
    expect(shown(first.rows.at(-1))).toEqual([26000, 4667, 21333]);
    // It is back. Its Loan part, 833.37, is above the 800.00 extra and below the 846.67 to take.
    const back = { rows: [...first.rows, ...rows.slice(-1)], remaining: first.remaining };
    expect(loanParts(back.rows)).toBe(back.remaining);
    const after = pay(DOLLARS, back, 168000, 0);
    expect([after.delta, after.extra]).toEqual([-84667, 80000]);
    // Installments 3 to 10 stay as they were; 12 is gone, so 11 is the last.
    expect(after.rows.slice(0, -1)).toEqual(rows.slice(2, -2));
    expect(after.rows.at(-1)?.id).toBe('i11');
    expect(shown(after.rows.at(-1))).toEqual([26000, 5997, 20003]);
    expect(after.remaining).toBe(686667);
    expect(loanParts(after.rows)).toBe(686667);
  });

  it('gives a row that grew its interest again when a later payment leaves room', () => {
    const after = pay(DOLLARS, pay(DOLLARS, start(), 80000, 4667), 88000, 0);
    expect(shown(after.rows.at(-1))).toEqual([88000, 1330, 86670]);
    expect(after.remaining).toBe(836667);
    expect(loanParts(after.rows)).toBe(836667);
  });

  it('settles with the last Installment paid as planned', () => {
    const rows = start().rows.slice(-1);
    const after = pay(DOLLARS, { rows, remaining: 83337 }, 88000, 4663);
    expect(after).toMatchObject({ rows: [], remaining: 0, settles: true });
  });

  it.each([
    ['more interest', 8800, 880, [8800, 50, 8750], 92080],
    ['more money', 15000, 467, [2600, 463, 2137], 85467],
  ] as const)('works in yen, with no decimals: %s', (_, amount, interest, last, left) => {
    const rows = newPlan(100000, 12, 8800) ?? [];
    const after = pay(lent(100000, 8800), { rows, remaining: 100000 }, amount, interest);
    expect(shown(after.rows.at(-1))).toEqual(last);
    expect(after.remaining).toBe(left);
    expect(loanParts(after.rows)).toBe(left);
  });
});

const principalOf = (r: Random) =>
  r.pick([r.int(1, 500), r.int(1, 100_000), r.int(1, 1_000_000_000)]);

const interestOfPlan = (rows: readonly WaitingInstallment[]) =>
  rows.reduce((total, row) => total + (row.interest ?? 0), 0);

describe('the plan after payments, over random amounts, counts and amounts paid each time', () => {
  it('keeps the five statements of plan 3.3', () => {
    let trimmedWithExtra = 0;
    let removed = 0;
    let withInterest = 0;
    forAll(331, 1000, (r) => {
      const principal = principalOf(r);
      const count = r.int(1, 24);
      const share = Math.max(1, Math.round(principal / count));
      const payEach = r.pick([null, share, share + 1, r.int(1, 2 * share + 2), share * 3]);
      const planned = newPlan(principal, count, payEach);
      if (planned === null) return;
      const of = lent(principal, payEach);
      let now: Situation = { rows: planned, remaining: principal };
      for (let turn = 0; turn < 30 && now.remaining > 0; turn += 1) {
        const paying = r.bool() ? installmentPaid(now.rows) : null;
        const paid = now.rows.find((row) => row.id === paying);
        const next = paid ?? now.rows[0];
        const amount = r.pick([
          next?.amount ?? now.remaining,
          r.int(1, next?.amount ?? now.remaining),
          r.int(1, 2 * (next?.amount ?? now.remaining)),
          r.int(1, now.remaining),
        ]);
        // Never more Loan part than is left.
        const least = Math.max(0, amount - now.remaining);
        const interest = Math.max(
          least,
          r.pick([0, next?.interest ?? 0, r.int(0, amount), amount]),
        );
        const fit = Math.min(interest, amount);
        const where = [principal, count, payEach, turn, amount, fit, paying].join(' ');
        const plan = planPayment({
          loan: of,
          remaining: now.remaining,
          amount,
          interest: fit,
          date: day('2026-02-01'),
          today: day('2026-02-01'),
          accountId: null,
          waiting: now.rows,
          paying,
        });
        if (!plan.ok) throw new Error(`${where}: refused, ${plan.error}`);
        const money = { amount: m(amount), loanInterestAmount: fit === 0 ? null : m(fit) };
        const plannedMoney = paid === undefined ? null : moneyOf(paid);
        const delta = (plannedMoney === null ? 0 : loanPartOf(plannedMoney)) - loanPartOf(money);
        const extra = extraPaid(money, plannedMoney);
        const others = now.rows.filter((row) => row !== paid);
        const rows = apply(others, plan.value.changes);
        const remaining = plan.value.remainingAfter;

        expect(remaining, where).toBe(now.remaining - loanPartOf(money));
        if (rows.length > 0) expect(loanParts(rows), where).toBe(remaining);
        for (const row of rows) {
          expect(row.interest === null || row.interest > 0, where).toBe(true);
          expect(row.amount, where).toBeGreaterThanOrEqual(loanPartOf(moneyOf(row)));
        }
        expect(extra, where).toBeGreaterThanOrEqual(0);
        expect(extra, where).toBeLessThanOrEqual(Math.max(0, -delta));
        const leftOut = Math.max(0, (paid?.interest ?? 0) - fit);
        expect(interestOfPlan(rows) - interestOfPlan(others), where).toBeLessThanOrEqual(leftOut);

        trimmedWithExtra += extra > 0 && rows.length > 0 ? 1 : 0;
        removed += rows.length < others.length && rows.length > 0 ? 1 : 0;
        withInterest += rows.some((row) => row.interest !== null) ? 1 : 0;
        now = { rows, remaining };
      }
    });
    expect(trimmedWithExtra).toBeGreaterThan(0);
    expect(removed).toBeGreaterThan(0);
    expect(withInterest).toBeGreaterThan(0);
  });
});
