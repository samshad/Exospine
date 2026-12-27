import type { CivilDate } from '../dates/civil-date';
import { periodOf, quarterOf, type Period } from '../dates/period';

/**
 * The month, quarter or year with exactly these dates, else a custom Period, so that
 * `formatPeriodLabel` names a filed Tax Period the way the person knows it.
 */
export function taxPeriodOf(from: CivilDate, to: CivilDate): Period {
  const named = [periodOf('month', from), quarterOf(from), periodOf('year', from)];
  return (
    named.find((period) => period.from === from && period.to === to) ?? { kind: 'custom', from, to }
  );
}
