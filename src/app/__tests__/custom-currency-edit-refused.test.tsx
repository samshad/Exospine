import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { LIST_READ } from './helpers/custom-currency';
import { editing, REFUSED, shown, USED_BY_ACCOUNT } from './helpers/custom-currency-dialog';
import { KEPT_LINE, openKeptApp } from './helpers/kept-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

/** The row of the card: the percentage setting of the page has "0 decimals" too. */
const listed = (decimals: string) =>
  within(screen.getByRole('list', { name: 'Custom Currencies' })).getByText(decimals);

it('new decimals that are held back under the press are not called saved', async () => {
  const app = await editing('2');
  await app.meanwhile([USED_BY_ACCOUNT]);
  await app.save();
  await app.settle();
  expect(await app.stored()).toBe(0);
  expect(shown()).toEqual(REFUSED);
});

it('an edit that storage refuses says in the dialog that it is kept', async () => {
  const app = await editing('2');
  app.refuse();
  await app.save();
  await app.settle();
  const dialog = within(screen.getByRole('dialog', { name: 'Edit custom currency' }));
  expect(dialog.queryByText(KEPT_LINE)).toBeInTheDocument();
});

it('a kept edit that is held back later shows the stored decimals', async () => {
  const app = await editing('2');
  app.refuse();
  await app.save();
  await app.settle();
  await app.meanwhile([USED_BY_ACCOUNT]);
  await app.mend();
  expect(app.unsaved()).toBe(0);
  expect(await app.stored()).toBe(0);
  expect(shown()).toEqual(REFUSED);
});

it('a kept edit held back after Cancel is told on the page, over the stored decimals', async () => {
  const app = await editing('2');
  app.refuse();
  await app.save();
  await app.settle();
  await app.user.click(screen.getByRole('button', { name: 'Cancel' }));
  await app.meanwhile([USED_BY_ACCOUNT]);
  await app.mend();
  expect(listed('0 decimals')).toBeInTheDocument();
  expect(shown()).toEqual({ open: false, decimals: null, locked: true, saved: false });
});

it('a kept edit that lands after all closes the dialog and shows the new decimals', async () => {
  const app = await editing('2');
  app.refuse();
  await app.save();
  await app.settle();
  await app.mend();
  expect(await app.stored()).toBe(2);
  expect(shown().open).toBe(false);
  expect(listed('2 decimals')).toBeInTheDocument();
});

it('a new currency saved while storage refuses cannot be sent twice', async () => {
  const app = await openKeptApp('/settings/formatting', []);
  await app.user.click(await screen.findByRole('button', { name: 'Add custom currency' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Add custom currency' }));
  await app.user.type(dialog.getByLabelText('Code'), 'PTS');
  app.refuse();
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
  await app.mend();
  const rows = await app.query('SELECT code FROM custom_currencies');
  expect({ rows, unsaved: app.unsaved() }).toEqual({ rows: [{ code: 'PTS' }], unsaved: 0 });
});

it('a save that fails outright says so in the dialog', async () => {
  const app = await editing('2');
  app.failNext(1, LIST_READ.source);
  await app.save();
  await app.settle();
  expect(await app.stored()).toBe(0);
  const dialog = within(screen.getByRole('dialog', { name: 'Edit custom currency' }));
  expect(dialog.queryByRole('alert')).toBeInTheDocument();
});

it('an edit whose answer is lost is saved once, then closes the dialog', async () => {
  const app = await editing('2');
  app.loseAnswer();
  await app.save();
  await app.settle();
  await app.retry();
  const rows = await app.query('SELECT code, exponent FROM custom_currencies');
  expect({ rows, unsaved: app.unsaved() }).toEqual({
    rows: [{ code: 'PTS', exponent: 2 }],
    unsaved: 0,
  });
  expect(shown().open).toBe(false);
});

const UNCHECKED = 'Saved, but the check after it failed.';

it('a check that fails after the save says so in the dialog and reads the list again', async () => {
  const app = await editing('2');
  app.failNext(3, LIST_READ.source, 1);
  await app.save();
  await act(() => vi.advanceTimersByTimeAsync(2000));
  await app.settle();
  expect(await app.stored()).toBe(2);
  const dialog = within(screen.getByRole('dialog', { name: 'Edit custom currency' }));
  expect(dialog.getByRole('alert')).toHaveTextContent(UNCHECKED);
  await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(listed('2 decimals')).toBeInTheDocument();
  expect(shown().saved).toBe(false);
});

it('a check that fails after a kept edit landed says so in the dialog', async () => {
  const app = await editing('2');
  app.refuse();
  await app.save();
  await app.settle();
  // Every read of the list fails from here: the page reads it too, beside the check.
  app.failNext(100, LIST_READ.source);
  await app.mend();
  await act(() => vi.advanceTimersByTimeAsync(2000));
  const dialog = within(screen.getByRole('dialog', { name: 'Edit custom currency' }));
  expect(dialog.getByRole('alert')).toHaveTextContent(UNCHECKED);
});
