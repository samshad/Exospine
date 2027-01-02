import type { Category } from './category';
import { ICON_NAMES } from './icon-names';

/**
 * The picture of each starter Category, as in `ready-made-categories.json`. They stand here a second
 * time because that list is loaded on first use, and a picture is needed before that.
 */
export const STARTER_ICONS = {
  'cat-groceries': ICON_NAMES.shoppingCart,
  'cat-dining-out': ICON_NAMES.utensils,
  'cat-transport': ICON_NAMES.bus,
  'cat-housing': ICON_NAMES.house,
  'cat-utilities': ICON_NAMES.zap,
  'cat-health': ICON_NAMES.heartPulse,
  'cat-shopping': ICON_NAMES.shoppingBag,
  'cat-entertainment': ICON_NAMES.film,
  'cat-other-expense': ICON_NAMES.tag,
  'cat-salary': ICON_NAMES.wallet,
  'cat-business-income': ICON_NAMES.store,
  'cat-other-income': ICON_NAMES.circlePlus,
} as const;

const starterIcons: ReadonlyMap<string, string> = new Map(Object.entries(STARTER_ICONS));

export type CategoryPicture =
  | { readonly kind: 'emoji'; readonly text: string }
  | { readonly kind: 'icon'; readonly name: string };

/** Its emoji, else its icon, else that of the starter Category; null means the screen draws the tag. */
export function pictureOf(
  category: Pick<Category, 'id' | 'emoji' | 'icon'>,
): CategoryPicture | null {
  if (category.emoji) return { kind: 'emoji', text: category.emoji };
  if (category.icon) return { kind: 'icon', name: category.icon };
  const name = starterIcons.get(category.id);
  return name ? { kind: 'icon', name } : null;
}
