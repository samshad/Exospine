import { describe, expect, it } from 'vitest';
import { goalDeadline } from '../..';
import { day, goal, m } from './goal-fixtures';

const g = (target: string | null) =>
  goal({ targetAmount: m(1000), targetDate: target === null ? null : day(target) });
const today = day('2026-12-10');

describe('goalDeadline (story 25)', () => {
  it('counts the days left', () => {
    expect(goalDeadline(g('2026-12-25'), 0, today)).toEqual({ kind: 'left', days: 15 });
    expect(goalDeadline(g('2026-12-11'), 0, today)).toEqual({ kind: 'left', days: 1 });
  });
  it('is today on the target day', () => {
    expect(goalDeadline(g('2026-12-10'), 0, today)).toEqual({ kind: 'today', days: 0 });
  });
  it('counts the days overdue', () => {
    expect(goalDeadline(g('2026-12-09'), 0, today)).toEqual({ kind: 'overdue', days: 1 });
    expect(goalDeadline(g('2026-12-01'), 0, today)).toEqual({ kind: 'overdue', days: 9 });
  });
  it('is none when reached, even when overdue', () => {
    expect(goalDeadline(g('2026-12-01'), 1000, today)).toEqual({ kind: 'none' });
    expect(goalDeadline(g('2026-12-25'), 5000, today)).toEqual({ kind: 'none' });
  });
  it('is none without a target date', () => {
    expect(goalDeadline(g(null), 0, today)).toEqual({ kind: 'none' });
  });
});
