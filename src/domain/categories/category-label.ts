import type { Category, CategoryId } from './category';

/**
 * "Food › Coffee", "Food", or null when the Category is unknown. The one path label: pass another
 * `separator` for another reading (the merge picker uses " → ").
 */
export function categoryPathLabel(
  categoryId: CategoryId | null,
  subcategoryId: CategoryId | null,
  categories: readonly Category[],
  separator = ' › ',
): string | null {
  const main = categories.find((c) => c.id === categoryId);
  if (!main) return null;
  const sub = categories.find((c) => c.id === subcategoryId);
  return sub ? `${main.name}${separator}${sub.name}` : main.name;
}
