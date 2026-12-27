import { CalendarPage, ScheduledPage, SubscriptionsPage } from '@/features/scheduled';

import { followingBookScope } from './following-book-scope';

/** The Calendar page, following the Book scope. */
export const CalendarListPage = followingBookScope(CalendarPage);

/** The Scheduled page, following the Book scope. */
export const ScheduledListPage = followingBookScope(ScheduledPage);

/** The Subscriptions page, following the Book scope. */
export const SubscriptionsListPage = followingBookScope(SubscriptionsPage);
