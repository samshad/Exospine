import { describe, expect, it } from 'vitest';
import { goalReached, goalRemaining, goalSaved } from '../..';
import { EUR } from '../../__tests__/standard-entry-fixtures';
import { goal, m, standardEntry } from './goal-fixtures';

const linked = (over: Parameters<typeof standardEntry>[0]) =>
  standardEntry({ goalId: 'g1', status: 'posted', ...over });

describe('goalSaved (stories 32 to 35)', () => {
  it('adds a Posted inflow and subtracts a Posted outflow Withdrawal', () => {
    const rows = [
      linked({ direction: 'inflow', amount: m(5000) }),
      linked({ direction: 'inflow', amount: m(2000) }),
      linked({ direction: 'outflow', amount: m(1500) }),
    ];
    expect(goalSaved(goal(), rows)).toBe(5500);
  });

  it('counts a linked Transfer by its incoming half only', () => {
    const rows = [
      linked({ kind: 'transfer', direction: 'outflow', amount: m(20000) }),
      linked({ kind: 'transfer', direction: 'inflow', amount: m(20000) }),
    ];
    expect(goalSaved(goal(), rows)).toBe(20000);
  });

  it('ignores Scheduled, Skipped, other currency, other Goals and unlinked Entries', () => {
    const rows = [
      linked({ direction: 'inflow', status: 'scheduled', amount: m(100) }),
      linked({ direction: 'inflow', status: 'skipped', amount: m(200) }),
      linked({ direction: 'inflow', currency: EUR, amount: m(400) }),
      linked({ direction: 'inflow', goalId: 'other', amount: m(800) }),
      linked({ direction: 'inflow', goalId: null, amount: m(1600) }),
      linked({ direction: 'inflow', amount: m(3200) }),
    ];
    expect(goalSaved(goal(), rows)).toBe(3200);
  });

  it('is below zero when Withdrawals outweigh Contributions', () => {
    expect(goalSaved(goal(), [linked({ direction: 'outflow', amount: m(300) })])).toBe(-300);
  });

  it('is too large when the sum leaves the safe range', () => {
    const big = linked({ direction: 'inflow', amount: m(Number.MAX_SAFE_INTEGER) });
    expect(goalSaved(goal(), [big, big])).toBe('too-large');
  });
});

describe('goalRemaining and goalReached (story 34)', () => {
  const g = goal({ targetAmount: m(1000) });
  it('is Target minus Saved and never below zero', () => {
    expect(goalRemaining(g, 400)).toBe(600);
    expect(goalRemaining(g, 1000)).toBe(0);
    expect(goalRemaining(g, 1500)).toBe(0);
    expect(goalRemaining(g, -200)).toBe(1200);
  });
  it('is Reached at exactly the Target and above, not below', () => {
    expect(goalReached(g, 999)).toBe(false);
    expect(goalReached(g, 1000)).toBe(true);
    expect(goalReached(g, 1001)).toBe(true);
  });
  it('keeps a too-large Saved too large and not Reached', () => {
    expect(goalRemaining(g, 'too-large')).toBe('too-large');
    expect(goalReached(g, 'too-large')).toBe(false);
  });
});
