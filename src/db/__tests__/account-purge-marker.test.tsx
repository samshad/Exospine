import { buildDeleteBundle, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { usePurgeAccountDeletedEntries } from '../hooks/use-account-writes';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { purgeAccountBinStatements } from '../repositories/accounts-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { binEntry, markerRows, writeBin } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { aMoment, BANK, doomed, openShaky, OTHER } from './marker-setup';

const ENTRY = binEntry('e1', { accountId: BANK });
const HALVES = testTransfer('tg', BANK, OTHER, { updatedAt: utcMillis(2000) });

/** One deleted Entry (item `g1:e1`) and one deleted Transfer (item `g2:tg`) of the Account. */
async function deleted() {
  const app = await openShaky();
  const { database } = app;
  const at = utcMillis(5000);
  const entry = buildDeleteBundle([{ type: 'entry', entry: ENTRY, categoryName: null }], at, 'g1');
  const transfer = buildDeleteBundle(
    [{ type: 'transfer', halves: HALVES, fromName: 'bank', toName: 'other' }],
    at,
    'g2',
  );
  await writeBin(database, [ENTRY, ...HALVES].map(createEntryStatement));
  await writeBin(database, [...deleteBundleStatements(entry), ...deleteBundleStatements(transfer)]);
  const wrapper = wrapperFor(database);
  const purge = renderHook(() => usePurgeAccountDeletedEntries(), { wrapper }).result;
  const restore = renderHook(() => useRestoreItem(), { wrapper }).result;
  return {
    ...app,
    items: await listAllBinItems(database.client),
    pressPurge: async () => {
      await aMoment();
      return act(() => purge.current.mutateAsync(BANK).catch((error: unknown) => error));
    },
    pressRestore: async (itemId: string) => {
      await aMoment();
      return act(() => restore.current.mutateAsync({ itemId }).catch((error: unknown) => error));
    },
  };
}

const live = async (app: Awaited<ReturnType<typeof deleted>>) => {
  const rows = await Promise.all(
    [ENTRY, ...HALVES].map(({ id }) => getEntry(app.database.client, id)),
  );
  return rows.flatMap((row) => row?.id ?? []);
};

describe('the statements of "Delete them for good"', () => {
  it.each(['g1:e1', 'g2:tg'])('leave %s alone when it was restored after the read', async (id) => {
    const app = await deleted();
    const plan = await planRestoreItem(app.database.client, id, utcMillis(6000));
    await writeBin(app.database, plan.statements);
    const back = await live(app);
    const stored = await markerRows(app.database, 'entries');

    await writeBin(app.database, purgeAccountBinStatements(BANK, app.items, utcMillis(9000)));

    expect(await live(app)).toEqual(back);
    expect(back).toHaveLength(id === 'g1:e1' ? 1 : 2);
    // The restored rows keep the marker their delete stored, with its old stamp.
    const kept = stored.filter((marker) => back.some((row) => row === marker.row_id));
    expect(await markerRows(app.database, 'entries')).toEqual(expect.arrayContaining(kept));
    expect(await doomed(app.database)).toEqual([]);
  });

  it.each([0, 1])(
    'give neither half of a Transfer a marker when only half %s is live',
    async (at) => {
      const app = await deleted();
      const half = HALVES[at] ?? HALVES[0];
      await writeBin(app.database, [createEntryStatement({ ...half, updatedAt: utcMillis(6000) })]);

      await writeBin(app.database, purgeAccountBinStatements(BANK, app.items, utcMillis(9000)));

      const stamps = (await markerRows(app.database, 'entries')).map((row) => [
        row.row_id,
        row.deleted_at,
      ]);
      // The Entry is purged; both halves still carry the stamp of their delete.
      expect(Object.fromEntries(stamps)).toEqual({
        e1: 9000,
        [HALVES[0].id]: 5000,
        [HALVES[1].id]: 5000,
      });
      expect(await live(app)).toEqual([half.id]);
      expect(await doomed(app.database)).toEqual([]);
    },
  );

  it('write no marker for an Entry that is live again while its item is still there', async () => {
    const app = await deleted();
    await writeBin(app.database, [createEntryStatement({ ...ENTRY, updatedAt: utcMillis(6000) })]);

    await writeBin(app.database, purgeAccountBinStatements(BANK, app.items, utcMillis(9000)));

    expect(await live(app)).toEqual(['e1']);
    expect(await doomed(app.database)).toEqual([]);
  });

  it('leave the first markers as they are when all was purged already', async () => {
    const app = await deleted();
    const sent = purgeAccountBinStatements(BANK, app.items, utcMillis(9000));
    await writeBin(app.database, sent);
    const markers = await markerRows(app.database, 'entries');
    expect(markers.map((row) => row.deleted_at)).toEqual([9000, 9000, 9000]);

    await writeBin(app.database, sent);
    await writeBin(app.database, purgeAccountBinStatements(BANK, app.items, utcMillis(9500)));

    expect(await markerRows(app.database, 'entries')).toEqual(markers);
    expect(await listAllBinItems(app.database.client)).toEqual([]);
  });

  it('stamp the markers later than the rows when the clock is behind', async () => {
    const app = await deleted();

    await writeBin(app.database, purgeAccountBinStatements(BANK, app.items, utcMillis(1000)));

    const markers = await markerRows(app.database, 'entries');
    expect(markers.map((row) => row.deleted_at)).toEqual([2001, 2001, 2001]);
  });
});

describe('"Delete them for good" in the app', () => {
  it.each(['g1:e1', 'g2:tg'])(
    'keeps %s, whose Restore was still waiting when it was pressed',
    async (id) => {
      const app = await deleted();
      // The Restore fails, then the Restore and the purge as the purge is pressed.
      app.refuse(3);
      await app.pressRestore(id);
      await app.pressPurge();

      await act(() => app.database.tracker.flush());

      expect(await live(app)).toHaveLength(id === 'g1:e1' ? 1 : 2);
      expect(await doomed(app.database)).toEqual([]);
    },
  );

  it('keeps an Entry restored while the purge waited', async () => {
    const app = await deleted();
    // The purge fails, fails again as the Restore is saved, and the Restore lands in that pass.
    app.refuse(2);
    await app.pressPurge();
    await app.pressRestore('g1:e1');

    await act(() => app.database.tracker.flush());

    expect(await live(app)).toEqual(['e1']);
    expect(await doomed(app.database)).toEqual([]);
  });

  it('ends right when the answer was lost and it is sent again', async () => {
    const app = await deleted();
    app.loseAnswer();
    await app.pressPurge();
    const markers = await markerRows(app.database, 'entries');

    await act(() => app.database.tracker.flush());

    expect(markers).toHaveLength(3);
    expect(await markerRows(app.database, 'entries')).toEqual(markers);
    expect(await live(app)).toEqual([]);
  });
});
