/** A linked Entry whose save is late still pays one Installment, once: the soonest then (#690). */
import { type Entry, utcMillis } from '@/domain';
import { isRetryingSave } from '@/shared/lib/retrying-save';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useSaveEntry } from '../hooks/use-entries';
import { createEntryStatement } from '../repositories/entries-repository';
import { payLoan, readWaitingEntries } from '../repositories/loan-actions-repository';
import { saveLinked } from '../repositories/loan-write-request';
import { loanRow } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp, TODAY } from './installment-race-setup';
import { envAt, LOAN } from './loan-action-setup';

const paid = (over: Partial<Entry> = {}): Entry =>
  loanRow('new-1', LOAN, 'loan-payment', 25000, {
    direction: 'inflow',
    occurredOn: TODAY,
    ...over,
  });
const PAY = {
  type: 'loan-pay',
  loanId: LOAN,
  amount: 25000,
  date: TODAY,
  today: TODAY,
  accountId: null,
} as const;
const JAN = '2027-01-10';
const [FEB, MAR, APR] = ['2027-02-10', '2027-03-10', '2027-04-10'];

/** A Loan of 1,000.00 over four Installments of 250.00, and an editor. */
async function start() {
  const s = await setUp();
  const { result } = renderHook(() => useSaveEntry(), { wrapper: wrapperFor(s.database) });
  const save = () =>
    result.current.mutateAsync({
      entry: paid(),
      isNew: true,
      next: [],
      learned: null,
      writes: [PAY],
    });
  /** The same payment as a stored Entry that gets its link. */
  const link = async () => {
    const stored = paid({ kind: 'standard', loanId: null, updatedAt: utcMillis(50) });
    await s.db.transaction([createEntryStatement(stored)]);
    return () =>
      result.current.mutateAsync({
        entry: paid({ updatedAt: utcMillis(Date.now()) }),
        isNew: false,
        fields: ['kind', 'loanId'],
        seen: stored.updatedAt,
        next: [],
        learned: null,
        writes: [PAY],
      });
  };
  /** Presses, and gives the error that keeps the save. */
  const kept = async (press: () => Promise<unknown>) => {
    let error: unknown;
    await act(async () => {
      error = await press().catch((one: unknown) => one);
    });
    if (!isRetryingSave(error)) throw new Error('not kept', { cause: error });
    return error;
  };
  const due = async () =>
    (await readWaitingEntries(s.db, LOAN)).map((row) => row.dueOn ?? row.occurredOn);
  const removed = async () =>
    (await s.db.query("SELECT row_id FROM delete_markers WHERE table_name = 'entries'")).length;
  const flush = () => act(() => s.database.tracker.flush());
  return { ...s, save, link, kept, due, removed, flush };
}
type Started = Awaited<ReturnType<typeof start>>;

const WAYS = {
  'a new Entry': (s: Started) => Promise.resolve(s.save),
  'a stored Entry that gets its link': (s: Started) => s.link(),
};

describe.each(['a new Entry', 'a stored Entry that gets its link'] as const)('%s', (way) => {
  it('refused by storage and then written takes January, once', async () => {
    const s = await start();
    const press = await WAYS[way](s);
    s.disk.failing = true;
    const error = await s.kept(press);
    s.disk.failing = false;
    await s.flush();
    expect(await error.settled).toBe(true);
    expect(await s.payments()).toEqual([25000]);
    expect(await s.due()).toEqual([FEB, MAR, APR]);
    expect(await s.removed()).toBe(1);
  });

  it('whose answer was lost takes January only, when sent again', async () => {
    const s = await start();
    const press = await WAYS[way](s);
    const real = s.db.transaction.bind(s.db);
    vi.spyOn(s.db, 'transaction').mockImplementationOnce(async (statements) => {
      await real(statements);
      throw new Error('answer lost');
    });
    const error = await s.kept(press);
    await s.flush();
    expect(await error.settled).toBe(true);
    expect(await s.payments()).toEqual([25000]);
    expect(await s.due()).toEqual([FEB, MAR, APR]);
    expect(await s.removed()).toBe(1);
  });

  it('takes February when January was paid elsewhere before the retry', async () => {
    const s = await start();
    const press = await WAYS[way](s);
    s.disk.failing = true;
    const error = await s.kept(press);
    s.disk.failing = false;
    const january = s.first.id;
    const input = { loanId: LOAN, seen: null, amount: 25000, date: TODAY, today: TODAY };
    const elsewhere = await payLoan(
      s.db,
      { ...input, accountId: null, paying: january },
      envAt(Date.now(), 'elsewhere'),
    );
    if (!elsewhere.ok) throw new Error(elsewhere.error);
    await s.db.transaction(elsewhere.value.statements);
    expect(await s.due()).toEqual([FEB, MAR, APR]);
    await s.flush();
    await waitFor(async () => {
      expect(await error.settled).toBe(true);
    });
    expect(await s.payments()).toEqual([25000, 25000]);
    expect(await s.due()).toEqual([MAR, APR]);
    expect(await s.removed()).toBe(2);
  });
});

it.each(['a new Entry', 'a stored Entry that gets its link'] as const)(
  '%s, pressed again after its answer was lost, takes January only',
  async (way) => {
    const s = await start();
    const press = await WAYS[way](s);
    const real = s.db.transaction.bind(s.db);
    vi.spyOn(s.db, 'transaction').mockImplementationOnce(async (statements) => {
      await real(statements);
      throw new Error('answer lost');
    });
    await s.kept(press);
    await act(() => press());
    await s.flush();
    expect(await s.payments()).toEqual([25000]);
    expect(await s.due()).toEqual([FEB, MAR, APR]);
    expect(await s.removed()).toBe(1);
  },
);

it('stored already, a payment of all that was left is planned again as saved, not refused', async () => {
  const s = await start();
  const linked = {
    pay: { ...PAY, amount: 100000 },
    entry: paid({ amount: 100000 as Entry['amount'] }),
    next: [],
    learned: [],
  };
  const plan = () => saveLinked(s.db, linked, envAt(Date.now()));
  const first = await plan();
  if (!first.ok) throw new Error(first.error);
  await s.db.transaction(first.value.statements);
  expect(await plan()).toMatchObject({
    ok: true,
    value: { statements: [], created: [{ id: 'new-1' }] },
  });
  expect(await s.due()).toEqual([]);
});

it('pressed again in the open editor is stored once and takes January only', async () => {
  const s = await start();
  s.disk.failing = true;
  await s.kept(s.save);
  const again = await s.kept(s.save);
  s.disk.failing = false;
  await s.flush();
  expect(await again.settled).toBe(true);
  expect(await s.payments()).toEqual([25000]);
  expect(await s.due()).toEqual([FEB, MAR, APR]);
});

it('"Use here" while it waits writes nothing', async () => {
  const s = await start();
  s.disk.failing = true;
  await s.kept(s.save);
  await act(() => s.handOver());
  s.disk.failing = false;
  expect(await s.payments()).toEqual([]);
  expect(await s.due()).toEqual([JAN, FEB, MAR, APR]);
});
