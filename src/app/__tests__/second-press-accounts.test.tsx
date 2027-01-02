import type { Statement } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { type AccountId, type BookId, buildDeleteBundle, type EntryId, utcMillis } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { opener, saveThenPress, saveThenPressBehind } from './helpers/press-behind';
import { ONBOARDED, renderApp } from './helpers/render-app';

const account = (id: string, name: string, isClosed = false): Statement =>
  accountStatement(testAccount({ id: id as AccountId, name, isClosed }));
const TRAVEL = [...ONBOARDED, account('travel', 'Travel')];

function open(path: string, seed: readonly Statement[]) {
  const { start, stop, control } = controlledStart(seed);
  renderApp({ path, start });
  return { user: userEvent.setup(), stop, control };
}

const button = (name: string | RegExp) => screen.findByRole('button', { name });
const dialog = (name: string) => screen.findByRole('dialog', { name });
const inDialog = (box: HTMLElement, name: string) => within(box).getByRole('button', { name });

describe('A second press on the spot of a confirm that closed an Account dialog does nothing', () => {
  async function askClose() {
    const app = open('/accounts/travel', TRAVEL);
    await app.user.click(await button('Close'));
    return { ...app, save: inDialog(await dialog('Close "Travel"?'), 'Close') };
  }

  it('after Close Account', async () => {
    const { user } = open('/accounts', [...TRAVEL, account('spare', 'Spare')]);
    await screen.findByRole('heading', { name: 'Travel' });
    const closeIn = (name: string) => {
      const card = screen.getByRole('heading', { name }).closest('li');
      if (card === null) throw new Error('no card');
      return within(card).getByRole('button', { name: 'Close account' });
    };
    await user.click(closeIn('Travel'));

    await saveThenPress(inDialog(await dialog('Close "Travel"?'), 'Close'), {
      ...opener('Close account', 'Close "Spare"?'),
      target: () => closeIn('Spare'),
    });
  });

  it('after a Close Account that was refused', async () => {
    const { save, stop } = await askClose();
    stop();
    await saveThenPressBehind(save, 'Close', 'Close "Travel"?');
  });

  it('after a Close Account whose waiting Entries could not be read again', async () => {
    const { save, control } = await askClose();
    control.failReads = /FROM entries/;
    await saveThenPressBehind(save, 'Close', 'Close "Travel"?');
    expect(screen.getByText(/^Couldn't close Travel/)).toBeInTheDocument();
  });

  it.each([
    { what: 'Correct Balance', counted: '123', says: /^Balance corrected/ },
    { what: 'a Correct Balance that already matches', counted: '0', says: /already matches$/ },
  ])('after $what', async ({ counted, says }) => {
    const { user } = open('/accounts/travel', TRAVEL);
    await user.click(await button('Correct balance'));
    const box = await dialog('Correct balance');
    await user.type(within(box).getByLabelText('Counted balance'), counted);
    const save = inDialog(box, 'Correct balance');
    await waitFor(() => {
      expect(save).toBeEnabled();
    });
    await saveThenPressBehind(save, 'Correct balance', 'Correct balance');
    expect(screen.getByText(says)).toBeInTheDocument();
  });

  async function askMerge() {
    const app = open('/accounts/travel', TRAVEL);
    await app.user.click(await button('Merge into…'));
    await app.user.click(
      within(await dialog('Merge "Travel" into')).getByRole('button', { name: /Cash/ }),
    );
    const save = inDialog(await dialog('Merge into "Cash"?'), 'Merge');
    await waitFor(() => {
      expect(save).toBeEnabled();
    });
    return { ...app, save };
  }

  it('after a Merge', async () => {
    const { save } = await askMerge();
    await saveThenPressBehind(save, 'Correct balance', 'Correct balance', () => {
      screen.getByRole('heading', { name: 'Cash', level: 1 });
      screen.getByRole('button', { name: 'Correct balance' });
    });
  });

  it('after a Merge that was refused', async () => {
    const { save, stop } = await askMerge();
    stop();
    await saveThenPressBehind(save, 'Merge into…', 'Merge "Travel" into');
  });

  async function askPurge() {
    const gone = testEntry({ id: 'd1' as EntryId, accountId: 'travel' as AccountId });
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry: gone, categoryName: null }],
      utcMillis(Date.now() - 1000),
      'grp',
    );
    const app = open('/accounts/travel', [
      ...TRAVEL,
      ...entrySeed([gone]),
      ...deleteBundleStatements(bundle),
    ]);
    await app.user.click(await button("Why can't I delete?"));
    return {
      ...app,
      save: inDialog(await dialog('Can\'t delete "Travel"'), 'Delete them for good'),
    };
  }

  it('after "Delete them for good"', async () => {
    const { save } = await askPurge();
    await saveThenPressBehind(save, 'Merge into…', 'Merge "Travel" into');
  });

  it('after a "Delete them for good" that was refused', async () => {
    const { save, stop } = await askPurge();
    stop();
    await saveThenPressBehind(save, 'Merge into…', 'Merge "Travel" into');
  });
});

describe('A second press on the spot of a bulk change does nothing', () => {
  const BUSINESS: Statement = {
    sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
      VALUES ('biz', 'Acme', 'business', 0, 0)`,
  };
  const SEED = [
    ...TRAVEL,
    account('old', 'Old card', true),
    BUSINESS,
    ...entrySeed([
      testEntry({ id: 'a' as EntryId, title: 'Costco run' }),
      testEntry({ id: 'b' as EntryId, title: 'Old dinner', accountId: 'old' as AccountId }),
      testEntry({ id: 'c' as EntryId, title: 'Acme lunch', bookId: 'biz' as BookId }),
    ]),
  ];

  type User = ReturnType<typeof userEvent.setup>;
  const pickOption = (name: RegExp) => async (user: User, box: HTMLElement) => {
    await user.click(within(box).getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name }));
  };

  it.each([
    {
      action: 'Category',
      title: 'Costco run',
      save: 'Change',
      pick: async (user: User, box: HTMLElement) => {
        await user.click(inDialog(box, 'Dining Out'));
      },
    },
    { action: 'Account', title: 'Costco run', save: 'Move', pick: pickOption(/Travel/) },
    { action: 'Book', title: 'Costco run', save: 'Move', pick: pickOption(/Acme/) },
    {
      action: 'Copy to account…',
      title: 'Old dinner',
      save: 'Copy',
      pick: () => Promise.resolve(),
    },
  ])('after bulk $action', async ({ action, title, save, pick }) => {
    window.sessionStorage.clear();
    const { user } = open('/entries', SEED);
    // The editor loads at its first opening, so open it once before the presses that time it.
    await user.click(await button(/Acme lunch/));
    await user.click(inDialog(await dialog('Edit entry'), 'Close editor'));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await user.click(await screen.findByRole('checkbox', { name: `Select ${title}` }));
    await user.click(await button(action));
    const box = await screen.findByRole('dialog');
    await pick(user, box);

    // Behind the dialog: a row that opens its editor at once. "More filters" waits for a count.
    await saveThenPress(
      inDialog(box, save),
      {
        target: () => screen.getByRole('button', { name: /Acme lunch/ }),
        acted: () => screen.queryByRole('dialog', { name: 'Edit entry' }) !== null,
      },
      // The selection has ended, so a press on the row opens it and ticks nothing.
      () => {
        expect(screen.queryByRole('checkbox', { checked: true })).toBeNull();
      },
    );
  });
});
