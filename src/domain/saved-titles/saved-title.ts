import type { CategoryId } from '../categories/category';
import type { UtcMillis } from '../dates/instant';
import { hasIdShape } from '../id-shape';
import { err, ok, type Result } from '../result';

export type SavedTitleId = string & { readonly __brand: 'SavedTitleId' };

/** Letters, digits, `-` and `_`, 1 to 64 characters; the only way to make a SavedTitleId from text. */
export function parseSavedTitleId(text: string): Result<SavedTitleId, 'invalid-id'> {
  return hasIdShape(text) ? ok(text as SavedTitleId) : err('invalid-id');
}

export const MATCH_MODES = ['contains', 'exact'] as const;
export type MatchMode = (typeof MATCH_MODES)[number];

/** A rule: a title that fills in a Category (and Subcategory) for the person. */
export interface SavedTitle {
  readonly id: SavedTitleId;
  readonly pattern: string;
  readonly matchMode: MatchMode;
  readonly categoryId: CategoryId;
  readonly subcategoryId: CategoryId | null;
  readonly sortOrder: number;
  readonly createdAt: UtcMillis;
}
