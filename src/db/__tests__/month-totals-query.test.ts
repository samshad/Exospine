// @vitest-environment node
import { type CivilDate, filteredTotals, HOME_BOOK_ID } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { monthTotalGroups } from '../repositories/month-totals-query';
import { BIZ, made, openLedger, transferHalves } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const december = { from: '2026-12-01' as CivilDate, to: '2026-12-31' as CivilDate };
const ALL = { kind: 'all' } as const;

async function totals(scope: Parameters<typeof monthTotalGroups>[2] = ALL) {
  return filteredTotals(await monthTotalGroups(client, december, scope));
}

describe('monthTotalGroups past 2^53 - 1', () => {
  it('returns a too-large group past 2^53 − 1 and exact groups beside it', async () => {
    const huge = 9_000_000_000_000_000 as never;
    client = await openLedger([
      made('e1', '2026-12-01', { amount: huge }),
      made('e2', '2026-12-02', { amount: huge }),
      made('i1', '2026-12-03', { amount: 500 as never, direction: 'inflow' }),
    ]);
    const groups = await monthTotalGroups(client, december, ALL);
    expect(groups.map((x) => [x.direction, x.amount]).sort()).toEqual([
      ['inflow', 500],
      ['outflow', 'too-large'],
    ]);
  });
});

describe('monthTotalGroups', () => {
  it('counts Posted Entries only, both range ends included, other months out', async () => {
    client = await openLedger([
      made('first', '2026-12-01', { amount: 100 as never }),
      made('last', '2026-12-31', { amount: 200 as never }),
      made('before', '2026-11-30', { amount: 400 as never }),
      made('after', '2027-01-01', { amount: 800 as never }),
      made('planned', '2026-12-10', { amount: 1600 as never, status: 'scheduled' }),
    ]);
    expect((await totals())[0]?.expense).toBe(300);
  });

  it('reads an Entry with no Book as Home', async () => {
    client = await openLedger([
      made('none', '2026-12-05', { amount: 100 as never }),
      made('biz', '2026-12-05', { bookId: BIZ, amount: 200 as never }),
    ]);
    await client.transaction([
      { sql: 'UPDATE entries SET book_id = NULL WHERE id = ?', params: ['none'] },
    ]);
    const home = await totals({ kind: 'one', bookId: HOME_BOOK_ID });
    expect(home[0]?.expense).toBe(100);
  });

  it('leaves Transfers out and nets Refunds off', async () => {
    client = await openLedger([
      made('buy', '2026-12-05', { amount: 1000 as never }),
      made('refund', '2026-12-06', { amount: 300 as never, direction: 'inflow' }),
      ...transferHalves('g', '2026-12-07', { amount: 5000 as never }),
    ]);
    const [cad] = await totals();
    expect(cad?.expense).toBe(700);
    expect(cad?.income).toBe(0);
  });
});
