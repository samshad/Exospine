import { describe, expect, it } from 'vitest';
import { planContribution, SERIES_PERIOD_CAP } from '../..';
import { day, m } from './goal-fixtures';

const base = { every: 1, unit: 'monthly', firstOn: day('2026-01-31') } as const;

describe('planContribution (stories 39, 41)', () => {
  it('keeps the amount and no end date in amount mode', () => {
    const plan = planContribution({
      ...base,
      mode: 'amount',
      remaining: m(10000),
      amount: m(2500),
    });
    expect(plan).toEqual({ ok: true, value: { amount: 2500, endOn: null } });
  });

  it('splits what is left by the count, rounding up, and ends on the last contribution', () => {
    const plan = planContribution({ ...base, mode: 'split', remaining: m(10000), count: 3 });
    expect(plan).toEqual({ ok: true, value: { amount: 3334, endOn: day('2026-03-31') } });
  });

  it('keeps an exact split exact', () => {
    const plan = planContribution({ ...base, mode: 'split', remaining: m(9000), count: 3 });
    expect(plan.ok && plan.value.amount).toBe(3000);
  });

  it('ends on the first date for one contribution, and steps by the repeat', () => {
    const one = planContribution({ ...base, mode: 'split', remaining: m(900), count: 1 });
    expect(one.ok && one.value.endOn).toBe(day('2026-01-31'));
    const weekly = planContribution({
      mode: 'split',
      remaining: m(900),
      count: 3,
      every: 2,
      unit: 'weekly',
      firstOn: day('2026-01-01'),
    });
    expect(weekly.ok && weekly.value.endOn).toBe(day('2026-01-29'));
  });

  it('reports reached when nothing is left, in either mode', () => {
    expect(planContribution({ ...base, mode: 'amount', remaining: m(0), amount: m(1) })).toEqual({
      ok: false,
      error: 'reached',
    });
    expect(planContribution({ ...base, mode: 'split', remaining: m(0), count: 3 })).toEqual({
      ok: false,
      error: 'reached',
    });
  });

  it('refuses a count below 1, above the cap, or not whole', () => {
    for (const count of [0, -1, 1.5, SERIES_PERIOD_CAP + 1]) {
      const plan = planContribution({ ...base, mode: 'split', remaining: m(100000), count });
      expect(plan).toEqual({ ok: false, error: 'count' });
    }
    const atCap = planContribution({
      ...base,
      unit: 'daily',
      mode: 'split',
      remaining: m(100000),
      count: SERIES_PERIOD_CAP,
    });
    expect(atCap.ok).toBe(true);
  });

  it('never plans a share of zero: a tiny Remaining still reaches the target', () => {
    const plan = planContribution({ ...base, mode: 'split', remaining: m(1), count: 3 });
    expect(plan.ok && plan.value.amount).toBe(1);
  });

  it('refuses an amount of zero in amount mode', () => {
    expect(planContribution({ ...base, mode: 'amount', remaining: m(100), amount: m(0) })).toEqual({
      ok: false,
      error: 'amount',
    });
  });
});
