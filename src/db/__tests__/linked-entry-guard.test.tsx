import {
  type CategoryId,
  type CurrencyCode,
  type Entry,
  type EntryId,
  type LearnResult,
  type Loan,
  type SavedTitleId,
  utcMillis,
} from '@/domain';
import { lateRefusalText, PAYMENT_NOT_RECORDED_TEXT } from '@/domain/loans/loan-pay-text';
import { isRetryingSave } from '@/shared/lib/retrying-save';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Statement } from '../client/db-client';
import { useSaveEntry } from '../hooks/use-entries';
import { usePayLoan } from '../hooks/use-loan-actions';
import { loanRow } from '../testing/loan-fixture';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp, TODAY } from './installment-race-setup';
import { date, INSTALLMENTS, LOAN } from './loan-action-setup';

const paid = (id: string, amount: number, over: Partial<Entry> = {}): Entry =>
  loanRow(id, LOAN, 'loan-payment', amount, { direction: 'inflow', occurredOn: TODAY, ...over });

const NEXT = paid('next-1', 30000, { status: 'scheduled', occurredOn: date('2027-02-20') });
const TITLE = {
  id: 'rule-1' as SavedTitleId,
  pattern: 'Sam pays',
  matchMode: 'exact',
  categoryId: 'old' as CategoryId,
  subcategoryId: null,
  sortOrder: 0,
  createdAt: utcMillis(1),
} as const;

async function start(loan: Partial<Loan> = INSTALLMENTS) {
  const s = await setUp(undefined, loan);
  const { tracker } = s.database;
  const { result, unmount } = renderHook(() => ({ save: useSaveEntry(), pay: usePayLoan() }), {
    wrapper: wrapperFor(s.database),
  });
  const save = (entry: Entry, over: { next?: Entry[]; learned?: LearnResult } = {}) =>
    result.current.save.mutateAsync({
      entry,
      isNew: true,
      next: over.next ?? [],
      learned: over.learned ?? null,
      writes: [
        {
          type: 'loan-pay',
          loanId: LOAN,
          amount: entry.amount,
          date: TODAY,
          today: TODAY,
          accountId: null,
        },
      ],
    });
  /** Presses while storage fails; `settled` is what the kept error answers, once it does. */
  const kept = async (press: () => Promise<unknown>) => {
    const was = s.disk.failing;
    s.disk.failing = true;
    let error: unknown;
    await act(async () => {
      error = await press().catch((one: unknown) => one);
    });
    s.disk.failing = was;
    if (!isRetryingSave(error)) throw new Error('not kept', { cause: error });
    const kept = error;
    const answer: { settled?: boolean; why?: string | null } = {};
    void error.settled.then((saved) => {
      answer.settled = saved;
      answer.why = kept.whyNot();
    });
    return answer;
  };
  return {
    ...s,
    tracker,
    unmount,
    save,
    kept,
    link: (id: string, amount: number) => save(paid(id, amount)),
    pay: (amount: number) =>
      result.current.pay.mutateAsync({
        loanId: LOAN,
        seen: null,
        amount,
        date: TODAY,
        today: TODAY,
        accountId: null,
        paying: null,
      }),
    flush: () => act(() => tracker.flush()),
    change: (sql: string, ...params: (string | number)[]) =>
      s.db.transaction([{ sql, params }] satisfies Statement[]),
    ids: async () =>
      (
        await s.db.query<{ id: string }>(
          "SELECT id FROM entries WHERE id IN ('new-1', 'next-1') ORDER BY id",
        )
      ).map((row) => row.id),
    titles: async () => (await s.db.query('SELECT id FROM saved_titles')).length,
  };
}

const learned: LearnResult = { action: 'create', title: TITLE };

describe('a new Entry linked to a Loan of 1,000.00', () => {
  it('is refused at the press when it is more than what is left', async () => {
    const s = await start();
    await act(() => s.pay(50000));
    await act(() =>
      expect(s.link('new-1', 60000)).rejects.toMatchObject({ reason: 'above-remaining' }),
    );
    expect(await s.payments()).toEqual([50000]);
  });

  it('held back by the guard is never counted as saved, and says why, also after the screen closed', async () => {
    const s = await start();
    await s.kept(() => s.pay(50000));
    const answer = await s.kept(() => s.link('new-1', 60000));
    s.unmount();
    await s.flush();
    await waitFor(() => {
      expect(answer.settled).toBe(false);
    });
    // The reason is there when `settled` answers.
    expect(answer.why).toBe(lateRefusalText('above-remaining'));
    expect(await s.payments()).toEqual([50000]);
    expect(await s.ids()).toEqual([]);
    expect(s.tracker.getState().unsavedCount).toBe(0);
  });

  it('that waited and still fits is written, and the Installments follow', async () => {
    const s = await start();
    await s.kept(() => s.pay(50000));
    const answer = await s.kept(() => s.link('new-1', 30000));
    await s.flush();
    await waitFor(() => {
      expect(answer.settled).toBe(true);
    });
    expect(await s.payments()).toEqual([30000, 50000]);
    expect(await s.waiting()).toEqual([20000]);
  });

  it('answers `settled` only after the check', async () => {
    const s = await start();
    const answer = await s.kept(() => s.link('new-1', 30000));
    const real = s.db.query.bind(s.db);
    const query = vi.spyOn(s.db, 'query');
    let go: () => void = () => undefined;
    const open = new Promise<void>((resolve) => {
      go = resolve;
    });
    query.mockImplementationOnce(async (sql, params) => {
      await open;
      return real(sql, params);
    });
    await s.flush();
    expect(await s.ids()).toEqual(['new-1']);
    expect(query).toHaveBeenCalled();
    expect(answer.settled).toBeUndefined();
    go();
    await waitFor(() => {
      expect(answer.settled).toBe(true);
    });
  });

  it('saved in the same moment as a payment is refused while the press is open', async () => {
    const s = await start();
    const held: (() => void)[] = [];
    s.disk.held = held;
    await act(async () => {
      const one = s.pay(50000);
      await waitFor(() => {
        expect(held).toHaveLength(1);
      });
      const two = s.link('new-1', 60000).catch((error: unknown) => error);
      await waitFor(() => {
        expect(s.tracker.getState().unsavedCount).toBe(2);
      });
      s.disk.held = null;
      held[0]?.();
      await one;
      expect(await two).toMatchObject({ reason: 'above-remaining' });
    });
    expect(await s.payments()).toEqual([50000]);
  });

  it('kept a second time when it is planned again answers once that one is written', async () => {
    const s = await start();
    const answer = await s.kept(() => s.link('new-1', 30000));
    await act(() => s.pay(50000).catch(() => undefined));
    // The payment flushed the kept one too: whichever came second was planned again.
    await s.flush();
    await waitFor(() => {
      expect(answer.settled).toBe(true);
    });
    expect(await s.payments()).toEqual([30000, 50000]);
    expect(await s.waiting()).toEqual([20000]);
  });

  it('replaced by a newer copy answers false for the older one', async () => {
    const s = await start();
    const older = await s.kept(() => s.link('new-1', 30000));
    const newer = await s.kept(() => s.link('new-1', 40000));
    await s.flush();
    await waitFor(() => {
      expect([older.settled, newer.settled]).toEqual([false, true]);
    });
    expect(await s.payments()).toEqual([40000]);
  });
});

describe('a linked Entry whose answer was lost', () => {
  /** Written, answer lost; `between` runs before it is sent again. */
  async function lost(amount: number, between?: (s: Awaited<ReturnType<typeof start>>) => unknown) {
    const s = await start();
    const real = s.db.transaction.bind(s.db);
    vi.spyOn(s.db, 'transaction').mockImplementationOnce(async (statements) => {
      await real(statements);
      throw new Error('answer lost');
    });
    let error: unknown;
    await act(async () => {
      error = await s
        .save(paid('new-1', amount), { next: [NEXT], learned })
        .catch((one: unknown) => one);
    });
    if (!isRetryingSave(error)) throw new Error('not kept', { cause: error });
    await between?.(s);
    await s.flush();
    expect(await error.settled).toBe(true);
    expect(s.tracker.getState().unsavedCount).toBe(0);
    expect(await s.payments()).toEqual([amount]);
    expect(await s.ids()).toEqual(['new-1', 'next-1']);
    expect(await s.titles()).toBe(1);
    return s;
  }

  it('is stored once, not refused because of its own row', async () => {
    // 600.00 of 1,000.00: with its own row counted, only 400.00 is left.
    const s = await lost(60000);
    expect((await s.waiting()).sort()).toEqual([15000, 25000, 30000]);
  });

  it('moves no Installment again that was changed by hand in between', async () => {
    // April is the Installment this write trimmed; January is paid and gone.
    const s = await lost(30000, ({ change }) =>
      change(
        `UPDATE entries SET amount = 11100, updated_at = updated_at + 1
         WHERE status = 'scheduled' AND occurred_on = ?`,
        '2027-04-10',
      ),
    );
    expect((await s.waiting()).sort()).toEqual([11100, 25000, 25000, 30000]);
  });
});

describe('the Loan changed while the linked Entry waits', () => {
  const bump = 'updated_at = updated_at + 1';
  it.each([
    ['archived', `UPDATE loans SET is_archived = 1, ${bump}`, lateRefusalText('archived')],
    ['side', `UPDATE loans SET direction = 'borrowed', ${bump}`, PAYMENT_NOT_RECORDED_TEXT],
    ['currency', `UPDATE loans SET currency = 'USD', ${bump}`, PAYMENT_NOT_RECORDED_TEXT],
    ['deleted', 'DELETE FROM loans', lateRefusalText('gone')],
  ])('%s: nothing of it is stored, and the reason is told', async (_, sql, told) => {
    const s = await start();
    const answer = await s.kept(() => s.save(paid('new-1', 30000), { next: [NEXT], learned }));
    await s.change(sql);
    await s.flush();
    await waitFor(() => {
      expect(answer.settled).toBe(false);
    });
    expect(answer.why).toBe(told);
    expect(await s.ids()).toEqual([]);
    expect(await s.titles()).toBe(0);
    expect(s.tracker.getState().unsavedCount).toBe(0);
  });

  it('another side already at the press: refused as not recorded', async () => {
    const s = await start();
    const other = paid('new-1', 30000, { currency: 'USD' as CurrencyCode });
    await act(() => expect(s.save(other)).rejects.toMatchObject({ reason: 'not-recorded' }));
    expect(await s.ids()).toEqual([]);
  });

  it('only renamed: stored with all its parts, once', async () => {
    const s = await start();
    const answer = await s.kept(() => s.save(paid('new-1', 30000), { next: [NEXT], learned }));
    await s.change(`UPDATE loans SET name = 'Sam', ${bump}`);
    await s.flush();
    await waitFor(() => {
      expect(answer.settled).toBe(true);
    });
    expect(await s.ids()).toEqual(['new-1', 'next-1']);
    expect(await s.titles()).toBe(1);
  });

  it('another counted Category: stored with the one the Loan has now', async () => {
    const s = await start();
    const old = { categoryId: 'old' as CategoryId };
    const answer = await s.kept(() =>
      s.save(paid('new-1', 30000, old), { next: [{ ...NEXT, ...old }] }),
    );
    await s.change(`UPDATE loans SET counted_category_id = 'new', ${bump}`);
    await s.flush();
    await waitFor(() => {
      expect(answer.settled).toBe(true);
    });
    const rows = await s.db.query<{ category_id: string }>(
      "SELECT category_id FROM entries WHERE id IN ('new-1', 'next-1')",
    );
    expect(rows.map((row) => row.category_id)).toEqual(['new', 'new']);
  });

  it('a held-back Repeat with a learned Saved Title stores none of its parts', async () => {
    const s = await start();
    await s.kept(() => s.pay(50000));
    const answer = await s.kept(() => s.save(paid('new-1', 60000), { next: [NEXT], learned }));
    await s.flush();
    await waitFor(() => {
      expect(answer.settled).toBe(false);
    });
    expect(await s.ids()).toEqual([]);
    expect(await s.titles()).toBe(0);
    expect(await s.payments()).toEqual([50000]);
  });
});

it('a check that keeps failing is thrown as unchecked, and the row stands', async () => {
  const s = await start();
  const real = s.db.query.bind(s.db);
  const query = vi.spyOn(s.db, 'query');
  query.mockImplementation((sql, params) =>
    sql.includes('delete_markers') ? Promise.reject(new Error('busy')) : real(sql, params),
  );
  await act(() =>
    expect(s.link('new-1', 30000)).rejects.toThrow('Saved, but the check after it failed.'),
  );
  query.mockRestore();
  expect(await s.payments()).toEqual([30000]);
});

it('a plain Entry reads nothing and is one write of one statement', async () => {
  const s = await start();
  const query = vi.spyOn(s.db, 'query');
  const transaction = vi.spyOn(s.db, 'transaction');
  const { result } = renderHook(() => useSaveEntry(), { wrapper: wrapperFor(s.database) });
  await act(() =>
    result.current.mutateAsync({
      entry: testEntry({ id: 'plain' as EntryId, createdAt: utcMillis(1) }),
      isNew: true,
      next: [],
      learned: null,
    }),
  );
  expect(query).not.toHaveBeenCalled();
  expect(transaction.mock.calls.map(([statements]) => statements.length)).toEqual([1]);
});
