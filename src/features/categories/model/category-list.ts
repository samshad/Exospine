import { categoryPathLabel, type Category, type CategoryKind, subcategoriesOf } from '@/domain';

/** An active main Category with its active Subcategories, in order. */
export interface CategoryGroup {
  readonly category: Category;
  readonly children: readonly Category[];
}

/** An archived Category; a Subcategory reads "Main › Sub". */
export interface ArchivedCategory {
  readonly category: Category;
  readonly label: string;
}

export interface CategoryList {
  readonly expense: readonly CategoryGroup[];
  readonly income: readonly CategoryGroup[];
  readonly archived: readonly ArchivedCategory[];
}

const bySortOrder = (a: Category, b: Category) => a.sortOrder - b.sortOrder;

function groupsOf(categories: readonly Category[], kind: CategoryKind): CategoryGroup[] {
  const active = categories.filter((c) => !c.isArchived);
  return active
    .filter((c) => c.kind === kind && c.parentId === null)
    .sort(bySortOrder)
    .map((category) => ({
      category,
      children: subcategoriesOf(category.id, active).sort(bySortOrder),
    }));
}

/** Manage Categories' three parts: active Expense, active Income, and every archived one. */
export function buildCategoryList(categories: readonly Category[]): CategoryList {
  const archived = categories
    .filter((c) => c.isArchived)
    .map((category) => ({
      category,
      label:
        (category.parentId === null
          ? categoryPathLabel(category.id, null, categories)
          : categoryPathLabel(category.parentId, category.id, categories)) ?? category.name,
    }))
    .sort(
      (a, b) =>
        (a.category.kind === b.category.kind ? 0 : a.category.kind === 'expense' ? -1 : 1) ||
        a.label.localeCompare(b.label),
    );
  return {
    expense: groupsOf(categories, 'expense'),
    income: groupsOf(categories, 'income'),
    archived,
  };
}
