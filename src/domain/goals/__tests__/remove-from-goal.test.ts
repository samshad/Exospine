import { describe, expect, it } from 'vitest';
import { planRemoveFromGoal } from '../..';
import { standardEntry } from './goal-fixtures';

describe('planRemoveFromGoal (story 28, ADR 0019)', () => {
  it('clears the link on every Entry linked to this Goal', () => {
    const a = standardEntry({ goalId: 'g1' });
    const b = standardEntry({ goalId: 'g1', status: 'scheduled' });
    expect(planRemoveFromGoal([a, b], 'g1')).toEqual({ clearLink: [a, b], notLinked: 0 });
  });

  it('counts, and leaves alone, an Entry not linked to this Goal', () => {
    const mine = standardEntry({ goalId: 'g1' });
    const other = standardEntry({ goalId: 'g2' });
    const none = standardEntry({ goalId: null });
    expect(planRemoveFromGoal([mine, other, none], 'g1')).toEqual({
      clearLink: [mine],
      notLinked: 2,
    });
  });

  it('does nothing for an empty selection', () => {
    expect(planRemoveFromGoal([], 'g1')).toEqual({ clearLink: [], notLinked: 0 });
  });
});
