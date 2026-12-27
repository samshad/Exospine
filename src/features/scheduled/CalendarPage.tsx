import type { BookScope } from '@/domain';
import type { PageAddress } from '@/shared/lib/modal-route';

import { CalendarView } from './components/CalendarView';
import { useCalendarPage } from './hooks/use-calendar-page';

/** Route-level Calendar page: the Container's data goes to the View. The Book scope comes from the app. */
export function CalendarPage({ scope, address }: { scope: BookScope; address?: PageAddress }) {
  return <CalendarView page={useCalendarPage(scope, address)} />;
}
