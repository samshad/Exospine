import type { CategoryId } from '@/domain';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import type { AddSuggestedCategoriesResult } from '../repositories/suggested-categories-repository';
import { saveKeys } from '../save/save-keys';
import { queryKeys } from './query-keys';
import { useReadThenWrite } from './read-then-write';

export type { AddSuggestedCategoriesResult };

export interface AddSuggestedCategoriesInput {
  readonly actionId: string;
  readonly hasBusinessBook: boolean;
  readonly categoryIds: readonly CategoryId[];
  readonly subcategoryIds: readonly CategoryId[];
  readonly customSubIds: Readonly<Record<string, CategoryId>>;
}

/**
 * Adds picked ready-made Categories and Subcategories in one transaction. Loads the repository on
 * demand so the ready-made list stays out of the main bundle. The check after the save counts only
 * the ids that were stored.
 */
export function useAddSuggestedCategories(): UseMutationResult<
  AddSuggestedCategoriesResult,
  DbError,
  AddSuggestedCategoriesInput
> {
  return useReadThenWrite<AddSuggestedCategoriesInput, AddSuggestedCategoriesResult>(
    async (client, input, now) => {
      const { planAddSuggestedCategories } =
        await import('../repositories/suggested-categories-repository');
      const { statements, result } = await planAddSuggestedCategories(client, input, now);
      return {
        key: saveKeys.suggestedCategories(input.actionId),
        statements,
        result,
      };
    },
    [queryKeys.categories, queryKeys.entries, queryKeys.savedTitles],
    async (client, _input, result, { again }) => {
      const { checkSuggestedCategoriesAdded } =
        await import('../repositories/suggested-categories-repository');
      return again(() => checkSuggestedCategoriesAdded(client, result));
    },
  );
}
