import {
  type Category,
  type Entry,
  type LearnResult,
  learnSavedTitle,
  parseSavedTitleId,
  type SavedTitle,
} from '@/domain';

/** The Saved Title a Standard Entry save teaches, or null (setting off, no title, nothing new). */
export function learnFromEntry(input: {
  entry: Entry;
  stored: Entry | null;
  autoAdd: boolean;
  rules: readonly SavedTitle[];
  categories: readonly Category[];
  newId: string;
}): LearnResult | null {
  const { entry, stored, autoAdd, rules, categories } = input;
  const id = parseSavedTitleId(input.newId);
  if (!autoAdd || !id.ok || entry.kind !== 'standard' || entry.categoryId === null) return null;
  return learnSavedTitle({
    title: entry.title,
    categoryId: entry.categoryId,
    subcategoryId: entry.subcategoryId,
    previous: stored?.categoryId ? { title: stored.title, categoryId: stored.categoryId } : null,
    rules,
    categories,
    id: id.value,
    now: entry.updatedAt,
  });
}
