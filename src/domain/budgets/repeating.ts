import type { Budget } from './budget';

/** A repeating Budget has a repeat unit; one-time and ongoing Budgets are `custom` (and have no History). */
export const isRepeatingBudget = (budget: Pick<Budget, 'periodUnit'>): boolean =>
  budget.periodUnit !== 'custom';
