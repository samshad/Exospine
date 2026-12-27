/**
 * Public API of the `scheduled` feature.
 *
 * This file is the only entry point other layers may import. Internals live in
 * `hooks/` (Container), `model/` (ViewModel) and `components/` (View); see
 * docs/ARCHITECTURE.md.
 */
import { lazyNamed } from '@/shared/lib/lazy-page';

export const CalendarPage = lazyNamed(() => import('./CalendarPage'), 'CalendarPage');
export const ScheduledPage = lazyNamed(() => import('./ScheduledPage'), 'ScheduledPage');
export const SubscriptionsPage = lazyNamed(
  () => import('./SubscriptionsPage'),
  'SubscriptionsPage',
);

/** Runs at app open, but loads in its own chunk so the planners stay out of the main one. */
export const AutoPayRunner = lazyNamed(() => import('./AutoPayRunner'), 'AutoPayRunner');

/** The Overview strip of overdue and due-today Scheduled entries; render it inside `Suspense`. */
export const DueStrip = lazyNamed(() => import('./DueStrip'), 'DueStrip');

/** The Overview Repeating costs card; render it inside `Suspense`. */
export const RecurringBurnCard = lazyNamed(
  () => import('./RecurringBurnCard'),
  'RecurringBurnCard',
);
