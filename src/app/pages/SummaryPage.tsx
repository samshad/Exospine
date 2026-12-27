import { Summary } from '@/features/reports';

import { followingBookScope } from './following-book-scope';

/** Summary, following the Book scope. Behind an editor dialog it gets that page's `address`. */
export const SummaryPage = followingBookScope(Summary);
