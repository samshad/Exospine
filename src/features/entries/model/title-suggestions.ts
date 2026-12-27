import {
  type Category,
  nameKey,
  type SavedTitle,
  savedTitlesOfKind,
  suggestSavedTitles,
} from '@/domain';

import type { EntryMode } from './entry-form';

const MAX_SUGGESTIONS = 5;

/** Saved Titles offered under the title field: mode's Kind, at most 5, never the text itself. */
export function titleSuggestions(
  title: string,
  mode: EntryMode,
  rules: readonly SavedTitle[],
  categories: readonly Category[],
): SavedTitle[] {
  const ofKind = savedTitlesOfKind(mode, rules, categories);
  return suggestSavedTitles(title, ofKind)
    .filter((rule) => nameKey(rule.pattern) !== nameKey(title))
    .slice(0, MAX_SUGGESTIONS);
}
