import {
  accountStatement,
  bookSeed,
  categorySeed,
  entrySeed,
  testAccount,
  testBook,
  testCategory,
  testEntry,
} from '@/db/testing';
import type { AccountId, BookId, CategoryId, CivilDate, EntryId } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { openSchedule, startClock } from './helpers/schedule-app';
import { useBookScopeStore } from '../state/book-scope-store';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

const day = (value: string) => value as CivilDate;
const waiting = (id: string, title: string, dueOn: string, over = {}) =>
  testEntry({
    id: id as EntryId,
    title,
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day(dueOn),
    dueOn: day(dueOn),
    ...over,
  });
const seedOf = (...entries: ReturnType<typeof waiting>[]) => entrySeed(entries);
const PATH = '/entries/scheduled';

describe('Scheduled page', () => {
  it('shows waiting Entries under Overdue, Due today and Due later with their due date (story 59)', async () => {
    openSchedule(
      PATH,
      seedOf(
        waiting('a', 'Rent', '2026-12-10'),
        waiting('b', 'Gym', '2026-12-12'),
        waiting('c', 'Tax', '2026-12-20'),
      ),
    );
    const overdue = await screen.findByRole('region', { name: 'Overdue' });
    expect(within(overdue).getByRole('button', { name: /Rent/ })).toBeVisible();
    expect(within(overdue).getByText('due Dec 10, 2026')).toBeVisible();
    expect(within(overdue).getByText('Cash · Groceries')).toBeVisible();
    const today = screen.getByRole('region', { name: 'Due today' });
    expect(within(today).getByRole('button', { name: /Gym/ })).toBeVisible();
    const later = screen.getByRole('region', { name: 'Due later' });
    expect(within(later).getByText('due Dec 20, 2026')).toBeVisible();
    expect(screen.queryByText('Nothing scheduled. Add a bill or income you expect.')).toBeNull();
  });

  it('opens the Entry editor on a row tap (story 62)', async () => {
    const { user } = openSchedule(PATH, seedOf(waiting('a', 'Rent', '2026-12-10')));
    await user.click(await screen.findByRole('button', { name: /Rent/ }));
    expect(await screen.findByRole('dialog', { name: 'Edit entry' })).toBeVisible();
  });

  it('opens a new Upcoming Entry from Add Scheduled (story 59)', async () => {
    openSchedule(PATH);
    expect(await screen.findByRole('link', { name: 'Add Scheduled' })).toHaveAttribute(
      'href',
      '/entries/new?schedule=upcoming',
    );
  });

  it('says nothing is scheduled when nothing waits (story 67)', async () => {
    openSchedule(
      PATH,
      seedOf(waiting('a', 'Paid', '2026-12-10', { status: 'posted', scheduleKind: 'none' })),
    );
    expect(
      await screen.findByText('Nothing scheduled. Add a bill or income you expect.'),
    ).toBeVisible();
  });

  it('shows only overdue Entries with ?overdue=1 (story 68)', async () => {
    openSchedule(
      `${PATH}?overdue=1`,
      seedOf(waiting('a', 'Rent', '2026-12-10'), waiting('b', 'Tax', '2026-12-20')),
    );
    expect(await screen.findByRole('button', { name: /Rent/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Tax/ })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Due later' })).toBeNull();
  });

  it('keeps ?overdue=1 behind an editor and after it closes (M3.1 follow-up)', async () => {
    const { user } = openSchedule(
      `${PATH}?overdue=1`,
      seedOf(waiting('a', 'Rent', '2026-12-10'), waiting('b', 'Tax', '2026-12-20')),
    );
    await user.click(await screen.findByRole('button', { name: /Rent/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(screen.getByRole('button', { name: /Rent/, hidden: true })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tax/, hidden: true })).toBeNull();
    await within(dialog).findByLabelText('Amount');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await screen.findByRole('button', { name: /Rent/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Tax/ })).toBeNull();
  });

  it('says Nothing overdue when only later Entries wait (story 68)', async () => {
    openSchedule(`${PATH}?overdue=1`, seedOf(waiting('b', 'Tax', '2026-12-20')));
    expect(await screen.findByText('Nothing overdue.')).toBeVisible();
  });

  it('says the entries could not load and shows them after Retry (story 71)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const controlled = controlledStart([
      ...ONBOARDED,
      ...seedOf(waiting('a', 'Rent', '2026-12-10')),
    ]);
    controlled.control.failReads = /FROM entries/;
    renderApp({ path: PATH, start: controlled.start });
    expect(await screen.findByText('Could not load your entries.')).toBeVisible();
    expect(screen.queryByText('Nothing scheduled. Add a bill or income you expect.')).toBeNull();
    controlled.control.failReads = null;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('button', { name: /Rent/ })).toBeVisible();
  });

  it('marks an archived Category on its row (story 59)', async () => {
    const archived = testCategory({ id: 'old' as CategoryId, name: 'Old', isArchived: true });
    openSchedule(PATH, [
      ...categorySeed([archived]),
      ...seedOf(waiting('a', 'Rent', '2026-12-10', { categoryId: archived.id })),
    ]);
    expect(await screen.findByText('Archived category')).toBeVisible();
  });

  it('shows a Closed Account row with no Pay now or Skip (stories 72, 73)', async () => {
    const closed = testAccount({ id: 'old' as AccountId, name: 'Old', isClosed: true });
    openSchedule(PATH, [
      accountStatement(closed),
      ...seedOf(
        waiting('a', 'Rent', '2026-12-10', { accountId: closed.id }),
        waiting('s', 'Netflix', '2026-12-10', {
          accountId: closed.id,
          scheduleKind: 'subscription',
        }),
      ),
    ]);
    expect(await screen.findByRole('button', { name: /Rent/ })).toBeVisible();
    expect(screen.getByRole('button', { name: /Netflix/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Pay now' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
  });

  it('follows the Book switch (story 59)', async () => {
    const studio = testBook({ id: 'studio' as BookId, name: 'Studio' });
    openSchedule(PATH, [
      ...bookSeed([studio, testBook({ id: 'other' as BookId, name: 'Other', sortOrder: 2 })]),
      ...seedOf(
        waiting('a', 'Rent', '2026-12-10'),
        waiting('b', 'Paint', '2026-12-10', { bookId: studio.id }),
      ),
    ]);
    await screen.findByRole('button', { name: /Rent/ });
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: studio.id } });
    });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Rent/ })).toBeNull();
    });
    expect(await screen.findByRole('button', { name: /Paint/ })).toBeVisible();
  });
});
