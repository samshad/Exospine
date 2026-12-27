import { type Category, type LevelMovePlan, planLevelMove } from '@/domain';

import { mainClashText, subClashText } from './category-messages';

export type EditPlan =
  { ok: true; move: LevelMovePlan | null } | { ok: false; nameError: string | null };

/** Plans the level move a saved Category's edit needs (none when its parent is unchanged). */
export function planEdit(
  category: Category,
  stored: Category,
  categories: readonly Category[],
): EditPlan {
  if (category.parentId === stored.parentId) return { ok: true, move: null };
  const planned = planLevelMove({ categoryId: stored.id, parentId: category.parentId }, categories);
  if (planned.ok) return { ok: true, move: planned.value };
  if (planned.error !== 'name-taken') return { ok: false, nameError: null };
  const parent = categories.find((c) => c.id === category.parentId);
  return {
    ok: false,
    nameError: parent ? subClashText(parent.name, category.name) : mainClashText(category.name),
  };
}
