import type { BookScope, DateRange } from '@/domain';

import type { WaitingQuery } from '../../repositories/schedule-queries';

/** Under `['entries', …]`, so every Entry write refreshes the waiting and month reads. */
export const scheduleKeys = {
  scheduleWaiting: (query: WaitingQuery) => ['entries', 'schedule', 'waiting', query] as const,
  scheduleMonth: (range: DateRange, scope: BookScope) =>
    ['entries', 'schedule', 'month', range, scope] as const,
  autoPaySettings: ['auto-pay-settings'] as const,
};
