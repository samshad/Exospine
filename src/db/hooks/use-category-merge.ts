import type { Category, CategoryMergeRefusal } from '@/domain';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { type LateMerge, type MergeResult, useCheckedMerge } from './use-checked-merge';

export interface MergeCategoryInput {
  readonly source: Category;
  readonly target: Category;
}

export type MergeCategoryResult = MergeResult<CategoryMergeRefusal>;

export type LateMergeCategory = LateMerge<MergeCategoryInput, CategoryMergeRefusal>;

/** Category Merge (`useCheckedMerge`). There is no Undo and no Recently Deleted item. */
export function useMergeCategory(
  onLate?: (late: LateMergeCategory) => void,
): UseMutationResult<MergeCategoryResult, DbError, MergeCategoryInput> {
  return useCheckedMerge(
    {
      table: 'categories',
      sourceId: ({ source }) => source.id,
      key: ({ source }) => saveKeys.categoryMerge(source.id),
      invalidate: BIN_REFRESH,
      statements: async (client, { source, target }, now) => {
        // Loaded on the first merge: the Budget merge rules stay out of the main chunk.
        const { mergeCategoryStatements } =
          await import('../repositories/category-merge-statements');
        return mergeCategoryStatements(client, source, target, now);
      },
    },
    onLate,
  );
}
