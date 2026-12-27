import { type CurrencyCode, isCountedCost } from '@/domain';
import type { LoadState } from '@/shared/lib/load-status';

import type { CurrencyGroup } from './subscriptions-page';

/** One currency line of the Repeating costs card: "$412.00 CAD a month · $4,944.00 CAD in the next 12 months". */
export interface BurnLine {
  readonly currency: CurrencyCode;
  readonly monthly: string;
  readonly next12: string;
  /** Both figures as one line, the accessible and plain-text form. */
  readonly text: string;
}

/** The title of the Repeating costs card and its region name. */
export const RECURRING_BURN_TEXT = 'Repeating costs';

/**
 * One line per currency (Main Currency first, as the groups come) that holds a cost: an outflow
 * that is not a Transfer or a waiting Balance Correction, the rows `seriesTotals` counts, so the
 * card and the Subscriptions page never disagree. A currency with only income, Transfers or
 * waiting Balance Corrections has no line.
 */
export function recurringBurn(groups: readonly CurrencyGroup[]): BurnLine[] {
  return groups
    .filter((group) => group.costs.some((one) => isCountedCost(one.item.entry)))
    .map((group) => ({
      currency: group.currency,
      monthly: group.monthlyText,
      next12: group.next12Text,
      text: `${group.monthlyText} · ${group.next12Text}`,
    }));
}

/** What the Repeating costs view needs: load state and the lines (empty when there is no cost). */
export interface RecurringBurnState extends LoadState {
  readonly lines: readonly BurnLine[];
}
