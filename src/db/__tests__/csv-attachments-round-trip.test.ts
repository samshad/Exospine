/** The export of Attachments, and our own file imported into an empty database (M5.5 §7). */
import { DEFAULT_ACCOUNT_ID, EMPTY_FILTER, type MinorUnits, type CivilDate } from '@/domain';
import { describe, expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { binEntry } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import {
  ACCOUNTS,
  cellOf,
  cellsById,
  item,
  openCsvApp,
  receipt,
  rowsOf,
} from './csv-attachments-setup';
import { CHEQUING, SAVINGS } from './csv-import-setup';
import { storedAttachment } from './helpers/attachments';

const money = { amount: 4567 as MinorUnits, occurredOn: '2026-12-03' as CivilDate };

describe('CSV export of Attachments', () => {
  const seed = [
    ...ACCOUNTS,
    createEntryStatement(binEntry('e1', { ...money, accountId: CHEQUING })),
    createEntryStatement(binEntry('e2', { ...money, accountId: SAVINGS })),
    createEntryStatement(binEntry('e3', { ...money, accountId: CHEQUING })),
    // Stored newest first, and the newer row id sorts first: only the age gives the order.
    receipt('e1', 3),
    receipt('e1', 1),
    receipt('e1', 2),
    receipt('e2', 1),
  ];
  const first = cellOf(item('e1', 1), item('e1', 2), item('e1', 3));
  const parsed = (cell: string | undefined): unknown => JSON.parse(cell ?? '');

  it('writes the receipts of each Entry oldest first, and an empty cell for none', async () => {
    const app = await openCsvApp(seed);
    const cells = cellsById(await app.exportAll());

    expect(parsed(cells.e1)).toEqual(JSON.parse(first));
    expect(parsed(cells.e2)).toEqual([item('e2', 1)]);
    expect(cells.e3).toBe('');
  });

  it('fills the cell in a filtered export, with nothing of an Entry outside the filter', async () => {
    const app = await openCsvApp(seed);
    const csv = await app.exportFiltered(
      { ...EMPTY_FILTER, accountIds: [CHEQUING] },
      { kind: 'all' },
    );
    const cells = cellsById(csv);

    expect(Object.keys(cells).sort()).toEqual(['e1', 'e3']);
    expect(parsed(cells.e1)).toEqual(JSON.parse(first));
    expect(cells.e3).toBe('');
    expect(csv).not.toContain('drive-e2-file-1');
    expect(csv).not.toContain('e2-1.pdf');
  });
});

describe('CSV round trip of Attachments into an empty database', () => {
  const halves = testTransfer('t', CHEQUING, SAVINGS, {
    amount: 5000 as MinorUnits,
    occurredOn: '2026-12-07' as CivilDate,
  });
  const names = ['Lunch, "team".pdf', 'two\nlines.pdf', 'plain.pdf', 'Reçu 🧾.pdf'];
  const plain = [1, 2, 3, 4].map((n) => item('e1', n, names[n - 1]));
  const untyped = { id: 'drive-untyped-file', name: 'scan.heic', type: '', size: 0 };
  const seed = [
    ...ACCOUNTS,
    createEntryStatement(binEntry('e1', { ...money, accountId: CHEQUING })),
    ...halves.map(createEntryStatement),
    ...[1, 2, 3, 4].map((n) => receipt('e1', n, names[n - 1])),
    receipt('t-out', 1),
    receipt('t-out', 2),
    receipt('t-in', 3),
    storedAttachment({
      id: 'untyped',
      entryId: halves[1].id,
      driveFileId: untyped.id,
      fileName: untyped.name,
      mediaType: '',
      size: 0,
    }),
  ];

  async function roundTrip() {
    const source = await openCsvApp(seed);
    const csv = await source.exportAll();
    const target = await openCsvApp();
    await target.save(target.planOf(csv));
    return { csv, target };
  }

  it('keeps amount, Account and date, and gives each Entry and half its own receipts', async () => {
    const { target } = await roundTrip();
    const moneyOf = async (id: string) => {
      const { amount, occurredOn, accountId, transferGroup } = await target.entry(id);
      const [account] = await target.client.query<{ name: string }>(
        'SELECT name FROM accounts WHERE id = ?',
        [accountId],
      );
      return { amount, occurredOn, account: account?.name, transferGroup };
    };

    expect(accountIdsAreNew(await target.entry('e1'))).toBe(true);
    expect(await moneyOf('e1')).toEqual({ ...money, account: 'Chequing', transferGroup: null });
    const half = { amount: 5000, occurredOn: '2026-12-07', transferGroup: 't' };
    expect(await moneyOf('t-out')).toEqual({ ...half, account: 'Chequing' });
    expect(await moneyOf('t-in')).toEqual({ ...half, account: 'Savings' });

    expect(await target.shows('e1')).toEqual(plain);
    expect(await target.shows('t-out')).toEqual([item('t-out', 1), item('t-out', 2)]);
    // `untyped` was added at 1000, before the receipt added at 1003.
    expect(await target.shows('t-in')).toEqual([untyped, item('t-in', 3)]);
  });

  it('gives the same cells when exported again', async () => {
    const { csv, target } = await roundTrip();
    const again = cellsById(await target.exportAll());

    expect(rowsOf(csv)).toHaveLength(3);
    expect(again).toEqual(cellsById(csv));
    expect(again.e1).not.toBe('');
  });
});

/** The target had none of the source's Accounts: the import made its own. */
const accountIdsAreNew = ({ accountId }: { accountId: string | null }) =>
  ![CHEQUING, SAVINGS, DEFAULT_ACCOUNT_ID].includes(accountId as typeof CHEQUING);
