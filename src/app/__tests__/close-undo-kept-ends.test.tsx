/** How the hold of a kept Undo of a close ends, and the other ways back from Recently Deleted (#700). */
import { heldEntries } from '@/components/domain/held-entries';
import type { EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  closeAccount,
  type ClosedApp,
  keepCloseUndo,
  openEntry,
  stored,
  toasts,
} from './helpers/close-kept';
import { deleteAccountElsewhere } from './helpers/deleted-account';
import { startClock } from './helpers/schedule-app';

/** The holds outlive a screen, so each test stops its tracker: that frees them for the next one. */
let opened: { readonly stop: () => void } | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const holds = (...ids: string[]) => ids.map((id) => heldEntries.holdsAny([id as EntryId]));
const GIFT = 'gift chq scheduled Gift';
const BACK = { open: true, entries: [GIFT, 'rent chq scheduled Rent'], bin: [] };

/** Opens Rent, gives it a new Title and saves. */
async function renameRent(app: ClosedApp) {
  const dialog = await openEntry(app, 'rent');
  await app.user.type(dialog.getByLabelText('Title (optional)'), ' new');
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
}

it('an Undo that is refused lets go of the rows', async () => {
  const app = await keepCloseUndo();
  opened = app;
  app.work();
  await deleteAccountElsewhere(
    { write: async (sql) => (await app.meanwhile([{ sql }]), { saved: true }) },
    'chq',
  );
  await app.retry();
  expect(app.unsaved()).toBe(0);
  expect(holds('rent', 'gift')).toEqual([false, false]);
  // As the close left it: Rent on the default Account (Cash), Gift in Recently Deleted.
  const refused = { open: false, bin: ['Gift on chq'] };
  expect(await stored(app)).toEqual({ ...refused, entries: ['rent default scheduled Rent'] });
  await renameRent(app);
  expect(await stored(app)).toEqual({ ...refused, entries: ['rent default scheduled Rent new'] });
});

it('an Undo that could not be checked lets go of the rows', async () => {
  const app = await keepCloseUndo();
  opened = app;
  app.failNext(3, 'FROM recently_deleted WHERE group_id = ?');
  await app.mend();
  const unchecked = "Couldn't check the undo. Look at Chequing and at Recently Deleted.";
  expect(await screen.findByText(unchecked, undefined, { timeout: 4000 })).toBeVisible();
  expect(holds('rent', 'gift')).toEqual([false, false]);
  expect(await stored(app)).toEqual(BACK);
  await renameRent(app);
  expect(await stored(app)).toEqual({ ...BACK, entries: [GIFT, 'rent chq scheduled Rent new'] });
});

async function atRecentlyDeleted(app: ClosedApp) {
  await app.go('/settings/recently-deleted');
  await screen.findAllByRole('listitem');
}

const dialogs = () => [...screen.queryAllByRole('dialog'), ...screen.queryAllByRole('alertdialog')];

describe('while the Undo waits', () => {
  it('Restore all writes nothing and says nothing', async () => {
    const app = await keepCloseUndo({ stop: ['Rent', 'Gift'] });
    opened = app;
    await atRecentlyDeleted(app);
    app.work();
    await app.user.click(screen.getByRole('button', { name: 'Restore all' }));
    await app.settle();
    expect(toasts().join()).not.toMatch(/restored/i);
    expect(app.unsaved()).toBe(1);
    await app.mend();
    expect(await stored(app)).toEqual(BACK);
  });

  it('Restore of a stopped Transfer asks and says nothing', async () => {
    const app = await keepCloseUndo({ transfer: true, stop: ['Top up'] });
    opened = app;
    await atRecentlyDeleted(app);
    app.work();
    await app.user.click(screen.getByRole('button', { name: 'Restore' }));
    await app.settle();
    expect(dialogs()).toEqual([]);
    expect(toasts().join()).not.toMatch(/restored/i);
    await app.mend();
    expect(await stored(app)).toEqual({
      open: true,
      entries: ['tr-in sav scheduled Top up', 'tr-out chq scheduled Top up'],
      bin: [],
    });
  });

  it('the Account picker that was open before Undo was pressed writes nothing', async () => {
    const app = await closeAccount();
    opened = app;
    await atRecentlyDeleted(app);
    const row = within(screen.getByRole('listitem', { name: 'Gift' }));
    await app.user.click(row.getByRole('button', { name: 'Restore' }));
    const picker = await screen.findByRole('dialog');
    app.refuse();
    await app.user.click(app.undo);
    await app.settle();
    expect(app.unsaved()).toBe(1);
    app.work();
    await app.user.click(within(picker).getByRole('button', { name: 'Restore' }));
    await app.settle();
    expect(picker).toBeVisible();
    expect(toasts().join()).not.toMatch(/restored/i);
    await app.mend();
    expect(await stored(app)).toEqual(BACK);
  });
});
