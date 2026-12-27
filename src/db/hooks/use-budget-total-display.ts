import type { BudgetTotalDisplay } from '@/domain';

import { useDevicePreferenceChoice } from './use-device-preference';

/** The per-device "Remaining or Spent" choice for Budget totals; `remaining` until set. The setter resolves once the write is saved. */
export function useBudgetTotalDisplay(): readonly [
  BudgetTotalDisplay,
  (display: BudgetTotalDisplay) => Promise<void>,
] {
  return useDevicePreferenceChoice<BudgetTotalDisplay>('budgetTotalDisplay', [
    'remaining',
    'spent',
  ]);
}
