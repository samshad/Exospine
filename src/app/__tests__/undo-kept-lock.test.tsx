/** What is locked while the Undo of Pay or Skip is kept, and when the lock ends (#700). */
import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import { type AccountId, type CivilDate, DEFAULT_ACCOUNT_ID, type EntryId } from '@/domain';
import { heldEntries } from '@/components/domain/held-entries';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import { editor, setDate, startClock } from './helpers/schedule-app';

/** The holds outlive a screen, so each test stops its tracker: that frees them for the next one. */
let opened: { readonly stop: () => void } | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const DUE = {
  status: 'scheduled',
  scheduleKind: 'upcoming',
  occurredOn: '2026-12-05' as CivilDate,
  dueOn: '2026-12-05' as CivilDate,
} as const;
const rent = testEntry({ id: 'w1' as EntryId, title: 'Rent', ...DUE });
const water = testEntry({ id: 'w2' as EntryId, title: 'Water', ...DUE });
const phone = testEntry({
  id: 'rep' as EntryId,
  title: 'Phone',
  ...DUE,
  scheduleKind: 'repeating',
  repeatEvery: 1,
  repeatUnit: 'monthly',
  seriesId: 's1',
  seriesOn: '2026-12-05' as CivilDate,
});

/** `press` on the Scheduled list, then Undo; `storage` says what happens to the Undo's write. */
async function undone(
  seed: Parameters<typeof entrySeed>[0],
  press: RegExp,
  storage: 'refuses' | 'works' = 'refuses',
) {
  const app = await openKeptApp('/entries/scheduled', [
    accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
    ...entrySeed(seed),
  ]);
  opened = app;
  const [first] = await screen.findAllByRole('button', { name: press });
  if (first === undefined) throw new Error('nothing to press');
  await app.user.click(first);
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  if (storage === 'refuses') app.refuse();
  await app.user.click(undo);
  await app.settle();
  return app;
}

type App = Awaited<ReturnType<typeof undone>>;

async function openEditor(app: App, id: string) {
  await app.go(`/entries/${id}`);
  const dialog = await editor('Edit entry');
  await within(dialog).findByLabelText('Amount');
  await app.settle();
  return within(dialog);
}

/** The editor waits: it says why, and nothing can be written from it. */
function expectWaits(dialog: Awaited<ReturnType<typeof openEditor>>) {
  expect(dialog.getByText(KEPT_LINE)).toBeVisible();
  expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(dialog.getByRole('button', { name: 'Delete' })).toBeDisabled();
  expect(dialog.getByLabelText('Amount')).toBeDisabled();
}

const statuses = (app: App) => app.query('SELECT id, status FROM entries ORDER BY id');
const held = (...ids: string[]) => ids.map((id) => heldEntries.holdsAny([id as EntryId]));

it('Pay all due: the kept Undo keeps an editor of a paid Entry waiting', async () => {
  const app = await undone([rent, water], /Pay all due/);
  expect(app.unsaved()).toBe(1);
  expectWaits(await openEditor(app, 'w2'));
  expect(held('w1', 'w2')).toEqual([true, true]);
  await app.mend();
  expect(held('w1', 'w2')).toEqual([false, false]);
  expect(await statuses(app)).toEqual([
    { id: 'w1', status: 'scheduled' },
    { id: 'w2', status: 'scheduled' },
  ]);
});

it('both halves of a Transfer are held', async () => {
  const halves = testTransfer('mv', 'chq' as AccountId, DEFAULT_ACCOUNT_ID, DUE);
  const app = await undone(halves, /Mark paid|Pay now|Receive/);
  expect(held('mv-out', 'mv-in')).toEqual([true, true]);
  expectWaits(await openEditor(app, 'mv-in'));
});

it('the next occurrence is held, and its editor closes when the Undo takes it away', async () => {
  const app = await undone([phone], /Mark paid|Pay now/);
  const [next] = await app.query<{ id: string }>("SELECT id FROM entries WHERE id <> 'rep'");
  if (next === undefined) throw new Error('no next occurrence');
  expectWaits(await openEditor(app, next.id));
  await app.mend();
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: /entry$/ })).toBeNull();
  });
  expect(await statuses(app)).toEqual([{ id: 'rep', status: 'scheduled' }]);
});

it('after the Undo landed, the editor shows and saves the restored values', async () => {
  const app = await openKeptApp('/entries/w1', entrySeed([rent]));
  opened = app;
  const paying = within(await editor('Edit entry'));
  const amount = await paying.findByLabelText('Amount');
  await app.user.clear(amount);
  await app.user.type(amount, '99');
  setDate(await editor('Edit entry'), '2026-12-12');
  await app.user.click(paying.getByRole('button', { name: 'Mark paid' }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  const stored = () =>
    app.query('SELECT title, status, occurred_on, amount FROM entries WHERE id = ?', ['w1']);
  expect(await stored()).toEqual([
    { title: 'Rent', status: 'posted', occurred_on: '2026-12-12', amount: 9900 },
  ]);
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  const dialog = await openEditor(app, 'w1');
  expectWaits(dialog);
  await app.mend();
  await waitFor(() => {
    expect(dialog.getByLabelText('Amount')).toBeEnabled();
  });
  expect(dialog.getByLabelText('Amount')).toHaveValue('12.00');
  expect(dialog.getByRole('button', { name: 'Mark paid' })).toBeEnabled();
  await app.user.type(dialog.getByLabelText('Title (optional)'), ' office');
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
  expect(await stored()).toEqual([
    { title: 'Rent office', status: 'scheduled', occurred_on: '2026-12-05', amount: 1200 },
  ]);
});

it('an Undo refused for good frees the Entry: it can be saved without a reload', async () => {
  const halves = testTransfer('mv', 'chq' as AccountId, DEFAULT_ACCOUNT_ID, DUE);
  const app = await undone(halves, /Mark paid|Pay now|Receive/);
  const dialog = await openEditor(app, 'mv-out');
  expectWaits(dialog);
  // The next try of the kept Undo breaks a rule: it is dropped and never tried again.
  app.changeWithin({
    sql: `UPDATE entries SET amount = 1 WHERE id = 'mv-out' AND status = 'scheduled'`,
  });
  await app.retry();
  app.work();
  expect(app.unsaved()).toBe(0);
  expect(held('mv-out', 'mv-in')).toEqual([false, false]);
  await waitFor(() => {
    expect(dialog.getByRole('button', { name: 'Save' })).toBeEnabled();
  });
  await app.user.type(dialog.getByLabelText('Title (optional)'), ' office');
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
  expect(await app.query("SELECT title, status FROM entries WHERE id = 'mv-out'")).toEqual([
    { title: 'office', status: 'posted' },
  ]);
});

it('the lock ends when the tracker stops', async () => {
  const app = await undone([rent], /Mark paid|Pay now/);
  expect(held('w1')).toEqual([true]);
  app.stop();
  await app.settle();
  expect(held('w1')).toEqual([false]);
});

it('an Undo saved at once locks nothing', async () => {
  const app = await undone([rent], /Mark paid|Pay now/, 'works');
  expect(held('w1')).toEqual([false]);
  const dialog = await openEditor(app, 'w1');
  expect(dialog.queryByText(KEPT_LINE)).toBeNull();
  expect(dialog.getByLabelText('Amount')).toBeEnabled();
  expect(dialog.getByRole('button', { name: 'Mark paid' })).toBeEnabled();
});
