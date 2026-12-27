import type { EntryId } from '@/domain';
import { RefusedSaveError } from '@/shared/lib/refused-save';
import { isRetryingSave, RetryingSaveError } from '@/shared/lib/retrying-save';

import type { Statement } from '../client/db-client';
import { entryLanded, holds } from '../repositories/loan-guards';
import type { SaveKey } from '../save/save-keys';
import type { Database } from '../startup/start-database';
import { writeThenCheck } from './read-then-write';

/** Why a switch to a Transfer wrote nothing: its Entry was unpaid or deleted meanwhile. */
const NOT_MADE_TEXT = 'This entry changed since. It was not made a transfer.';

/** A switch that wrote nothing, known at once. */
class SwitchNotMadeError extends RefusedSaveError {
  constructor() {
    super(NOT_MADE_TEXT);
  }
}

/** A kept switch: once `settled` gave false, `notMade` says that it was written and changed nothing. */
class KeptSwitchError extends RetryingSaveError {
  readonly notMade: () => boolean;
  constructor(settled: Promise<boolean>, notMade: () => boolean) {
    super(settled, () => (notMade() ? NOT_MADE_TEXT : null));
    this.notMade = notMade;
  }
}

/**
 * True for the error of a switch that wrote nothing because its Entry changed: the editor of that
 * Entry has nothing left to switch. Ask a kept one only once it settled.
 */
export const isSwitchNotMade = (error: unknown): boolean =>
  error instanceof SwitchNotMadeError || (error instanceof KeptSwitchError && error.notMade());

/**
 * Saves a switch of an Entry to a Transfer, then looks whether its new half `createdId` is stored:
 * the statements write nothing when the Entry changed meanwhile (#700). Then it runs `refresh` and
 * rejects with a `RefusedSaveError`; a kept one instead settles false and gives the reason. Both are
 * known by `isSwitchNotMade`. A check that cannot be read counts as saved. A handover waits for the
 * check, and the next start tells of a switch that was not made.
 */
export async function writeSwitch(
  database: Pick<Database, 'client' | 'tracker'>,
  key: SaveKey,
  statements: Statement[],
  createdId: EntryId,
  refresh: () => Promise<unknown>,
): Promise<void> {
  let check: Promise<boolean> | undefined;
  const planned = { key, statements, result: true };
  try {
    const made = await writeThenCheck<EntryId, boolean>(database, createdId, planned, {
      refresh,
      afterWrite: (client, id, _made, { notWritten }) => {
        check = holds(client, entryLanded(id))
          .catch(() => true)
          .then((landed) => {
            if (!landed) notWritten();
            return landed;
          });
        return check;
      },
      // Always given: a kept one is checked only then.
      onLate: () => undefined,
      onUnchecked: undefined,
    });
    if (made) return;
  } catch (error) {
    if (!isRetryingSave(error)) throw error;
    let notMade = false;
    // The Save Tracker starts the check before it answers `settled`.
    const settled = error.settled.then(async (saved) => {
      if (!saved) return false;
      notMade = (await check) === false;
      return !notMade;
    });
    throw new KeptSwitchError(settled, () => notMade);
  }
  await refresh();
  throw new SwitchNotMadeError();
}
