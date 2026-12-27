import { bookSeed, entrySeed, testBook, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type {
  BookId,
  Budget,
  BudgetId,
  CategoryId,
  CivilDate,
  EntryId,
  MinorUnits,
} from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const date = (text: string) => text as CivilDate;
const SHOP = testBook({
  id: 'b-shop' as BookId,
  name: 'Beta Shop',
  kind: 'business',
  sortOrder: 1,
});
const MILK = entrySeed([
  testEntry({ id: 'e1' as EntryId, occurredOn: date('2026-12-05'), amount: 12000 as MinorUnits }),
]);
const budgets = (list: Partial<Budget>[]) =>
  list.map((o) => budgetStatement(testBudget({ startDate: date('2026-12-01'), ...o })));
const named = (id: string, over: Partial<Budget> = {}): Partial<Budget> => ({
  id: id as BudgetId,
  name: id,
  ...over,
});
const card = () => screen.findByRole('region', { name: 'Budgets' });

describe('Overview Budgets card', () => {
  it('is a named region with Open Plan and a row that opens its Budget (stories 37, 38, 43, 66)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp({ path: '/overview', seed: [...ONBOARDED, ...budgets([named('Food')]), ...MILK] });
    const region = await card();
    expect(within(region).getByRole('link', { name: 'Open Plan →' })).toHaveAttribute(
      'href',
      '/plan',
    );
    const row = await within(region).findByRole('link', { name: /Food/ });
    expect(within(row).getByRole('progressbar', { name: 'Food' })).toBeVisible();
    expect(row).toHaveTextContent('$480.00 CAD left of $600.00 CAD');
    await user.click(row);
    expect(await screen.findByRole('heading', { name: 'Food' })).toBeInTheDocument();
  });

  it('shows only pinned, unarchived Budgets that have not ended', async () => {
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        ...budgets([
          named('Food'),
          named('Loose', { isPinned: false }),
          named('Gone', { isArchived: true }),
          named('Old', { endDate: date('2026-12-01') }),
        ]),
      ],
    });
    const region = await card();
    expect(await within(region).findByRole('link', { name: /Food/ })).toBeVisible();
    for (const name of ['Loose', 'Gone', 'Old']) {
      expect(within(region).queryByRole('link', { name: new RegExp(name) })).toBeNull();
    }
  });

  it('follows the Show total spent setting (story 39)', async () => {
    const spent = {
      sql: "INSERT INTO device_preferences (key, value) VALUES ('budgetTotalDisplay', 'spent')",
      params: [],
    };
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, spent, ...budgets([named('Food')]), ...MILK],
    });
    const row = await within(await card()).findByRole('link', { name: /Food/ });
    expect(row).toHaveTextContent('$120.00 CAD spent of $600.00 CAD');
  });

  it('shows five rows then "+N more in Plan" linking to Plan (story 42)', async () => {
    const seven = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => named(id, { sortOrder: i }));
    renderApp({ path: '/overview', seed: [...ONBOARDED, ...budgets(seven)] });
    const region = await card();
    expect(await within(region).findAllByRole('progressbar')).toHaveLength(5);
    expect(within(region).getByRole('link', { name: '+2 more in Plan' })).toHaveAttribute(
      'href',
      '/plan',
    );
  });

  it('names the Book only when more than one Book is left among the rows shown (story 41, D7)', async () => {
    const six = ['a', 'b', 'c', 'd', 'e'].map((id, i) => named(id, { sortOrder: i + 1 }));
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        ...bookSeed([SHOP]),
        ...budgets([...six, named('van', { bookId: SHOP.id, sortOrder: 0 })]),
      ],
    });
    const region = await card();
    await within(region).findByRole('link', { name: /^a/ });
    expect(within(region).queryByRole('heading', { level: 3 })).toBeNull();
    expect(within(region).getByRole('link', { name: '+1 more in Plan' })).toBeVisible();
  });

  it('puts a Book heading on each group when the shown rows span two Books', async () => {
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        ...bookSeed([SHOP]),
        ...budgets([
          named('van', { bookId: SHOP.id, sortOrder: 0 }),
          named('Food', { sortOrder: 1 }),
        ]),
      ],
    });
    const region = await card();
    await within(region).findByRole('link', { name: /Food/ });
    const headings = within(region)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(headings).toHaveLength(2);
    expect(headings).toContain('Beta Shop');
  });

  it('shows the three empty texts (stories 44 to 46)', async () => {
    const { unmount } = renderApp({ path: '/overview', seed: [...ONBOARDED, ...MILK] });
    expect(await screen.findByText('No budgets yet. Make one in Plan.')).toBeVisible();
    unmount();
    const loose = renderApp({
      path: '/overview',
      seed: [...ONBOARDED, ...budgets([named('Loose', { isPinned: false })]), ...MILK],
    });
    expect(await screen.findByText('Nothing pinned. Pin one in Plan.')).toBeVisible();
    loose.unmount();
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, ...budgets([named('Old', { endDate: date('2026-12-01') })]), ...MILK],
    });
    expect(
      await screen.findByText('Your pinned budgets have ended. Pin one in Plan.'),
    ).toBeVisible();
  });

  it('follows the Book scope (story 59)', async () => {
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        ...bookSeed([SHOP]),
        ...budgets([named('van', { bookId: SHOP.id }), named('Food')]),
        ...MILK,
      ],
    });
    await within(await card()).findByRole('link', { name: /Food/ });
    await screen.findByText('Scope: All Books');
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'home' as BookId } });
    });
    expect(await within(await card()).findByRole('link', { name: /Food/ })).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /van/ })).toBeNull();
    });
  });

  it('renders nothing under the welcome card unless it has rows, then shows its text (story 61)', async () => {
    const empty = renderApp({ path: '/overview', seed: ONBOARDED });
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Budgets' })).toBeNull();
    expect(screen.queryByText('No budgets yet. Make one in Plan.')).toBeNull();
    empty.unmount();
    renderApp({ path: '/overview', seed: [...ONBOARDED, ...budgets([named('Food')])] });
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeVisible();
    expect(await card()).toBeVisible();
  });

  it('shows its own error with Retry and leaves the rest of Overview (story 65)', async () => {
    const controlled = controlledStart([...ONBOARDED, ...MILK]);
    controlled.control.failReads = /FROM budgets/;
    renderApp({ start: controlled.start });
    const region = await card();
    const alert = await within(region).findByRole('alert');
    expect(alert).toHaveTextContent('Could not load your budgets.');
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Balances' })).toBeVisible();
  });

  it('keeps its own error with Retry under the welcome card (stories 61, 65)', async () => {
    const controlled = controlledStart(ONBOARDED);
    controlled.control.failReads = /FROM budgets/;
    renderApp({ start: controlled.start });
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeVisible();
    const alert = await within(await card()).findByRole('alert');
    expect(alert).toHaveTextContent('Could not load your budgets.');
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeVisible();
  });

  it('draws Over from 100%, red for an Expense, and never red for an Income Budget (story 40)', async () => {
    const pay = named('Pay', { side: 'income', amount: 1000 as MinorUnits, sortOrder: 1 });
    const income = testEntry({
      id: 'in1' as EntryId,
      categoryId: 'cat-salary' as CategoryId,
      direction: 'inflow',
      occurredOn: date('2026-12-02'),
      amount: 1500 as MinorUnits,
    });
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        ...budgets([named('Food'), pay]),
        ...entrySeed([
          testEntry({
            id: 'e1' as EntryId,
            occurredOn: date('2026-12-05'),
            amount: 65000 as MinorUnits,
          }),
          income,
        ]),
      ],
    });
    const food = await within(await card()).findByRole('link', { name: /Food/ });
    expect(await within(food).findByText('Over')).toBeVisible();
    expect(within(food).getByText('$50.00 CAD')).toHaveClass('text-destructive');
    const row = await within(await card()).findByRole('link', { name: /Pay/ });
    expect(await within(row).findByText('Reached')).toBeVisible();
    expect(within(row).getByText('$5.00 CAD')).not.toHaveClass('text-destructive');
  });

  it('keeps a 96 px blank while loading and flashes no empty text (stories 61, 63; D3)', async () => {
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controlled = controlledStart([...ONBOARDED, ...MILK]);
    controlled.control.holdReads = { match: /FROM budgets/, until };
    renderApp({ start: controlled.start });
    await screen.findByRole('heading', { name: 'Balances' });
    expect(document.querySelector('.h-24[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByText('No budgets yet. Make one in Plan.')).toBeNull();
    await act(async () => {
      release();
      await until;
    });
    expect(await screen.findByText('No budgets yet. Make one in Plan.')).toBeVisible();
    expect(document.querySelector('.h-24[aria-hidden="true"]')).toBeNull();
  });

  it('keeps the 96 px blank for an existing user while the any-Entries read is pending (D3)', async () => {
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controlled = controlledStart([...ONBOARDED, ...MILK]);
    controlled.control.holdReads = {
      match: /FROM budgets|SELECT EXISTS\(SELECT 1 FROM entries\)/,
      until,
    };
    renderApp({ start: controlled.start });
    await screen.findByRole('heading', { name: 'Balances' });
    await waitFor(() => {
      expect(document.querySelector('.h-24[aria-hidden="true"]')).not.toBeNull();
    });
    await act(async () => {
      release();
      await until;
    });
    expect(await screen.findByText('No budgets yet. Make one in Plan.')).toBeVisible();
  });

  it('keeps no blank under the welcome card while loading (story 61, D3)', async () => {
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controlled = controlledStart([...ONBOARDED, ...budgets([named('Food')])]);
    controlled.control.holdReads = { match: /FROM budgets/, until };
    renderApp({ start: controlled.start });
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeVisible();
    expect(document.querySelector('.h-24[aria-hidden="true"]')).toBeNull();
    await act(async () => {
      release();
      await until;
    });
    expect(await card()).toBeVisible();
  });
});
