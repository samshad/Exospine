// @vitest-environment node
import { type CivilDate, type CurrencyCode, HOME_BOOK_ID } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { dayTotalGroups } from '../repositories/day-totals-query';
import { monthTotalGroups } from '../repositories/month-totals-query';
import { BIZ, made, openLedger, transferHalves } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const december = { from: '2026-12-01' as CivilDate, to: '2026-12-31' as CivilDate };
const ALL = { kind: 'all' } as const;
const USD = 'USD' as CurrencyCode;

describe('dayTotalGroups', () => {
  it('sums Posted Entries per day and currency, both range ends in, other months and planned out', async () => {
    client = await openLedger([
      made('a', '2026-12-01', { amount: 100 as never }),
      made('b', '2026-12-01', { amount: 50 as never }),
      made('c', '2026-12-31', { amount: 200 as never }),
      made('d', '2026-12-01', { amount: 700 as never, currency: USD }),
      made('before', '2026-11-30', { amount: 400 as never }),
      made('after', '2027-01-01', { amount: 800 as never }),
      made('planned', '2026-12-10', { amount: 1600 as never, status: 'scheduled' }),
    ]);
    const groups = await dayTotalGroups(client, december, ALL);
    const rows = groups.map((g) => [g.day, g.currency, g.direction, g.amount]).sort();
    expect(rows).toEqual([
      ['2026-12-01', 'CAD', 'outflow', 150],
      ['2026-12-01', 'USD', 'outflow', 700],
      ['2026-12-31', 'CAD', 'outflow', 200],
    ]);
  });

  it('keeps Refund, Balance Correction and Transfer groups so the model can net or drop them, and agrees with the month read', async () => {
    client = await openLedger([
      made('buy', '2026-12-05', { amount: 1000 as never }),
      made('refund', '2026-12-06', { amount: 300 as never, direction: 'inflow' }),
      made('fix', '2026-12-08', {
        kind: 'balance-correction',
        categoryId: null,
        amount: 40 as never,
        direction: 'inflow',
      }),
      ...transferHalves('g', '2026-12-07', { amount: 5000 as never }),
    ]);
    const groups = await dayTotalGroups(client, december, ALL);
    expect(groups.some((g) => g.kind === 'transfer' && g.day === '2026-12-07')).toBe(true);
    // A Refund is an inflow whose Category is an expense: its group keeps that Category Kind.
    expect(
      groups.some(
        (g) =>
          g.day === '2026-12-06' &&
          g.kind === 'standard' &&
          g.direction === 'inflow' &&
          g.categoryKind === 'expense',
      ),
    ).toBe(true);
    expect(
      groups.some(
        (g) => g.day === '2026-12-08' && g.kind === 'balance-correction' && g.amount === 40,
      ),
    ).toBe(true);
    const total = (list: readonly { amount: unknown }[]) =>
      list.reduce((sum, g) => sum + (g.amount as number), 0);
    expect(total(groups)).toBe(total(await monthTotalGroups(client, december, ALL)));
  });

  it('reads the Book scope: one Book, an Entry with no Book as Home', async () => {
    client = await openLedger([
      made('none', '2026-12-05', { amount: 100 as never }),
      made('biz', '2026-12-05', { bookId: BIZ, amount: 200 as never }),
    ]);
    await client.transaction([
      { sql: 'UPDATE entries SET book_id = NULL WHERE id = ?', params: ['none'] },
    ]);
    const home = await dayTotalGroups(client, december, { kind: 'one', bookId: HOME_BOOK_ID });
    expect(home.map((g) => g.amount)).toEqual([100]);
    const all = await dayTotalGroups(client, december, ALL);
    expect(all.map((g) => g.amount)).toEqual([300]);
  });

  it('returns a too-large day sum past 2^53 - 1', async () => {
    const huge = 9_000_000_000_000_000 as never;
    client = await openLedger([
      made('e1', '2026-12-01', { amount: huge }),
      made('e2', '2026-12-01', { amount: huge }),
      made('e3', '2026-12-02', { amount: 5 as never }),
    ]);
    const groups = await dayTotalGroups(client, december, ALL);
    expect(groups.map((g) => [g.day, g.amount]).sort()).toEqual([
      ['2026-12-01', 'too-large'],
      ['2026-12-02', 5],
    ]);
  });
});
