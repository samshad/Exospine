import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, CurrencyCode, EntryId, GoalId } from '@/domain';
import { holdEntryAmount } from '@/shared/lib/entry-amount';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  window.sessionStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const account = (id: string, name: string) =>
  accountStatement(testAccount({ id: id as AccountId, name, currency: 'CAD' as CurrencyCode }));

const SEED = [
  ...ONBOARDED,
  account('chq', 'Chequing'),
  account('sav', 'Savings'),
  goalStatement(testGoal({ id: 'g-trip' as GoalId, name: 'Holiday' })),
  ...entrySeed([
    testEntry({ id: 'a' as EntryId, title: 'Bread' }),
    testEntry({ id: 'b' as EntryId, title: 'Milk' }),
  ]),
];

const REFUSE_ENTRIES = {
  sql: `CREATE TRIGGER refuse_entry BEFORE INSERT ON entries
    BEGIN SELECT RAISE(ABORT, 'disk full'); END`,
  params: [],
};

const newUser = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

async function discard(user: ReturnType<typeof newUser>) {
  const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' });
  await user.click(within(prompt).getByRole('button', { name: 'Discard' }));
}

describe('The held Goal amount after "Save & add another" and a reload', () => {
  /** Opens the editor over Plan as a Goal chip does, holding 50.00. */
  async function openHeld(address: string, seed = SEED) {
    const { router } = renderApp({ path: '/plan', seed });
    await screen.findByRole('group', { name: 'Holiday' });
    const state = holdEntryAmount(5000);
    // A reload mounts the page again with the same address, history state and session storage.
    const show = async () => {
      await act(() => router.navigate(address, { state }));
      const dialog = await screen.findByRole('dialog', { name: 'New entry' });
      return { dialog, amount: await within(dialog).findByLabelText('Amount') };
    };
    const leave = () => {
      act(() => void router.navigate('/plan'));
    };
    const { dialog, amount } = await show();
    expect(amount).toHaveValue('50.00');
    return { user: newUser(), dialog, show, leave };
  }

  it.each([
    { form: 'an Entry', address: '/entries/new?goal=g-trip', category: 'Groceries' },
    {
      form: 'a Transfer',
      address: '/entries/new?goal=g-trip&mode=transfer&from=chq&to=sav',
      category: null,
    },
  ])('opens $form with an empty Amount', async ({ address, category }) => {
    const { user, dialog, show, leave } = await openHeld(address);
    if (category !== null) await user.click(within(dialog).getByRole('button', { name: category }));
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    leave();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
    });
    expect((await show()).amount).toHaveValue('');
  });

  it('still fills the Amount in when the save did not go through', async () => {
    const { user, dialog, show, leave } = await openHeld('/entries/new?goal=g-trip', [
      ...SEED,
      REFUSE_ENTRIES,
    ]);
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    expect(await within(dialog).findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('50.00');
    // The save goes on, so leaving asks nothing.
    leave();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
    });
    expect((await show()).amount).toHaveValue('50.00');
  });
});

describe('Going straight from one Entry to another', () => {
  const titled = async (value: string) => {
    await waitFor(() => {
      expect(screen.getByLabelText('Title (optional)')).toHaveValue(value);
    });
    return screen.getByLabelText('Title (optional)');
  };

  it.each([
    { name: 'opened for the first time', first: '/entries/a' },
    { name: 'opened before', first: '/entries/b' },
  ])('shows the second Entry, $name, not the text typed on the first', async ({ first }) => {
    const user = newUser();
    const { router } = renderApp({ path: first, seed: SEED });
    if (first === '/entries/b') {
      await titled('Milk');
      act(() => void router.navigate('/entries/a'));
    }
    const title = await titled('Bread');
    await user.clear(title);
    await user.type(title, 'Typed on A');
    act(() => void router.navigate('/entries/b'));
    await discard(user);
    await titled('Milk');
    expect(router.state.location.pathname).toBe('/entries/b');
  });

  it('shows the Entry, not the new Transfer form that was open', async () => {
    const { router } = renderApp({ path: '/entries/new?mode=transfer', seed: SEED });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    expect(await within(dialog).findByRole('combobox', { name: 'From' })).toBeVisible();
    act(() => void router.navigate('/entries/b'));
    expect(await screen.findByRole('dialog', { name: 'Edit entry' })).toBeVisible();
    await titled('Milk');
  });

  it('shows the second Entry, not the unsaved duplicate of the first', async () => {
    const user = newUser();
    const { router } = renderApp({ path: '/entries/b', seed: SEED });
    await titled('Milk');
    act(() => void router.navigate('/entries/a'));
    await titled('Bread');
    await user.click(screen.getByRole('button', { name: 'Duplicate' }));
    await screen.findByRole('dialog', { name: 'New entry' });
    act(() => void router.navigate('/entries/b'));
    expect(await screen.findByRole('dialog', { name: 'Edit entry' })).toBeVisible();
    await titled('Milk');
  });
});
