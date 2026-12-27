import { SavedReportsList } from '@/features/reports';

import { followingBookScope } from './following-book-scope';

/** `/reports/saved`: the Saved Custom Reports list, loaded lazily. It reads no Book, so it ignores the scope. */
export const SavedReportsPage = followingBookScope(SavedReportsList);
