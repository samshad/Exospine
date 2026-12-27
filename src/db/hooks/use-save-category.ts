import { type Category, utcMillis } from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { listCategories } from '../repositories/categories-repository';
import { NOT_SAVED_TEXT } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import {
  forgetPress,
  type KindSwitchRefused,
  notePress,
  type PlannedSave,
  planSave,
  type SaveCategoryInput,
  type SaveCategoryResult,
  showsKind,
  wasReplaced,
  wasRestyled,
} from './category-save-plan';
import { MAX_PLANS } from './plan-if-not-landed';
import { useReadThenWrite } from './read-then-write';

export type { KindSwitchRefused, SaveCategoryInput, SaveCategoryResult };

/** What a kept Kind switch or level move has to tell, when it did not simply land. */
export type LateCategorySave =
  | { readonly kind: 'refused'; readonly refused: KindSwitchRefused; readonly category: Category }
  | { readonly kind: 'failed'; readonly category: Category };

const SAVED = { kind: 'saved' } as const;

const notSaved = () => new StorageError(new Error(NOT_SAVED_TEXT));

/**
 * Saves a Category; a plain edit keeps one key per Category. A Kind switch asks fresh rows whether a
 * filed return forbids it, and is held back whole when a filing was saved after that; it is then
 * planned again, `MAX_PLANS` times at most, unless a newer save of the Category took its place.
 * A level move is held back whole too, when anything it was planned from has changed.
 * A change of Kind held back by a Category merge that was pressed after it is not done either.
 * A switch held back by a newer save without a Kind is not done: that save has the newer name.
 * `onLate` hears of a kept switch or move that was not done. A check of it that keeps failing goes on, and
 * nothing is said meanwhile, so it may still be planned again.
 */
export function useSaveCategory(
  onLate?: (late: LateCategorySave) => void,
): UseMutationResult<SaveCategoryResult, DbError, SaveCategoryInput> {
  return useReadThenWrite<SaveCategoryInput, PlannedSave>(
    async (client, input, now) => {
      notePress(client, input);
      try {
        const planned = await planSave(client, input, now);
        if (planned === null || planned.result.kind === 'failed') throw notSaved();
        if (planned.result.kind === 'refused') forgetPress(client, input);
        return planned;
      } catch (error) {
        forgetPress(client, input);
        throw error;
      }
    },
    BIN_REFRESH,
    async (client, input, result, { again, late, notWritten, plans, write }) => {
      const { category } = input;
      if (result.kind !== 'saved' || !result.landed) return result;
      const replaced = () => wasReplaced(client, input);
      const rows = await again(() => listCategories(client));
      if (replaced() || result.landed(rows)) return SAVED;
      const gone = !rows.some(({ id }) => id === category.id);
      // A kept save may have landed before the person deleted or merged the Category.
      if (gone && late) return SAVED;
      notWritten();
      const failed = (): SaveCategoryResult => {
        forgetPress(client, input);
        if (late) return { kind: 'failed' };
        throw notSaved();
      };
      if (gone) return failed();
      if (wasRestyled(client, input)) return showsKind(rows, input) ? SAVED : failed();
      const next = await again(() =>
        planSave(client, input, utcMillis(deviceNow()), result.pressedAt),
      ).catch((error: unknown) => {
        // Known not to be written: "saved, but not checked" would be untrue.
        if (error instanceof UncheckedSaveError) return 'unread' as const;
        throw error;
      });
      if (replaced()) return SAVED;
      if (wasRestyled(client, input)) return failed();
      // Deleted since the check, by the person: nothing to tell of a kept save.
      if (next === null && late) return SAVED;
      if (next === null || next === 'unread' || next.result.kind === 'failed') return failed();
      if (next.statements.length > 0 && plans() >= MAX_PLANS) return failed();
      if (next.result.kind === 'refused') forgetPress(client, input);
      return write(next);
    },
    // Always given: a kept switch that was held back must be planned again even when nobody listens.
    (result, _saidUnchecked, { category }) => {
      if (result.kind === 'refused') onLate?.({ kind: 'refused', refused: result, category });
      if (result.kind === 'failed') onLate?.({ kind: 'failed', category });
    },
  );
}
