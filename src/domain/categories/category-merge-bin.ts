import type { RecentlyDeletedItem } from '../recently-deleted/item';
import { rewriteBinItemExceptBudget } from './category-id-rewrite';
import type { LevelMovePlan } from './level-move';

/** A Recently Deleted item after a Level move: it restores onto the Category's new pair. */
export function levelMoveBinItem(
  item: RecentlyDeletedItem,
  plan: LevelMovePlan,
): RecentlyDeletedItem | null {
  return rewriteBinItemExceptBudget(item, { remaps: [], pairRewrite: plan.rewrite });
}
