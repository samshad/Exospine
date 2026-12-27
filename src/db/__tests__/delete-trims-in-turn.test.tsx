/** Deletes that each take a part of one payment plan read it one after the other (#663, L177). */
import type { Entry } from '@/domain';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getLoan } from '../repositories/loans-repository';
import { testEntry } from '../testing/entry-fixture';
import { LOAN } from './loan-action-setup';
import { ON_ACCOUNT, respread, wait, waitingRows } from './undo-close-setup';
import { lent, type LoanApp, openLoanApp } from './undo-loan-setup';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-19T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const a = lent('a', 50000);
const b = lent('b', 50000);
const coffee = testEntry({ id: 'coffee' as Entry['id'] });

/** 1,000.00 lent, and twice 500.00 on top: 4 Installments of 500.00. */
const planOf2000 = async () => {
  const app = await openLoanApp([a, b, coffee], ON_ACCOUNT);
  await respread(app);
  wait();
  return app;
};
type Press = (app: LoanApp, entry: Entry) => Promise<unknown>;
const single: Press = (app, entry) =>
  app.hooks.current.deleteEntry.mutateAsync({ entry, categoryName: null });
const bulk: Press = (app, entry) =>
  app.hooks.current.bulkDelete.mutateAsync({
    rows: [{ entry, accountName: null, categoryName: null }],
  });
const outcome = async (app: LoanApp) => ({
  left: (await getLoan(app.storage, LOAN))?.remaining,
  waiting: (await waitingRows(app)).map((row) => row.amount),
  bin: await app.bin(),
});
const BOTH_GONE = { left: 100000, waiting: [50000, 50000], bin: ['a', 'b'] };

const openGate = () => {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

/** The next write waits until `go`; `reached` resolves when it is under way. */
const holdNextWrite = (app: LoanApp) => {
  const works = app.storage.transaction.bind(app.storage);
  const { promise: gate, resolve: go } = openGate();
  const reached = new Promise<void>((resolve) => {
    app.storage.transaction = async (statements) => {
      app.storage.transaction = works;
      resolve();
      await gate;
      await works(statements);
    };
  });
  return { reached, go };
};

describe.each<[string, Press, Press]>([
  ['two single deletes', single, single],
  ['a bulk delete beside a single one', bulk, single],
])('%s', (_, first, second) => {
  it('pressed in one moment leave no more waiting than is left', async () => {
    const app = await planOf2000();
    await act(() => Promise.all([first(app, a), second(app, b)]));
    expect(await outcome(app)).toEqual(BOTH_GONE);
  });

  it('leave no more waiting than is left when the first is still being written', async () => {
    const app = await planOf2000();
    const { reached, go } = holdNextWrite(app);
    await act(async () => {
      const one = first(app, a);
      await reached;
      const two = second(app, b);
      // Time enough for the second to read the plan, if it did not wait.
      await new Promise((resolve) => setTimeout(resolve, 30));
      go();
      await Promise.all([one, two]);
    });
    expect(await outcome(app)).toEqual(BOTH_GONE);
  });
});

it('a first delete that the storage refuses does not stop the second', async () => {
  const app = await planOf2000();
  const works = app.storage.transaction.bind(app.storage);
  app.storage.transaction = () => {
    app.storage.transaction = works;
    return Promise.reject(new Error('no answer'));
  };
  const [one, two] = await act(() => Promise.allSettled([single(app, a), single(app, b)]));
  expect([one.status, two.status]).toEqual(['rejected', 'fulfilled']);
  expect(await app.bin()).toContain('b');
  expect(await app.entries()).not.toContain('b');
});

it('a delete that trims no plan does not wait for one that does', async () => {
  const app = await planOf2000();
  const reads = app.storage.query.bind(app.storage);
  const { promise: gate, resolve: go } = openGate();
  // The first delete is still reading its plan; the delete of an ordinary Entry reads nothing.
  app.storage.query = async (sql, params) => {
    await gate;
    return reads(sql, params);
  };
  await act(async () => {
    const one = single(app, a);
    await single(app, coffee);
    app.storage.query = reads;
    expect(await app.bin()).toEqual(['coffee']);
    go();
    await one;
  });
  expect(await app.bin()).toEqual(['a', 'coffee']);
});
