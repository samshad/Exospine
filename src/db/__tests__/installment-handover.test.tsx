import { utcMillis } from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { payInstallment } from '../hooks/pay-installment';
import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { WAITING_OF_LOAN } from '../repositories/loan-statements';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { TIMINGS } from '../tabs/tab-messages';
import { createTabOwnership } from '../tabs/tab-ownership';
import { failReads, PAYMENT_CHECK } from '../testing/fail-reads';
import { createFakeBrowser } from '../testing/fake-tabs';
import { wrapperFor } from '../testing/query-wrapper';
import { payer, setUp, TODAY, undoable } from './installment-race-setup';
import { LOAN } from './loan-action-setup';

afterEach(() => {
  vi.useRealTimers();
});

const fakeTimers = () =>
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });

/** One payment pressed per amount while storage refuses writes; storage works again after that. */
async function kept(amounts: readonly number[], given?: Parameters<typeof setUp>[0]) {
  const setup = await setUp(given);
  const pay = payer(setup.database, setup.first.id);
  setup.disk.failing = true;
  await act(async () => {
    for (const amount of amounts) {
      await expect(pay.press(false, amount)).rejects.toThrow('Not saved yet');
    }
  });
  setup.disk.failing = false;
  return { ...setup, ...pay };
}

describe('"Use here" is pressed in another tab', () => {
  it('two kept Record payments are both recorded before this tab closes', async () => {
    const setup = await kept([25000, 25000]);
    await act(() => setup.handOver());
    expect(await setup.payments()).toEqual([25000, 25000]);
    expect(await setup.lostAtNextStart()).toBe(0);
  });

  it('a kept payment that did land is not reported as lost', async () => {
    const setup = await kept([25000]);
    await act(() => setup.handOver());
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.lostAtNextStart()).toBe(0);
  });

  it('a kept payment that is refused is told at the next start', async () => {
    const setup = await kept([80000, 30000]);
    await act(() => setup.handOver());
    expect(await setup.payments()).toEqual([80000]);
    expect(await setup.lostAtNextStart()).toBe(1);
  });

  it('a kept payment that cannot be planned again is told at the next start', async () => {
    const setup = await kept([25000, 25000]);
    failReads(setup.database.client, WAITING_OF_LOAN, Infinity);
    await act(() => setup.handOver());
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.lostAtNextStart()).toBe(1);
  });

  it('a payment planned again that cannot be written is told once, not twice', async () => {
    const setup = await kept([25000, 25000]);
    const { client } = setup.database;
    const query = client.query.bind(client);
    client.query = (sql, params) => {
      if (sql.includes(WAITING_OF_LOAN)) setup.disk.failing = true;
      return query(sql, params);
    };
    await act(() => setup.handOver());
    setup.disk.failing = false;
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.lostAtNextStart()).toBe(1);
  });

  it('a payment whose check fails is not called lost, and this tab still closes', async () => {
    const setup = await kept([25000]);
    failReads(setup.database.client, PAYMENT_CHECK, Infinity);
    await act(() => setup.handOver());
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.lostAtNextStart()).toBe(0);
  });

  it('a late check that waits for its next try gets one more before this tab closes', async () => {
    const setup = await kept([25000, 25000]);
    fakeTimers();
    const mend = failReads(setup.database.client, PAYMENT_CHECK, Infinity);
    await act(() => setup.database.tracker.flush());
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(setup.said.unchecked).toBe(0);
    mend();
    await act(() => setup.handOver());
    expect(await setup.payments()).toEqual([25000, 25000]);
    expect(await setup.lostAtNextStart()).toBe(0);
  });

  it('after "couldn\'t check" a held-back payment is not recorded, and told at the next start', async () => {
    const setup = await kept([25000, 25000]);
    fakeTimers();
    const mend = failReads(setup.database.client, PAYMENT_CHECK, Infinity);
    await act(() => setup.database.tracker.flush());
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(setup.said.unchecked).toBe(2);
    mend();
    await act(() => setup.handOver());
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.lostAtNextStart()).toBe(1);
  });

  it('a payment pressed just before it, and held back, is recorded too', async () => {
    const setup = await kept([]);
    const held: (() => void)[] = [];
    setup.disk.held = held;
    await act(async () => {
      const both = [setup.press(false), setup.press(false)];
      await vi.waitFor(() => {
        expect(setup.database.tracker.getState().unsavedCount).toBe(2);
        expect(held).toHaveLength(1);
      });
      const over = setup.handOver();
      setup.disk.held = null;
      held[0]?.();
      await over;
      await Promise.race([Promise.all(both), new Promise((go) => setTimeout(go, 500))]);
    });
    expect(await setup.payments()).toEqual([25000, 25000]);
    expect(await setup.lostAtNextStart()).toBe(0);
  });

  it('Auto-pay, held back because the Installment was paid, says nothing at the next start', async () => {
    const setup = await setUp();
    const { press } = payer(setup.database, setup.first.id);
    const input = {
      loanId: LOAN,
      seen: null,
      amount: 25000,
      date: TODAY,
      today: TODAY,
      accountId: null,
    };
    setup.disk.failing = true;
    await act(async () => {
      await expect(press(true)).rejects.toThrow('Not saved yet');
      const auto = payInstallment(setup.database, { ...input, paying: setup.first.id });
      await expect(auto).rejects.toThrow('Not saved yet');
    });
    setup.disk.failing = false;
    await act(() => setup.handOver());
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.lostAtNextStart()).toBe(0);
  });

  it('a whole Auto-pay run, held back the same way, says nothing now or at the next start', async () => {
    const setup = await setUp();
    await setup.db.transaction([setAutoPaySettingStatement('upcoming', true, utcMillis(1))]);
    const { press } = payer(setup.database, setup.first.id);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(setup.database) });
    const said = toast.getHistory().length;
    setup.disk.failing = true;
    await act(async () => {
      await expect(press(true)).rejects.toThrow('Not saved yet');
      await expect(result.current.mutateAsync({ today: TODAY })).rejects.toThrow('Not saved yet');
    });
    setup.disk.failing = false;
    await act(() => setup.handOver());
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.lostAtNextStart()).toBe(0);
    expect(toast.getHistory()).toHaveLength(said);
  });

  it('storage that no longer answers does not keep the other tab from opening', async () => {
    const browser = createFakeBrowser();
    const tabOf = (reload: () => void) =>
      createTabOwnership({ locks: browser.lockPort(), channel: browser.channelPort(), reload });
    fakeTimers();
    const setup = await kept(
      [25000, 25000],
      tabOf(() => undefined),
    );
    const opened = vi.fn();
    const other = tabOf(opened);
    expect(await other.start()).toBe('parked');
    const { client } = setup.database;
    const query = client.query.bind(client);
    // The flush still works; the first check after it is never answered.
    client.query = (sql, params) => {
      if (sql.includes(PAYMENT_CHECK)) setup.disk.silent = true;
      return query(sql, params);
    };
    void other.useHere();
    await act(() => vi.advanceTimersByTimeAsync(TIMINGS.yieldWaitMs - 100));
    expect(opened).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(opened).toHaveBeenCalledOnce();
    expect(setup.database.tracker.getState().stopped).toBe(true);
    setup.disk.silent = false;
    expect(await setup.lostAtNextStart()).toBe(0);
  });
});

describe('No handover', () => {
  it('a payment known not to be written is told at the next start when the app is closed', async () => {
    const setup = await kept([25000, 25000]);
    failReads(setup.database.client, WAITING_OF_LOAN, Infinity);
    await act(() => setup.database.tracker.flush());
    await act(() => new Promise((go) => setTimeout(go, 50)));
    expect(await setup.lostAtNextStart()).toBe(1);
  });

  it('the lists are read again when "couldn\'t check" is said, so the person can look', async () => {
    const setup = await kept([25000]);
    fakeTimers();
    failReads(setup.database.client, PAYMENT_CHECK, Infinity);
    const refreshed = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    await act(() => setup.database.tracker.flush());
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(setup.said.unchecked).toBe(0);
    expect(refreshed).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(setup.said.unchecked).toBe(1);
    expect(refreshed).toHaveBeenCalled();
    refreshed.mockRestore();
  });

  it('a payment recorded again after "couldn\'t check" is not written a third time', async () => {
    const setup = await kept([25000, 25000]);
    fakeTimers();
    const mend = failReads(setup.database.client, PAYMENT_CHECK, Infinity);
    await act(() => setup.database.tracker.flush());
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(setup.said).toEqual({ unchecked: 2, notRecorded: 0 });
    mend();
    expect(await setup.payments()).toEqual([25000]);
    await act(() => setup.press(false));
    expect(await setup.payments()).toEqual([25000, 25000]);
    for (let turn = 0; turn < 3; turn += 1) await act(() => vi.advanceTimersByTimeAsync(31_000));
    expect(await setup.payments()).toEqual([25000, 25000]);
    expect(setup.said).toEqual({ unchecked: 2, notRecorded: 1 });
    expect(await setup.lostAtNextStart()).toBe(0);
  });

  it('three failed late checks are said once, and what was held back is said once, not recorded', async () => {
    const setup = await kept([25000, 25000]);
    fakeTimers();
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const mend = failReads(setup.database.client, PAYMENT_CHECK, Infinity);
    await act(() => setup.database.tracker.flush());
    await wait(100);
    expect(setup.said.unchecked).toBe(0);
    for (let turn = 0; turn < 4; turn += 1) await wait(30_000);
    // Two payments, each said once.
    expect(setup.said.unchecked).toBe(2);
    mend();
    for (let turn = 0; turn < 6; turn += 1) await wait(30_000);
    // The one that landed stays quiet.
    expect(setup.late.map(undoable)).toEqual([1]);
    expect(setup.said).toEqual({ unchecked: 2, notRecorded: 1 });
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.lostAtNextStart()).toBe(0);
  });
});
