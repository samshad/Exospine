// @vitest-environment node
import {
  type AccountId,
  buildDeleteBundle,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type GoalId,
  standardToTransfer,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import { removeFromGoalStatements, undoBulkStatements } from '../repositories/bulk-statements';
import { getTransferHalves } from '../repositories/entries-repository';
import { deleteGoalStatements } from '../repositories/goal-delete-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { planUndoGroup } from '../repositories/recently-deleted-undo-group';
import {
  createTransferStatements,
  updateTransferStatements,
} from '../repositories/transfer-statements';
import { buildBackupSnapshot, computeBackupChecksum } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import type { Database } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';

const OTHER = 'other' as AccountId;
const GOAL = testGoal({ id: 'trip' as GoalId, name: 'Trip' });
const NOW = utcMillis(9000);

let opened: Database[] = [];
afterEach(() => {
  for (const database of opened) database.tracker.stop();
  opened = [];
});

async function open(): Promise<Database> {
  const database = await openBinDatabase();
  opened.push(database);
  return database;
}

/** A Database with the Goal and one saved Transfer linked to it. */
async function saved(goalTakesOut: boolean) {
  const database = await open();
  const halves = testTransfer('g', DEFAULT_ACCOUNT_ID, OTHER, { goalId: GOAL.id, goalTakesOut });
  await writeBin(database, [
    accountStatement(testAccount({ id: OTHER })),
    goalStatement(GOAL),
    ...createTransferStatements(halves),
  ]);
  return { database, halves };
}

const answers = async ({ client }: Database) =>
  (await getTransferHalves(client, 'g')).map((half) => half.goalTakesOut);

async function deleted(database: Database, halves: [Entry, Entry]) {
  const bundle = buildDeleteBundle(
    [{ type: 'transfer', halves, fromName: 'Cash', toName: 'other' }],
    utcMillis(8000),
    'bin',
  );
  await writeBin(database, deleteBundleStatements(bundle));
  expect(await answers(database)).toEqual([]);
}

async function restoredBackup(source: Database, change: (row: object) => object = (r) => r) {
  const file = await buildBackupSnapshot(source.client);
  const data = { ...file.data, entries: file.data.entries.map((row) => change(row)) };
  const checksum = await computeBackupChecksum(data);
  const target = await open();
  const rawText = JSON.stringify({ ...file, data, checksum });
  const result = await restoreBackupSnapshot(target, { rawText });
  return { target, result };
}

describe.each([true, false])('a Transfer linked to a Goal, takes out %s', (value) => {
  const both = [value, value];

  it('is saved and read on both halves, and an edit writes both', async () => {
    const { database, halves } = await saved(value);
    expect(await answers(database)).toEqual(both);

    const [out, into] = halves;
    const flip = (half: Entry): Entry => ({ ...half, goalTakesOut: !value });
    await writeBin(database, updateTransferStatements([flip(out), flip(into)], ['goalTakesOut']));
    expect(await answers(database)).toEqual([!value, !value]);
  });

  it('comes back by Undo', async () => {
    const { database, halves } = await saved(value);
    await deleted(database, halves);
    const { statements } = await planUndoGroup(database.client, 'bin', NOW);
    await writeBin(database, statements);
    expect(await answers(database)).toEqual(both);
  });

  it('comes back by Restore', async () => {
    const { database, halves } = await saved(value);
    await deleted(database, halves);
    const [item] = await listAllBinItems(database.client);
    const plan = await planRestoreItem(database.client, item?.id ?? '', NOW);
    await writeBin(database, plan.statements);
    expect(await answers(database)).toEqual(both);
  });

  it('stays on the rows while the Goal link is removed, and after the Undo', async () => {
    const { database, halves } = await saved(value);
    const plan = { clearLink: halves, notLinked: 0 };
    const { statements, written } = removeFromGoalStatements(plan, NOW);
    await writeBin(database, statements);
    expect(await answers(database)).toEqual(both);
    await writeBin(database, undoBulkStatements({ actionId: 'a', rows: written }, utcMillis(9500)));
    expect(await answers(database)).toEqual(both);
  });

  it('stays on the rows when the Goal is deleted', async () => {
    const { database } = await saved(value);
    await writeBin(database, deleteGoalStatements(GOAL, [], NOW, 'gone'));
    expect(await answers(database)).toEqual(both);
  });

  it('goes out to a Backup and comes back', async () => {
    const { database } = await saved(value);
    const { target, result } = await restoredBackup(database);
    expect(result.ok).toBe(true);
    expect(await answers(target)).toEqual(both);
  });
});

describe('a value that is missing or odd', () => {
  const without = (row: object) =>
    Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'goal_takes_out'));

  it('reads as false in a Backup made before it', async () => {
    const { database } = await saved(true);
    const { target, result } = await restoredBackup(database, without);
    expect(result.ok).toBe(true);
    expect(await answers(target)).toEqual([false, false]);
  });

  it('reads as false in an item of Recently Deleted made before it', async () => {
    const { database, halves } = await saved(true);
    await deleted(database, halves);
    await writeBin(database, [
      {
        sql: `UPDATE recently_deleted
          SET rows_json = REPLACE(rows_json, ',"goal_takes_out":1', '')`,
      },
    ]);
    const { statements } = await planUndoGroup(database.client, 'bin', NOW);
    await writeBin(database, statements);
    expect(await answers(database)).toEqual([false, false]);
  });

  it.each([
    ['2 reads as false, like the other yes/no columns', 2, true],
    ['text refuses the file', 'yes', false],
    ['a fraction refuses the file', 0.5, false],
    ['null refuses the file', null, false],
  ])('in a Backup made by hand: %s', async (_name, odd, accepted) => {
    const { database } = await saved(true);
    const { target, result } = await restoredBackup(database, (row) => ({
      ...row,
      goal_takes_out: odd,
    }));
    expect(result.ok).toBe(accepted);
    if (accepted) expect(await answers(target)).toEqual([false, false]);
  });
});

it('gives the new half of a Standard Entry turned into a Transfer the same value', () => {
  const entry = testEntry({ goalId: GOAL.id, goalTakesOut: true });
  const from = testAccount({ id: DEFAULT_ACCOUNT_ID });
  const to = testAccount({ id: OTHER });
  const result = standardToTransfer(entry, {
    pairId: 'pair' as Entry['id'],
    group: 'g',
    from,
    to,
    amount: { amount: entry.amount, currency: entry.currency },
    occurredOn: entry.occurredOn,
    timeOfDay: null,
    title: '',
    note: '',
    books: [],
    viewedBook: undefined,
    now: NOW,
  });
  expect(result.ok && result.value.map((half) => half.goalTakesOut)).toEqual([true, true]);
});
