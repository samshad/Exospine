import { type AccountId, type CategoryId, loanStepOf, type MinorUnits, utcMillis } from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LEDGER_REFRESH } from '../hooks/ledger-refresh';
import { type OnHeldBack, payInstallment } from '../hooks/pay-installment';
import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { useResolve } from '../hooks/use-resolution-writes';
import { WAITING_OF_LOAN } from '../repositories/loan-statements';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { failReads, PAYMENT_CHECK } from '../testing/fail-reads';
import { wrapperFor } from '../testing/query-wrapper';
import { keptThenSaved, payer, setUp, TODAY, undoable } from './installment-race-setup';
import { date, INSTALLMENTS, LOAN } from './loan-action-setup';

const UNCHECKED = 'Saved, but the check after it failed.';
/** Two Installments (10 Jan and 10 Feb) are due. */
const LATER = date('2027-02-20');

afterEach(() => {
  vi.useRealTimers();
});

const ACCOUNT = 'acc-1' as AccountId;
/** 260.00 each month: 250.00 of the Loan and 10.00 of interest. */
const WITH_INTEREST = {
  ...INSTALLMENTS,
  startMode: 'account' as const,
  accountId: ACCOUNT,
  installmentPaymentAmount: 26000 as MinorUnits,
  interestCategoryId: 'bank' as CategoryId,
};

/** Pay all due with both Installments due: its press. */
function payAllDue(setup: Awaited<ReturnType<typeof setUp>>, onHeldBack?: OnHeldBack) {
  const step = loanStepOf(setup.first, LATER, null);
  if (step === null) throw new Error('fixture');
  const loans = {
    steps: [step],
    today: LATER,
    scope: { kind: 'all' },
    dueBy: LATER,
    originalDay: false,
    eligible: () => true,
    ...(onHeldBack ? { onHeldBack } : {}),
  } as const;
  const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(setup.database) });
  return () => result.current.mutateAsync({ plans: [], fields: ['status'], loans });
}

describe('The check right after a payment fails', () => {
  it.each([true, false])('once: it is tried again and the payment counts, exact=%s', async (x) => {
    const setup = await setUp();
    const { press } = payer(setup.database, setup.first.id);
    failReads(setup.database.client, PAYMENT_CHECK);
    const done = await act(() => press(x));
    expect(undoable(done)).toBe(1);
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.waiting()).toHaveLength(3);
  });

  it.each([true, false])('three times: one payment, and the press says so, exact=%s', async (x) => {
    const setup = await setUp();
    const { press } = payer(setup.database, setup.first.id);
    failReads(setup.database.client, PAYMENT_CHECK, 3);
    await act(() => expect(press(x)).rejects.toThrow(UNCHECKED));
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.waiting()).toHaveLength(3);
  });

  it('three times in Pay all due: the run stops and keeps the Undo of what it checked', async () => {
    const setup = await setUp();
    const press = payAllDue(setup);
    failReads(setup.database.client, PAYMENT_CHECK, 3, 1);
    const run = await act(press);
    expect([run.loanUndos?.length, run.loanUnchecked]).toEqual([1, true]);
    expect(await setup.payments()).toEqual([25000, 25000]);
    expect(await setup.waiting()).toHaveLength(2);
  });

  it('three times in Pay all due, with interest: the payment has it, once', async () => {
    const setup = await setUp(undefined, WITH_INTEREST);
    await setup.db.transaction([accountStatement(testAccount({ id: ACCOUNT }))]);
    const press = payAllDue(setup);
    failReads(setup.database.client, PAYMENT_CHECK, 3);
    const run = await act(press);
    expect(run.loanUnchecked).toBe(true);
    expect(
      await setup.db.query(
        `SELECT amount, loan_interest_amount AS interest, category_id AS category FROM entries
         WHERE kind = 'loan-payment' AND status = 'posted'`,
      ),
    ).toEqual([{ amount: 26000, interest: 1000, category: 'bank' }]);
  });

  it('three times in Auto-pay: it says nothing, and the next run does not pay again', async () => {
    const setup = await setUp();
    await setup.db.transaction([setAutoPaySettingStatement('upcoming', true, utcMillis(1))]);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(setup.database) });
    const said = toast.getHistory().length;
    failReads(setup.database.client, PAYMENT_CHECK, 3);
    const run = () => act(() => result.current.mutateAsync({ today: TODAY }));
    expect(await run()).toMatchObject({ paid: 0 });
    expect(await run()).toMatchObject({ paid: 0 });
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.waiting()).toHaveLength(3);
    expect(toast.getHistory()).toHaveLength(said);
  });
});

describe('The check fails for a while after a kept payment was saved', () => {
  /** Pay now and Record payment, both kept and then saved while reads that hold `match` fail. */
  async function keptPair(match: string, times: number) {
    const setup = await setUp();
    const { press, late, said } = payer(setup.database, setup.first.id);
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    const mended: (() => void)[] = [];
    await keptThenSaved(setup, [
      () => press(true),
      () =>
        press(false).finally(() => {
          mended.push(failReads(setup.database.client, match, times));
        }),
    ]);
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const mendReads = () => {
      for (const mend of mended) mend();
    };
    return { setup, late, said, wait, mendReads };
  }

  it.each([
    // Both payments are checked; only the one held back is planned again.
    ['whether it was written', PAYMENT_CHECK, 6],
    ['what to pay instead', WAITING_OF_LOAN, 3],
  ])(
    'reading %s: after three tries the one held back is not recorded, and it says so',
    async (_, match, times) => {
      const { setup, late, said, wait } = await keptPair(match, times);
      await wait(100);
      expect(said.notRecorded).toBe(0);
      for (let turn = 0; turn < 5; turn += 1) await wait(30_000);
      await waitFor(() => {
        expect(said.notRecorded).toBe(1);
      });
      expect(late.map(undoable)).toEqual([1]);
      expect(await setup.payments()).toEqual([25000]);
      expect(await setup.waiting()).toHaveLength(3);
    },
  );

  it.each([
    ['whether it was written', PAYMENT_CHECK, 4],
    ['what to pay instead', WAITING_OF_LOAN, 2],
  ])(
    'reading %s, twice: nothing is said and both are recorded, once each',
    async (_, match, times) => {
      const { setup, late, said, wait } = await keptPair(match, times);
      for (let turn = 0; turn < 5; turn += 1) await wait(1000);
      await waitFor(() => {
        expect(late.map(undoable)).toEqual([1, 1]);
      });
      expect(said).toEqual({ unchecked: 0, notRecorded: 0 });
      expect(await setup.payments()).toEqual([25000, 25000]);
      expect(await setup.waiting()).toEqual([25000, 25000]);
    },
  );

  it('a payment of Pay all due says "couldn\'t check" once, then that it was not recorded', async () => {
    const setup = await setUp();
    const { press } = payer(setup.database, setup.first.id);
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    const heard: unknown[] = [];
    const input = {
      loanId: LOAN,
      seen: null,
      amount: 25000,
      date: TODAY,
      today: TODAY,
      accountId: null,
    };
    let mend: () => void = () => undefined;
    await keptThenSaved(setup, [
      () => press(true),
      () =>
        payInstallment(setup.database, { ...input, paying: setup.first.id }, (one) => {
          heard.push(one);
        }).finally(() => {
          mend = failReads(setup.database.client, PAYMENT_CHECK, Infinity);
        }),
    ]);
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    for (let turn = 0; turn < 3; turn += 1) await wait(30_000);
    expect(heard).toEqual(['unchecked']);
    mend();
    for (let turn = 0; turn < 3; turn += 1) await wait(30_000);
    expect(heard).toEqual(['unchecked', 'not-recorded']);
    expect(await setup.payments()).toEqual([25000]);
  });

  it('Pay all due: the lists are read again at "couldn\'t check" and once it was checked', async () => {
    const setup = await setUp();
    const heard: unknown[] = [];
    const press = payAllDue(setup, (one) => heard.push(one));
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    const refreshed = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    const read = () => refreshed.mock.calls.map(([filters]) => filters?.queryKey);
    let mend: () => void = () => undefined;
    await keptThenSaved(setup, [
      () =>
        press().finally(() => {
          mend = failReads(setup.database.client, PAYMENT_CHECK, Infinity);
          refreshed.mockClear();
        }),
    ]);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(heard).toEqual([]);
    expect(refreshed).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(heard).toEqual(['unchecked']);
    expect(read()).toEqual(LEDGER_REFRESH);
    refreshed.mockClear();
    mend();
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(heard).toEqual(['unchecked']);
    expect(await setup.payments()).toEqual([25000]);
    expect(read()).toEqual(LEDGER_REFRESH);
    refreshed.mockRestore();
  });

  it('ends when this tab stops saving, with no timer left and nothing more written', async () => {
    const { setup, late, wait, mendReads } = await keptPair(PAYMENT_CHECK, Infinity);
    await wait(100);
    // The query cache may hold a timer of its own: only the two waits for a check must go.
    const timers = vi.getTimerCount();
    act(() => {
      setup.database.tracker.stop();
    });
    await wait(0);
    expect(vi.getTimerCount()).toBe(timers - 2);
    mendReads();
    await wait(60_000);
    expect(late).toEqual([]);
    expect(await setup.payments()).toEqual([25000]);
  });
});
