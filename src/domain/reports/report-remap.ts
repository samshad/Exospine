import type { AccountId } from '../accounts/account';
import { type IdRemap, remapAccountIds } from '../accounts/id-remap';
import type { CategoryId } from '../categories/category';
import type { CategoryIdRewrite } from '../categories/category-id-rewrite';
import type { PairRewrite } from '../categories/level-move';
import type { ReportFilter } from './report-filter';
import type { CustomReportState } from './report-state';

/** What a merge or a Level move changes in the ids a Saved Report holds (Books never merge). */
export interface ReportRemap {
  readonly accounts?: readonly IdRemap<AccountId>[];
  readonly categories?: CategoryIdRewrite;
}

type CategoryPicks = Pick<
  ReportFilter,
  'categoryIds' | 'subcategoryIds' | 'noSubcategory' | 'notTheseCategories'
>;
type Picks = Pick<ReportFilter, 'categoryIds' | 'subcategoryIds' | 'noSubcategory'>;

const swap = (ids: readonly CategoryId[], from: CategoryId, to: CategoryId): CategoryId[] =>
  remapAccountIds(ids, [{ from, to }]);
const without = (ids: readonly CategoryId[], id: CategoryId): CategoryId[] =>
  ids.filter((x) => x !== id);
const sameList = <T>(a: readonly T[], b: readonly T[]): boolean =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/** Subcategories narrow only with exactly one main Category (`matchesCategory`). */
const narrows = (f: Picks): boolean =>
  f.categoryIds.length === 1 && (f.subcategoryIds.length > 0 || f.noSubcategory);

/** A Subcategory merge, or a Subcategory moved under another main (rule 5 a; B3, D35). */
function subcategoryMoved(f: CategoryPicks, { match, to }: PairRewrite): Picks {
  const target = to.subcategoryId;
  if (target === null || !f.subcategoryIds.includes(match.id)) return f;
  const subcategoryIds = swap(f.subcategoryIds, match.id, target);
  if (f.notTheseCategories) return { ...f, subcategoryIds };
  if (f.categoryIds.length === 1 && f.subcategoryIds.length === 1 && !f.noSubcategory) {
    return { ...f, categoryIds: [to.categoryId], subcategoryIds };
  }
  const widened =
    f.categoryIds.length > 0 && !f.categoryIds.includes(to.categoryId)
      ? [...f.categoryIds, to.categoryId]
      : f.categoryIds;
  return { ...f, categoryIds: widened, subcategoryIds };
}

/** A Subcategory made a main Category (D26, B5): the old main is `fromCategoryId`. */
function subcategoryToMain(f: CategoryPicks, { match, fromCategoryId }: PairRewrite): Picks {
  const id = match.id;
  const subcategoryIds = without(f.subcategoryIds, id);
  const mainListed = fromCategoryId != null && f.categoryIds.includes(fromCategoryId);
  if (f.notTheseCategories) {
    return {
      ...f,
      categoryIds: mainListed ? [...f.categoryIds, id] : f.categoryIds,
      subcategoryIds,
    };
  }
  if (
    f.categoryIds.length === 1 &&
    f.subcategoryIds.length === 1 &&
    f.subcategoryIds[0] === id &&
    !f.noSubcategory
  ) {
    return { ...f, categoryIds: [id], subcategoryIds };
  }
  const included = mainListed && (!narrows(f) || f.subcategoryIds.includes(id));
  return { ...f, categoryIds: included ? [...f.categoryIds, id] : f.categoryIds, subcategoryIds };
}

/** A main Category made a Subcategory (D26, B5): `to.categoryId` is the new main. */
function mainToSubcategory(f: CategoryPicks, { match, to }: PairRewrite): Picks {
  if (!f.categoryIds.includes(match.id)) return f;
  if (f.notTheseCategories) return { ...f, categoryIds: without(f.categoryIds, match.id) };
  if (f.categoryIds.length === 1) {
    return { categoryIds: [to.categoryId], subcategoryIds: [match.id], noSubcategory: false };
  }
  return { ...f, categoryIds: swap(f.categoryIds, match.id, to.categoryId) };
}

function categoryPicks(f: CategoryPicks, plan: CategoryIdRewrite): Picks {
  const { pairRewrite } = plan;
  if (pairRewrite === null) {
    const ids = (column: 'category' | 'subcategory', list: readonly CategoryId[]) =>
      remapAccountIds(
        list,
        plan.remaps.filter((r) => r.column === column),
      );
    return {
      ...f,
      categoryIds: ids('category', f.categoryIds),
      subcategoryIds: ids('subcategory', f.subcategoryIds),
    };
  }
  if (pairRewrite.match.column === 'category') return mainToSubcategory(f, pairRewrite);
  return pairRewrite.to.subcategoryId === null
    ? subcategoryToMain(f, pairRewrite)
    : subcategoryMoved(f, pairRewrite);
}

/**
 * The report after a merge or Level move, so a Saved Report follows its records (stories 119,
 * 120). Duplicates go; where a filter cannot say the same rows it becomes wider, never narrower
 * (D26, D35, B5). The same object comes back when nothing changes; Books and view settings never
 * change.
 */
export function remapReportState(state: CustomReportState, remap: ReportRemap): CustomReportState {
  const { filter } = state;
  const accountIds = remap.accounts
    ? remapAccountIds(filter.accountIds, remap.accounts)
    : filter.accountIds;
  const picks = remap.categories ? categoryPicks(filter, remap.categories) : filter;
  const unchanged =
    sameList(accountIds, filter.accountIds) &&
    sameList(picks.categoryIds, filter.categoryIds) &&
    sameList(picks.subcategoryIds, filter.subcategoryIds) &&
    picks.noSubcategory === filter.noSubcategory;
  if (unchanged) return state;
  return {
    ...state,
    filter: {
      ...filter,
      accountIds,
      categoryIds: picks.categoryIds,
      subcategoryIds: picks.subcategoryIds,
      noSubcategory: picks.noSubcategory,
    },
  };
}
