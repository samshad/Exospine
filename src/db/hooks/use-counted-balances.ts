/** #702: the open questions about counted balances. It keeps the remembered watch up to date. */
import {
  type CivilDate,
  type CountedQuestion,
  countedQuestions,
  readCountedWatches,
  writeCountedWatches,
} from '@/domain';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { countedTextIs, listCountedNow } from '../repositories/counted-balance-repository';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { saveKeys } from '../save/save-keys';
import type { Database } from '../startup/start-database';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

const NONE: readonly CountedQuestion[] = [];
const WRITE_TRIES = 3;
/** Its own key: it must never replace a kept answer or a kept match. */
const KEY = saveKeys.preference('countedBalances:read');

/**
 * Reads the questions, and writes the watch only when it moved, only over the text that was read.
 * Refused: read again. A write that was not stored gives no question.
 */
async function readCounted(
  { client, tracker }: Database,
  today: CivilDate,
): Promise<readonly CountedQuestion[]> {
  for (let tries = 0; ; tries += 1) {
    // The text first: a change between the two reads then refuses the write.
    const text = await getDevicePreference(client, 'countedBalances');
    const remembered = readCountedWatches(text);
    const figures = await listCountedNow(client, today, undefined, remembered);
    const { questions, watches, moved } = countedQuestions(remembered, figures);
    if (!moved) return questions;
    if (tries === WRITE_TRIES) return NONE;
    const { saved } = await tracker.write(KEY, [
      setDevicePreferenceStatement(
        'countedBalances',
        writeCountedWatches(watches),
        countedTextIs(text),
      ),
    ]);
    if (!saved) return NONE;
  }
}

/**
 * One question for each Account whose counted balance moved, in Account order. `today` is the
 * app's running day. Under the accounts key, so every ledger change reads it again. A failure
 * shows nothing, and the next refresh tries again.
 */
export function useCountedQuestions(today: CivilDate): readonly CountedQuestion[] {
  const database = useDatabase();
  const read = useQuery({
    queryKey: queryKeys.accountCounted(today),
    queryFn: () => readCounted(database, today).catch(() => NONE),
    // Over midnight the strip stays until the new day is read.
    placeholderData: keepPreviousData,
  });
  return read.data ?? NONE;
}
