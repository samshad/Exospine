import { SYNCED_BACKUP_TABLES } from '@/domain';
import { act, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { saveKeys } from '../save/save-keys';
import type { SaveTracker } from '../save/save-tracker';
import { clearThisDevice } from '../snapshot/clear-device';
import { openLoanApp, paid } from './undo-loan-setup';

/**
 * The worst order for a change that landed just before a Clear: the kept change W is held back, so
 * it is planned again, and reads while another kept change X is still being tried. The write of the
 * new plan is queued behind the Clear.
 */
async function clearWhileLandedIsPlannedAgain(
  storage: DbClient,
  tracker: SaveTracker,
  keptPress: () => Promise<unknown>,
) {
  const query = storage.query.bind(storage);
  const transaction = storage.transaction.bind(storage);
  storage.transaction = () => Promise.reject(new Error('disk full'));
  await act(async () => {
    await expect(keptPress()).rejects.toThrow('Not saved yet');
    await tracker.write(saveKeys.preference('other'), [
      { sql: `INSERT INTO device_preferences (key, value) VALUES ('other', '1')` },
    ]);
  });
  // Something saved meanwhile holds W back.
  await transaction([{ sql: 'UPDATE loans SET updated_at = updated_at + 1' }]);

  const log: string[] = [];
  let letOtherGo: () => void = () => undefined;
  const otherHeld = new Promise<void>((go) => {
    letOtherGo = go;
  });
  storage.query = async (sql, params) => {
    const rows = await query<never>(sql, params);
    log.push('read');
    return rows;
  };
  storage.transaction = async (statements) => {
    const sql = statements.map((one) => one.sql).join('\n');
    if (sql.includes(`'other'`)) await otherHeld;
    const name = sql.includes('DELETE FROM books')
      ? 'clear'
      : sql.includes(`'other'`)
        ? 'other'
        : log.includes('clear')
          ? 'write after clear'
          : 'W';
    log.push(name);
    await transaction(statements);
  };

  await act(async () => {
    const cleared = clearThisDevice(tracker);
    // X, the Clear and the write of the new plan.
    await waitFor(() => {
      expect(tracker.getState().unsavedCount).toBe(3);
    });
    expect(log).not.toContain('clear');
    letOtherGo();
    await cleared;
    await tracker.finish();
  });

  // The new plan read before the Clear was sent, and its write ran after it.
  const beforeClear = log.slice(log.indexOf('W') + 1, log.indexOf('clear'));
  expect(beforeClear.filter((one) => one === 'read').length).toBeGreaterThan(1);
  expect(log).toContain('write after clear');

  for (const table of [...SYNCED_BACKUP_TABLES, 'device_preferences']) {
    const rows = await query(`SELECT * FROM ${table}`);
    if (table === 'books') expect(rows, table).toMatchObject([{ id: 'home' }]);
    else if (table === 'device_preferences') {
      expect(rows, table).toMatchObject([{ key: 'compactPending' }]);
    } else expect(rows, table).toEqual([]);
  }
}

it('a Restore planned again writes nothing on a device cleared meanwhile', async () => {
  const app = await openLoanApp([]);
  const row = paid('p1', 60000);
  await app.add(row);
  await app.removeAs('g-p1', row);
  const itemId = await app.binItem('p1');
  await clearWhileLandedIsPlannedAgain(app.storage, app.tracker, () =>
    app.hooks.current.restoreItem.mutateAsync({ itemId }),
  );
});
