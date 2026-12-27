import { accountStatement, bookSeed, testAccount, testBook } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { type AccountId, type BookId, type BudgetId, type CivilDate, HOME_BOOK_ID } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  useBookScopeStore.setState({ scope: { kind: 'one', bookId: HOME_BOOK_ID } });
});
afterEach(() => {
  vi.useRealTimers();
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', kind: 'business', sortOrder: 1 });
const FARM = testBook({ id: 'farm' as BookId, name: 'Green Farm', kind: 'business', sortOrder: 2 });
const OLD = testBook({ id: 'old' as BookId, name: 'Old Shop', kind: 'business', sortOrder: 3 });

const budget = (id: string, name: string, bookId: BookId, kind: 'manual' | 'automatic') =>
  budgetStatement(
    testBudget({
      id: id as BudgetId,
      name,
      kind,
      bookId,
      startDate: '2026-12-01' as CivilDate,
    }),
  );

const SEED = [
  ...ONBOARDED,
  ...bookSeed([SHOP, FARM, OLD]),
  { sql: "UPDATE books SET is_archived = 1 WHERE id = 'old'", params: [] },
  accountStatement(testAccount({ id: 'till' as AccountId, name: 'Till' })),
  budget('stand', 'Stand', SHOP.id, 'manual'),
  budget('seeds', 'Seeds', FARM.id, 'manual'),
  budget('stock', 'Stock', SHOP.id, 'automatic'),
];

const newUser = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
type User = ReturnType<typeof newUser>;

const bookPicker = (dialog: HTMLElement) => within(dialog).findByRole('combobox', { name: 'Book' });

async function pick(user: User, name: string, option: RegExp) {
  await user.click(screen.getByRole('combobox', { name }));
  await user.click(await screen.findByRole('option', { name: option }));
}

/** Switches to Transfer, runs `there`, and comes back to the Expense form, a new dialog each time. */
async function transferAndBack(user: User, there?: () => Promise<void>) {
  await user.click(screen.getByRole('tab', { name: 'Transfer' }));
  await screen.findByRole('combobox', { name: 'From' });
  await there?.();
  await user.click(screen.getByRole('tab', { name: 'Expense' }));
  await screen.findByRole('combobox', { name: 'Book' });
  return screen.getByRole('dialog', { name: 'New entry' });
}

/** Opens New Entry with the button on the Budget's page. */
async function fromBudget(id: string) {
  const user = newUser();
  const { router } = renderApp({ path: `/plan/budgets/${id}`, seed: SEED });
  await user.click(await screen.findByRole('link', { name: 'New Entry' }));
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await bookPicker(dialog);
  return { user, router, dialog };
}

async function closesUnasked(user: User, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
}

describe('New Entry from a Budget opens in the Book of the Budget (N12)', () => {
  it('keeps the Book and the Budget link when the Account changes', async () => {
    const { user, dialog } = await fromBudget('stand');
    expect(await bookPicker(dialog)).toHaveTextContent('Beta Shop');
    await pick(user, 'Account', /Till/);
    expect(await bookPicker(dialog)).toHaveTextContent('Beta Shop');
    expect(within(dialog).getByText('Budget: Stand')).toBeVisible();
    expect(within(dialog).queryByText(/no longer fit/)).toBeNull();
  });

  it('counts the saved Entry in an Automatic Budget', async () => {
    const { user, dialog } = await fromBudget('stock');
    expect(await bookPicker(dialog)).toHaveTextContent('Beta Shop');
    await user.type(within(dialog).getByLabelText('Amount'), '12');
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Paper bags');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByText('Paper bags')).toBeVisible();
    });
    expect(screen.queryByText('No entries count in this budget yet.')).toBeNull();
  });

  it('asks nothing when it is closed at once', async () => {
    const { user, dialog } = await fromBudget('stand');
    await closesUnasked(user, dialog);
  });

  it('is in the same Book after Transfer and back, twice, and asks nothing', async () => {
    const { user } = await fromBudget('stand');
    for (let round = 0; round < 2; round += 1) {
      const back = await transferAndBack(user);
      expect(await bookPicker(back)).toHaveTextContent('Beta Shop');
      expect(within(back).getByText('Budget: Stand')).toBeVisible();
    }
    await closesUnasked(user, screen.getByRole('dialog', { name: 'New entry' }));
  });

  it('leaves a Book picked by hand alone, also after an Account change and Transfer and back', async () => {
    const { user, dialog } = await fromBudget('stock');
    await pick(user, 'Book', /Green Farm/);
    await pick(user, 'Account', /Till/);
    expect(await bookPicker(dialog)).toHaveTextContent('Green Farm');
    const back = await transferAndBack(user, () => pick(user, 'From', /Cash/));
    expect(await bookPicker(back)).toHaveTextContent('Green Farm');
  });

  it('keeps the Book and the link for the next one after "Save & add another"', async () => {
    const { user, dialog } = await fromBudget('stand');
    await user.type(within(dialog).getByLabelText('Amount'), '12');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    expect(await bookPicker(dialog)).toHaveTextContent('Beta Shop');
    expect(within(dialog).getByText('Budget: Stand')).toBeVisible();
    await closesUnasked(user, dialog);
  });

  it('keeps what is typed for the next one after "Save & add another"', async () => {
    const { user, router, dialog } = await fromBudget('stand');
    const { search } = router.state.location;
    await user.type(within(dialog).getByLabelText('Amount'), '12');
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Paper bags');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    await user.type(within(dialog).getByLabelText('Amount'), '7');
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Tape');
    // The page behind has read the first Entry by now: nothing it does moves the address.
    expect(await screen.findByText('Paper bags')).toBeInTheDocument();
    expect(router.state.location.search).toBe(search);
    // The same dialog, not a new one with an empty form.
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('7');
    expect(within(dialog).getByLabelText('Title (optional)')).toHaveValue('Tape');
  });

  it('uses the Book and the link of the second Budget when going straight to its address', async () => {
    const { router } = await fromBudget('stand');
    act(() => void router.navigate('/entries/new?budget=seeds&side=expense&book=farm'));
    expect(await screen.findByText('Budget: Seeds')).toBeVisible();
    expect(screen.queryByText('Budget: Stand')).toBeNull();
    expect(await bookPicker(screen.getByRole('dialog', { name: 'New entry' }))).toHaveTextContent(
      'Green Farm',
    );
  });

  it.each(['old', 'no-such-book'])('uses the normal Book when the address names %s', async (id) => {
    renderApp({ path: `/entries/new?side=expense&book=${id}`, seed: SEED });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    expect(await bookPicker(dialog)).toHaveTextContent('Home');
  });
});

describe('New Entry without a Budget', () => {
  it('keeps a Book picked by hand after Transfer and back', async () => {
    const user = newUser();
    renderApp({ path: '/entries/new', seed: SEED });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    expect(await bookPicker(dialog)).toHaveTextContent('Home');
    await pick(user, 'Book', /Beta Shop/);
    const back = await transferAndBack(user);
    expect(await bookPicker(back)).toHaveTextContent('Beta Shop');
  });
});
