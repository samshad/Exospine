import {
  type Entry,
  type EntryId,
  type LoanWriteRequest,
  type MinorUnits,
  type UtcMillis,
  utcMillis,
} from '@/domain';
import { lateChangeRefusalText, lateRefusalText } from '@/domain/loans/loan-pay-text';
import { isRetryingSave } from '@/shared/lib/retrying-save';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useSaveEntry } from '../hooks/use-entries';
import { usePayLoan } from '../hooks/use-loan-actions';
import { useSaveLoan } from '../hooks/use-save-loan';
import { createAccountStatements } from '../repositories/accounts-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { getLoan } from '../repositories/loans-repository';
import { testAccount } from '../testing/account-fixture';
import { failReads } from '../testing/fail-reads';
import { loanRow, testLoan } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp, TODAY } from './installment-race-setup';
import { date, INSTALLMENTS, LOAN } from './loan-action-setup';

const FIELDS = [
  'accountId',
  'categoryId',
  'subcategoryId',
  'kind',
  'amount',
  'title',
  'loanId',
] as const;
const m = (amount: number) => amount as MinorUnits;
const paid = (id: string, amount: number, over: Partial<Entry> = {}): Entry =>
  loanRow(id, LOAN, 'loan-payment', amount, { direction: 'inflow', occurredOn: TODAY, ...over });

/** A Loan of 1,000.00 with p1 and p2 paid, 100.00 each, and `plain`, an unlinked Entry of 300.00. */
async function start() {
  const s = await setUp();
  const { tracker } = s.database;
  const { result, unmount } = renderHook(
    () => ({ save: useSaveEntry(), pay: usePayLoan(), loan: useSaveLoan() }),
    { wrapper: wrapperFor(s.database) },
  );
  const pay = (amount: number) =>
    result.current.pay.mutateAsync({
      loanId: LOAN,
      seen: null,
      amount,
      date: TODAY,
      today: TODAY,
      accountId: null,
      paying: null,
    });
  await act(() => pay(20000));
  await s.db.transaction([
    ...createAccountStatements(testAccount(), null, utcMillis(1)),
    { sql: "DELETE FROM entries WHERE kind = 'loan-payment' AND status = 'posted'", params: [] },
    createEntryStatement(paid('p1', 10000)),
    createEntryStatement(paid('p2', 10000)),
    createEntryStatement(
      paid('plain', 30000, { kind: 'standard', loanId: null, accountId: testAccount().id }),
    ),
  ]);
  const row = async (id: string) => getEntry(s.db, id as EntryId);
  const send = async (id: string, over: Partial<Entry>, link: boolean, seen?: UtcMillis) => {
    const stored = (await row(id)) ?? paid(id, 1);
    const entry = { ...stored, ...over, updatedAt: utcMillis(Date.now()) };
    const request: LoanWriteRequest = link
      ? {
          type: 'loan-pay',
          loanId: LOAN,
          amount: entry.amount,
          date: TODAY,
          today: TODAY,
          accountId: entry.accountId,
        }
      : { type: 'loan-follow', loanId: LOAN, stored, next: entry };
    return result.current.save.mutateAsync({
      entry,
      isNew: false,
      fields: FIELDS,
      seen: seen ?? stored.updatedAt,
      next: [],
      learned: null,
      writes: [request],
    });
  };
  /** Presses while storage fails; `settled` and `why` are what the kept error answers later. */
  const kept = async (press: () => Promise<unknown>) => {
    s.disk.failing = true;
    let error: unknown;
    await act(async () => {
      error = await press().catch((one: unknown) => one);
    });
    s.disk.failing = false;
    if (!isRetryingSave(error)) throw new Error('not kept', { cause: error });
    const held = error;
    const answer: { settled?: boolean; why?: string | null; unchecked?: true } = {};
    void held.unchecked?.then(() => (answer.unchecked = true));
    void held.settled.then((saved) => {
      answer.why = held.whyNot();
      answer.settled = saved;
    });
    return answer;
  };
  const settled = (answer: { settled?: boolean }, saved: boolean) =>
    waitFor(() => {
      expect(answer.settled).toBe(saved);
    });
  return {
    ...s,
    tracker,
    unmount,
    pay,
    kept,
    settled,
    row,
    change: (id: string, amount: number, seen?: UtcMillis) =>
      send(id, { amount: m(amount) }, false, seen),
    link: (id: string, over: Partial<Entry> = {}) =>
      send(id, { kind: 'loan-payment', loanId: LOAN, ...over }, true),
    /** A new Entry of 300.00, paid from the Account and linked. */
    add: async () => {
      const entry = paid('new', 30000, { accountId: testAccount().id });
      const { amount, accountId } = entry;
      const pay = { loanId: LOAN, amount, date: TODAY, today: TODAY, accountId } as const;
      return result.current.save.mutateAsync({
        entry,
        isNew: true,
        next: [],
        learned: null,
        writes: [{ type: 'loan-pay', ...pay }],
      });
    },
    /** One more unlinked Entry on the Account. */
    addPlain: (id: string, amount: number) =>
      s.db.transaction([
        createEntryStatement(
          paid(id, amount, { kind: 'standard', loanId: null, accountId: testAccount().id }),
        ),
      ]),
    editLoan: () =>
      result.current.loan.mutateAsync({
        loan: testLoan({ ...INSTALLMENTS, installmentCount: 8 }),
        startOn: date('2026-12-01'),
      }),
    plainEdit: async (id: string, title: string) => {
      const stored = (await row(id)) ?? paid(id, 1);
      return result.current.save.mutateAsync({
        entry: { ...stored, title, updatedAt: utcMillis(Date.now()) },
        isNew: false,
        fields: ['title'],
        seen: stored.updatedAt,
        next: [],
        learned: null,
      });
    },
    flush: () => act(() => tracker.flush()),
    /** What is left, and what the waiting Installments add up to. */
    money: async () => [
      (await getLoan(s.db, LOAN))?.remaining,
      (await s.waiting()).reduce((sum, one) => sum + one, 0),
    ],
    sql: (sql: string, ...params: (string | number)[]) => s.db.transaction([{ sql, params }]),
  };
}

const NOT_SAVED = 'Your change to this payment was not saved.';
const TOO_MUCH = `${NOT_SAVED} It is more than what is left on this loan.`;

describe('a changed payment on a Loan', () => {
  it('two that wait: the Installments equal what is left', async () => {
    const s = await start();
    expect(await s.money()).toEqual([80000, 80000]);
    const one = await s.kept(() => s.change('p1', 15000));
    const two = await s.kept(() => s.change('p2', 15000));
    await s.flush();
    await s.settled(one, true);
    await s.settled(two, true);
    expect(await s.money()).toEqual([70000, 70000]);
  });

  it('that waits behind an edit of the Loan: the Installments equal what is left', async () => {
    const s = await start();
    await s.kept(() => s.editLoan());
    const two = await s.kept(() => s.change('p1', 15000));
    await s.flush();
    await s.settled(two, true);
    expect(await s.money()).toEqual([75000, 75000]);
  });

  it('two that wait and together pay more than the Loan: the second is refused, never counted as saved', async () => {
    const s = await start();
    const one = await s.kept(() => s.change('p1', 60000));
    const two = await s.kept(() => s.change('p2', 60000));
    s.unmount();
    await s.flush();
    await s.settled(one, true);
    await s.settled(two, false);
    expect(two.why).toBe(TOO_MUCH);
    expect(await s.payments()).toEqual([10000, 60000]);
    expect(await s.money()).toEqual([30000, 30000]);
    expect(s.tracker.getState().unsavedCount).toBe(0);
  });

  it('is refused at the press when it is more than what is left, and says it is a change', async () => {
    const s = await start();
    await act(() =>
      expect(s.change('p1', 90001)).rejects.toMatchObject({
        reason: 'above-remaining',
        ofChange: true,
      }),
    );
    expect(await s.payments()).toEqual([10000, 10000]);
  });

  it('changed again after a waiting one, in the same tab: the last one stands', async () => {
    const s = await start();
    const one = await s.kept(() => s.change('p1', 15000));
    const two = await s.kept(() => s.change('p1', 20000));
    await s.flush();
    await s.settled(two, true);
    await s.settled(one, false);
    expect(await s.payments()).toEqual([10000, 20000]);
    expect(await s.money()).toEqual([70000, 70000]);
  });

  it.each([
    ['another change', (s: Awaited<ReturnType<typeof start>>) => s.change('p1', 15000)],
    ['a plain edit', (s: Awaited<ReturnType<typeof start>>) => s.plainEdit('p1', 'Sam')],
  ])('beside %s of the same row that is being written: the last one stands', async (_, first) => {
    const s = await start();
    const held: (() => void)[] = [];
    await act(async () => {
      s.disk.held = held;
      const one = first(s);
      await waitFor(() => {
        expect(held).toHaveLength(1);
      });
      const two = s.change('p1', 20000);
      // Planned on the row as it was, and waiting behind the first.
      await new Promise((resolve) => setTimeout(resolve, 50));
      s.disk.held = null;
      held[0]?.();
      await Promise.all([one, two]);
    });
    expect(await s.payments()).toEqual([10000, 20000]);
    expect(await s.money()).toEqual([70000, 70000]);
  });

  it('never overwrites a later one that landed while it was planned again', async () => {
    const s = await start();
    const one = await s.kept(() => s.change('p1', 15000));
    await s.sql('UPDATE loans SET updated_at = updated_at + 1');
    failReads(s.database.client, 'FROM accounts');
    const flushed = s.flush();
    await new Promise((resolve) => setTimeout(resolve, 100));
    await act(() => s.change('p1', 20000));
    await flushed;
    await s.settled(one, false);
    expect(await s.payments()).toEqual([10000, 20000]);
    expect(await s.money()).toEqual([70000, 70000]);
  });

  it('fits when the first change of the same row lands while it is planned', async () => {
    const s = await start();
    const held: (() => void)[] = [];
    await act(async () => {
      s.disk.held = held;
      const one = s.change('p1', 60000);
      await waitFor(() => {
        expect(held).toHaveLength(1);
      });
      s.disk.held = null;
      const { client } = s.database;
      const query = client.query.bind(client);
      const read = vi.spyOn(client, 'query').mockImplementation(async (sql, params) => {
        const rows = await query(sql, params);
        if (sql.includes('FROM entries WHERE id = ?')) {
          read.mockRestore();
          held[0]?.();
          await one;
        }
        return rows;
      });
      await s.change('p1', 70000);
    });
    expect(await s.payments()).toEqual([10000, 70000]);
    expect(await s.money()).toEqual([20000, 20000]);
  });

  it('keeps the Subcategory that its payment has', async () => {
    const s = await start();
    await s.sql("UPDATE entries SET category_id = 'c', subcategory_id = 'sub' WHERE id = 'p1'");
    await act(() => s.change('p1', 15000));
    expect(await s.row('p1')).toMatchObject({
      amount: 15000,
      categoryId: 'c',
      subcategoryId: 'sub',
    });
  });

  it('held back by every other change of the Loan is refused in the end, and nothing is stored', async () => {
    const s = await start();
    const one = await s.kept(() => s.change('p1', 15000));
    const real = s.db.transaction.bind(s.db);
    const bump = { sql: 'UPDATE loans SET updated_at = updated_at + 1', params: [] };
    vi.spyOn(s.db, 'transaction').mockImplementation(async (statements) => {
      await real([bump]);
      await real(statements);
    });
    await s.flush();
    await s.settled(one, false);
    expect(one.why).toBe(NOT_SAVED);
    expect(await s.payments()).toEqual([10000, 10000]);
    expect(await s.money()).toEqual([80000, 80000]);
  });

  it('held back, and told as unchecked, is never written after that', async () => {
    const s = await start();
    const one = await s.kept(() => s.change('p1', 15000));
    await s.sql('UPDATE loans SET updated_at = updated_at + 1');
    failReads(s.database.client, 'AS n FROM entries e', 3);
    await s.flush();
    await waitFor(
      () => {
        expect(one.unchecked).toBe(true);
      },
      { timeout: 4000 },
    );
    await act(() => s.tracker.finish());
    await s.settled(one, false);
    expect(await s.payments()).toEqual([10000, 10000]);
    expect(await s.money()).toEqual([80000, 80000]);
  });

  it('that somebody else changed since the editor opened is refused, not overwritten', async () => {
    const s = await start();
    const seen = (await s.row('p1'))?.updatedAt;
    await s.sql("UPDATE entries SET amount = 12000, updated_at = updated_at + 1 WHERE id = 'p1'");
    await act(() =>
      expect(s.change('p1', 15000, seen)).rejects.toMatchObject({ reason: 'not-recorded' }),
    );
    expect(await s.payments()).toEqual([10000, 12000]);
  });

  it('that somebody else changed while it waits is never written, and is told as unchecked', async () => {
    const s = await start();
    const one = await s.kept(() => s.change('p1', 15000));
    await s.sql("UPDATE entries SET amount = 12000, updated_at = updated_at + 1 WHERE id = 'p1'");
    await s.flush();
    await s.settled(one, false);
    expect(one.unchecked).toBe(true);
    expect(await s.payments()).toEqual([10000, 12000]);
  });

  it('whose row was deleted while it waits stays deleted', async () => {
    const s = await start();
    const one = await s.kept(() => s.change('p1', 15000));
    await s.sql("DELETE FROM entries WHERE id = 'p1'");
    await s.flush();
    await s.settled(one, false);
    expect(one.why).toBe(NOT_SAVED);
    expect(await s.payments()).toEqual([10000]);
  });
});

/** Written, but the answer is lost; gives the error that kept it. */
async function loseAnswer(s: Awaited<ReturnType<typeof start>>, press: () => Promise<unknown>) {
  const real = s.db.transaction.bind(s.db);
  vi.spyOn(s.db, 'transaction').mockImplementationOnce(async (statements) => {
    await real(statements);
    throw new Error('answer lost');
  });
  let error: unknown;
  await act(async () => {
    error = await press().catch((one: unknown) => one);
  });
  if (!isRetryingSave(error)) throw new Error('not kept', { cause: error });
  return error;
}

/** The same, and then sent again. */
async function lost(s: Awaited<ReturnType<typeof start>>, press: () => Promise<unknown>) {
  const error = await loseAnswer(s, press);
  await s.flush();
  expect(await error.settled).toBe(true);
  expect(s.tracker.getState().unsavedCount).toBe(0);
}

describe('an answer that was lost', () => {
  it('of a change: stored once, the Installments moved once', async () => {
    const s = await start();
    await lost(s, () => s.change('p1', 60000));
    expect(await s.payments()).toEqual([10000, 60000]);
    expect(await s.money()).toEqual([30000, 30000]);
  });

  it('of a change, then changed again from the same editor: the last one stands', async () => {
    const s = await start();
    const seen = (await s.row('p1'))?.updatedAt;
    await loseAnswer(s, () => s.change('p1', 15000, seen));
    await act(() => s.change('p1', 20000, seen));
    await s.flush();
    expect(s.tracker.getState().unsavedCount).toBe(0);
    expect(await s.payments()).toEqual([10000, 20000]);
    expect(await s.money()).toEqual([70000, 70000]);
  });

  it('of a link: stored once, the Installments moved once', async () => {
    const s = await start();
    await lost(s, () => s.link('plain'));
    expect(await s.payments()).toEqual([10000, 10000, 30000]);
    expect(await s.money()).toEqual([50000, 50000]);
  });
});

describe('a link put on a stored Entry', () => {
  it('beside a payment that waits, still fits: linked, the Installments follow', async () => {
    const s = await start();
    await s.kept(() => s.pay(40000));
    const one = await s.kept(() => s.link('plain'));
    await s.flush();
    await s.settled(one, true);
    expect(await s.money()).toEqual([10000, 10000]);
  });

  it('beside a payment that waits, no longer fits: refused, and the Entry stays as it was', async () => {
    const s = await start();
    await s.kept(() => s.pay(60000));
    const one = await s.kept(() => s.link('plain', { title: 'new' }));
    await s.flush();
    await s.settled(one, false);
    expect(one.why).toBe(TOO_MUCH);
    expect(await s.row('plain')).toMatchObject({ loanId: null, kind: 'standard' });
    expect((await s.row('plain'))?.title).not.toBe('new');
    expect(await s.money()).toEqual([20000, 20000]);
  });
});

describe('two links that wait', () => {
  it('both fit: both linked, the Installments follow', async () => {
    const s = await start();
    await s.addPlain('second', 20000);
    const one = await s.kept(() => s.link('plain'));
    const two = await s.kept(() => s.link('second'));
    await s.flush();
    await s.settled(one, true);
    await s.settled(two, true);
    expect(await s.payments()).toEqual([10000, 10000, 20000, 30000]);
    expect(await s.money()).toEqual([30000, 30000]);
  });

  it('together more than the Loan: the second is refused and stays unlinked', async () => {
    const s = await start();
    await s.addPlain('second', 60000);
    const one = await s.kept(() => s.link('plain'));
    const two = await s.kept(() => s.link('second'));
    await s.flush();
    await s.settled(one, true);
    await s.settled(two, false);
    expect(two.why).toBe(TOO_MUCH);
    expect(await s.row('second')).toMatchObject({ loanId: null, kind: 'standard' });
    expect(await s.money()).toEqual([50000, 50000]);
  });
});

const ACCOUNT_CHANGES: [string, string, boolean][] = [
  ['closed', "UPDATE accounts SET is_closed = 1 WHERE id = 'acc-1'", false],
  ['deleted', "DELETE FROM accounts WHERE id = 'acc-1'", false],
  ['fine', "UPDATE accounts SET name = 'Purse' WHERE id = 'acc-1'", true],
];

describe('the Account of a payment that waits', () => {
  it.each(ACCOUNT_CHANGES)('%s: a new linked Entry', async (_, sql, stands) => {
    const s = await start();
    const one = await s.kept(() => s.add());
    await s.sql(sql);
    await s.flush();
    await s.settled(one, stands);
    expect((await s.row('new'))?.loanId).toBe(stands ? LOAN : undefined);
    expect(await s.money()).toEqual(stands ? [50000, 50000] : [80000, 80000]);
    if (!stands) expect(one.why).toBe(lateRefusalText('account'));
  });

  it.each(ACCOUNT_CHANGES)('%s: a new link on a stored Entry', async (_, sql, stands) => {
    const s = await start();
    const one = await s.kept(() => s.link('plain'));
    await s.sql(sql);
    await s.flush();
    await s.settled(one, stands);
    expect((await s.row('plain'))?.loanId).toBe(stands ? LOAN : null);
    if (!stands) expect(one.why).toBe(lateChangeRefusalText('account'));
  });
});
