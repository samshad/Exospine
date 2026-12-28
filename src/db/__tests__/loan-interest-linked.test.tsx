/** Linking an Entry to a Loan and editing a payment write the interest and its Category. */
import {
  type CategoryId,
  type Entry,
  type EntryId,
  type LoanWriteRequest,
  utcMillis,
} from '@/domain';
import { isRetryingSave } from '@/shared/lib/retrying-save';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DbClient } from '../client/db-client';
import { useSaveEntry } from '../hooks/use-entries';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { payLoan } from '../repositories/loan-actions-repository';
import { saveLinked, saveLinkedEdit } from '../repositories/loan-write-request';
import { loanRow } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp, TODAY } from './installment-race-setup';
import {
  ACCOUNT,
  AT_880,
  BANK,
  envAt,
  interestSeed,
  lastWaiting,
  LOAN,
  openInterestLoan,
} from './loan-action-setup';

const FEES = 'fees' as CategoryId;
let client: DbClient;
afterEach(async () => {
  await client.close();
});

const entryOf = (id: string, amount: number, over: Partial<Entry> = {}): Entry =>
  loanRow(id, LOAN, 'loan-payment', amount, {
    direction: 'inflow',
    occurredOn: TODAY,
    accountId: ACCOUNT,
    updatedAt: utcMillis(100),
    ...over,
  });

/** An imported line under "fees", with no Loan. */
const imported = (over: Partial<Entry> = {}) =>
  entryOf('line', 88000, { kind: 'standard', loanId: null, categoryId: FEES, ...over });

const payRequest = (interest?: number, chosen?: CategoryId): LoanWriteRequest => ({
  type: 'loan-pay',
  loanId: LOAN,
  amount: 88000,
  ...(interest !== undefined && { interest }),
  ...(chosen !== undefined && { interestCategoryId: chosen }),
  date: TODAY,
  today: TODAY,
  accountId: ACCOUNT,
});

const rowOf = async (id: string) => {
  const row = await getEntry(client, id as EntryId);
  if (row === null) throw new Error(`no row ${id}`);
  return row;
};
const moneyOfRow = async (id: string) => {
  const row = await rowOf(id);
  return [row.amount, row.loanInterestAmount, row.categoryId];
};
const loanCategory = async () =>
  (await client.query<{ id: string | null }>('SELECT interest_category_id AS id FROM loans'))[0]
    ?.id;

/** Writes one linked save at the repository; the editor names `amount` only. */
async function send(request: LoanWriteRequest, entry: Entry, between?: () => Promise<unknown>) {
  const linked = { request, entry, next: [], learned: [], restsOn: () => true };
  // As the real editor, a link without interest names the Category too.
  const fields = [
    'amount',
    'kind',
    'loanId',
    ...(request.type === 'loan-pay' && request.interest === undefined
      ? (['categoryId'] as const)
      : []),
  ] as const;
  const outcome = await saveLinkedEdit(client, { ...linked, fields }, envAt(entry.updatedAt));
  await between?.();
  if (outcome.ok) await client.transaction(outcome.value.statements);
  return outcome.ok ? null : outcome.error;
}

async function link(interest?: number, chosen?: CategoryId, between?: () => Promise<unknown>) {
  await client.transaction([createEntryStatement(imported())]);
  const entry = imported({ kind: 'loan-payment', loanId: LOAN, updatedAt: utcMillis(200) });
  return send(payRequest(interest, chosen), entry, between);
}

/** A payment of the soonest Installment; gives its id. */
async function paid(amount: number, interest: number) {
  const input = { loanId: LOAN, seen: null, paying: null, accountId: ACCOUNT };
  const outcome = await payLoan(
    client,
    { ...input, amount, interest, date: TODAY, today: TODAY },
    envAt(100),
  );
  if (!outcome.ok) throw new Error(outcome.error);
  await client.transaction(outcome.value.statements);
  return outcome.value.undo.created[0]?.id ?? '';
}

/** Changes the stored payment `id`; `seen` is what the request says was stored. */
async function edit(
  id: string,
  over: Partial<Entry>,
  chosen?: CategoryId,
  seen?: Partial<Entry>,
  between?: () => Promise<unknown>,
) {
  const stored = await rowOf(id);
  const next = { ...stored, ...over, updatedAt: utcMillis(300) };
  const request: LoanWriteRequest = {
    type: 'loan-follow',
    loanId: LOAN,
    stored: { ...stored, ...seen },
    next,
    ...(chosen !== undefined && { interestCategoryId: chosen }),
  };
  return send(request, next, between);
}

const interestOf = (value: number) => value as Entry['loanInterestAmount'];
const money = (amount: number, interest: number | null) => ({
  amount: amount as Entry['amount'],
  loanInterestAmount: interest === null ? null : interestOf(interest),
});

describe('a link on an imported line', () => {
  it('pays the soonest Installment, the interest Category in place of the old one', async () => {
    client = await openInterestLoan();
    expect(await link(4667)).toBeNull();
    expect(await moneyOfRow('line')).toEqual([88000, 4667, BANK]);
    const waiting = await client.query(
      "SELECT occurred_on FROM entries WHERE status = 'scheduled' ORDER BY occurred_on",
    );
    expect(waiting).toHaveLength(11);
    expect(waiting[0]).toEqual({ occurred_on: '2027-02-10' });
  });

  it('without interest it has no Category', async () => {
    client = await openInterestLoan();
    expect(await link()).toBeNull();
    expect(await moneyOfRow('line')).toEqual([88000, null, null]);
  });

  const noCategory = () => openInterestLoan({ ...AT_880, interestCategoryId: null });

  it('gives a Loan its first interest Category', async () => {
    client = await noCategory();
    expect(await link(4667, BANK)).toBeNull();
    expect(await moneyOfRow('line')).toEqual([88000, 4667, BANK]);
    expect(await loanCategory()).toBe(BANK);
  });

  it('writes nothing when the chosen Category is deleted before the write', async () => {
    client = await noCategory();
    const gone = "DELETE FROM categories WHERE id = 'bank'";
    await link(4667, BANK, () => client.transaction([{ sql: gone, params: [] }]));
    expect(await moneyOfRow('line')).toEqual([88000, null, FEES]);
    expect(await loanCategory()).toBeNull();
  });
});

describe('an edited payment', () => {
  it.each([
    [86000, 4667, 88000, 4667, [88000, 2663], [88000, 4663]],
    [80000, 4667, 88000, 4667, [91337, null], [88000, 4663]],
    [150000, 4667, 88000, 4667, [26000, 4663], [88000, 4663]],
    [88000, 4667, 150000, 4667, [88000, 4663], [26000, 4663]],
    [88000, 4667, 92000, 8667, [88000, 4663], [88000, 4663]],
    [88000, 0, 88000, 4667, [88000, 9330], [88000, 4663]],
  ])('of %i with %i, changed to %i with %i', async (amount, interest, to, newInterest, a, b) => {
    client = await openInterestLoan();
    const id = await paid(amount, interest);
    const last = async () => {
      const row = await lastWaiting(client);
      return [row?.amount, row?.interest];
    };
    expect(await last()).toEqual(a);
    expect(await edit(id, money(to, newInterest))).toBeNull();
    expect(await last()).toEqual(b);
    expect(await moneyOfRow(id)).toEqual([to, newInterest, BANK]);
  });

  it.each([
    ['', {}],
    [', also when the request says it had none', { loanInterestAmount: null }],
  ])('with its interest cleared loses the Category%s', async (_, seen) => {
    client = await openInterestLoan();
    const id = await paid(88000, 4667);
    await client.transaction([{ sql: "UPDATE entries SET subcategory_id = 's'", params: [] }]);
    expect(await edit(id, money(88000, null), undefined, seen)).toBeNull();
    const row = await rowOf(id);
    expect([row.loanInterestAmount, row.categoryId, row.subcategoryId]).toEqual([null, null, null]);
    expect(await loanCategory()).toBe(BANK);
  });

  it('keeps its Subcategory under the same Category', async () => {
    client = await openInterestLoan();
    const id = await paid(88000, 4667);
    await client.transaction([{ sql: "UPDATE entries SET subcategory_id = 's'", params: [] }]);
    expect(await edit(id, money(88000, 5000))).toBeNull();
    expect((await rowOf(id)).subcategoryId).toBe('s');
  });

  const noCategory = () => openInterestLoan({ ...AT_880, interestCategoryId: null });

  it('gives a Loan its first interest Category', async () => {
    client = await noCategory();
    const id = await paid(88000, 0);
    expect(await edit(id, money(88000, 4667), BANK)).toBeNull();
    expect(await moneyOfRow(id)).toEqual([88000, 4667, BANK]);
    expect(await loanCategory()).toBe(BANK);
  });

  it('keeps the Category that the Loan has over a chosen one', async () => {
    client = await openInterestLoan();
    const id = await paid(88000, 0);
    expect(await edit(id, money(88000, 4667), FEES)).toBeNull();
    expect(await moneyOfRow(id)).toEqual([88000, 4667, BANK]);
    expect(await loanCategory()).toBe(BANK);
  });

  it('takes the Category the Loan got between the read and the write', async () => {
    client = await noCategory();
    const id = await paid(88000, 0);
    const press = (between?: () => Promise<unknown>) =>
      edit(id, money(88000, 4667), FEES, undefined, between);
    const elsewhere = "UPDATE loans SET interest_category_id = 'bank', updated_at = 200";
    expect(await press(() => client.transaction([{ sql: elsewhere, params: [] }]))).toBeNull();
    expect(await moneyOfRow(id)).toEqual([88000, null, null]);
    // Planned again, as a kept edit is.
    expect(await press()).toBeNull();
    expect(await moneyOfRow(id)).toEqual([88000, 4667, BANK]);
    expect(await loanCategory()).toBe(BANK);
  });

  it.each([
    ['none', undefined],
    ['one that is gone', 'gone' as CategoryId],
  ])('with interest and no Category anywhere (%s) is refused', async (_, chosen) => {
    client = await noCategory();
    const id = await paid(88000, 0);
    expect(await edit(id, money(88000, 4667), chosen)).toBe('interest-category-required');
    expect(await moneyOfRow(id)).toEqual([88000, null, null]);
  });
});

describe('a link of a repeating Entry on a Flexible Loan', () => {
  it('gives the next payment the same interest and Category', async () => {
    client = await openInterestLoan({
      ...AT_880,
      planKind: 'flexible',
      installmentCount: null,
      intervalCount: null,
      intervalUnit: null,
      firstDueDate: null,
      installmentPaymentAmount: null,
    });
    const pay = payRequest(4667) as Extract<LoanWriteRequest, { type: 'loan-pay' }>;
    const entry = entryOf('new', 88000);
    const next = [entryOf('next', 88000, { status: 'scheduled', scheduleKind: 'upcoming' })];
    const outcome = await saveLinked(client, { pay, entry, next, learned: [] }, envAt(100));
    if (!outcome.ok) throw new Error(outcome.error);
    await client.transaction(outcome.value.statements);
    expect(await moneyOfRow('new')).toEqual([88000, 4667, BANK]);
    expect(await moneyOfRow('next')).toEqual([88000, 4667, BANK]);
  });
});

describe('a new Entry linked to a Loan with no interest Category', () => {
  it('gives the Loan the chosen one', async () => {
    client = await openInterestLoan({ ...AT_880, interestCategoryId: null });
    const pay = payRequest(4667, BANK) as Extract<LoanWriteRequest, { type: 'loan-pay' }>;
    const linked = { pay, entry: entryOf('new', 88000), next: [], learned: [] };
    const outcome = await saveLinked(client, linked, envAt(100));
    if (!outcome.ok) throw new Error(outcome.error);
    await client.transaction(outcome.value.statements);
    expect(await moneyOfRow('new')).toEqual([88000, 4667, BANK]);
    expect(await loanCategory()).toBe(BANK);
  });
});

describe('an answer that was lost', () => {
  async function start() {
    const s = await setUp(undefined, AT_880);
    client = s.db;
    const seeded = interestSeed();
    await s.db.transaction([...seeded, createEntryStatement(imported())]);
    const { result } = renderHook(() => useSaveEntry(), { wrapper: wrapperFor(s.database) });
    const save = (request: LoanWriteRequest, entry: Entry, seen: Entry) =>
      result.current.mutateAsync({
        entry,
        isNew: false,
        fields: ['amount', 'kind', 'loanId'],
        seen: seen.updatedAt,
        next: [],
        learned: null,
        writes: [request],
      });
    const lose = async (press: () => Promise<unknown>) => {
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
      await act(() => s.database.tracker.flush());
      expect(await error.settled).toBe(true);
      expect(s.database.tracker.getState().unsavedCount).toBe(0);
    };
    const link = async () => {
      const seen = await rowOf('line');
      const entry = { ...seen, kind: 'loan-payment' as const, loanId: LOAN };
      return save(payRequest(4667), { ...entry, updatedAt: utcMillis(Date.now()) }, seen);
    };
    return { ...s, save, lose, link };
  }

  const waiting = () =>
    client.query("SELECT amount, loan_interest_amount FROM entries WHERE status = 'scheduled'");

  it('of a link: written once', async () => {
    const s = await start();
    await s.lose(s.link);
    expect(await moneyOfRow('line')).toEqual([88000, 4667, BANK]);
    expect(await waiting()).toHaveLength(11);
  });

  it('of an edit, with the interest changed since: not taken for saved', async () => {
    const s = await start();
    await act(s.link);
    const seen = await rowOf('line');
    const next = {
      ...seen,
      loanInterestAmount: interestOf(8667),
      updatedAt: utcMillis(Date.now()),
    };
    const request = { type: 'loan-follow', loanId: LOAN, stored: seen, next } as const;
    const real = s.db.transaction.bind(s.db);
    const elsewhere =
      "UPDATE entries SET loan_interest_amount = 100, updated_at = updated_at + 1 WHERE id = 'line'";
    vi.spyOn(s.db, 'transaction').mockImplementationOnce(async (statements) => {
      await real(statements);
      await real([{ sql: elsewhere, params: [] }]);
      throw new Error('answer lost');
    });
    let error: unknown;
    await act(async () => {
      error = await s.save(request, next, seen).catch((one: unknown) => one);
    });
    if (!isRetryingSave(error)) throw new Error('not kept', { cause: error });
    await act(() => s.database.tracker.flush());
    expect(await error.settled).toBe(false);
    expect(await moneyOfRow('line')).toEqual([88000, 100, BANK]);
  });

  it('of an edit of the interest only: found as saved', async () => {
    const s = await start();
    await act(s.link);
    const seen = await rowOf('line');
    const next = {
      ...seen,
      loanInterestAmount: interestOf(8667),
      updatedAt: utcMillis(Date.now()),
    };
    const request = { type: 'loan-follow', loanId: LOAN, stored: seen, next } as const;
    await s.lose(() => s.save(request, next, seen));
    expect(await moneyOfRow('line')).toEqual([88000, 8667, BANK]);
    expect(await waiting()).toHaveLength(11);
  });
});
