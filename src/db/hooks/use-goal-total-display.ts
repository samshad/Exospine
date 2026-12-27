import type { GoalTotalDisplay } from '@/domain';

import { useDevicePreferenceChoice } from './use-device-preference';

/** The per-device "Remaining or Saved" choice for Goal totals; `remaining` until set. The setter resolves once the write is saved. */
export function useGoalTotalDisplay(): readonly [
  GoalTotalDisplay,
  (display: GoalTotalDisplay) => Promise<void>,
] {
  return useDevicePreferenceChoice<GoalTotalDisplay>('goalTotalDisplay', ['remaining', 'saved']);
}
