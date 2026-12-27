import type { CurrencyCode, GoalId } from '@/domain';

/** The Saved and last-Contribution reads sit under `['entries', …]`, so every Entry write refreshes them. */
export const goalKeys = {
  goals: ['goals'] as const,
  goal: (id: GoalId) => ['goals', id] as const,
  goalSaved: ['entries', 'goal-saved'] as const,
  goalSavedOf: (id: GoalId, currency: CurrencyCode) =>
    ['entries', 'goal-saved', id, currency] as const,
  goalEntries: (id: GoalId) => ['entries', 'goal-entries', id] as const,
  lastContribution: (id: GoalId) => ['entries', 'goal-last', id] as const,
};
