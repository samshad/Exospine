import type { LoanHeroShows } from '@/domain';

import { useDevicePreferenceChoice } from './use-device-preference';

/** The per-device "left or total" choice for the Loan page headline; `left` until set. The setter resolves once the write is saved. */
export function useLoanHeroShows(): readonly [
  LoanHeroShows,
  (shows: LoanHeroShows) => Promise<void>,
] {
  return useDevicePreferenceChoice<LoanHeroShows>('loanHeroShows', ['left', 'total']);
}
