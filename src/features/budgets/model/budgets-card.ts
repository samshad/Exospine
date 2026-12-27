import { type Book, type Budget, budgetEnded, type CivilDate } from '@/domain';
import type { LoadState } from '@/shared/lib/load-status';
import { capRows } from '@/shared/lib/cap-rows';
import { pinnedEmptyText } from '@/shared/lib/overview-card-texts';

import { ENDED_BUDGETS_CARD_TEXT, NO_BUDGETS_CARD_TEXT } from './budget-text';
import { type BudgetGroup, groupsOf, type RowInput, unarchived } from './plan-budgets';

/** Rows the Overview Budgets card shows before "+N more in Plan". */
export const BUDGETS_CARD_ROWS = 5;

/** What the card's container hands its view: the load state, the groups and the overflow. */
export interface BudgetsCardPage extends LoadState {
  readonly groups: readonly BudgetGroup[];
  readonly more: number;
  readonly empty: string | null;
}

/** Which Budgets the card shows, before any totals are read. */
export interface BudgetsCardPick {
  /** The Budgets shown: pinned, not ended, in the Book switcher's order then Sort order, capped. */
  readonly shown: readonly Budget[];
  readonly more: number;
  /** The empty text, decided from all non-archived Budgets in scope; null when rows show. */
  readonly empty: string | null;
}

/** Pinned live Budgets, in Book order then Sort order (the input is already in Sort order). */
export function pickBudgets(
  inScope: readonly Budget[],
  books: readonly Book[],
  today: CivilDate,
): BudgetsCardPick {
  const active = unarchived(inScope);
  const live = active.filter((budget) => budget.isPinned && !budgetEnded(budget, today));
  if (live.length === 0) {
    const empty = pinnedEmptyText({
      total: active.length,
      anyPinned: active.some((budget) => budget.isPinned),
      none: NO_BUDGETS_CARD_TEXT,
      pinnedButHidden: ENDED_BUDGETS_CARD_TEXT,
    });
    return { shown: [], more: 0, empty };
  }
  const rank = (budget: Budget): number => {
    const at = books.findIndex((book) => book.id === budget.bookId);
    return at === -1 ? books.length : at;
  };
  const ordered = [...live].sort((a, b) => rank(a) - rank(b));
  return { ...capRows(ordered, BUDGETS_CARD_ROWS), empty: null };
}

/** The shown rows grouped by Book; headings only when more than one Book is left among them (D7). */
export function cardGroups(
  shown: readonly Budget[],
  books: readonly Book[],
  input: RowInput,
): BudgetGroup[] {
  return groupsOf(shown, books, input, (groups) => groups > 1);
}
