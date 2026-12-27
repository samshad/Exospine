import { parseCategoryId, type CategoryId } from '../categories/category';

/** The watched Categories of a Budget as stored (a comma-separated list of ids); no text gives none. */
export function parseWatched(text: string | null): CategoryId[] {
  if (text === null || text === '') return [];
  const ids: CategoryId[] = [];
  for (const part of text.split(',')) {
    const parsed = parseCategoryId(part);
    if (parsed.ok && !ids.includes(parsed.value)) ids.push(parsed.value);
  }
  return ids;
}

export const serializeWatched = (ids: readonly CategoryId[]): string => ids.join(',');
