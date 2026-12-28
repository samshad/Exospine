import type { CategoryMergeContext } from '../budgets/limit-merge';
import type { Entry } from '../entries/entry';
import { entryCategoryIds } from '../recently-deleted/bundle-transfer';
import type { RecentlyDeletedItem } from '../recently-deleted/item';
import { remapReportState } from '../reports/report-remap';
import type { SavedTitle } from '../saved-titles/saved-title';
import type { CategoryId } from './category';
import { type CategoryPair, type PairRewrite, rewritePair } from './level-move';

/** Rows holding `from` in `column` hold `to` after the merge. */
export interface CategoryRemap {
  readonly column: 'category' | 'subcategory';
  readonly from: CategoryId;
  readonly to: CategoryId;
}

/**
 * What a write does to the Category ids held by Entries, Saved Titles and Recently Deleted
 * payloads: a merge plan, or a Level move (no remaps, one pair rewrite).
 */
export interface CategoryIdRewrite extends Partial<CategoryMergeContext> {
  readonly remaps: readonly CategoryRemap[];
  readonly pairRewrite: PairRewrite | null;
}

/**
 * The one place a merge or Level move rewrites a main/sub pair, for Entries and Saved Titles
 * alike. Generic, so a pair type keeps its own shape.
 */
export function rewrittenPair<P extends CategoryPair>(pair: P, plan: CategoryIdRewrite): P {
  if (plan.pairRewrite) return { ...pair, ...(rewritePair(pair, plan.pairRewrite) ?? pair) };
  return {
    ...pair,
    categoryId: remappedId(plan, 'category', pair.categoryId) ?? pair.categoryId,
    subcategoryId: remappedId(plan, 'subcategory', pair.subcategoryId) ?? pair.subcategoryId,
  };
}

/** A main Category a Loan names after the plan: its Entries' main Category moves the same way. */
const rewrittenMain = (id: CategoryId | null, plan: CategoryIdRewrite): CategoryId | null =>
  id === null ? null : rewrittenPair({ categoryId: id, subcategoryId: null }, plan).categoryId;

/** Where the plan sends `id` in a column, or `undefined` when it stays put. */
export function remappedId(
  plan: CategoryIdRewrite,
  column: CategoryRemap['column'],
  id: CategoryId | null,
): CategoryId | undefined {
  return plan.remaps.find((r) => r.column === column && r.from === id)?.to;
}

const samePair = (a: Entry | SavedTitle, b: Entry | SavedTitle): boolean =>
  a.categoryId === b.categoryId && a.subcategoryId === b.subcategoryId;

/**
 * A Recently Deleted item after a Category write that moves ids, so it
 * still restores to the right place; null when nothing in it changes. Entry and transfer items get
 * the rewritten pair (a Budget item is left alone: the merge adds its own case, see `rewriteBinItem`); a deleted Subcategory whose parent is remapped names the new parent and its
 * Saved Titles get the rewritten pair.
 */
export function rewriteBinItemExceptBudget(
  item: RecentlyDeletedItem,
  plan: CategoryIdRewrite,
): RecentlyDeletedItem | null {
  const { payload } = item;
  switch (payload.type) {
    case 'entry': {
      const entry = rewrittenPair(payload.entry, plan);
      if (samePair(entry, payload.entry)) return null;
      return {
        ...item,
        payload: { type: 'entry', entry },
        categoryIds: entryCategoryIds(entry),
      };
    }
    case 'transfer': {
      const { halves } = payload;
      const merged = halves.map((half) => rewrittenPair(half, plan));
      if (merged.every((half, i) => samePair(half, halves[i] ?? half))) return null;
      const [first, second] = merged;
      if (!first) return null;
      return {
        ...item,
        payload: { type: 'transfer', halves: second ? [first, second] : [first] },
      };
    }
    case 'category': {
      const parentId = remappedId(plan, 'category', payload.category.parentId);
      const savedTitles = payload.savedTitles.map((title) => rewrittenPair(title, plan));
      const titlesChanged = savedTitles.some((t, i) => !samePair(t, payload.savedTitles[i] ?? t));
      if (parentId === undefined && !titlesChanged) return null;
      const category =
        parentId === undefined ? payload.category : { ...payload.category, parentId };
      return { ...item, payload: { ...payload, category, savedTitles } };
    }
    case 'goal': {
      const entries = payload.entries.map((entry) => rewrittenPair(entry, plan));
      if (entries.every((entry, i) => samePair(entry, payload.entries[i] ?? entry))) return null;
      return {
        ...item,
        payload: { ...payload, entries },
        categoryIds: [...new Set(entries.flatMap(entryCategoryIds))],
      };
    }
    case 'loan': {
      const { loan } = payload;
      const entries = payload.entries.map((entry) => rewrittenPair(entry, plan));
      const countedId = rewrittenMain(loan.countedCategoryId, plan);
      const interestId = rewrittenMain(loan.interestCategoryId, plan);
      const entriesChanged = entries.some(
        (entry, i) => !samePair(entry, payload.entries[i] ?? entry),
      );
      const loanChanged =
        countedId !== loan.countedCategoryId || interestId !== loan.interestCategoryId;
      if (!loanChanged && !entriesChanged) return null;
      const next = { ...loan, countedCategoryId: countedId, interestCategoryId: interestId };
      return {
        ...item,
        payload: { ...payload, loan: next, entries },
        categoryIds: [
          ...new Set([
            ...[countedId, interestId].filter((id) => id !== null),
            ...entries.flatMap(entryCategoryIds),
          ]),
        ],
      };
    }
    case 'saved-report': {
      const state = remapReportState(payload.report.state, { categories: plan });
      if (state === payload.report.state) return null;
      return { ...item, payload: { ...payload, report: { ...payload.report, state } } };
    }
    case 'budget':
    case 'account':
    case 'book':
    case 'tax-rate':
    case 'tax-filing':
      return null;
  }
}
