import type { Category } from '@/domain';

/**
 * The merge options to show for a typed text: those the search found, themselves, through their main
 * Category or through a Subcategory, in the order of the list. `found` is 0 while the text is empty.
 */
export function searchedMergeOptions<O extends { readonly key: string }>(
  options: readonly O[],
  text: string,
  matches: readonly { readonly category: Category }[],
  categories: readonly Category[],
): { readonly shown: readonly O[]; readonly found: number } {
  if (text.trim() === '') return { shown: options, found: 0 };
  const hits = new Set<string>(matches.map(({ category }) => category.id));
  const wanted = new Set<string>(hits);
  for (const { id, parentId } of categories) {
    if (parentId === null) continue;
    if (hits.has(id)) wanted.add(parentId);
    if (hits.has(parentId)) wanted.add(id);
  }
  const shown = options.filter(({ key }) => wanted.has(key));
  return { shown, found: shown.length };
}
