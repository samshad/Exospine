/** #702: a counted balance and older money written after it, through the app's own statements. */
import {
  type Account,
  type AccountId,
  balanceCorrectionEntry,
  buildDeleteBundle,
  type CivilDate,
  countedQuestions,
  type CountedQuestion,
  type CurrencyCode,
  type Entry,
  type EntryId,
  type MinorUnits,
  planBalanceCorrection,
  readCountedWatches,
  utcMillis,
  writeCountedWatches,
} from '@/domain';

import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { correctBalanceStatement } from '../repositories/balance-correction-repository';
import { listCountedNow } from '../repositories/counted-balance-repository';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase } from '../testing/bin-fixture';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

export const CHQ = 'chq' as AccountId;
export const SAV = 'sav' as AccountId;
export const TODAY = '2026-12-26' as CivilDate;
export const D20 = '2026-12-20' as CivilDate;
export const D25 = '2026-12-25' as CivilDate;

export async function openCounted(currency = 'CAD' as CurrencyCode) {
  const client = await createMemoryClient();
  await openBinDatabase(() => Promise.resolve(client));
  const chq = testAccount({ id: CHQ, currency });
  const sav = testAccount({ id: SAV, name: 'Savings', currency });
  await client.transaction([accountStatement(chq), accountStatement(sav)]);
  let seq = 0;

  const make = (amount: number, occurredOn: CivilDate, over: Partial<Entry> = {}): Entry =>
    testEntry({
      id: `e${String(++seq)}` as EntryId,
      accountId: CHQ,
      categoryId: null,
      currency,
      amount: amount as MinorUnits,
      occurredOn,
      ...over,
    });

  const add = async (entry: Entry) => {
    await client.transaction([createEntryStatement(entry)]);
    return entry;
  };
  const balance = async (date: CivilDate, id = CHQ) =>
    (await getAccountBalanceOn(client, id, date)) as number;

  /** Counts `counted` on `date`, as the Correct balance dialog saves it. */
  const count = async (counted: number, date: CivilDate, account: Account = chq) => {
    const seen = await balance(date, account.id);
    const plan = planBalanceCorrection({
      account,
      balanceOnDate: seen,
      counted,
      date,
      today: TODAY,
    });
    if (!plan.ok || plan.value.kind !== 'correction') throw new Error('nothing to correct');
    const entry = balanceCorrectionEntry({
      id: `fix${String(++seq)}` as EntryId,
      account,
      direction: plan.value.direction,
      amount: plan.value.amount,
      occurredOn: date,
      title: '',
      now: utcMillis(seq),
    });
    await client.transaction([correctBalanceStatement(entry, seen)]);
    return entry;
  };

  const remove = async (entry: Entry) => {
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry, categoryName: null }],
      utcMillis(5000),
      `g-${entry.id}`,
    );
    await client.transaction(deleteBundleStatements(bundle));
    return `g-${entry.id}:${entry.id}`;
  };

  const stored = async () =>
    readCountedWatches(await getDevicePreference(client, 'countedBalances'));
  const remember = async (watches: Parameters<typeof writeCountedWatches>[0]) => {
    const text = writeCountedWatches(watches);
    await client.transaction([setDevicePreferenceStatement('countedBalances', text)]);
  };
  /** One read as the app makes it: asks, and writes the watch only when it moved. */
  const ask = async () => {
    const remembered = await stored();
    const figures = await listCountedNow(client, TODAY, undefined, remembered);
    const read = countedQuestions(remembered, figures);
    if (read.moved) await remember(read.watches);
    return read.questions;
  };
  /** "Keep balance": the figure without the change, counted on the counted day. */
  const keep = async (question: CountedQuestion) =>
    count(question.counted, question.date, question.accountId === CHQ ? chq : sav);

  return { client, chq, sav, make, add, count, balance, remove, stored, remember, ask, keep };
}
