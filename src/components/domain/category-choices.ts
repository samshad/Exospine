import type { Category, CategoryId } from '@/domain';

/** How many Categories show as chips before `More`. */
export const CHIP_LIMIT = 8;

/**
 * The first eight unarchived ones, plus the chosen one as a ninth chip when it
 * falls outside them (an archived choice never takes an open one's slot).
 */
export function chipCategories(
  pickable: readonly Category[],
  value: CategoryId | null,
): Category[] {
  const chips = pickable.filter((category) => !category.isArchived).slice(0, CHIP_LIMIT);
  const chosen = pickable.find((category) => category.id === value);
  if (chosen && !chips.includes(chosen)) chips.push(chosen);
  return chips;
}
