// @vitest-environment node
import { type BookScope, type CivilDate, type Entry, type ListRow, type UtcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listRecentEntries } from '../repositories/recent-entries-query';
import { BIZ, made, openLedger, transferHalves } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const FROM = '2026-10-13' as CivilDate;
function halves(group: string, date: string): [Entry, Entry] {
  const [out, back] = transferHalves(group, date);
  if (out === undefined || back === undefined) throw new Error('fixture');
  return [out, back];
}
const ALL: BookScope = { kind: 'all' };
const ids = (rows: ListRow[]) =>
  rows.map((r) => (r.type === 'entry' ? r.entry.id : (r.from.transferGroup ?? '')));

describe('listRecentEntries', () => {
  it('has no upper date, drops older Entries and keeps list order', async () => {
    client = await openLedger([
      made('old', '2026-10-12'),
      made('a', '2026-12-01'),
      made('future', '2027-01-05'),
      made('b', '2026-12-10'),
    ]);
    expect(ids(await listRecentEntries(client, FROM, ALL, 8))).toEqual(['future', 'b', 'a']);
  });

  it('shows a Transfer as one row and still yields 8 items when Transfers fill the top', async () => {
    const transfers = ['t1', 't2', 't3', 't4', 't5'].flatMap((g, i) =>
      transferHalves(g, `2026-12-2${String(i)}`),
    );
    const plain = ['p1', 'p2', 'p3', 'p4', 'p5'].map((id, i) => made(id, `2026-12-1${String(i)}`));
    client = await openLedger([...transfers, ...plain]);
    const rows = await listRecentEntries(client, FROM, ALL, 8);
    expect(rows).toHaveLength(8);
    expect(rows.filter((r) => r.type === 'transfer')).toHaveLength(5);
    expect(ids(rows).slice(0, 5)).toEqual(['t5', 't4', 't3', 't2', 't1']);
  });

  it('pairs a half whose partner sits past the 16-row cut', async () => {
    const tied = Array.from({ length: 16 }, (_, i) => made(`z${String(i)}`, '2026-12-20'));
    const [out, back] = halves('g', '2026-12-20');
    client = await openLedger([
      ...tied,
      { ...out, createdAt: 2000 as UtcMillis },
      { ...back, createdAt: 0 as UtcMillis },
    ]);
    const rows = await listRecentEntries(client, FROM, ALL, 8);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toMatchObject({
      type: 'transfer',
      from: { accountId: 'default' },
      to: { accountId: 'acc-in' },
    });
    expect(rows.filter((r) => r.type === 'transfer')).toHaveLength(1);
  });

  it('shows a Transfer half whose partner is in another Book as one signed row', async () => {
    const [out, back] = halves('g', '2026-12-10');
    client = await openLedger([out, { ...back, bookId: BIZ }]);
    const rows = await listRecentEntries(client, FROM, { kind: 'one', bookId: BIZ }, 8);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: 'entry', entry: { direction: 'inflow' } });
  });
});

describe('listRecentEntries and status', () => {
  it('lists Posted Entries only: a waiting or skipped one never shows (Q5)', async () => {
    const waiting = made('wait', '2026-12-11', { status: 'scheduled' });
    const skipped = made('skip', '2026-12-12', { status: 'skipped' });
    const [out, back] = halves('g', '2026-12-13');
    client = await openLedger([
      made('paid', '2026-12-10'),
      waiting,
      skipped,
      { ...out, status: 'scheduled' },
      { ...back, status: 'scheduled' },
    ]);
    expect(ids(await listRecentEntries(client, FROM, ALL, 8))).toEqual(['paid']);
  });
});
