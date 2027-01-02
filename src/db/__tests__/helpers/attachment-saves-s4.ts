/** What can become of a saved $45.00 Entry while its photo goes up, and what the person then reads. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import { EMPTY_CLOSE_PLAN, type Entry, type EntryId } from '@/domain';

import { useCloseAccount } from '../../hooks/use-account-close';
import { useDeleteEntry, useUndoGroup } from '../../hooks/use-delete-writes';
import { getEntry } from '../../repositories/entries-repository';
import { binAccount } from '../../testing/bin-fixture';
import { wrapperFor } from '../../testing/query-wrapper';
import type { Saves } from './attachment-saves';
import { GROCERIES, groceries, SAVINGS, trashed } from './attachment-saves-rows';
import { storedAttachment } from './attachments';
import { entriesOn } from './sync-attachments';

export const FAILED_TEXT = 'Saved. The attachment could not be added.';

/** Starts an upload that does not finish until the returned `release` runs. */
export async function pickHeld(app: Saves, ...names: string[]) {
  const release = app.drive.hold('upload');
  const ids = names.map((name) => app.pick(name).id);
  await waitFor(() => {
    expect(app.stateOf(ids[0] ?? '')).toBe('sending');
  });
  return { ids, release };
}

const hooksOf = (app: Saves) =>
  renderHook(() => ({ del: useDeleteEntry(), undo: useUndoGroup(), close: useCloseAccount() }), {
    wrapper: wrapperFor(app.device.database, app.device.queryClient),
  }).result;

/** The person deletes the Entry. Returns the press of Undo. */
export async function deleteSaved(app: Saves, id = 'e1') {
  const hooks = hooksOf(app);
  const entry = await getEntry(app.device.database.client, id as EntryId);
  if (!entry) throw new Error(`no entry ${id}`);
  const group = await act(() => hooks.current.del.mutateAsync({ entry, categoryName: null }));
  return () => act(() => hooks.current.undo.mutateAsync(group));
}

export interface Fate {
  readonly fate: string;
  readonly message: string;
  /** Laid over the $45.00 Entry before it is saved. */
  readonly over?: Partial<Entry>;
  /** How `money` writes the Entry at the end; none when it stays deleted. */
  readonly stored: readonly string[];
  /** The upload fails: before Save, or after it. Its file is in Drive all the same. */
  readonly fails?: 'before' | 'after';
  /** Drive refuses the failing upload instead, so that no file of it is stored. */
  readonly refused?: boolean;
  /** What happens between Save and the end of the upload. */
  readonly meanwhile?: (app: Saves) => Promise<unknown>;
}

export const FATES: readonly Fate[] = [
  {
    fate: 'the upload fails after Save',
    message: FAILED_TEXT,
    stored: [GROCERIES],
    fails: 'after',
  },
  {
    fate: 'the upload had failed before Save',
    message: FAILED_TEXT,
    stored: [GROCERIES],
    fails: 'before',
  },
  {
    fate: 'the Entry was deleted',
    message: 'The attachment was not added, because the entry was deleted.',
    stored: [],
    meanwhile: (app) => deleteSaved(app),
  },
  {
    fate: 'its Account was closed',
    message: 'The attachment was not added, because its account is closed.',
    over: { accountId: SAVINGS },
    stored: ['e1 posted 4500 outflow sav 2026-12-05 -'],
    meanwhile: (app) => {
      const hooks = hooksOf(app);
      return act(() =>
        hooks.current.close.mutateAsync({
          account: binAccount(SAVINGS),
          primaryId: null,
          plan: EMPTY_CLOSE_PLAN,
          viewedBookId: null,
        }),
      );
    },
  },
  {
    fate: 'it holds 50 already',
    message: 'An entry can hold 50 attachments.',
    stored: [GROCERIES],
    meanwhile: (app) =>
      app.device.save(
        'entry:fifty',
        Array.from({ length: 50 }, (_, index) =>
          storedAttachment({
            id: `f${String(index)}`,
            entryId: 'e1' as EntryId,
            driveFileId: `drive-file-f${String(index)}`,
            fileName: `f${String(index)}.png`,
          }),
        ),
      ),
  },
];

export const REFUSED_FATES: readonly Fate[] = [
  {
    fate: 'Drive refuses the upload after Save',
    message: FAILED_TEXT,
    stored: [GROCERIES],
    fails: 'after',
    refused: true,
  },
  {
    fate: 'Drive had refused the upload before Save',
    message: FAILED_TEXT,
    stored: [GROCERIES],
    fails: 'before',
    refused: true,
  },
];

/**
 * Saves the Entry with one photo per name, lets `fate` happen and lets the uploads end. Returns
 * the stored Entries as they were just before that end.
 */
export async function meetFate(app: Saves, fate: Fate, names: readonly string[]) {
  let ids: string[] = [];
  let release: () => void = () => undefined;
  const failUpload = () => {
    if (fate.refused) app.drive.failNext('upload', 'full');
    else app.drive.loseAnswer('upload');
  };
  if (fate.fails === 'before') {
    for (const name of names) {
      failUpload();
      const { id } = app.pick(name);
      ids.push(id);
      await waitFor(() => {
        expect(app.stateOf(id)).toBe('failed');
      });
    }
  } else {
    ({ ids, release } = await pickHeld(app, ...names));
  }
  expect(await app.saveNew(groceries(fate.over), { add: ids })).toBeNull();
  await fate.meanwhile?.(app);
  if (fate.fails === 'after') for (const _ of names) failUpload();
  const before = await entriesOn(app.device);
  release();
  await app.settled();
  const inTrash = fate.refused ? [] : [...names].sort();
  await waitFor(() => {
    expect(trashed(app.drive).sort()).toEqual(inTrash);
  });
  return before;
}
