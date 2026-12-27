import { CustomReport } from '@/features/reports';

import { followingBookScope } from './following-book-scope';

/** The Custom Report, with the Book scope as a new report's start. Behind an editor dialog it gets that page's `address`. */
export const CustomReportPage = followingBookScope(CustomReport);
