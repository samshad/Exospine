import {
  type Category,
  type CategoryArchivePlan,
  type CategoryDeleteRefusal,
  binItemId,
  type CategoryId,
  checkCategoryDelete,
  planCategoryArchive,
  planCategoryUnarchive,
  subcategoriesOf,
  type CategoryUsage,
  type UtcMillis,
} from '@/domain';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import {
  archiveCategoryStatements,
  createCategoryOnceStatement,
  reorderCategoriesStatements,
  unarchiveCategoriesStatement,
  listCategories,
} from '../repositories/categories-repository';
import {
  deleteCategoryStatements,
  getCategoryDeleteTarget,
  getCategoryUsage,
} from '../repositories/category-delete-repository';
import { heldBack } from '../repositories/guarded-delete-statements';
import { listSavedTitles } from '../repositories/saved-titles-repository';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import {
  goneWrite,
  type GoneResult,
  type UnaskedWrite,
  usePlannedWrite,
  voidWrite,
} from './planned-write';
import { queryKeys } from './query-keys';
import { useGuardedDelete } from './read-then-write';

export interface ReorderCategoriesInput {
  current: readonly Category[];
  /** One id list per section (Expense, Income, or one main Category's Subcategories). */
  groups: readonly (readonly CategoryId[])[];
}

export interface ArchiveCategoryInput {
  category: Category;
  categories: readonly Category[];
}

export type UnarchiveCategoryInput = ArchiveCategoryInput;

/** One mutation per user action; every Category write refreshes Categories, Entries and Saved Titles. */
function useCategoryWrite<Input, Output = void>(
  plan: (input: Input, now: UtcMillis) => UnaskedWrite<Output>,
): UseMutationResult<Output, DbError, Input> {
  return usePlannedWrite(plan, [queryKeys.categories, queryKeys.entries, queryKeys.savedTitles]);
}

/** A key of its own: an edit that replaced a waiting create would count it as saved (#738). */
export function useCreateCategory(): UseMutationResult<void, DbError, Category> {
  return useCategoryWrite((category, now) =>
    voidWrite(saveKeys.categoryAction(category.id), [createCategoryOnceStatement(category, now)]),
  );
}

export function useReorderCategories(): UseMutationResult<void, DbError, ReorderCategoriesInput> {
  return useCategoryWrite(({ current, groups }, now) =>
    voidWrite(saveKeys.categoryOrder, reorderCategoriesStatements(current, groups, now)),
  );
}

export function useArchiveCategory(): UseMutationResult<
  CategoryArchivePlan,
  DbError,
  ArchiveCategoryInput
> {
  return useCategoryWrite(({ category, categories }, now) => {
    const plan = planCategoryArchive(category, categories);
    return {
      key: saveKeys.categoryAction(newId()),
      statements: archiveCategoryStatements(plan, now),
      result: plan,
    };
  });
}

/** Unarchives the Category and only the Subcategories the archive took. */
export function useUndoArchiveCategory(): UseMutationResult<void, DbError, CategoryArchivePlan> {
  return useCategoryWrite((plan, now) =>
    voidWrite(saveKeys.categoryAction(newId()), [
      unarchiveCategoriesStatement([plan.categoryId, ...plan.subcategoryIds], now),
    ]),
  );
}

export function useUnarchiveCategory(): UseMutationResult<void, DbError, UnarchiveCategoryInput> {
  return useCategoryWrite(({ category, categories }, now) =>
    voidWrite(saveKeys.categoryAction(newId()), [
      unarchiveCategoriesStatement(planCategoryUnarchive(category, categories), now),
    ]),
  );
}

export interface DeleteCategoryInput {
  category: Category;
}

/** A delete the guard refused or found already gone (nothing written), or the group to Undo. */
export type DeleteCategoryResult =
  | {
      kind: 'refused';
      refusal: CategoryDeleteRefusal;
      usage: Required<CategoryUsage>;
      subcategoryCount: number;
    }
  | { kind: 'deleted'; groupId: string }
  | GoneResult;

/**
 * Deletes a Category or Subcategory. It reads the use and the Subcategories, runs the domain
 * guard and writes only when the guard allows it; the same guard in SQL holds the write back if
 * an Entry starts using it in between, and the refusal then carries the new counts.
 */
export function useDeleteCategory(): UseMutationResult<
  DeleteCategoryResult,
  DbError,
  DeleteCategoryInput
> {
  return useGuardedDelete<DeleteCategoryInput, DeleteCategoryResult>(
    async (client, { category }, now) => {
      const [categories, savedTitles, usage] = await Promise.all([
        listCategories(client),
        listSavedTitles(client),
        getCategoryUsage(client, category.id),
      ]);
      const key = saveKeys.categoryDelete(category.id);
      const current = categories.find((c) => c.id === category.id);
      if (current === undefined) return goneWrite(key);
      const checked = checkCategoryDelete(current, categories, usage);
      if (!checked.ok) {
        const subcategoryCount = subcategoriesOf(category.id, categories).length;
        return {
          key,
          statements: [],
          result: { kind: 'refused', refusal: checked.error, usage, subcategoryCount },
        };
      }
      const groupId = newId();
      const target = await getCategoryDeleteTarget(client, current, categories, savedTitles);
      return {
        key,
        statements: deleteCategoryStatements(target, now, groupId),
        result: { kind: 'deleted', groupId },
      };
    },
    (client, { category }, result) =>
      result.kind === 'deleted'
        ? heldBack(client, 'categories', category.id, binItemId(result.groupId, category.id))
        : Promise.resolve(false),
    BIN_REFRESH,
  );
}
