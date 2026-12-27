import type { Book, ResolveAction } from '@/domain';
import { capRows } from '@/shared/lib/cap-rows';
import type { LoadState } from '@/shared/lib/load-status';
import { moreText } from '@/shared/lib/overview-card-texts';

import { canFallDue, hasDueRows, type ScheduledGroup, type WaitingItem } from './scheduled-page';

/** Rows the Overview strip shows before "+N more". */
export const DUE_STRIP_ROWS = 3;

/** What the Overview Due Strip shows: the first rows and the "+N more" text, if any are left. */
export interface DueStripData {
  readonly rows: readonly WaitingItem[];
  readonly more: string | null;
}

/**
 * The overdue rows (oldest first), then those due today, from the Scheduled groups; null when
 * nothing is due, so the strip is not there at all (ADR 0037). A Transfer is one row.
 */
export function dueStrip(groups: readonly ScheduledGroup[]): DueStripData | null {
  if (!hasDueRows(groups)) return null;
  const units = groups
    .filter((group) => group.window !== 'due-later')
    .flatMap((g) => g.items)
    .filter(canFallDue);
  const { shown, more } = capRows(units, DUE_STRIP_ROWS);
  return { rows: shown, more: more === 0 ? null : moreText(more) };
}

/** What the Due Strip view needs: load state, the strip (null when nothing is due) and actions. */
export interface DueStripState extends LoadState {
  /** Null when nothing is overdue or due today. */
  readonly strip: DueStripData | null;
  readonly books: readonly Book[];
  readonly onResolve: (item: WaitingItem, action: ResolveAction) => void;
}
