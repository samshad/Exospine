/** #702: a count that matches writes no row, so the watch of the Account is moved here. */
import {
  type AccountId,
  type CivilDate,
  type CountedWatch,
  readCountedWatches,
  sameWatch,
  watchesAfterCount,
  writeCountedWatches,
} from '@/domain';
import { useQueryClient } from '@tanstack/react-query';

import type { ReadClient } from '../client/db-client';
import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { countedTextIs, listCountedNow } from '../repositories/counted-balance-repository';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { saveKeys } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';
import type { Database } from '../startup/start-database';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

interface Match {
  readonly accountId: AccountId;
  readonly countedOn: CivilDate;
  /** The balance on `countedOn` that the person saw and counted. */
  readonly seen: number;
  readonly today: CivilDate;
}

/** The watch of one Account before the count, and what stood when the person counted. */
interface Move {
  readonly accountId: AccountId;
  readonly from: CountedWatch;
  readonly to: CountedWatch;
}

/** Null: nothing to move, or the stored figures are no longer the ones that were counted. */
async function readMove(
  client: ReadClient,
  { accountId, countedOn, seen, today }: Match,
): Promise<Move | null> {
  const remembered = readCountedWatches(await getDevicePreference(client, 'countedBalances'));
  const [now] = await listCountedNow(client, today, accountId);
  const from = remembered.get(accountId);
  if (now === undefined || from === undefined) return null;
  const to = watchesAfterCount(remembered, now, countedOn).get(accountId);
  // Read last: an older Entry the person did not see makes it differ.
  const stands = (await getAccountBalanceOn(client, accountId, countedOn)) === seen;
  return to === undefined || !stands || sameWatch(from, to) ? null : { accountId, from, to };
}

/**
 * Writes over the text that was read only, and reads the text again after it: a refused write is
 * sent once more, also one the Save Tracker kept. Always the same `to`, so an older Entry that
 * lands meanwhile is still asked about; a watch that moved otherwise is left alone.
 */
async function moveWatch(database: Database, move: Move, tries: number): Promise<void> {
  const { client, tracker } = database;
  const { accountId, from, to } = move;
  const text = await getDevicePreference(client, 'countedBalances');
  const remembered = readCountedWatches(text);
  if (!sameWatch(remembered.get(accountId), from)) return;
  await saveThroughTracker(
    tracker,
    saveKeys.preference(`countedBalances:match:${accountId}`),
    [
      setDevicePreferenceStatement(
        'countedBalances',
        writeCountedWatches(new Map(remembered).set(accountId, to)),
        countedTextIs(text),
      ),
    ],
    () => moveWatch(database, move, 1),
  );
  if (tries > 1) await moveWatch(database, move, tries - 1);
}

/**
 * Call when what was counted on `countedOn` is what is stored. It never rejects and shows nothing:
 * the count was right, and a question that stays can still be answered.
 */
export function useCountMatched(): (match: Match) => Promise<void> {
  const database = useDatabase();
  const queryClient = useQueryClient();
  return async (match) => {
    try {
      const move = await readMove(database.client, match);
      if (move !== null) await moveWatch(database, move, 2);
    } catch {
      // The Save Tracker keeps what storage refused.
    }
    await queryClient.invalidateQueries({ queryKey: queryKeys.accounts });
  };
}
