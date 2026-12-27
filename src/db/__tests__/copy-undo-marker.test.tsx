import { type EntryId, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { failReads, wrapperFor } from '@/db/testing';

import { useBulkCopy, useUndoBulkCopy } from '../hooks/use-bulk-copy-writes';
import { useSaveEntry } from '../hooks/use-entries';
import { countUndoneCopies, undoCopyStatements } from '../repositories/bulk-statements';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { getSelectionRows } from '../repositories/selection-rows';
import { binEntry, markerRows, writeBin } from '../testing/bin-fixture';
import { aMoment, BANK, doomed, openShaky, OTHER } from './marker-setup';

const COPY = 'copy' as EntryId;
const token = { actionId: 'act', copies: [{ id: COPY, stamp: utcMillis(2000) }] };
const undoAt = (now: number) => undoCopyStatements(token, new Set([COPY]), utcMillis(now));

/** A copy of one Entry of a Closed Account, made by the real hook. */
async function copied() {
  const app = await openShaky();
  const { database } = app;
  await writeBin(database, [
    createEntryStatement(binEntry('source', { accountId: BANK })),
    { sql: 'UPDATE accounts SET is_closed = 1 WHERE id = ?', params: [BANK] },
  ]);
  const wrapper = wrapperFor(database);
  const copy = renderHook(() => useBulkCopy(), { wrapper }).result;
  const undo = renderHook(() => useUndoBulkCopy(), { wrapper }).result;
  const save = renderHook(() => useSaveEntry(), { wrapper }).result;
  const rows = await getSelectionRows(database.client, ['source']);
  const done = await act(() =>
    copy.current.mutateAsync({ rows, targetId: OTHER, viewedBookId: null }),
  );
  const made = done.token;
  const id = made?.copies[0]?.id;
  const row = id === undefined ? null : await getEntry(database.client, id);
  if (made === null || row === null) throw new Error('no copy');
  const edit = async (title: string) => {
    await aMoment();
    await act(() =>
      save.current
        .mutateAsync({
          entry: { ...row, title },
          learned: null,
          next: [],
          isNew: false,
          fields: ['title'],
        })
        .catch(() => undefined),
    );
  };
  const pressUndo = async () => {
    await aMoment();
    return act(() => undo.current.mutateAsync(made).catch((error: unknown) => error));
  };
  return { ...app, row, edit, pressUndo };
}

describe('the statements of the Undo of a bulk copy', () => {
  it('write no marker for a copy edited after the read', async () => {
    const { database } = await openShaky();
    await writeBin(database, [
      createEntryStatement(binEntry(COPY)),
      { sql: 'UPDATE entries SET updated_at = 3000 WHERE id = ?', params: [COPY] },
    ]);

    await writeBin(database, undoAt(4000));

    expect(await getEntry(database.client, COPY)).not.toBeNull();
    expect(await markerRows(database, 'entries')).toEqual([]);
  });

  it('write no second marker for a copy deleted after the read', async () => {
    const { database } = await openShaky();

    await writeBin(database, undoAt(4000));

    expect(await markerRows(database, 'entries')).toEqual([]);
  });

  it('remove an unchanged copy with its marker, stamped later than the copy, also sent twice', async () => {
    const { database } = await openShaky();
    await writeBin(database, [createEntryStatement(binEntry(COPY))]);

    await writeBin(database, undoAt(1000));
    await writeBin(database, undoAt(1000));

    expect(await getEntry(database.client, COPY)).toBeNull();
    expect(await markerRows(database, 'entries')).toEqual([{ row_id: COPY, deleted_at: 2001 }]);
  });

  it('keep one marker when sent again, and it is counted whatever its stamp is', async () => {
    const { database } = await openShaky();
    await writeBin(database, [createEntryStatement(binEntry(COPY))]);
    const sent = undoAt(4000);
    expect(await countUndoneCopies(database.client, token)).toBe(0);

    await writeBin(database, sent);
    await writeBin(database, sent);

    expect(await markerRows(database, 'entries')).toEqual([{ row_id: COPY, deleted_at: 4000 }]);
    expect(await countUndoneCopies(database.client, token)).toBe(1);
  });

  it('count only their own copies when one of several was edited after the read', async () => {
    const { database } = await openShaky();
    const ids = ['a', 'b', 'c'] as EntryId[];
    const several = { actionId: 'act', copies: ids.map((id) => ({ id, stamp: utcMillis(2000) })) };
    await writeBin(
      database,
      [COPY, ...ids].map((id) => createEntryStatement(binEntry(id))),
    );
    // Another Undo, of a copy that is not one of these.
    await writeBin(database, undoAt(3000));
    await writeBin(database, [
      { sql: "UPDATE entries SET updated_at = 3000 WHERE id = 'b'", params: [] },
    ]);

    await writeBin(database, undoCopyStatements(several, new Set(ids), utcMillis(4000)));

    expect((await markerRows(database, 'entries')).map((row) => row.row_id).sort()).toEqual([
      'a',
      'c',
      COPY,
    ]);
    expect((await getEntry(database.client, 'b' as EntryId))?.id).toBe('b');
    expect(await countUndoneCopies(database.client, several)).toBe(2);
  });
});

describe('the Undo of a bulk copy in the app', () => {
  it('keeps a copy whose edit was still waiting when Undo was pressed', async () => {
    const { database, refuse, row, edit, pressUndo } = await copied();
    // Three tries fail: the edit, then the edit and the Undo as Undo is pressed.
    refuse(3);
    await edit('Rent');
    await pressUndo();

    await act(() => database.tracker.flush());

    expect((await getEntry(database.client, row.id))?.title).toBe('Rent');
    expect(await doomed(database)).toEqual([]);
  });

  it('writes no marker for a copy edited while the Undo waited', async () => {
    const { database, refuse, row, edit, pressUndo } = await copied();
    // The Undo fails, fails again as the edit is saved, and the edit lands in that same pass.
    refuse(2);
    await pressUndo();
    await edit('Rent');

    await act(() => database.tracker.flush());

    expect((await getEntry(database.client, row.id))?.title).toBe('Rent');
    expect(await markerRows(database, 'entries')).toEqual([]);
  });

  it('says the copy is left when the waiting edit lands just before the Undo', async () => {
    const { database, refuse, row, edit, pressUndo } = await copied();
    refuse(1);
    await edit('Rent');

    const answer = await pressUndo();

    expect(await getEntry(database.client, row.id)).not.toBeNull();
    expect(answer).toEqual({ removed: 0, left: 1 });
  });

  it('tells the planned counts when the check after the saved Undo cannot be read', async () => {
    const { database, row, pressUndo } = await copied();
    failReads(database.client, 'CROSS JOIN delete_markers', 3);

    const answer = await pressUndo();

    expect(answer).toEqual({ removed: 1, left: 0 });
    expect(await getEntry(database.client, row.id)).toBeNull();
  });

  it('ends right when the answer of the Undo was lost and it is sent again', async () => {
    const { database, loseAnswer, row, pressUndo } = await copied();
    loseAnswer();
    await pressUndo();
    const markers = await markerRows(database, 'entries');

    await act(() => database.tracker.flush());

    expect(await getEntry(database.client, row.id)).toBeNull();
    expect(markers).toHaveLength(1);
    expect(await markerRows(database, 'entries')).toEqual(markers);
  });
});
