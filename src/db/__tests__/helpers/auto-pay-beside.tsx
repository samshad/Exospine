/**
 * An Auto-pay run beside a write that is still under way: storage holds that write, the run reads
 * the bill as it was, then the write lands first and makes the bill newer.
 */
import { type Entry, type EntryId, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import type { DbClient, Statement } from '../../client/db-client';
import { useAutoPayRun } from '../../hooks/use-auto-pay-run';
import { useSaveEntry } from '../../hooks/use-entries';
import { createAccountStatements } from '../../repositories/accounts-repository';
import type { EntryEditFields } from '../../repositories/entry-columns';
import { createEntryStatement, getEntry } from '../../repositories/entries-repository';
import { setAutoPaySettingStatement } from '../../repositories/settings-repository';
import { binAccount, binEntry, openBinDatabase } from '../../testing/bin-fixture';
import { createMemoryClient } from '../../testing/memory-client';
import { wrapperFor } from '../../testing/query-wrapper';
import { amountOf, day } from '../schedule-fixtures';

export const TODAY = day('2026-12-10');

/** A posted Entry of another matter: no run and no edit here may touch it. */
const NEIGHBOUR = binEntry('other', {
  title: 'Other',
  amount: amountOf(777),
  occurredOn: day('2026-11-03'),
});

/** How `money` writes one Entry: title, status, amount, direction, Account, date, Due date. */
export const line = (
  title: string,
  status: 'posted' | 'scheduled',
  amount: number,
  date: string,
  { account = 'default', direction = 'outflow', due = date as string | null } = {},
) => `${title} ${status} ${String(amount)} ${direction} ${account} ${date} ${due ?? '-'}`;

export const NEIGHBOUR_LINE = line('Other', 'posted', 777, '2026-11-03', { due: null });

/** Every expected Entry with the neighbour, in the order of `money`. */
export const withNeighbour = (...lines: string[]) => [...lines, NEIGHBOUR_LINE].sort();

/** Long enough for a run to read and to hand over its write: nothing holds it but the held one. */
const pause = () => new Promise((resolve) => setTimeout(resolve, 400));

/**
 * A database with Cash, "sav", the neighbour, the switches for Repeating and Upcoming, and `rows`.
 * `more` is stored after them.
 */
export async function openBeside(rows: readonly Entry[], more: readonly Statement[] = []) {
  let real: DbClient | null = null;
  let gate: { wait: Promise<void>; reached: boolean } | null = null;
  let watching = false;
  let reads = 0;
  const writes: string[][] = [];

  const database = await openBinDatabase(async () => {
    const client = await createMemoryClient();
    real = client;
    return {
      ...client,
      query: (sql, params) => {
        if (/\bentries\b/i.test(sql)) reads += 1;
        return client.query(sql, params);
      },
      transaction: async (statements, options) => {
        const held = gate;
        if (held && !held.reached) {
          held.reached = true;
          await held.wait;
        }
        await client.transaction(statements, options);
        if (watching) {
          writes.push(await money());
        }
      },
    } as DbClient;
  });

  /** Every stored Entry as `line` writes it, sorted. Read past the log. */
  async function money(): Promise<string[]> {
    const found = await (real as unknown as DbClient).query<Record<string, string | number | null>>(
      `SELECT title, status, amount, direction, account_id, occurred_on, due_on FROM entries`,
    );
    return found
      .map((row) =>
        Object.values(row)
          .map((one) => one ?? '-')
          .join(' '),
      )
      .sort();
  }
  const unsaved = () => database.tracker.getState().unsavedCount;

  const at = utcMillis(50_000);
  await database.tracker.write('account:seed', [
    ...createAccountStatements(binAccount('sav'), null, at),
    ...more,
    ...[NEIGHBOUR, ...rows].map(createEntryStatement),
    setAutoPaySettingStatement('repeating', true, at),
    setAutoPaySettingStatement('upcoming', true, at),
  ]);
  const { result } = renderHook(() => ({ save: useSaveEntry(), run: useAutoPayRun() }), {
    wrapper: wrapperFor(database),
  });
  watching = true;

  const run = () => result.current.run.mutateAsync({ today: TODAY });
  const runOn = (today: string) => result.current.run.mutateAsync({ today: day(today) });

  /** An edit as the form sends it: the changed fields of one Entry, stamped now. */
  const edit = (id: string, change: Partial<Entry>) => async () => {
    const before = await getEntry(database.client, id as EntryId);
    if (!before) throw new Error(`no entry ${id}`);
    await result.current.save.mutateAsync({
      entry: { ...before, ...change, updatedAt: utcMillis(Date.now()) },
      learned: null,
      next: [],
      isNew: false,
      fields: Object.keys(change) as unknown as EntryEditFields,
      seen: before.updatedAt,
    });
  };

  /** A change of one row alone, through the Save Tracker: one half of a Transfer, say. */
  const change = (sql: string) => async () => {
    await database.tracker.write('entry:change', [{ sql, params: [] }]);
  };

  /**
   * Starts `write` and holds it in storage, then starts the run, then lets the write go. Gives the
   * run's answer, and what was stored before the write was let go.
   */
  async function beside(write: () => Promise<unknown>, today: string = TODAY) {
    let open: () => void = () => undefined;
    const held = {
      wait: new Promise<void>((resolve) => {
        open = resolve;
      }),
      reached: false,
    };
    gate = held;
    const before = await money();
    let written: Promise<unknown> = Promise.resolve();
    await act(async () => {
      written = write();
      await waitFor(() => {
        expect(held.reached).toBe(true);
      });
    });
    reads = 0;
    let answer: ReturnType<typeof run> | undefined;
    await act(async () => {
      answer = runOn(today);
      await pause();
    });
    // The moment: the run has read, and neither its write nor the held one is stored.
    expect(reads).toBeGreaterThan(0);
    expect(await money()).toEqual(before);
    expect(writes).toEqual([]);
    open();
    await act(async () => {
      await written;
    });
    const got = await act(async () => await answer);
    return got;
  }

  return {
    database,
    money,
    beside,
    edit,
    change,
    /** A run with nothing in its way. */
    run: (today: string = TODAY) => act(() => runOn(today)),
    /** What was stored after each write since the set-up, oldest first. */
    writes: writes as readonly (readonly string[])[],
    /** The unsaved count now. */
    unsaved,
  };
}

export type Beside = Awaited<ReturnType<typeof openBeside>>;

/**
 * The run's first write came after the held one and stored nothing: the bill had been made newer
 * between the run's read and that write.
 */
export function expectHeldBack({ writes }: Beside) {
  expect(writes.length).toBeGreaterThan(1);
  expect(writes[1]).toEqual(writes[0]);
}
