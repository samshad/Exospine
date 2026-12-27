/** How often Forgive and Respread are planned, what a failing check ends in, and their Undo. */
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MAX_PLANS } from '../hooks/plan-if-not-landed';
import { failReads, PAYMENT_CHECK } from '../testing/fail-reads';
import { BOTH, expectOnce, said, start, touchLoan } from './forgive-respread-setup';
import { INSTALLMENTS } from './loan-action-setup';

afterEach(() => {
  vi.useRealTimers();
});

const sum = (amounts: readonly number[]) => amounts.reduce((total, one) => total + one, 0);

describe.each(BOTH)('%s', (which) => {
  it('is planned at most five times on a Loan that keeps changing, then not recorded', async () => {
    const s = await start();
    const works = s.db.transaction.bind(s.db);
    let writes = 0;
    s.db.transaction = async (statements) => {
      writes += 1;
      await works([touchLoan()]);
      await works(statements);
    };
    expect(said(await act(() => s.here.press(which)))).toBe('not-recorded');
    expect(writes).toBe(MAX_PLANS);
    expect(await s.forgiven()).toEqual([]);
    expect(await s.waiting()).toEqual([25000, 25000, 25000]);
  });

  it('check fails three times: written once, and the press says so', async () => {
    const s = await start();
    failReads(s.database.client, PAYMENT_CHECK, 3);
    await act(() =>
      expect(s.here.press(which)).rejects.toThrow('Saved, but the check after it failed.'),
    );
    await s.flush();
    await expectOnce(s, which);
  });

  it('kept, held back, and the check fails three times: never written again', async () => {
    const s = await start();
    await s.keep(() => s.here.press(which));
    await s.meanwhile(touchLoan());
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    failReads(s.database.client, PAYMENT_CHECK, 3);
    await act(() => s.database.tracker.flush());
    for (let turn = 0; turn < 3; turn += 1) {
      await act(() => vi.advanceTimersByTimeAsync(30_000));
    }
    expect(s.here.late).toEqual(['unchecked', 'not-recorded']);
    expect(await s.forgiven()).toEqual([]);
    expect(await s.waiting()).toEqual([25000, 25000, 25000]);
  });

  it('kept, landed, and the check fails three times: never written again', async () => {
    const s = await start();
    await s.loseAnswer(() => s.here.press(which));
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    failReads(s.database.client, PAYMENT_CHECK, 3);
    await act(() => s.database.tracker.flush());
    const writes = vi.spyOn(s.db, 'transaction');
    for (let turn = 0; turn < 3; turn += 1) {
      await act(() => vi.advanceTimersByTimeAsync(30_000));
    }
    expect(s.here.late).toEqual(['unchecked', 'done']);
    expect(writes).not.toHaveBeenCalled();
    await expectOnce(s, which);
  });
});

it('six kept payments of this page do not use up the plans of a kept Respread', async () => {
  // Ten Installments (nine wait): each payment takes one, and some are left to respread.
  const s = await start({ ...INSTALLMENTS, installmentCount: 10 });
  // Nothing is stored while refused, so every dialog names the same soonest one.
  const [soonest] = await s.waitingIds();
  for (let n = 0; n < 6; n += 1) await s.keep(() => s.here.pay(1000, soonest));
  await s.keep(() => s.here.press('respread'));
  await s.flush();
  expect(await s.payments()).toHaveLength(6);
  expect(await s.waiting()).toHaveLength(3);
  expect(sum(await s.waiting())).toBe(94000);
  expect(s.here.late).toEqual(['done']);
});

it('a payment kept with nothing waiting takes the soonest of a Respread that landed first', async () => {
  const s = await start();
  const other = await s.otherTab();
  await s.db.transaction([{ sql: "DELETE FROM entries WHERE status = 'scheduled'", params: [] }]);
  await s.keep(() => s.here.pay(25000));
  await act(() => other.press('respread'));
  const made = await s.waitingIds();
  expect(made).toHaveLength(4);
  await s.flush();
  expect(await s.waitingIds()).toEqual(made.slice(1));
  expect(await s.payments()).toHaveLength(1);
});

it('an equal Respread writes nothing and says so', async () => {
  const s = await start();
  await act(() => s.here.press('respread'));
  const before = await s.waitingIds();
  expect(said(await act(() => s.here.press('respread')))).toBe('already-respread');
  expect(await s.waitingIds()).toEqual(before);
});

it('Respread, Undo, Respread while storage refuses leaves one set', async () => {
  const s = await start();
  const done = await act(() => s.here.press('respread'));
  if (done.kind !== 'done') throw new Error('not respread');
  await s.keep(() => s.here.hooks().undo.mutateAsync(done.undo));
  await act(() => s.here.press('respread'));
  await s.flush();
  expect(await s.waiting()).toHaveLength(3);
  expect(s.unsaved()).toBe(0);
});

it('a kept Undo of a Respread is all or nothing when a payment lands first', async () => {
  const s = await start();
  const other = await s.otherTab();
  const done = await act(() => s.here.press('respread'));
  if (done.kind !== 'done') throw new Error('not respread');
  await s.keep(() => s.here.hooks().undo.mutateAsync(done.undo));
  await act(() => other.pay(10000));
  await s.flush();
  expect(sum(await s.waiting())).toBe(90000);
});

it('a kept Undo of a Forgive brings the Installments back once', async () => {
  const s = await start();
  const done = await act(() => s.here.press('forgive'));
  if (done.kind !== 'done') throw new Error('not forgiven');
  await s.keep(() => s.here.hooks().undo.mutateAsync(done.undo));
  expect(said(await act(() => s.here.press('forgive')))).toBe('settled');
  await s.flush();
  expect(await s.forgiven()).toEqual([]);
  expect(await s.waiting()).toEqual([25000, 25000, 25000]);
});
