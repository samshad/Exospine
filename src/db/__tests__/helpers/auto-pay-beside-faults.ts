/**
 * An Auto-pay run on a Device whose storage or reads can break, beside a bill that is made newer
 * just before a write of the run: after the run read it and before the run stores anything.
 */
import { ALL_BOOKS_SCOPE } from '@/domain/books/book-scope';
import { type Entry, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';

import type { DbClient, Statement } from '../../client/db-client';
import { useAutoPayRun } from '../../hooks/use-auto-pay-run';
import { useRecentEntries } from '../../hooks/use-recent-entries';
import { createEntryStatement } from '../../repositories/entries-repository';
import { setAutoPaySettingStatement } from '../../repositories/settings-repository';
import { binEntry } from '../../testing/bin-fixture';
import { failReads } from '../../testing/fail-reads';
import { wrapperFor } from '../../testing/query-wrapper';
import { amountOf, day } from '../schedule-fixtures';
import { TODAY } from './auto-pay-beside';
import type { World } from './sync-devices';

/** What the run had done when one of its writes was about to be stored. */
export interface Moment {
  /** Reads of Entries since the run began. */
  reads: number;
  /** Every stored Entry before the bill was made newer. */
  money: string[];
}

/**
 * `list`: an open list of the Entries of all Books is on the screen too. `more` is stored ahead
 * of the rows.
 */
export async function openFaulty(
  world: World,
  rows: readonly Entry[],
  options: { list?: boolean; more?: readonly Statement[] } = {},
) {
  const at = utcMillis(50_000);
  const other = binEntry('other', {
    title: 'Other',
    amount: amountOf(777),
    occurredOn: day('2026-11-03'),
  });
  // Not connected: every read and write here is the app's own, none is Sync's.
  const device = await world.device({
    connect: false,
    seed: [
      ...(options.more ?? []),
      ...[other, ...rows].map(createEntryStatement),
      setAutoPaySettingStatement('repeating', true, at),
      setAutoPaySettingStatement('upcoming', true, at),
    ],
  });
  const { database, disk } = device;
  const client = database.client as DbClient;
  const query = client.query.bind(client);
  let reads = 0;
  client.query = (sql, params) => {
    if (/\bentries\b/i.test(sql)) reads += 1;
    return query(sql, params);
  };

  /** Every stored Entry as `line` writes it, sorted. Never counted and never broken. */
  async function money(): Promise<string[]> {
    const found = await query<Record<string, string | number | null>>(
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

  const wrapper = wrapperFor(database, device.queryClient);
  const { result } = renderHook(() => ({ run: useAutoPayRun() }), { wrapper });
  // Only on request: an open list reads Entries after a write, and so would eat a planned fault.
  const list = options.list
    ? renderHook(() => useRecentEntries(day('2026-01-01'), ALL_BOOKS_SCOPE), { wrapper })
    : null;

  const moments: Moment[] = [];
  let began = 0;

  /**
   * Makes `e1` newer, titled "Rent", just before each of the next `times` writes of Entries.
   * `then` runs once, right after the first of them: the place to set up a fault.
   */
  function newer(times = 1, then?: () => void) {
    let left = times;
    const arm = () => {
      disk.meanwhile(/\bentries\b/i, async (raw) => {
        moments.push({ reads: reads - began, money: await money() });
        // A stamp well past the one the run planned with, as a later edit has.
        const stamp = Date.now() + 60_000 * moments.length;
        await raw.transaction([
          {
            sql: `UPDATE entries SET title = 'Rent', updated_at = ? WHERE id = 'e1'`,
            params: [stamp],
          },
        ]);
        left -= 1;
        if (left > 0) arm();
        if (moments.length === 1) then?.();
      });
    };
    arm();
  }

  /** Reads that name `match` fail `times` times from now. `failed` counts them. */
  function breakReads(times: number, match = 'entries') {
    let failed = 0;
    const repair = failReads(client, match, times);
    const broken = client.query.bind(client);
    // Counted beside the answer: the caller still gets the failure itself.
    const counted = <T>(asked: Promise<T>) => {
      void asked.catch(() => {
        failed += 1;
      });
      return asked;
    };
    client.query = (sql, params) => counted(broken(sql, params));
    return { failed: () => failed, repair };
  }

  /** One run: its answer, or what it ended with. `writes` counts the writes it asked for. */
  async function run() {
    began = reads;
    const before = disk.writes();
    const ended = await act(() =>
      result.current.run.mutateAsync({ today: TODAY }).then(
        (answer) => ({ answer, error: null }),
        (error: unknown) => ({ answer: null, error }),
      ),
    );
    return { ...ended, writes: disk.writes() - before };
  }

  return {
    disk,
    money,
    moments: moments as readonly Moment[],
    newer,
    breakReads,
    run,
    /** The Entries that the open list shows, as "title status amount date", sorted. */
    shown: () =>
      (list?.result.current.data ?? [])
        .flatMap((row) => (row.type === 'entry' ? [row.entry] : []))
        .map((one) => `${one.title} ${one.status} ${String(one.amount)} ${one.occurredOn}`)
        .sort(),
    /** Storage works again: what it kept is sent. */
    storageBack: () =>
      act(async () => {
        await database.tracker.flush();
      }),
    unsaved: () => database.tracker.getState().unsavedCount,
  };
}

export type Faulty = Awaited<ReturnType<typeof openFaulty>>;
