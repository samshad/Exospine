/** #702: the remembered watch text and the stored figures, read for a question and its answers. */
import {
  type CivilDate,
  type CountedQuestion,
  countedQuestions,
  readCountedWatches,
  sameWatch,
  writeCountedWatches,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { listCountedNow } from '../repositories/counted-balance-repository';
import { getDevicePreference } from '../repositories/device-preferences-repository';

/** Where an asked question stands now. Only `stands` may be written, and `text` guards that write. */
export type QuestionState =
  /** The same question with the same figures. `accepted`: the text with its watch moved on. */
  | { readonly kind: 'stands'; readonly text: string | null; readonly accepted: string }
  /** The same question, its figures moved. */
  | { readonly kind: 'changed' }
  /** Answered, counted anew, or its Account or count went away. */
  | { readonly kind: 'gone' };

/** The sum before the counted day that `question` was compared with. */
const oldSum = ({ counted, balanceOnDate, next }: CountedQuestion): bigint =>
  BigInt(counted) - BigInt(balanceOnDate) + BigInt(next.sumBefore);

/** True when "Use new balance" of `question` is stored. "Keep balance" stores the new row's id. */
export async function isAccepted(
  client: ReadClient,
  { accountId, next }: CountedQuestion,
): Promise<boolean> {
  const text = await getDevicePreference(client, 'countedBalances');
  return sameWatch(readCountedWatches(text).get(accountId), next);
}

/** `watch`: what `accepted` remembers of the Account once the question is answered. */
export async function readQuestion(
  client: ReadClient,
  asked: CountedQuestion,
  today: CivilDate,
  watch = asked.next,
): Promise<QuestionState> {
  // The text first: a change between the two reads then refuses the write.
  const text = await getDevicePreference(client, 'countedBalances');
  const watches = readCountedWatches(text);
  const figures = await listCountedNow(client, today, asked.accountId);
  const [now] = countedQuestions(watches, figures).questions;
  const same =
    now?.next.id === asked.next.id && now.date === asked.date && oldSum(now) === oldSum(asked);
  if (!same) return { kind: 'gone' };
  if (now.balanceOnDate !== asked.balanceOnDate || now.next.sumBefore !== asked.next.sumBefore) {
    return { kind: 'changed' };
  }
  const moved = new Map(watches).set(asked.accountId, watch);
  return { kind: 'stands', text, accepted: writeCountedWatches(moved) };
}
