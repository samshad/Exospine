/**
 * Mark paid, Skip and Undo of a $45.00 monthly bill due 5 Dec 2026, pressed on 10 Dec, with what
 * lands beside a press and reads that stop after its write (M5.5 QA3 R12).
 */
import { act } from '@testing-library/react';
import { expect } from 'vitest';

import { type Entry, planResolution, RESOLUTION_FIELDS, utcMillis } from '@/domain';

import type { DbClient, Statement } from '../../client/db-client';
import type { ResolveResult } from '../../hooks/resolve-input';
import { createEntryStatement } from '../../repositories/entries-repository';
import { failReads } from '../../testing/fail-reads';
import { amountOf, bill, day } from '../schedule-fixtures';
import { openSaves, type Saves } from './attachment-saves';
import type { World } from './sync-devices';

export const BILL_WRITE = /entries/i;

export const rent = (id = 'e1', over: Partial<Entry> = {}) =>
  bill(id, '2026-12-05', { title: 'Bill', amount: amountOf(4500), ...over });

/** One stored Entry: "id title status amount direction account date due". */
const line = (
  id: string,
  status: string,
  date: string,
  { title = 'Bill', amount = 4500, due = date } = {},
) => `${id} ${title} ${status} ${String(amount)} outflow default ${date} ${due}`;

type Over = Parameters<typeof line>[3];

export const waiting = (id = 'e1', over?: Over) => line(id, 'scheduled', '2026-12-05', over);
export const paid = (id = 'e1', over?: Over) =>
  line(id, 'posted', '2026-12-10', { due: '2026-12-05', ...over });
export const skipped = (id = 'e1', over?: Over) => line(id, 'skipped', '2026-12-05', over);
export const next = (id = 'e1', over?: Over) => line(`${id}_n1`, 'scheduled', '2027-01-05', over);
export const NEIGHBOUR_LINE = 'other Other posted 777 outflow default 2026-11-03 -';

export const withNeighbour = (...lines: string[]) => [...lines, NEIGHBOUR_LINE].sort();

async function bookOf(client: Pick<DbClient, 'query'>) {
  const rows = await client.query<Record<string, string | number | null>>(
    `SELECT id, title, status, amount, direction, account_id, occurred_on, due_on FROM entries`,
  );
  return rows
    .map((row) =>
      Object.values(row)
        .map((one) => one ?? '-')
        .join(' '),
    )
    .sort();
}

/** Every stored Entry, whole and sorted. */
export const book = (app: Saves) => bookOf(app.device.database.client);

export const stampOf = async (app: Saves, id: string) =>
  (
    await app.device.database.client.query<{ updated_at: number }>(
      'SELECT updated_at FROM entries WHERE id = ?',
      [id],
    )
  )[0]?.updated_at ?? 0;

/** An edit of one stored Entry that did not come through this press, stamped after it. */
export const editOf = (id: string, change: 'amount = 5000' | "title = 'Rent'"): Statement => ({
  sql: `UPDATE entries SET ${change}, updated_at = ? WHERE id = ?`,
  params: [Date.now() + 1000, id],
});

export const openBills = (world: World, ...bills: Entry[]) =>
  openSaves(world, { seed: bills.map(createEntryStatement), lateLink: false });

/** Mark paid or Skip of `bills` in one press. Fails the test if the press throws. */
export async function resolvePress(app: Saves, action: 'pay' | 'skip', bills = [rent()]) {
  const plans = bills.map((row) =>
    planResolution([row], {
      action,
      paidOn: day('2026-12-10'),
      amount: null,
      fromNowOn: false,
      fallbackId: () => `${row.id}-fb`,
      stamp: 'now',
      now: utcMillis(Date.now()),
    }),
  );
  let answer: ResolveResult | undefined;
  const error = await app.press(async ({ resolve }) => {
    answer = await resolve.mutateAsync({ plans, fields: RESOLUTION_FIELDS });
  });
  return { error, answer };
}

/** Presses Undo with the records of a resolution. */
export async function undoPress(app: Saves, done: ResolveResult | undefined) {
  if (!done) throw new Error('nothing to undo');
  let answer: unknown;
  const error = await app.press(async ({ undo }) => {
    answer = await undo.mutateAsync(done.undo);
  });
  return { error, answer };
}

/**
 * Counts the writes from now on that name Entries (Sync's own bookkeeping does not), and runs
 * `first` just before the first of them reaches storage.
 */
export function watchWrites(
  app: Saves,
  first: (client: DbClient) => Promise<void> = () => Promise.resolve(),
) {
  let count = 0;
  const arm = () => {
    app.device.disk.meanwhile(BILL_WRITE, (client) => {
      count += 1;
      arm();
      return count === 1 ? first(client) : Promise.resolve();
    });
  };
  arm();
  return { count: () => count };
}

/**
 * `statements` are stored after the next press has read and just before its write reaches storage.
 * `found` is the book as it was then: proof that the press had not written yet.
 */
export function landsFirst(app: Saves, statements: () => readonly Statement[]) {
  let found: string[] | null = null;
  const writes = watchWrites(app, async (client) => {
    const before = await bookOf(client);
    const newest = async () =>
      (await client.query<{ at: number }>('SELECT MAX(updated_at) AS at FROM entries'))[0]?.at ?? 0;
    const old = await newest();
    await client.transaction(statements());
    // A row really was made newer than any that the press could have read.
    expect(await newest()).toBeGreaterThan(old);
    found = before;
  });
  return { found: () => found, writes: writes.count };
}

/**
 * The next write of an Entry lands, and the `times` reads of Entries after it fail. `failed` counts
 * them; `writes` counts the writes, so the fault began at the write and not at an earlier read.
 */
export function readsFailAfterWrite(app: Saves, times: number) {
  const { client } = app.device.database;
  let restore: () => void = () => undefined;
  let failed = 0;
  const writes = watchWrites(app, () => {
    restore = failReads(client, 'entries', times);
    const broken = client.query.bind(client);
    const counted = <T>(answer: Promise<T>) => {
      answer.catch(() => {
        failed += 1;
      });
      return answer;
    };
    client.query = (sql, params) => counted(broken(sql, params));
    return Promise.resolve();
  });
  return {
    failed: () => failed,
    writes: writes.count,
    repair: () => {
      restore();
    },
  };
}

/** Lets anything that a press left behind run, and sends what storage kept. */
export async function afterwards(app: Saves) {
  await app.storageBack();
  await app.settled();
  await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
}
