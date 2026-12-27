import { err, ok, type Result } from '../result';
import { type Category, subcategoriesOf } from './category';

/** What can use a Category; later milestones widen this list. */
export type CategoryUsageCheck = 'entries' | 'budgets' | 'loans' | 'deletedItems';

export type CategoryUsage = Readonly<Partial<Record<CategoryUsageCheck, number>>>;

export type CategoryDeleteRefusal = 'has-subcategories' | 'in-use';

/** A Category with Subcategories, live use, a live Budget or Loan (its own limits never block) or a Recently Deleted item naming it is kept (02 §4.5, §4.12). */
export function checkCategoryDelete(
  category: Category,
  categories: readonly Category[],
  usage: CategoryUsage,
): Result<true, CategoryDeleteRefusal> {
  if (subcategoriesOf(category.id, categories).length > 0) return err('has-subcategories');
  const used =
    (usage.entries ?? 0) > 0 ||
    (usage.budgets ?? 0) > 0 ||
    (usage.loans ?? 0) > 0 ||
    (usage.deletedItems ?? 0) > 0;
  return used ? err('in-use') : ok(true);
}
