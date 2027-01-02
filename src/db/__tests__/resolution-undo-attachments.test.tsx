/**
 * Mark paid or Skip a monthly bill, then press Undo after the next one got a receipt, changed or was
 * deleted (M5.5 build plan §6 "Undo" and §11 "QA2", story 35).
 */
import {
  buildDeleteBundle,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  planResolution,
  RESOLUTION_FIELDS,
  undoRefusedText,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useResolve, useUndoResolution } from '../hooks/use-resolution-writes';
import {
  linkAttachmentStatement,
  stampEntryStatement,
} from '../repositories/attachments-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { namesOn, openWith, watchRows } from './attachments-entry-change-setup';
import { attachmentRows, entryRows, testAttachment } from './helpers/attachments';
import { bill, day, eid, stamp } from './schedule-fixtures';

const NEXT = eid('e1_n1');
const NEEDS_ATTENTION = "Couldn't undo. The next one has attachments or needs attention.";
const CHANGED = "Couldn't undo. It changed since.";

/** The monthly bill `e1` of 12.00, due 5 Dec 2026, marked paid or skipped on 10 Dec. */
async function resolveBill(action: 'pay' | 'skip') {
  const row = bill('e1', '2026-12-05');
  const { database, client } = await openWith([createEntryStatement(row)]);
  const wrapper = wrapperFor(database);
  const resolve = renderHook(() => useResolve(), { wrapper }).result;
  const undo = renderHook(() => useUndoResolution(), { wrapper }).result;
  const plan = planResolution([row], {
    action,
    paidOn: day('2026-12-10'),
    amount: null,
    fromNowOn: false,
    fallbackId: () => 'fb',
    stamp: 'now',
    now: stamp(50_000),
  });
  const done = await act(() =>
    resolve.current.mutateAsync({ plans: [plan], fields: RESOLUTION_FIELDS }),
  );
  const { tracker } = database;

  return {
    client,
    undo: () => act(() => undo.current.mutateAsync(done.undo)),
    /** As the app adds a receipt: the link and the Entry's new stamp in one transaction. */
    addReceipt: async (entryId: EntryId) => {
      const before = (await getEntry(client, entryId))?.updatedAt;
      const added = testAttachment({ id: 'at-new', entryId, fileName: 'new.jpg' });
      await tracker.write('entry:receipt', [
        linkAttachmentStatement(added),
        stampEntryStatement(entryId, utcMillis(Date.now())),
      ]);
      expect((await getEntry(client, entryId))?.updatedAt).not.toBe(before);
    },
    rename: () =>
      tracker.write('entry:rename', [
        {
          sql: "UPDATE entries SET title = 'Renamed', updated_at = updated_at + 1 WHERE id = ?",
          params: [NEXT],
        },
      ]),
    deleteNext: async () => {
      const entry = await getEntry(client, NEXT);
      if (entry === null) throw new Error('no next one');
      const target = { type: 'entry', entry, categoryName: null } as const;
      const bundle = buildDeleteBundle([target], utcMillis(Date.now()), 'g');
      await tracker.write('entry:delete', deleteBundleStatements(bundle));
      expect(await getEntry(client, NEXT)).toBeNull();
    },
  };
}

type App = Awaited<ReturnType<typeof resolveBill>>;

/** Status, amount, date and Account as stored; null when the Entry is not stored. */
async function money(app: App, id: string) {
  const entry = await getEntry(app.client, eid(id));
  return entry === null ? null : [entry.status, entry.amount, entry.occurredOn, entry.accountId];
}

/** Presses Undo, is told `text`, and finds every Entry and Attachment as it was before the press. */
async function refused(app: App, text: string) {
  const entries = await entryRows(app.client);
  const files = await attachmentRows(app.client);
  const unchanged = await watchRows(app.client);

  const result = await app.undo();

  expect(result.undone).toBe(0);
  expect(result.refused.map(({ reason, count }) => [undoRefusedText(reason), count])).toEqual([
    [text, 1],
  ]);
  expect(await entryRows(app.client)).toEqual(entries);
  expect(await attachmentRows(app.client)).toEqual(files);
  await unchanged();
}

describe.each([
  ['Mark paid', 'pay', 'posted', '2026-12-10'],
  ['Skip', 'skip', 'skipped', '2026-12-05'],
] as const)('Undo after %s', (_, action, status, resolvedOn) => {
  const resolved = [status, 1200, resolvedOn, DEFAULT_ACCOUNT_ID];
  const next = ['scheduled', 1200, '2027-01-05', DEFAULT_ACCOUNT_ID];
  const other = ['posted', 777, '2026-11-03', DEFAULT_ACCOUNT_ID];

  it('is refused when the next one has a receipt, which stays with it', async () => {
    const app = await resolveBill(action);
    await app.addReceipt(NEXT);

    await refused(app, NEEDS_ATTENTION);

    expect(await money(app, 'e1')).toEqual(resolved);
    expect(await money(app, NEXT)).toEqual(next);
    expect(await money(app, 'other')).toEqual(other);
    expect(await namesOn(app.client, NEXT)).toEqual(['new.jpg']);
  });

  it('works without a receipt: the bill waits again and the next one is gone', async () => {
    const app = await resolveBill(action);
    expect(await money(app, NEXT)).toEqual(next);
    const unchanged = await watchRows(app.client);

    expect(await app.undo()).toEqual({ undone: 1, refused: [] });

    expect(await money(app, 'e1')).toEqual(['scheduled', 1200, '2026-12-05', DEFAULT_ACCOUNT_ID]);
    expect(await money(app, NEXT)).toBeNull();
    expect(await money(app, 'other')).toEqual(other);
    await unchanged();
  });

  it('is refused as changed when only the title of the next one changed', async () => {
    const app = await resolveBill(action);
    await app.rename();

    await refused(app, CHANGED);

    expect(await money(app, 'e1')).toEqual(resolved);
    expect(await money(app, NEXT)).toEqual(next);
  });

  it.each(['with', 'without'] as const)(
    'is refused as changed when the next one was deleted, %s a receipt',
    async (receipt) => {
      const app = await resolveBill(action);
      if (receipt === 'with') await app.addReceipt(NEXT);
      await app.deleteNext();

      await refused(app, CHANGED);

      expect(await money(app, 'e1')).toEqual(resolved);
      expect(await money(app, NEXT)).toBeNull();
      expect(await money(app, 'other')).toEqual(other);
    },
  );

  it('is refused as changed when the receipt is on the resolved bill itself', async () => {
    const app = await resolveBill(action);
    await app.addReceipt(eid('e1'));

    await refused(app, CHANGED);

    expect(await money(app, 'e1')).toEqual(resolved);
    expect(await money(app, NEXT)).toEqual(next);
    expect(await namesOn(app.client, 'e1')).toEqual(['new.jpg']);
    expect(await namesOn(app.client, NEXT)).toEqual([]);
  });
});
