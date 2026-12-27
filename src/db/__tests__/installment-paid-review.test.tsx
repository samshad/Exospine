import { type EntryId, type LoanId, loanStepOf, utcMillis } from '@/domain';
import { isRetryingSave } from '@/shared/lib/retrying-save';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { useRespreadLoan } from '../hooks/use-forgive-respread';
import { usePayLoan } from '../hooks/use-loan-actions';
import { useDeleteLoan, useUndoDeleteLoan } from '../hooks/use-loan-delete';
import { useReadThenWrite } from '../hooks/read-then-write';
import { useResolve } from '../hooks/use-resolution-writes';
import { payLoan } from '../repositories/loan-actions-repository';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { listWaitingEntries } from '../repositories/schedule-queries';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { testLoan } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { keptThenSaved, payer, raced, setUp, TODAY, undoable } from './installment-race-setup';
import { date, envAt, INSTALLMENTS, LOAN } from './loan-action-setup';

type Setup = Awaited<ReturnType<typeof setUp>>;

const waitingIds = async (setup: Setup) =>
  (
    await setup.db.query<{ id: string }>(
      `SELECT id FROM entries WHERE status = 'scheduled' ORDER BY occurred_on`,
    )
  ).map((row) => row.id as EntryId);

/** Presses while storage refuses writes; storage stays broken. */
async function keep(setup: Setup, press: () => Promise<unknown>) {
  setup.disk.failing = true;
  await act(() => expect(press()).rejects.toThrow('Not saved yet'));
}

const recover = async (setup: Setup) => {
  setup.disk.failing = false;
  await act(() => setup.database.tracker.flush());
};

describe('A kept payment whose Loan changed in another tab before it lands', () => {
  async function otherTab(setup: Setup) {
    const { result } = renderHook(
      () => ({ del: useDeleteLoan(), undo: useUndoDeleteLoan(), spread: useRespreadLoan() }),
      { wrapper: wrapperFor(await setup.tab()) },
    );
    return () => result.current;
  }

  it.each([true, false])('Loan deleted: refused as gone, nothing written, exact=%s', async (x) => {
    const setup = await setUp();
    const { press, late } = payer(setup.database, setup.first.id);
    const other = await otherTab(setup);
    await keep(setup, () => press(x));
    setup.disk.failing = false;
    await act(() => other().del.mutateAsync({ loanId: LOAN }));
    await recover(setup);
    await waitFor(() => {
      expect(late.map(undoable)).toEqual(['gone']);
    });
    expect(await setup.payments()).toEqual([]);
  });

  it('Loan deleted: a payment on no Installment is refused too, and Undo brings the Loan back', async () => {
    const setup = await setUp();
    const late: unknown[] = [];
    const { result } = renderHook(() => usePayLoan((one) => late.push(undoable(one))), {
      wrapper: wrapperFor(setup.database),
    });
    const other = await otherTab(setup);
    await keep(setup, () =>
      result.current.mutateAsync({
        loanId: LOAN,
        seen: null,
        amount: 100,
        date: TODAY,
        today: TODAY,
        accountId: null,
        paying: null,
      }),
    );
    setup.disk.failing = false;
    const gone = await act(() => other().del.mutateAsync({ loanId: LOAN }));
    await recover(setup);
    await waitFor(() => {
      expect(late).toEqual(['gone']);
    });
    expect(await setup.payments()).toEqual([]);
    if (gone.kind !== 'deleted') throw new Error('not deleted');
    await act(() => other().undo.mutateAsync({ itemId: gone.itemId }));
    expect(await setup.payments()).toEqual([]);
    expect(await setup.waiting()).toEqual([25000, 25000, 25000, 25000]);
  });

  it('Loan deleted: a kept Pay all due hears that the Loan is gone', async () => {
    const setup = await setUp();
    const step = loanStepOf(setup.first, TODAY, null);
    if (step === null) throw new Error('fixture');
    const onHeldBack = vi.fn();
    const loans = {
      steps: [step],
      today: TODAY,
      scope: { kind: 'all' },
      dueBy: TODAY,
      originalDay: false,
      eligible: () => true,
      onHeldBack,
    } as const;
    const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(setup.database) });
    const other = await otherTab(setup);
    await keep(setup, () => result.current.mutateAsync({ plans: [], fields: ['status'], loans }));
    setup.disk.failing = false;
    await act(() => other().del.mutateAsync({ loanId: LOAN }));
    await recover(setup);
    await waitFor(() => {
      expect(onHeldBack.mock.calls).toEqual([['gone']]);
    });
    expect(await setup.payments()).toEqual([]);
  });

  it.each([
    [true, { late: [], notRecorded: 1 }, []],
    [false, { late: [1], notRecorded: 0 }, [25000]],
  ])('Respread, exact=%s: a Pay now is not recorded, Record payment is', async (x, end, paid) => {
    const setup = await setUp();
    const { press, late, said } = payer(setup.database, setup.first.id);
    const other = await otherTab(setup);
    // Uneven, so that the Respread has work to do.
    await setup.db.transaction([
      {
        sql: 'UPDATE entries SET amount = 20000, updated_at = updated_at + 1 WHERE id = ?',
        params: [(await waitingIds(setup))[3] ?? ''],
      },
    ]);
    await keep(setup, () => press(x));
    setup.disk.failing = false;
    await act(() => other().spread.mutateAsync({ loanId: LOAN }));
    await recover(setup);
    await waitFor(() => {
      expect({ late: late.map(undoable), notRecorded: said.notRecorded }).toEqual(end);
    });
    expect(await setup.payments()).toEqual(paid);
    expect(await setup.waiting()).toHaveLength(4 - paid.length);
  });
});

describe('More than one try on the same Installment', () => {
  it('storage refuses again while the second payment is planned again: both are recorded once', async () => {
    const setup = await setUp();
    const { press, late } = payer(setup.database, setup.first.id);
    await keep(setup, () => press(true));
    await keep(setup, () => press(false));
    const held: (() => void)[] = [];
    setup.disk.failing = false;
    setup.disk.held = held;
    await act(async () => {
      const flushing = setup.database.tracker.flush();
      await waitFor(() => {
        expect(held).toHaveLength(1);
      });
      held[0]?.();
      await waitFor(() => {
        expect(held).toHaveLength(2);
      });
      setup.disk.held = null;
      setup.disk.failing = true;
      held[1]?.();
      await flushing;
    });
    const { tracker } = setup.database;
    await waitFor(() => {
      expect(tracker.getState()).toMatchObject({ unsavedCount: 1, status: 'failing' });
    });
    expect(await setup.payments()).toEqual([25000]);
    await recover(setup);
    await waitFor(() => {
      expect(late.map(undoable)).toEqual([1, 1]);
    });
    expect(await setup.payments()).toEqual([25000, 25000]);
    expect(tracker.getState().unsavedCount).toBe(0);
  });

  it.each([
    [true, false, [1, 1], 2],
    [false, true, [1, 0], 1],
  ])('two tabs, exact=%s then exact=%s', async (x, y, undos, paid) => {
    const setup = await setUp();
    const here = payer(setup.database, setup.first.id);
    const there = payer(await setup.tab(), setup.first.id);
    const both = await raced(
      setup,
      () => here.press(x),
      () => there.press(y),
    );
    expect(both.map(undoable)).toEqual(undos);
    expect(await setup.payments()).toHaveLength(paid);
    expect(await setup.waiting()).toHaveLength(4 - paid);
  });

  it.each([
    ['Auto-pay', 0],
    ['the press', 1],
  ])('Auto-pay and a press both kept, %s first: one payment', async (who, undos) => {
    const setup = await setUp();
    await setup.db.transaction([setAutoPaySettingStatement('upcoming', true, utcMillis(1))]);
    const { press, late } = payer(setup.database, setup.first.id);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(setup.database) });
    const auto = () => result.current.mutateAsync({ today: TODAY });
    const pay = () => press(true);
    await keptThenSaved(setup, who === 'Auto-pay' ? [auto, pay] : [pay, auto]);
    await waitFor(() => {
      expect(late.map(undoable)).toEqual([undos]);
    });
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.waiting()).toHaveLength(3);
  });

  it.each([
    [true, 0],
    [false, 'settled'],
  ])('the last Installment in two tabs settles the Loan once, exact=%s', async (x, second) => {
    const setup = await setUp();
    const early = payer(setup.database, setup.first.id);
    await act(() => early.press(false, 75000));
    const [last, ...rest] = await waitingIds(setup);
    if (last === undefined || rest.length > 0) throw new Error('fixture');
    const here = payer(setup.database, last);
    const there = payer(await setup.tab(), last);
    const [one, two] = await raced(
      setup,
      () => here.press(x),
      () => there.press(x),
    );
    expect(one).toMatchObject({ kind: 'done', settled: true });
    expect(undoable(two)).toBe(second);
    expect(two).not.toMatchObject({ settled: true });
    expect(await setup.payments()).toEqual([25000, 75000]);
    expect(await setup.waiting()).toEqual([]);
  });
});

/** Pay all due over three Loans: the first is paid, the second paid elsewhere meanwhile, the third refused. */
it('Pay all due with paid, held back and refused Installments counts each for what it is', async () => {
  const setup = await setUp();
  for (const name of ['b', 'c']) {
    let n = 0;
    await setup.db.transaction(
      createLoanStatements(
        testLoan({ ...INSTALLMENTS, id: `loan-${name}` as LoanId }),
        date('2026-12-01'),
        () => `${name}${String((n += 1))}` as EntryId,
        utcMillis(1),
      ),
    );
  }
  await setup.db.transaction([{ sql: `UPDATE loans SET is_archived = 1 WHERE id = 'loan-c'` }]);
  const due = await listWaitingEntries(setup.db, {
    scope: { kind: 'all' },
    dueBy: TODAY,
    kinds: null,
    accountId: null,
  });
  const steps = ['loan-1', 'loan-b', 'loan-c'].flatMap((id) => {
    const row = due.find((one) => one.loanId === id);
    return (row && loanStepOf(row, TODAY, null)) ?? [];
  });
  expect(steps).toHaveLength(3);
  const onHeldBack = vi.fn();
  const loans = {
    steps,
    today: TODAY,
    scope: { kind: 'all' },
    dueBy: TODAY,
    originalDay: false,
    eligible: () => true,
    onHeldBack,
  } as const;
  const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(setup.database) });
  const held: (() => void)[] = [];
  setup.disk.held = held;
  const run = await act(async () => {
    const running = result.current.mutateAsync({ plans: [], fields: ['status'], loans });
    await waitFor(() => {
      expect(held).toHaveLength(1);
    });
    held[0]?.();
    await waitFor(() => {
      expect(held).toHaveLength(2);
    });
    const elsewhere = await payLoan(
      setup.db,
      {
        loanId: 'loan-b' as LoanId,
        seen: null,
        amount: 25000,
        date: TODAY,
        today: TODAY,
        accountId: null,
        paying: steps[1]?.rowId ?? null,
        exact: true,
      },
      envAt(5),
    );
    if (!elsewhere.ok) throw new Error('refused');
    await setup.db.transaction(elsewhere.value.statements);
    held[1]?.();
    return running;
  });
  expect(run.loanUndos?.map((undo) => undo.created.map((row) => row.id)).flat()).toHaveLength(1);
  expect(run.loanRefused).toBe(1);
  expect(run.loanUnchecked).toBe(false);
  expect(onHeldBack.mock.calls).toEqual([[null]]);
  const paid = await setup.db.query<{ loan_id: string }>(
    `SELECT loan_id FROM entries WHERE kind = 'loan-payment' AND status = 'posted' ORDER BY loan_id`,
  );
  expect(paid.map((row) => row.loan_id)).toEqual(['loan-1', 'loan-b']);
});

it('the statements of one payment change nothing when they run a second time', async () => {
  const setup = await setUp();
  const plan = await payLoan(
    setup.db,
    {
      loanId: LOAN,
      seen: null,
      amount: 20000,
      date: TODAY,
      today: TODAY,
      accountId: null,
      paying: setup.first.id,
    },
    envAt(5),
  );
  if (!plan.ok) throw new Error('refused');
  const rows = () =>
    setup.db.query('SELECT id, status, amount, updated_at FROM entries ORDER BY id');
  await setup.db.transaction(plan.value.statements);
  const once = await rows();
  await setup.db.transaction(plan.value.statements);
  expect(await rows()).toEqual(once);
  expect(await setup.payments()).toEqual([20000]);
  expect(await setup.waiting()).toEqual([25000, 25000, 30000]);
});

describe('A write that does not listen for late results', () => {
  const statement = { sql: `UPDATE loans SET name = 'New' WHERE id = ?`, params: [LOAN] };
  const nameOf = async (setup: Setup) =>
    (await setup.db.query<{ name: string }>('SELECT name FROM loans'))[0]?.name;

  it('gives what afterWrite made of it, and runs nothing after a kept save', async () => {
    const setup = await setUp();
    const after = vi.fn(() => Promise.resolve('checked'));
    const { result } = renderHook(
      () =>
        useReadThenWrite<string, string>(
          (_client, input) =>
            Promise.resolve({
              key: saveKeys.loanAction(input),
              statements: [statement],
              result: 'planned',
            }),
          [],
          after,
        ),
      { wrapper: wrapperFor(setup.database) },
    );
    expect(await act(() => result.current.mutateAsync('one'))).toBe('checked');
    expect(after).toHaveBeenCalledTimes(1);
    await setup.db.transaction([{ sql: `UPDATE loans SET name = 'Old'` }]);
    setup.disk.failing = true;
    const error = await act(() =>
      result.current.mutateAsync('two').catch((caught: unknown) => caught),
    );
    expect(isRetryingSave(error)).toBe(true);
    await recover(setup);
    expect(await nameOf(setup)).toBe('New');
    expect(after).toHaveBeenCalledTimes(1);
  });
});
