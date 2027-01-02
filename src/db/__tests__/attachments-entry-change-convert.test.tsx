/** An Entry made a Transfer or a tax payment keeps its id, so its receipt stays (story 31). */
import {
  type AccountId,
  type CurrencyCode,
  type Entry,
  type EntryId,
  standardToTransfer,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useSaveTransfer } from '../hooks/use-transfer-writes';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import {
  bystander,
  moneyOf,
  namesOn,
  openWith,
  receiptOn,
  watchRows,
} from './attachments-entry-change-setup';
import { expense, FILING, openConvert } from './tax-convert-setup';

const MINE = testAccount({ id: 'mine' as AccountId, name: 'Chequing' });
const AWAY = testAccount({ id: 'away' as AccountId, name: 'Savings' });

describe('an Entry turned into a Transfer', () => {
  it.each<[string, Entry['direction'], 'from' | 'to']>([
    ['money out', 'outflow', 'from'],
    ['money in', 'inflow', 'to'],
  ])('of %s keeps its receipt, listed from both halves', async (_, direction, side) => {
    const row = testEntry({
      id: 'e1' as EntryId,
      accountId: MINE.id,
      categoryId: null,
      direction,
    });
    const { database, client } = await openWith([
      ...[MINE, AWAY].map(accountStatement),
      createEntryStatement(row),
      receiptOn('e1'),
    ]);
    const unchanged = await watchRows(client);
    const made = standardToTransfer(row, {
      pairId: 'e2' as EntryId,
      group: 'g-1',
      from: side === 'from' ? MINE : AWAY,
      to: side === 'to' ? MINE : AWAY,
      amount: { amount: row.amount, currency: 'CAD' as CurrencyCode },
      occurredOn: row.occurredOn,
      timeOfDay: null,
      title: '',
      note: '',
      books: [],
      viewedBook: undefined,
      now: utcMillis(5000),
    });
    if (!made.ok) throw new Error('fixture');
    // The Entry keeps its id: as the From half for money out, as the To half for money in.
    const updated = made.value.find((half) => half.id === row.id);
    const created = made.value.find((half) => half.id !== row.id);
    if (updated === undefined || created === undefined) throw new Error('fixture');
    const save = renderHook(() => useSaveTransfer(), { wrapper: wrapperFor(database) }).result;

    await act(() =>
      save.current.mutateAsync({
        kind: 'convert',
        next: [],
        updated,
        created,
        fields: ['kind', 'categoryId', 'transferGroup'],
      }),
    );

    expect((await getEntry(client, row.id))?.kind).toBe('transfer');
    expect(await moneyOf(client, 'e1')).toEqual([1200, '2026-12-12', 'mine']);
    expect(await moneyOf(client, 'e2')).toEqual([1200, '2026-12-12', 'away']);
    expect(await namesOn(client, 'e1', 'g-1')).toEqual(['receipt.jpg']);
    expect(await namesOn(client, 'e2', 'g-1')).toEqual(['receipt.jpg']);
    await unchanged();
  });
});

describe('an expense made a tax payment', () => {
  it('keeps its receipt', async () => {
    const row = expense();
    const app = await openConvert(row, [...bystander(), receiptOn('exp')]);
    const { client } = app;
    const unchanged = await watchRows(client);

    const result = await act(() => app.make({ entry: row, filingId: FILING }));

    expect(result.kind).toBe('made');
    expect((await getEntry(client, row.id))?.kind).toBe('tax-settlement');
    expect(await moneyOf(client, 'exp')).toEqual([12000, '2026-04-28', 'biz']);
    expect(await namesOn(client, 'exp')).toEqual(['receipt.jpg']);
    await unchanged();
  });
});
