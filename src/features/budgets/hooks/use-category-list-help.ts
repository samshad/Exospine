import { useCategoryHelp } from '@/db';
import { useBudgetCategoryTotals } from '@/db/budgets';
import {
  type Budget,
  type CategoryHelp,
  type CategoryId,
  type CivilDate,
  currentPeriodIndex,
  periodAt,
} from '@/domain';
import { useMemo, useState } from 'react';

/**
 * What a Budget's list of Categories needs to know: the person's use, and the Subcategories with
 * spending in the current period. A failed read shows no error and leaves `spent` empty.
 */
export function useCategoryListHelp(
  budget: Budget | null,
  today: CivilDate,
  enabled: boolean,
): {
  readonly ready: boolean;
  readonly help: CategoryHelp;
  readonly spent: ReadonlySet<CategoryId>;
} {
  const { ready: helpReady, help } = useCategoryHelp(today, enabled);
  const asked = enabled ? budget : null;
  const period = asked === null ? null : periodAt(asked, currentPeriodIndex(asked, today));
  const totals = useBudgetCategoryTotals(asked, period);
  // An off read stays pending for ever, so it is not waited for.
  const answered = period === null || totals.isSuccess || totals.isError;

  // Latched: a new day's period is read anew, and the list must not close meanwhile.
  const [latched, setLatched] = useState(false);
  const ready = enabled && (latched || (helpReady && answered));
  if (ready !== latched) setLatched(ready);

  const spent = useMemo(
    () =>
      new Set(
        (totals.data ?? []).flatMap(({ entries, subcategoryId }) =>
          entries > 0 && subcategoryId !== null ? [subcategoryId] : [],
        ),
      ),
    [totals.data],
  );
  return { ready, help, spent };
}
