/** Plan §5: `useEntryAttachments`, the files of one Entry as a screen reads them. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { AccountId, Attachment, EntryId } from '@/domain';
import { useEntryAttachments, useSaveEntry } from '@/db';
import { accountStatement, testAccount, testTransfer, wrapperFor } from '@/db/testing';

import { createEntryStatement } from '../repositories/entries-repository';
import { entryOf, entryStatement } from './helpers/sync-data';
import { createWorld, type Device, tick } from './helpers/sync-devices';
import { entriesOn, link, receiptOf } from './helpers/sync-attachments';
import { picked, storeOf, untilListed, uploadDevice } from './helpers/sync-uploads';

const world = createWorld();
afterEach(() => {
  world.end();
});

interface Of {
  readonly entryId: EntryId;
  readonly transferGroup: string | null;
}

const entry = (id: string): Of => ({ entryId: id as EntryId, transferGroup: null });
const halfOfMove = (id: string): Of => ({ entryId: id as EntryId, transferGroup: 'move' });

const SAVINGS = 'savings' as AccountId;

/** Two Expenses from Cash and one Transfer from Cash to Savings. */
const device = async () => {
  const { device: on } = await uploadDevice(world, {
    seed: [
      accountStatement(testAccount({ id: SAVINGS, name: 'Savings' })),
      entryStatement('rent'),
      entryStatement('tea'),
      ...testTransfer('move', 'default' as AccountId, SAVINGS).map(createEntryStatement),
    ],
  });
  return on;
};

const receipt = (id: string, at: number, entryId: string): Attachment =>
  receiptOf(id, at, { entryId: entryId as EntryId });

const open = (on: Device, of: Of | null) =>
  renderHook((asked: Of | null) => ({ files: useEntryAttachments(asked), save: useSaveEntry() }), {
    wrapper: wrapperFor(on.database, on.queryClient),
    initialProps: of,
  });

type Open = ReturnType<typeof open>;

const ids = (hook: Open) => hook.result.current.files.data?.map((one) => one.id);

const shows = (hook: Open, wanted: readonly string[]) =>
  waitFor(() => {
    expect(ids(hook)).toEqual(wanted);
  });

/** Every column of every Entry but the change stamp: amount, Account and date are among them. */
const money = async (on: Device) =>
  (await entriesOn(on)).map((row): typeof row => ({ ...row, updated_at: null }));

/** Saves the Entry `rent` as it is, as its editor does, with only this change of its files. */
const saveRent = (hook: Open, add: readonly string[], remove: readonly string[]) =>
  act(async () => {
    const rent = entryOf('rent');
    await hook.result.current.save.mutateAsync({
      entry: rent,
      isNew: false,
      fields: ['title'],
      learned: null,
      next: [],
      attachments: { add, remove },
    });
  });

describe('the files of one Entry', () => {
  it('are oldest first, and never those of another Entry', async () => {
    const on = await device();
    // Added in neither the order of time nor the order of the ids.
    await link(on, receipt('a-late', 3000, 'rent'));
    await link(on, receipt('b-early', 2000, 'rent'));
    await link(on, receipt('c-tea', 1000, 'tea'));

    const hook = open(on, entry('rent'));

    await shows(hook, ['b-early', 'a-late']);
  });

  it.each(['move-out', 'move-in'])('of a Transfer, asked by %s, are those of both', async (id) => {
    const on = await device();
    await link(on, receipt('on-in', 3000, 'move-in'));
    await link(on, receipt('on-out', 2000, 'move-out'));
    await link(on, receipt('on-rent', 1000, 'rent'));

    const hook = open(on, halfOfMove(id));

    await shows(hook, ['on-out', 'on-in']);
  });

  it('are not asked for without an Entry', async () => {
    const on = await device();
    await link(on, receipt('r1', 2000, 'rent'));

    const hook = open(on, null);
    // Far longer than the read below takes on this in-memory database.
    await tick(200);

    expect(hook.result.current.files.fetchStatus).toBe('idle');
    expect(hook.result.current.files.isFetched).toBe(false);
    expect(ids(hook)).toBeUndefined();

    hook.rerender(entry('rent'));
    await shows(hook, ['r1']);
  });

  it('show a receipt linked or unlinked while open, and the money stays', async () => {
    const on = await device();
    const before = await money(on);
    const hook = open(on, entry('rent'));
    await shows(hook, []);
    const [upload] = storeOf(on).add([picked('a.png')]);
    const id = upload?.id ?? '';
    await untilListed(on, ['a.png done']);

    await saveRent(hook, [id], []);
    await shows(hook, [id]);
    expect(await money(on)).toEqual(before);

    await saveRent(hook, [], [id]);
    await shows(hook, []);
    expect(await money(on)).toEqual(before);
    expect(before.map((row) => row.id)).toEqual(['move-in', 'move-out', 'rent', 'tea']);
  });
});
