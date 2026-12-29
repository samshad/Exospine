import { type RecentlyDeletedItem, type UtcMillis, utcMillis } from '@/domain';
import type { LostLinks } from '@/domain/recently-deleted/lost-link-text';
import { deviceNow } from '@/shared/lib/device-clock';
import { UndoGoneError } from '@/shared/lib/undo-gone';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { trimsBack } from '../repositories/loan-plan-trim';
import {
  countCameBack,
  groupLeftBin,
  isUndoRefusal,
  planUndoGroup,
  planUndoGroupAgain,
  type UndoGroupPlan,
} from '../repositories/recently-deleted-undo-group';
import { countGoneForGood } from '../repositories/recently-deleted-undo-gone';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { takeTurn } from './late-turns';
import { MAX_PLANS } from './plan-if-not-landed';
import { useTrimRecords } from './plan-trim-records';
import type { PlannedWrite } from './planned-write';
import { useReadThenWrite } from './read-then-write';

/** What became of an Undo the Save Tracker kept, when it is not done. `unchecked`: the check of it has failed three times. */
export type LateUndoGroup =
  | {
      readonly kind: 'failed';
      /** `UndoGoneError`: nothing came back, because it is gone for good. */
      readonly error: StorageError | UndoGoneError;
      readonly groupId: string;
    }
  | { readonly kind: 'unchecked' };

export type UndoGroupResult =
  | {
      readonly kind: 'done';
      readonly guarded: readonly RecentlyDeletedItem[];
      readonly now: UtcMillis;
      /** The links the rows came back without. */
      readonly lost?: LostLinks;
      /** Lets the next late plan go; called as soon as this one is stored. */
      readonly endTurn?: () => void;
    }
  | Extract<LateUndoGroup, { kind: 'failed' }>;

const planned = (
  groupId: string,
  { statements, guarded, now, lost }: UndoGroupPlan,
  endTurn?: () => void,
): PlannedWrite<UndoGroupResult> => ({
  key: saveKeys.recentlyDeletedGroup(groupId),
  statements,
  result: { kind: 'done', guarded, now, ...(lost && { lost }), ...(endTurn && { endTurn }) },
});

const notUndone = () => new StorageError(new Error('The Undo was not written.'));

/**
 * Undo of one delete action, by its group id. Reads what is still in the bin, restores that,
 * and rejects when nothing is left, or a Category or Book can no longer come back (its name is
 * taken, its main Category is gone), or the Account of an Entry is gone, so the caller can show the
 * Undo failure text. The write is held back when what it was planned from changed since the read (a
 * Loan, an Account, an item of the bin, for a Category also the Categories, and with limits their
 * Budgets and those Budgets' limits); what is left there is then planned again from fresh reads (a
 * merge moved it), `MAX_PLANS` times at most, and never after `unchecked` was told. `onLate` hears of a kept Undo that failed or could not be checked.
 */
export function useUndoGroup(
  onLate?: (outcome: LateUndoGroup) => void,
): UseMutationResult<UndoGroupResult, DbError, string> {
  const records = useTrimRecords();
  const planBack = (client: ReadClient, groupId: string, now: UtcMillis) =>
    trimsBack(client, records.get(groupId) ?? [], now);
  return useReadThenWrite<string, UndoGroupResult>(
    async (client, groupId, now) => {
      try {
        const back = await planBack(client, groupId, now);
        return planned(groupId, await planUndoGroup(client, groupId, now, back));
      } catch (error) {
        // The bin may have lost all of it before the press.
        // When that cannot be read, why the plan failed is still told.
        const gone = await countGoneForGood(client, groupId).catch(() => 0);
        if (gone > 0) throw new UndoGoneError(gone);
        throw error;
      }
    },
    BIN_REFRESH,
    async (client, groupId, result, { again, late, notWritten, plans, saidUnchecked, write }) => {
      if (result.kind === 'failed' || result.guarded.length === 0) return result;
      result.endTurn?.();
      const failed = (error: StorageError | UndoGoneError): UndoGroupResult => {
        if (late) return { kind: 'failed', error, groupId };
        throw error;
      };
      // Done when at least one item came back; all of them may have been dropped for good first.
      // Only asked once the bin holds none of the group.
      const whenGone = async () => {
        if ((await again(() => countCameBack(client, result.guarded, result.now))) > 0) {
          return result;
        }
        // An item the expiry purge took has no marker.
        const marked = await again(() => countGoneForGood(client, groupId));
        // After `unchecked` nothing more is said; the last read may have failed three times too.
        if (late && saidUnchecked()) return result;
        return failed(new UndoGoneError(Math.max(marked, result.guarded.length)));
      };
      if (await again(() => groupLeftBin(client, groupId))) {
        records.delete(groupId);
        return whenGone();
      }
      notWritten();
      if (saidUnchecked() || plans() >= MAX_PLANS) return failed(notUndone());
      const replan = async (stored?: () => void) => {
        const next = await again(async () => {
          const now = utcMillis(deviceNow());
          return planUndoGroupAgain(client, groupId, now, await planBack(client, groupId, now));
        });
        if (next === null) return whenGone();
        if (isUndoRefusal(next)) return failed(next);
        // The reads of the plan may have failed three times too.
        return saidUnchecked() ? failed(notUndone()) : write(planned(groupId, next, stored));
      };
      // As in `useCheckedRestore`: only late plans take turns.
      if (!late) return replan();
      const endThisTurn = await takeTurn(client);
      try {
        return await replan(endThisTurn);
      } finally {
        endThisTurn();
      }
    },
    // Always given: a kept Undo that was held back must be planned again even when nobody listens.
    (result) => {
      if (result.kind === 'failed') onLate?.(result);
    },
    () => onLate?.({ kind: 'unchecked' }),
  );
}
