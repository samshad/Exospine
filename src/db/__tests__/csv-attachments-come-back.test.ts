/** A CSV with Attachments that brings back an Entry deleted here (M5.5 §7). */
import { type CivilDate, type MinorUnits } from '@/domain';
import { describe, expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { binEntry } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { ACCOUNTS, cellOf, edited, item, openCsvApp, receipt } from './csv-attachments-setup';
import { CHEQUING, SAVINGS } from './csv-import-setup';
import { attachmentRows } from './helpers/attachments';

const money = { accountId: CHEQUING, amount: 4567, occurredOn: '2026-12-03' };
const e1 = binEntry('e1', {
  accountId: CHEQUING,
  amount: 4567 as MinorUnits,
  occurredOn: '2026-12-03' as CivilDate,
});
/** An Entry with its own receipt that the import must leave alone. */
const NEIGHBOUR = [
  createEntryStatement(
    binEntry('other', {
      accountId: SAVINGS,
      amount: 777 as MinorUnits,
      occurredOn: '2026-11-03' as CivilDate,
    }),
  ),
  receipt('other', 1),
];
const SEED = [...ACCOUNTS, createEntryStatement(e1), receipt('e1', 1), receipt('e1', 2)];

type App = Awaited<ReturnType<typeof openCsvApp>>;

const neighbourRows = async (app: App) => ({
  entry: await app.client.query("SELECT * FROM entries WHERE id = 'other'"),
  attachments: await app.client.query("SELECT * FROM entry_attachments WHERE entry_id = 'other'"),
});

describe('CSV import of an Entry deleted here', () => {
  it('shows its old receipts once each, and adds the one only the file has', async () => {
    const app = await openCsvApp([...SEED, ...NEIGHBOUR]);
    const before = await attachmentRows(app.client);
    const neighbour = await neighbourRows(app);
    const csv = edited(await app.exportAll(), 'e1', {
      attachments: cellOf(item('e1', 1), item('e1', 2), item('e1', 3)),
    });
    await app.hooks.current.deleteEntry.mutateAsync({ entry: e1, categoryName: null });
    await app.forgets('e1');
    await app.save(app.planOf(csv));

    expect(await app.entry('e1')).toMatchObject(money);
    expect(await app.shows('e1')).toEqual([item('e1', 1), item('e1', 2), item('e1', 3)]);
    const after = await attachmentRows(app.client);
    expect(after).toHaveLength(4);
    expect(after).toEqual(expect.arrayContaining(before));
    expect(neighbour.attachments).toHaveLength(1);
    expect(await neighbourRows(app)).toEqual(neighbour);
  });

  it('stops at 50 when 49 are hidden and the file holds 2 new ones', async () => {
    const hidden = Array.from({ length: 49 }, (_, i) => receipt('e1', i + 1));
    const app = await openCsvApp([...ACCOUNTS, createEntryStatement(e1), ...hidden, ...NEIGHBOUR]);
    const before = await attachmentRows(app.client);
    const neighbour = await neighbourRows(app);
    const csv = edited(await app.exportAll(), 'e1', {
      attachments: cellOf(item('e1', 50), item('e1', 51)),
    });
    await app.hooks.current.deleteEntry.mutateAsync({ entry: e1, categoryName: null });
    await app.forgets('e1');
    await app.save(app.planOf(csv));

    expect(await app.entry('e1')).toMatchObject(money);
    const shown = await app.shows('e1');
    expect(shown).toHaveLength(50);
    expect([item('e1', 50), item('e1', 51)]).toContainEqual(shown[49]);
    expect(await attachmentRows(app.client)).toEqual(expect.arrayContaining(before));
    expect(neighbour.attachments).toHaveLength(1);
    expect(await neighbourRows(app)).toEqual(neighbour);
  });

  it('counts the 50 of each half of a Transfer apart, and the Drive ids too', async () => {
    const halves = testTransfer('t', CHEQUING, SAVINGS, {
      amount: 5000 as MinorUnits,
      occurredOn: '2026-12-07' as CivilDate,
    });
    const hidden = (id: string, count: number) =>
      Array.from({ length: count }, (_, i) => receipt(id, i + 1));
    const items = (id: string, count: number) =>
      Array.from({ length: count }, (_, i) => item(id, i + 1));
    // The 50th of `t-in` is new there, but its file is on `t-out` already.
    const added = { ...item('t-out', 1), name: 't-in-50.pdf', size: 150 };
    const app = await openCsvApp([
      ...ACCOUNTS,
      ...halves.map(createEntryStatement),
      ...hidden('t-out', 50),
      ...hidden('t-in', 49),
    ]);
    const before = await attachmentRows(app.client);
    const csv = edited(await app.exportAll(), 't-in', {
      attachments: cellOf(...items('t-in', 49), added),
    });
    await app.hooks.current.deleteTransfer.mutateAsync({
      halves,
      fromName: 'Chequing',
      toName: 'Savings',
    });
    await app.forgets('t-out', 't-in');
    await app.save(app.planOf(csv));

    const half = { amount: 5000, occurredOn: '2026-12-07', transferGroup: 't' };
    expect(await app.entry('t-out')).toMatchObject({ ...half, accountId: CHEQUING });
    expect(await app.entry('t-in')).toMatchObject({ ...half, accountId: SAVINGS });
    expect(await app.shows('t-out')).toEqual(items('t-out', 50));
    const shown = await app.shows('t-in');
    expect(shown).toHaveLength(50);
    expect(shown.slice(0, 49)).toEqual(items('t-in', 49));
    expect(shown[49]).toEqual(added);
    const after = await attachmentRows(app.client);
    expect(after).toHaveLength(100);
    expect(after).toEqual(expect.arrayContaining(before));
  });
});
