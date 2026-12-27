import {
  bookSeed,
  entrySeed,
  loanRow,
  loanStatement,
  testBook,
  testEntry,
  testLoan,
} from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { BookId, CivilDate, EntryId, Goal, GoalId, Loan, LoanId, MinorUnits } from '@/domain';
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

const SHOP = testBook({
  id: 'b-shop' as BookId,
  name: 'Beta Shop',
  kind: 'business',
  sortOrder: 1,
});
const MILK = entrySeed([testEntry({ id: 'e1' as EntryId })]);
const SAVED_PREF = {
  sql: "INSERT INTO device_preferences (key, value) VALUES ('goalTotalDisplay', 'saved')",
  params: [],
};
const SAVED_READ = /e\.goal_id = \?/;

const goals = (list: Partial<Goal>[]) =>
  list.map((o) => goalStatement(testGoal({ targetAmount: 60000 as MinorUnits, ...o })));
const goal = (id: string, over: Partial<Goal> = {}): Partial<Goal> => ({
  id: id as GoalId,
  name: id,
  ...over,
});
const loans = (list: Loan[]) => list.map(loanStatement);
const loan = (id: string, over: Partial<Loan> = {}): Loan =>
  testLoan({ id: id as LoanId, name: id, ...over });
const principal = (id: string, cents = 100000) =>
  entrySeed([loanRow(`p-${id}`, id as LoanId, 'loan-principal', cents)]);
const deposit = (id: string, goalId: string, cents: number) =>
  entrySeed([
    testEntry({
      id: id as EntryId,
      goalId,
      direction: 'inflow',
      categoryId: null,
      occurredOn: '2026-12-05' as CivilDate,
      amount: cents as MinorUnits,
    }),
  ]);
const card = () => screen.findByRole('region', { name: 'Goals & Loans' });
const hrefs = (region: HTMLElement) =>
  within(region)
    .getAllByRole('link')
    .map((link) => link.getAttribute('href'));

describe('Overview Goals & Loans card', () => {
  it('is a named region with Manage and rows that open their pages (stories 48, 54, 66)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        ...goals([goal('Holiday')]),
        ...loans([loan('Sam', { direction: 'lent' })]),
        ...MILK,
        ...principal('Sam'),
      ],
    });
    const region = await card();
    expect(within(region).getByRole('link', { name: 'Manage →' })).toHaveAttribute(
      'href',
      '/plan/goals',
    );
    await within(region).findByRole('link', { name: /Sam/ });
    expect(within(region).getByRole('link', { name: /Sam/ })).toHaveAttribute(
      'href',
      '/plan/loans/Sam',
    );
    await user.click(within(region).getByRole('link', { name: /Holiday/ }));
    expect(await screen.findByRole('heading', { name: 'Holiday' })).toBeInTheDocument();
  });

  it('lists pinned open Goals not reached, then pinned Loans not settled, in Sort order (stories 49, 58)', async () => {
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        ...goals([
          goal('g-b', { sortOrder: 2 }),
          goal('g-a', { sortOrder: 1 }),
          goal('g-loose', { isPinned: false }),
          goal('g-old', { isArchived: true }),
          goal('g-done'),
        ]),
        ...deposit('d1', 'g-done', 60000),
        ...loans([
          loan('l-b', { sortOrder: 2 }),
          loan('l-a', { sortOrder: 1 }),
          loan('l-loose', { isPinned: false }),
          loan('l-old', { isArchived: true }),
          loan('l-paid'),
        ]),
        ...principal('l-a'),
        ...principal('l-b'),
        ...principal('l-paid'),
        ...entrySeed([loanRow('pay1', 'l-paid' as LoanId, 'loan-payment', 100000)]),
      ],
    });
    const region = await card();
    await within(region).findByRole('link', { name: /l-b/ });
    expect(hrefs(region)).toEqual([
      '/plan/goals',
      '/plan/goals/g-a',
      '/plan/goals/g-b',
      '/plan/loans/l-a',
      '/plan/loans/l-b',
    ]);
  });

  it('shows a Goal row as name, meter and amount line only, per the display setting (story 50)', async () => {
    const dated = goal('Holiday', { targetDate: '2027-03-12' as CivilDate });
    const left = renderApp({
      path: '/overview',
      seed: [...ONBOARDED, ...goals([dated]), ...deposit('d1', 'Holiday', 12000)],
    });
    const region = await card();
    const row = await within(region).findByRole('link', { name: /Holiday/ });
    expect(within(row).getByRole('progressbar', { name: 'Holiday' })).toBeVisible();
    await waitFor(() => {
      expect(row).toHaveTextContent('$480.00 CAD left of $600.00 CAD');
    });
    expect(row).not.toHaveTextContent(/About|left$|days|Due/);
    expect(within(region).queryByRole('button')).toBeNull();
    left.unmount();
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, SAVED_PREF, ...goals([dated]), ...deposit('d1', 'Holiday', 12000)],
    });
    const saved = await within(await card()).findByRole('link', { name: /Holiday/ });
    await waitFor(() => {
      expect(saved).toHaveTextContent('$120.00 CAD saved of $600.00 CAD');
    });
  });

  it('shows a Saved too large to count as too large, never NaN', async () => {
    const huge = 9_000_000_000_000_000;
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        SAVED_PREF,
        ...goals([goal('Moon')]),
        ...deposit('d1', 'Moon', huge),
        ...deposit('d2', 'Moon', huge),
      ],
    });
    const row = await within(await card()).findByRole('link', { name: /Moon/ });
    await waitFor(() => {
      expect(row).toHaveTextContent('Too large to show');
    });
    expect(row).not.toHaveTextContent('NaN');
  });

  it('shows a Loan row as the Plan card with "to pay" or "to collect" (story 51)', async () => {
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        ...loans([loan('Car', { direction: 'borrowed' }), loan('Sam', { sortOrder: 1 })]),
        ...principal('Car'),
        ...principal('Sam'),
      ],
    });
    const region = await card();
    const car = await within(region).findByRole('link', { name: /Car/ });
    expect(car).toHaveTextContent('Borrowed');
    expect(car).toHaveTextContent('$1,000.00 CAD');
    expect(car).toHaveTextContent('To pay');
    expect(within(region).getByRole('link', { name: /Sam/ })).toHaveTextContent('To collect');
  });

  it('shows five rows then "+N more in Plan" linking to Plan (story 53)', async () => {
    const four = ['a', 'b', 'c', 'd'];
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        ...goals(four.map((id, i) => goal(id, { sortOrder: i }))),
        ...loans([loan('l1'), loan('l2', { sortOrder: 1 })]),
        ...principal('l1'),
        ...principal('l2'),
      ],
    });
    const region = await card();
    await within(region).findByRole('link', { name: /l1/ });
    expect(within(region).getAllByRole('link', { name: /^(a|b|c|d|l1|l2)/ })).toHaveLength(5);
    expect(within(region).queryByRole('link', { name: /l2/ })).toBeNull();
    expect(within(region).getByRole('link', { name: '+1 more in Plan' })).toHaveAttribute(
      'href',
      '/plan',
    );
  });

  it('shows the three empty texts from open items only (stories 55 to 57)', async () => {
    const none = renderApp({
      path: '/overview',
      seed: [...ONBOARDED, ...goals([goal('Old', { isArchived: true })]), ...MILK],
    });
    expect(await screen.findByText('No goals or loans yet.')).toBeVisible();
    none.unmount();
    const loose = renderApp({
      path: '/overview',
      seed: [...ONBOARDED, ...goals([goal('Loose', { isPinned: false })]), ...MILK],
    });
    expect(await screen.findByText('Nothing pinned. Pin one in Plan.')).toBeVisible();
    loose.unmount();
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, ...goals([goal('Done')]), ...deposit('d1', 'Done', 60000), ...MILK],
    });
    expect(await screen.findByText('Nothing to show here right now.')).toBeVisible();
  });

  it('shows Goals in every Book scope and Loans only in their own Book (stories 52, 59, 60)', async () => {
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        ...bookSeed([SHOP]),
        ...goals([goal('Holiday')]),
        ...loans([loan('van', { bookId: SHOP.id }), loan('Sam', { sortOrder: 1 })]),
        ...principal('van'),
        ...principal('Sam'),
      ],
    });
    const region = await card();
    await within(region).findByRole('link', { name: /van/ });
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'home' as BookId } });
    });
    const home = await card();
    await within(home).findByRole('link', { name: /Sam/ });
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /van/ })).toBeNull();
    });
    expect(within(home).getByRole('link', { name: /Holiday/ })).toBeVisible();
  });

  it('renders nothing under the welcome card unless it has rows (story 61)', async () => {
    const empty = renderApp({ path: '/overview', seed: ONBOARDED });
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Goals & Loans' })).toBeNull();
    expect(screen.queryByText('No goals or loans yet.')).toBeNull();
    empty.unmount();
    renderApp({ path: '/overview', seed: [...ONBOARDED, ...goals([goal('Holiday')])] });
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeVisible();
    expect(await card()).toBeVisible();
  });

  it('keeps its own error and Retry under the welcome card (story 61, 65)', async () => {
    const controlled = controlledStart(ONBOARDED);
    controlled.control.failReads = /FROM goals/;
    renderApp({ start: controlled.start });
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeVisible();
    const alert = await within(await card()).findByRole('alert');
    expect(alert).toHaveTextContent('Could not load your goals and loans.');
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeVisible();
  });

  it("shows its own error when a pinned Goal's Saved fails to read (story 65)", async () => {
    const controlled = controlledStart([...ONBOARDED, ...goals([goal('Holiday')]), ...MILK]);
    controlled.control.failReads = SAVED_READ;
    renderApp({ start: controlled.start });
    const region = await card();
    const alert = await within(region).findByRole('alert');
    expect(alert).toHaveTextContent('Could not load your goals and loans.');
    expect(within(region).queryByText('No goals or loans yet.')).toBeNull();
    expect(await screen.findByRole('heading', { name: 'Balances' })).toBeVisible();
  });

  it('keeps a 96 px blank until every Saved settles and flashes no empty text (story 63; D3)', async () => {
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controlled = controlledStart([...ONBOARDED, ...goals([goal('Done')]), ...MILK]);
    controlled.control.holdReads = { match: SAVED_READ, until };
    renderApp({ start: controlled.start });
    await screen.findByRole('heading', { name: 'Balances' });
    await waitFor(() => {
      expect(document.querySelector('.h-24[aria-hidden="true"]')).not.toBeNull();
    });
    expect(screen.queryByText('Nothing to show here right now.')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Goals & Loans' })).toBeNull();
    await act(async () => {
      release();
      await until;
    });
    expect(await card()).toBeVisible();
    expect(document.querySelector('.h-24[aria-hidden="true"]')).toBeNull();
  });

  it('keeps the 96 px blank for an existing user while the any-Entries read is pending (D3)', async () => {
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controlled = controlledStart([...ONBOARDED, ...goals([goal('Done')]), ...MILK]);
    controlled.control.holdReads = {
      match: /SELECT EXISTS\(SELECT 1 FROM entries\)|e\.goal_id = \?/,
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
    expect(await card()).toBeVisible();
  });

  it('keeps no blank while loading under the welcome card (story 61; D3)', async () => {
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controlled = controlledStart([...ONBOARDED, ...goals([goal('Holiday')])]);
    controlled.control.holdReads = { match: SAVED_READ, until };
    renderApp({ start: controlled.start });
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeVisible();
    expect(document.querySelector('.h-24[aria-hidden="true"]')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Goals & Loans' })).toBeNull();
    await act(async () => {
      release();
      await until;
    });
    expect(await card()).toBeVisible();
  });
});
