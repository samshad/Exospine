import { type Database, saveKeys, type Statement } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import {
  accountStatement,
  entrySeed,
  testAccount,
  testEntry,
  testTransferHalf,
} from '@/db/testing';
import {
  type AccountId,
  buildDeleteBundle,
  type CurrencyCode,
  type DeleteTarget,
  type Entry,
  type EntryId,
  utcMillis,
} from '@/domain';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './render-app';

type Row = Record<string, string | number | null>;

/** One delete action: every target lands in the bin under one group id, stamped `at`. */
export interface Deletion {
  group: string;
  at: number;
  targets: DeleteTarget[];
}

export const account = (id: string, name: string, closed = false, currency = 'CAD'): Statement =>
  accountStatement(
    testAccount({
      id: id as AccountId,
      name,
      isClosed: closed,
      currency: currency as CurrencyCode,
    }),
  );

export const lunch = (id: string, over: Partial<Entry> = {}) =>
  testEntry({ id: id as EntryId, title: `Lunch ${id}`, ...over });

export const half = (id: string, accountId: string, direction: 'outflow' | 'inflow') =>
  testTransferHalf({
    id: id as EntryId,
    accountId: accountId as AccountId,
    direction,
    amount: 1250 as never,
    currency: 'CAD' as CurrencyCode,
    title: 'Float',
  });

export const entryTarget = (entry: Entry): DeleteTarget => ({
  type: 'entry',
  entry,
  categoryName: null,
});

export const transferTarget = (from: string, to: string, fromId: string, toId: string) =>
  ({
    type: 'transfer',
    halves: [half(`${from}-out`, fromId, 'outflow'), half(`${to}-in`, toId, 'inflow')],
    fromName: from,
    toName: to,
  }) satisfies DeleteTarget;

export const NOW = new Date('2026-12-12T15:00:00Z').getTime();
export const DAY = 86_400_000;

const rowsOf = (target: DeleteTarget): Entry[] =>
  target.type === 'entry' ? [target.entry] : target.type === 'transfer' ? [...target.halves] : [];

/**
 * The app at `path` with `deletions` already in Recently Deleted (stored, then deleted);
 * `afterwards` changes what is stored before the page first reads it.
 */
export function renderBin(
  deletions: readonly Deletion[],
  accounts: readonly Statement[] = [],
  afterwards: readonly Statement[] = [],
) {
  const base = memoryStart([...ONBOARDED, account('chq', 'Chequing'), ...accounts]);
  const opened: Database[] = [];
  const start = async () => {
    const result = await base();
    if (result.kind !== 'ready') return result;
    const { tracker } = result.database;
    opened.push(result.database);
    for (const { group, at, targets } of deletions) {
      const seeded = await tracker.write(
        saveKeys.preference(`seed-${group}`),
        entrySeed(targets.flatMap(rowsOf)),
      );
      // Soft: a plain failure here stops the app's start, so the test then blames a missing element.
      expect.soft(seeded, `seed ${group}`).toMatchObject({ saved: true });
      const bundle = buildDeleteBundle(targets, utcMillis(at), group);
      const deleted = await tracker.write(
        saveKeys.preference(`del-${group}`),
        deleteBundleStatements(bundle),
      );
      expect.soft(deleted, `delete ${group}`).toMatchObject({ saved: true });
    }
    if (afterwards.length > 0) {
      const changed = await tracker.write(saveKeys.preference('afterwards'), afterwards);
      expect.soft(changed, 'afterwards').toMatchObject({ saved: true });
    }
    return result;
  };
  const rendered = renderApp({ path: '/settings/recently-deleted', start });
  const user = userEvent.setup();
  const rows = (sql: string) => opened[0]?.client.query<Row>(sql) ?? Promise.resolve([]);
  /** Refuses every later write, as when another tab takes the data. */
  const stop = () => {
    opened[0]?.tracker.stop();
  };
  return { ...rendered, user, rows, stop };
}

export const itemRow = (title: string) => screen.findByRole('listitem', { name: title });
