import type { TotalsGroup } from '@/domain';

import { postedRangeRead } from './entry-filter-sql';
import { filteredTotalGroups } from './filtered-totals';

/** Posted sums per currency over a date range, both ends included, in the Book scope. */
export const monthTotalGroups = postedRangeRead<TotalsGroup>(filteredTotalGroups);
