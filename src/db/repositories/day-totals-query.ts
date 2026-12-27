import type { DayTotalsGroup } from '@/domain';

import { postedRangeRead } from './entry-filter-sql';
import { filteredDayTotalGroups } from './filtered-totals';

/** Posted sums per day and currency over a date range, both ends included, in the Book scope. */
export const dayTotalGroups = postedRangeRead<DayTotalsGroup>(filteredDayTotalGroups);
