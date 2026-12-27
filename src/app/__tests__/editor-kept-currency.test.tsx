/** A waiting Account form and the check of the currency after its kept change (#700). */
import { heldRows } from '@/components/domain/held-rows';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId } from '@/domain';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { CORRECTION_UNCHECKED_TEXT } from '@/shared/lib/correction-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

const LOCKED_CURRENCY_REASON =
  "Currency can't change once the account is used. Close it and add a new one.";
const LIST_READ = 'FROM accounts ORDER BY';
const ROW = "SELECT name, last4, currency FROM accounts WHERE id = 'trip'";
const USE = entrySeed([testEntry({ accountId: 'trip' as AccountId })]);

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const inside = () => within(screen.getByRole('dialog', { name: 'Edit account' }));
const closed = () => screen.queryByRole('dialog', { name: 'Edit account' }) === null;

/** "Trip" renamed to "Travel", also to USD when `usd`, saved while storage refuses. */
async function keptRename(usd = false) {
  const app = await openKeptApp('/accounts', [
    accountStatement(testAccount({ id: 'trip' as AccountId, name: 'Trip' })),
  ]);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  const edit = async () => {
    await app.go('/accounts/trip/edit');
    await screen.findByRole('dialog', { name: 'Edit account' });
    await inside().findByLabelText('Name');
  };
  const save = async () => {
    await app.user.click(inside().getByRole('button', { name: 'Save' }));
    await app.settle();
  };
  await edit();
  await app.user.clear(inside().getByLabelText('Name'));
  await app.user.type(inside().getByLabelText('Name'), 'Travel');
  if (usd) await app.user.click(inside().getByRole('radio', { name: /^USD/ }));
  app.refuse();
  await save();
  return { ...app, edit, save };
}

/** The change lands while every read of the Accounts fails, past the three tries of its check. */
async function landUnchecked(app: Awaited<ReturnType<typeof keptRename>>) {
  app.failNext(1000, LIST_READ);
  await app.mend();
  await act(() => new Promise<void>((done) => setTimeout(done, 2000)));
}

it('a kept change whose currency is refused late says so once, never a plain "Saved."', async () => {
  const app = await keptRename(true);
  // Something uses the Account before the change is tried again.
  await app.meanwhile(USE);

  await app.mend();
  expect(closed()).toBe(true);
  expect(await app.query(ROW)).toEqual([{ name: 'Travel', last4: null, currency: 'CAD' }]);
  expect(screen.getAllByText(LOCKED_CURRENCY_REASON)).toHaveLength(1);
  // The one "Saved." is the title of that message, not a second, plain one.
  expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  expect(app.unsaved()).toBe(0);
});

it('keeps the form opened again locked until the currency check has answered', async () => {
  const app = await keptRename(true);
  await app.meanwhile(USE);
  await app.user.click(inside().getByRole('button', { name: 'Cancel' }));
  await app.edit();
  app.slowReads(LIST_READ, 1000);

  await app.mend();
  expect(await app.query(ROW)).toEqual([{ name: 'Travel', last4: null, currency: 'CAD' }]);
  expect(heldRows.holdsAny(['trip'])).toBe(true);
  expect(inside().getByRole('button', { name: 'Save' })).toBeDisabled();

  await waitFor(
    () => {
      expect(inside().getByLabelText('Name')).toBeEnabled();
    },
    { timeout: 5000 },
  );
  expect(heldRows.holdsAny(['trip'])).toBe(false);
  expect(inside().getByLabelText('Name')).toHaveValue('Travel');
  // From the first form only: the one "Saved." that carries the reason.
  expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
});

describe('a kept change that lands and cannot be checked', () => {
  it.each([
    ['saved', false],
    ['currency-kept', true],
  ])('says so once, and nothing more when the check then answers %s', async (_answer, usd) => {
    const app = await keptRename(usd);
    if (usd) await app.meanwhile(USE);

    await landUnchecked(app);
    expect(screen.getAllByText(CORRECTION_UNCHECKED_TEXT)).toHaveLength(1);
    expect(closed()).toBe(true);

    app.readAgain();
    // A handover gives the check its last try at once.
    await app.finish();
    await app.settle();
    expect(screen.getAllByText(CORRECTION_UNCHECKED_TEXT)).toHaveLength(1);
    expect(screen.queryByText(SAVED_TEXT)).toBeNull();
    expect(screen.queryByText(LOCKED_CURRENCY_REASON)).toBeNull();
  });

  it('opens on the stored row and is on, and its own save says its own text', async () => {
    const app = await keptRename();
    await landUnchecked(app);
    app.readAgain();

    await app.edit();
    expect(inside().getByLabelText('Name')).toHaveValue('Travel');
    await app.user.type(inside().getByLabelText(/^Last 4 digits/), '1234');
    await app.save();
    expect(closed()).toBe(true);
    expect(await app.query(ROW)).toEqual([{ name: 'Travel', last4: '1234', currency: 'CAD' }]);
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
    expect(screen.getAllByText(CORRECTION_UNCHECKED_TEXT)).toHaveLength(1);
  });
});
