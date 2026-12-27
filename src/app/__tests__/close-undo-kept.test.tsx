/** What a person does to the Entries of a closed Account while the Undo of the close is kept (#700). */
import type { EntryId } from '@/domain';
import { heldEntries } from '@/components/domain/held-entries';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  closeAccount,
  type ClosedApp,
  keepCloseUndo,
  openEntry,
  stored,
  toasts,
} from './helpers/close-kept';
import { startClock } from './helpers/schedule-app';

/** The holds outlive a screen, so each test stops its tracker: that frees them for the next one. */
let opened: { readonly stop: () => void } | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

type Press = 'Save' | 'Mark paid' | 'Delete';
type Storage = 'refuses' | 'works';

/** In the open editor, as far as it lets a person: a new Title for Save, then the press. */
async function pressIn(
  app: ClosedApp,
  dialog: Awaited<ReturnType<typeof openEntry>>,
  press: Press,
) {
  if (press === 'Save') await app.user.type(dialog.getByLabelText('Title (optional)'), ' new');
  await app.user.click(dialog.getByRole('button', { name: press }));
  await app.settle();
}

/** Pressed while the Undo is kept; again after it has landed if the editor had to wait. */
async function pressedMeanwhile(id: string, press: Press, storage: Storage, transfer: boolean) {
  const app = await keepCloseUndo({ transfer });
  opened = app;
  const dialog = await openEntry(app, id);
  if (storage === 'works') app.work();
  await pressIn(app, dialog, press);
  await app.mend();
  if (screen.queryByRole('dialog', { name: 'Edit entry' }) !== null) {
    await waitFor(() => {
      expect(dialog.getByRole('button', { name: press })).toBeEnabled();
    });
    await pressIn(app, dialog, press);
  }
  expect(app.unsaved()).toBe(0);
  return stored(app);
}

const GIFT = 'gift chq scheduled Gift';

describe.each<Storage>(['refuses', 'works'])('storage %s at the second press', (storage) => {
  it.each<{ press: Press; entries: string[]; bin: string[] }>([
    { press: 'Save', entries: [GIFT, 'rent chq scheduled Rent new'], bin: [] },
    { press: 'Mark paid', entries: [GIFT, 'rent chq posted Rent'], bin: [] },
    { press: 'Delete', entries: [GIFT], bin: ['Rent on chq'] },
  ])('$press of a moved Entry keeps it on the Account', async ({ press, entries, bin }) => {
    expect(await pressedMeanwhile('rent', press, storage, false)).toEqual({
      open: true,
      entries,
      bin,
    });
  });

  it.each<{ press: Press; entries: string[]; bin: string[] }>([
    {
      press: 'Save',
      entries: ['tr-in sav scheduled Top up new', 'tr-out chq scheduled Top up new'],
      bin: [],
    },
    {
      press: 'Mark paid',
      entries: ['tr-in sav posted Top up', 'tr-out chq posted Top up'],
      bin: [],
    },
    { press: 'Delete', entries: [], bin: ['Chequing → Savings on chq'] },
  ])('$press of a Transfer by its other half does too', async ({ press, entries, bin }) => {
    expect(await pressedMeanwhile('tr-in', press, storage, true)).toEqual({
      open: true,
      entries,
      bin,
    });
  });
});

it('Mark paid in the Scheduled list keeps the Entry on the Account', async () => {
  const app = await keepCloseUndo();
  opened = app;
  await app.go('/entries/scheduled');
  const pay = await screen.findByRole('button', { name: /Mark paid|Pay now/ });
  app.work();
  await app.user.click(pay);
  await app.settle();
  await app.mend();
  expect((await stored(app)).entries).toContainEqual(expect.stringMatching(/^rent chq /));
});

/** Presses `name` at Gift in Recently Deleted, and again in the dialog that asks, if one opens. */
async function atGift(app: ClosedApp, name: string) {
  await app.go('/settings/recently-deleted');
  const row = within(await screen.findByRole('listitem', { name: 'Gift' }));
  app.work();
  await app.user.click(row.getByRole('button', { name }));
  await app.settle();
  const dialog = screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog');
  if (dialog === null) return;
  await app.user.click(within(dialog).getByRole('button', { name }));
  await app.settle();
}

it.each([
  { press: 'Delete forever', claim: 'Deleted forever: Gift' },
  // Asked for on Cash, as Chequing was closed; the Undo puts it on Chequing.
  { press: 'Restore', claim: 'Entry restored' },
])('$press of a stopped Entry says nothing that is not true', async ({ press, claim }) => {
  const app = await keepCloseUndo();
  opened = app;
  await atGift(app, press);
  const said = toasts();
  await app.mend();
  expect((await stored(app)).entries).toContain(GIFT);
  expect(said).not.toContain(claim);
});

const BACK = { open: true, entries: [GIFT, 'rent chq scheduled Rent'], bin: [] };
const holds = (...ids: string[]) => ids.map((id) => heldEntries.holdsAny([id as EntryId]));

it('nothing else pressed: all is as before the close, and nothing stays held', async () => {
  const app = await keepCloseUndo();
  opened = app;
  expect(holds('rent', 'gift')).toEqual([true, true]);
  await app.mend();
  expect(await stored(app)).toEqual(BACK);
  expect(holds('rent', 'gift')).toEqual([false, false]);
});

it('an Undo saved at once holds nothing', async () => {
  const app = await closeAccount();
  opened = app;
  await app.user.click(app.undo);
  await app.settle();
  expect(await stored(app)).toEqual(BACK);
  expect(holds('rent', 'gift')).toEqual([false, false]);
});

it('while the Undo is kept the Account cannot be edited or closed again', async () => {
  const app = await keepCloseUndo();
  opened = app;
  expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  await app.go('/accounts/chq/edit');
  const info = within(await screen.findByRole('dialog', { name: 'Account info' }));
  expect(info.queryByRole('button', { name: 'Save' })).toBeNull();
});

it('a close that is kept offers no Undo', async () => {
  const app = await closeAccount();
  opened = app;
  await app.user.click(app.undo);
  await app.settle();
  app.refuse();
  await app.user.click(await screen.findByRole('button', { name: 'Close' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Close "Chequing"?' }));
  await app.user.click(dialog.getByRole('button', { name: 'Close' }));
  await app.settle();
  expect(app.unsaved()).toBe(1);
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
});
