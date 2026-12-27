/** The address of the Tax Report on a Tax Period and a Book. */
import type { CivilDate, Period } from '@/domain';

import { periodParam } from '../period/period-param';

/** The query part, from its `?` on; null names no Book. */
export function taxReportSearch(period: Period, book: string | null, today: CivilDate): string {
  const query = new URLSearchParams({ period: periodParam(period, today) });
  if (book !== null) query.set('book', book);
  return `?${query.toString()}`;
}

export const taxReportPath = (period: Period, book: string | null, today: CivilDate): string =>
  `/reports/tax${taxReportSearch(period, book, today)}`;
