/** #702: an open question about a counted balance, and the two hooks that answer it. */
import {
  type AccountId,
  balanceCorrectionEntry,
  type CountedQuestion,
  type EntryId,
  planBalanceCorrection,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, vi } from 'vitest';

import { type AcceptResult, useAcceptNewBalance } from '../hooks/use-accept-new-balance';
import { type LateCorrection, useCorrectBalance } from '../hooks/use-correct-balance';
import { getDevicePreference } from '../repositories/device-preferences-repository';
import type { DbClient } from '../client/db-client';
import { type Database, startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { CHQ, D20, D25, openCounted, SAV, TODAY } from './counted-balance-setup';

export { CHQ, D20, D25, SAV, TODAY };

let started: Database | null = null;
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  started?.tracker.stop();
  started = null;
  vi.useRealTimers();
});

/**
 * Chequing and Savings, 100.00 in on 20 Dec and counted as 90.00 on 25 Dec, the watch remembered.
 * `older(account)` then spends 5.00 on 20 Dec, so there is something to ask.
 */
export async function openAnswers() {
  const counted = await openCounted();
  const { client, chq, sav, make, add, count, ask } = counted;
  for (const account of [chq, sav]) {
    await add(make(10000, D20, { accountId: account.id, direction: 'inflow' }));
    await count(9000, D25, account);
  }
  await ask();

  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: () => Promise.resolve(client),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  const { database } = result;
  started = database;

  const late: (LateCorrection | AcceptResult | { kind: 'unchecked' })[] = [];
  const { result: hooks } = renderHook(
    () => ({
      keep: useCorrectBalance((one) => late.push(one)),
      accept: useAcceptNewBalance((one) => late.push(one)),
    }),
    { wrapper: wrapperFor(database) },
  );

  const works = client.transaction.bind(client);
  /** Runs `change` as another tab would, past whatever fault this tab has. */
  const elsewhere = async <T>(change: () => Promise<T>): Promise<T> => {
    const now: DbClient['transaction'] = client.transaction.bind(client);
    client.transaction = works;
    try {
      return await change();
    } finally {
      client.transaction = now;
    }
  };

  const older = (accountId: AccountId = CHQ, amount = 500) =>
    elsewhere(() => add(make(amount, D20, { accountId })));
  const question = async (accountId: AccountId = CHQ): Promise<CountedQuestion> => {
    const found = (await ask()).find((one) => one.accountId === accountId);
    if (!found) throw new Error('nothing to ask');
    return found;
  };

  let presses = 0;
  /** What the strip sends for "Keep balance". */
  const keepInput = (asked: CountedQuestion) => {
    const account = asked.accountId === CHQ ? chq : sav;
    const plan = planBalanceCorrection({
      account,
      balanceOnDate: asked.balanceOnDate,
      counted: asked.counted,
      date: asked.date,
      today: TODAY,
    });
    if (!plan.ok || plan.value.kind !== 'correction') throw new Error('nothing to correct');
    presses += 1;
    const entry = balanceCorrectionEntry({
      id: `keep${String(presses)}` as EntryId,
      account,
      direction: plan.value.direction,
      amount: plan.value.amount,
      occurredOn: asked.date,
      title: '',
      now: utcMillis(1000 + presses),
    });
    return { entry, seen: asked.balanceOnDate, keep: { question: asked, today: TODAY } };
  };
  const acceptInput = (asked: CountedQuestion) => ({ question: asked, today: TODAY });

  const keep = (input: ReturnType<typeof keepInput>) => hooks.current.keep.mutateAsync(input);
  const accept = (input: ReturnType<typeof acceptInput>) => hooks.current.accept.mutateAsync(input);

  return {
    ...counted,
    database,
    late,
    elsewhere,
    older,
    question,
    keepInput,
    acceptInput,
    /** The presses themselves, for two at once inside one `act`. */
    raw: { keep, accept },
    keep: (input: ReturnType<typeof keepInput>) => act(() => keep(input)),
    accept: (input: ReturnType<typeof acceptInput>) => act(() => accept(input)),
    keepKept: (input: ReturnType<typeof keepInput>) =>
      act(() => expect(keep(input)).rejects.toThrow('Not saved yet')),
    acceptKept: (input: ReturnType<typeof acceptInput>) =>
      act(() => expect(accept(input)).rejects.toThrow('Not saved yet')),
    refuse: () => {
      client.transaction = () => Promise.reject(new Error('disk full'));
    },
    recover: async () => {
      client.transaction = works;
      await act(() => database.tracker.flush());
      await act(() => vi.advanceTimersByTimeAsync(0));
    },
    /** The next write lands, but its answer never comes. */
    loseAnswer: () => {
      client.transaction = async (sent) => {
        client.transaction = works;
        await works(sent);
        throw new Error('answer lost');
      };
    },
    text: () => getDevicePreference(client, 'countedBalances'),
    /** How many "Keep balance" rows were written. */
    kept: async () => (await client.query("SELECT id FROM entries WHERE id LIKE 'keep%'")).length,
  };
}

export type Answers = Awaited<ReturnType<typeof openAnswers>>;
