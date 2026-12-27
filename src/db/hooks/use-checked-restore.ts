import { type RecentlyDeletedItem, utcMillis, type UtcMillis } from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { haveLeftBin } from '../repositories/recently-deleted-repository';
import { countCameBack } from '../repositories/recently-deleted-undo-group';
import { BIN_REFRESH } from './bin-refresh';
import { takeTurn } from './late-turns';
import { MAX_PLANS } from './plan-if-not-landed';
import type { PlannedWrite } from './planned-write';
import { useReadThenWrite } from './read-then-write';

/** What became of a Restore the Save Tracker kept. `unchecked`: the check of it has failed three times and goes on. */
export type LateRestore<Input, Result> =
  | { readonly kind: 'settled'; readonly result: Result; readonly input: Input }
  | { readonly kind: 'failed'; readonly error: StorageError }
  | { readonly kind: 'unchecked' };

/** What travels with a result inside the hook; the screen never gets it. */
interface Carried<Result> {
  /** Set when items come back: `landed` is the result once all of `items` have left the bin and came back. */
  readonly comesBack?: {
    readonly items: readonly RecentlyDeletedItem[];
    /** When it was planned: its stamps tell that it was written (`countCameBack`). */
    readonly now: UtcMillis;
    readonly landed: Result & Carried<Result>;
    /** Lets the next late plan go; called as soon as this one is stored. */
    readonly endTurn?: () => void;
  };
  /** Only on a late result, where a thrown error is heard by nobody. */
  readonly failed?: StorageError;
  /** Only on a late result: nothing came back, and `unchecked` was told of it already. */
  readonly silent?: boolean;
}

export type RestorePlan<Result> = PlannedWrite<Result & Carried<Result>>;

/** How a kind of Restore tells what came back. */
export interface RestoreAnswers<Input, Result> {
  /** A new plan found nothing left in the bin to bring back. */
  readonly nothingLeft: (next: Result) => boolean;
  /** The result when `count` of the items that left the bin came back. */
  readonly cameBack: (
    landed: Result,
    count: number,
    client: ReadClient,
    input: Input,
  ) => Result | Promise<Result>;
}

/**
 * A Restore that is looked after once it was written. Its guard holds it back when what its check
 * rested on has changed; it is then planned again from fresh reads, `MAX_PLANS` times at most and
 * never after `unchecked` was told. A refusal of the new plan is a result. An item that left the bin
 * counts only when it came back: Empty now may have dropped it first. `onLate` hears of a kept
 * Restore.
 */
export function useCheckedRestore<Input, Result extends object>(
  plan: (client: ReadClient, input: Input, now: UtcMillis) => Promise<RestorePlan<Result>>,
  { nothingLeft, cameBack }: RestoreAnswers<Input, Result>,
  onLate?: (late: LateRestore<Input, Result>) => void,
): UseMutationResult<Result, DbError, Input> {
  return useReadThenWrite<Input, Result & Carried<Result>>(
    plan,
    BIN_REFRESH,
    async (client, input, result, { again, late, notWritten, plans, saidUnchecked, write }) => {
      if (result.comesBack === undefined) return result;
      const { items, now, landed, endTurn } = result.comesBack;
      endTurn?.();
      const told = async () => {
        const count = await again(() => countCameBack(client, items, now));
        if (count === 0 && late && saidUnchecked()) return { ...landed, silent: true };
        return again(async () => cameBack(landed, count, client, input));
      };
      const itemIds = items.map(({ id }) => id);
      if (await again(() => haveLeftBin(client, itemIds))) return told();
      notWritten();
      const failed = () => {
        const error = new StorageError(new Error('The Restore was not written.'));
        if (late) return { ...landed, failed: error };
        throw error;
      };
      if (saidUnchecked() || plans() >= MAX_PLANS) return failed();
      const replan = async (stored?: () => void) => {
        const next = await again(() => plan(client, input, utcMillis(deviceNow())));
        // The reads of the plan may have failed three times too.
        if (saidUnchecked()) return failed();
        // This plan wrote nothing, so the one before it is asked what came back another way.
        if (nothingLeft(next.result)) return told();
        const { comesBack } = next.result;
        if (comesBack === undefined || stored === undefined) return write(next);
        return write({
          ...next,
          result: { ...next.result, comesBack: { ...comesBack, endTurn: stored } },
        });
      };
      // A press somebody waits on does not queue behind late ones, which may wait long for a read.
      if (!late) return replan();
      const endThisTurn = await takeTurn(client);
      try {
        return await replan(endThisTurn);
      } finally {
        endThisTurn();
      }
    },
    // Always given: a kept Restore that was held back must be planned again even when nobody listens.
    (result, _saidUnchecked, input) => {
      if (result.silent === true) return;
      onLate?.(
        result.failed === undefined
          ? { kind: 'settled', result, input }
          : { kind: 'failed', error: result.failed },
      );
    },
    () => onLate?.({ kind: 'unchecked' }),
  );
}
