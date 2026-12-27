import { describe, expect, it } from 'vitest';
import { validateGoal, type GoalContext } from '../..';
import { EUR } from '../../__tests__/standard-entry-fixtures';
import { day, goal, m } from './goal-fixtures';

const fresh: GoalContext = { today: day('2026-12-10'), stored: null, contributions: 0 };

describe('validateGoal (stories 17 to 19)', () => {
  it('accepts a named Goal with a Target above zero', () => {
    expect(validateGoal(goal(), fresh)).toEqual([]);
  });

  it('blocks a blank name and a zero Target, in that order', () => {
    const problems = validateGoal(goal({ name: '   ', targetAmount: m(0) }), fresh);
    expect(problems).toEqual(['name-required', 'amount-not-positive']);
  });

  it('locks the Currency once the stored Goal has Contributions', () => {
    const stored = { currency: goal().currency, targetDate: null };
    const ctx = { ...fresh, stored, contributions: 1 };
    const eur = goal({ currency: EUR });
    expect(validateGoal(eur, ctx)).toEqual(['currency-locked']);
    expect(validateGoal(eur, { ...ctx, contributions: 0 })).toEqual([]);
    expect(validateGoal(goal(), ctx)).toEqual([]);
  });

  it('refuses a past date only when it differs from the stored one', () => {
    const past = day('2026-11-01');
    expect(validateGoal(goal({ targetDate: past }), fresh)).toEqual(['date-in-past']);
    const stored = { currency: goal().currency, targetDate: past };
    expect(validateGoal(goal({ targetDate: past }), { ...fresh, stored })).toEqual([]);
    expect(validateGoal(goal({ targetDate: day('2026-10-01') }), { ...fresh, stored })).toEqual([
      'date-in-past',
    ]);
  });

  it('allows today and a future date', () => {
    expect(validateGoal(goal({ targetDate: day('2026-12-10') }), fresh)).toEqual([]);
    expect(validateGoal(goal({ targetDate: day('2027-01-01') }), fresh)).toEqual([]);
  });
});
