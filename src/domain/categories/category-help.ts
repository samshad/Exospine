import { addMonths } from '../dates/add-months';
import { addDays, type CivilDate } from '../dates/civil-date';
import type { CategoryId } from './category';

/** What the Category choice knows about this person's own use. */
export interface CategoryHelp {
  /** How many recorded Entries name the main Category in the last 12 months. */
  readonly recent: ReadonlyMap<CategoryId, number>;
  /** Every main Category that any Entry names, Scheduled and skipped ones too. */
  readonly everUsed: ReadonlySet<CategoryId>;
  readonly hasBusinessBook: boolean;
}

/** Nothing known yet: a business Book counts as there, so that nothing is hidden. */
export const NO_CATEGORY_HELP: CategoryHelp = {
  recent: new Map(),
  everUsed: new Set(),
  hasBusinessBook: true,
};

/** The 12 months that end today, both ends included. */
export function recentUseRange(today: CivilDate): {
  readonly from: CivilDate;
  readonly to: CivilDate;
} {
  return { from: addDays(addMonths(today, -12), 1), to: today };
}
