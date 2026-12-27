import type { Statement } from '@/db';
import {
  accountStatement,
  bookSeed,
  categorySeed,
  entrySeed,
  testAccount,
  testBook,
  testCategory,
  testTransfer,
} from '@/db/testing';
import type { AccountId, BookId, CategoryId, CivilDate } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { installmentLoanSeed } from './helpers/installment-seed';
import { controlledStart } from './helpers/controlled-start';
import { waitingDue as waiting } from './helpers/overview-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { openSchedule, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

const day = (value: string) => value as CivilDate;
const PATH = '/overview';
const strip = () => screen.findByRole('region', { name: 'Due now' });
const rowOf = async (name: RegExp) => {
  const button = await within(await strip()).findByRole('button', { name });
  const row = button.closest('li');
  if (row === null) throw new Error('no row');
  return within(row);
};
const statuses = async (rows: () => Promise<{ id: unknown; status: unknown }[]>) =>
  (await rows())
    .map((row) => [row.id, row.status])
    .sort((one, two) => String(one[0]).localeCompare(String(two[0])));

describe('Overview Due Strip', () => {
  it('sits above the title, overdue oldest first, then due today, never due later (stories 1, 2)', async () => {
    openSchedule(
      PATH,
      entrySeed([
        waiting('a', 'Later bill', '2026-12-20'),
        waiting('b', 'Today bill', '2026-12-12'),
        waiting('c', 'Newer bill', '2026-12-11'),
        waiting('d', 'Oldest bill', '2026-12-01'),
      ]),
    );
    const region = await strip();
    const title = await screen.findByRole('heading', { name: 'Your Money Overview' });
    expect(region.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const names = within(region)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(names).toHaveLength(3);
    expect(names[0]).toContain('Oldest bill');
    expect(names[1]).toContain('Newer bill');
    expect(names[2]).toContain('Today bill');
    expect(within(region).queryByText(/Later bill/)).toBeNull();
    expect(within(region).queryByRole('heading')).toBeNull();
  });

  it('holds Entries of every kind and no Budgets (stories 3, 4)', async () => {
    openSchedule(
      PATH,
      entrySeed([
        waiting('a', 'Rent', '2026-12-10'),
        waiting('b', 'Salary', '2026-12-10', { direction: 'inflow' }),
      ]),
    );
    const region = await strip();
    expect(within(region).getByRole('button', { name: /Rent/ })).toBeVisible();
    expect(within(region).getByRole('button', { name: /Salary/ })).toBeVisible();
    expect(within(region).getAllByRole('listitem')).toHaveLength(2);
  });

  it('is not there when nothing is overdue or due today (story 5)', async () => {
    openSchedule(PATH, entrySeed([waiting('a', 'Later bill', '2026-12-20')]));
    await screen.findByRole('heading', { name: 'Balances' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByRole('region', { name: 'Due now' })).toBeNull();
    expect(screen.queryByText(/Bills current/)).toBeNull();
  });

  it('shows the due text, and a Transfer as one row with both Accounts (stories 6, 7)', async () => {
    const savings = testAccount({ id: 'savings' as AccountId, name: 'Savings' });
    const halves = testTransfer('t', 'default' as AccountId, 'savings' as AccountId, {
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: day('2026-12-10'),
      occurredOn: day('2026-12-10'),
    });
    openSchedule(PATH, [accountStatement(savings), ...entrySeed(halves)]);
    const region = await strip();
    const items = await within(region).findAllByRole('listitem');
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent('due Dec 10, 2026');
    expect(items[0]).toHaveTextContent('Savings');
  });

  it('pays an Outflow and receives an Inflow, with Undo (stories 8, 9)', async () => {
    const { user, rows } = openSchedule(
      PATH,
      entrySeed([
        waiting('a', 'Rent', '2026-12-10'),
        waiting('b', 'Salary', '2026-12-11', { direction: 'inflow' }),
      ]),
    );
    const rent = await rowOf(/Rent/);
    expect(rent.queryByRole('button', { name: 'Receive' })).toBeNull();
    expect((await rowOf(/Salary/)).queryByRole('button', { name: 'Pay now' })).toBeNull();
    await user.click(rent.getByRole('button', { name: 'Pay now' }));
    expect(await screen.findByText('Marked paid.')).toBeVisible();
    await waitFor(async () => {
      expect(await rows()).toContainEqual(
        expect.objectContaining({ id: 'a', status: 'posted', occurred_on: '2026-12-12' }),
      );
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await statuses(rows)).toEqual([
        ['a', 'scheduled'],
        ['b', 'scheduled'],
      ]);
    });
    await user.click((await rowOf(/Salary/)).getByRole('button', { name: 'Receive' }));
    expect(await screen.findByText('Marked received.')).toBeVisible();
  });

  it('pays both halves of a Transfer in one tap, with no question (story 10)', async () => {
    const savings = testAccount({ id: 'savings' as AccountId, name: 'Savings' });
    const halves = testTransfer('t', 'default' as AccountId, 'savings' as AccountId, {
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: day('2026-12-10'),
      occurredOn: day('2026-12-10'),
    });
    const { user, rows } = openSchedule(PATH, [accountStatement(savings), ...entrySeed(halves)]);
    const region = await strip();
    await user.click(await within(region).findByRole('button', { name: 'Pay now' }));
    expect(await screen.findByText('Marked paid.')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(async () => {
      expect(await statuses(rows)).toEqual([
        ['t-in', 'posted'],
        ['t-out', 'posted'],
      ]);
    });
  });

  it('skips with the tooltip, "Skipped." and Undo (story 11)', async () => {
    const { user, rows } = openSchedule(PATH, entrySeed([waiting('a', 'Rent', '2026-12-10')]));
    const skip = (await rowOf(/Rent/)).getByRole('button', { name: 'Skip' });
    expect(skip).toHaveAttribute('title', 'Skip this occurrence');
    await user.click(skip);
    expect(await screen.findByText('Skipped.')).toBeVisible();
    await waitFor(async () => {
      expect(await statuses(rows)).toEqual([['a', 'skipped']]);
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await statuses(rows)).toEqual([['a', 'scheduled']]);
    });
  });

  it('gives a Loan Installment only "Pay now", paid through the Loan rule (story 12)', async () => {
    const { user, rows } = openSchedule(PATH, installmentLoanSeed());
    const region = await strip();
    expect(within(region).queryByRole('button', { name: 'Skip' })).toBeNull();
    await user.click(await within(region).findByRole('button', { name: 'Pay now' }));
    expect(await screen.findByText('Payment recorded')).toBeVisible();
    await waitFor(async () => {
      expect((await rows()).filter((row) => row.status === 'posted').length).toBeGreaterThan(1);
    });
  });

  it('marks a row in an archived Book and refuses Pay and Skip, writing nothing (story 13)', async () => {
    const archived = testBook({ id: 'biz' as BookId, name: 'Studio' });
    const seed: Statement[] = [
      ...bookSeed([archived]),
      { sql: 'UPDATE books SET is_archived = 1 WHERE id = ?', params: ['biz'] },
      ...entrySeed([waiting('a', 'Rent', '2026-12-10', { bookId: archived.id })]),
    ];
    const { user, rows } = openSchedule(PATH, seed);
    const row = await rowOf(/Rent/);
    expect(row.getByText('Archived book')).toBeVisible();
    await user.click(row.getByRole('button', { name: 'Pay now' }));
    expect(await screen.findByText("Couldn't pay. Its book is archived.")).toBeVisible();
    await user.click(row.getByRole('button', { name: 'Skip' }));
    expect(await screen.findByText("Couldn't skip. Its book is archived.")).toBeVisible();
    expect(await statuses(rows)).toEqual([['a', 'scheduled']]);
  });

  it('marks a row with an archived Category (story 13)', async () => {
    const old = testCategory({ id: 'old' as CategoryId, name: 'Old', isArchived: true });
    openSchedule(PATH, [
      ...categorySeed([old]),
      ...entrySeed([waiting('a', 'Rent', '2026-12-10', { categoryId: old.id })]),
    ]);
    expect(await within(await strip()).findByText('Archived category')).toBeVisible();
  });

  it('shows a Closed Account row with no actions (story 14)', async () => {
    const closed = testAccount({ id: 'old' as AccountId, name: 'Old', isClosed: true });
    openSchedule(PATH, [
      accountStatement(closed),
      ...entrySeed([waiting('a', 'Rent', '2026-12-10', { accountId: closed.id })]),
    ]);
    const region = await strip();
    expect(await within(region).findByRole('button', { name: /Rent/ })).toBeVisible();
    expect(within(region).queryByRole('button', { name: 'Pay now' })).toBeNull();
    expect(within(region).queryByRole('button', { name: 'Skip' })).toBeNull();
  });

  it('opens the Entry editor over Overview when a row is tapped (story 15)', async () => {
    const { user } = openSchedule(PATH, entrySeed([waiting('a', 'Rent', '2026-12-10')]));
    await user.click(await within(await strip()).findByRole('button', { name: /Rent/ }));
    expect(await screen.findByRole('dialog', { name: 'Edit entry' })).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Your Money Overview', hidden: true }),
    ).toBeInTheDocument();
  });

  it('shows three rows, then "+N more" linking to Scheduled (story 16)', async () => {
    openSchedule(
      PATH,
      entrySeed(['a', 'b', 'c', 'd', 'e'].map((id) => waiting(id, `Bill ${id}`, '2026-12-10'))),
    );
    const region = await strip();
    expect(within(region).getAllByRole('listitem')).toHaveLength(3);
    expect(within(region).getByRole('link', { name: '+2 more' })).toHaveAttribute(
      'href',
      '/entries/scheduled',
    );
  });

  it('leaves the strip when the last due item is paid (story 17)', async () => {
    const { user } = openSchedule(PATH, entrySeed([waiting('a', 'Rent', '2026-12-10')]));
    await user.click((await rowOf(/Rent/)).getByRole('button', { name: 'Pay now' }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Due now' })).toBeNull();
    });
  });

  it('wraps rows and buttons at 360 px with no fixed widths (story 21)', async () => {
    const width = window.innerWidth;
    window.innerWidth = 360;
    try {
      openSchedule(PATH, entrySeed([waiting('a', 'Rent', '2026-12-10')]));
      const row = (await rowOf(/Rent/)).getByRole('button', { name: 'Pay now' }).parentElement
        ?.parentElement;
      expect(row).toHaveClass('flex-wrap');
      expect((await strip()).className).not.toMatch(/overflow-x|min-w-\[/);
    } finally {
      window.innerWidth = width;
    }
  });

  it('shows the strip, no welcome card, for a Ledger whose only Entry is scheduled (story 62)', async () => {
    openSchedule(PATH, entrySeed([waiting('a', 'Rent', '2026-12-10')]));
    expect(await strip()).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Recent Activity' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Welcome' })).toBeNull();
  });

  it('follows the Book scope, and keeps each currency (stories 59, 60)', async () => {
    const studio = testBook({ id: 'studio' as BookId, name: 'Studio' });
    openSchedule(PATH, [
      ...bookSeed([studio, testBook({ id: 'other' as BookId, name: 'Other', sortOrder: 2 })]),
      ...entrySeed([
        waiting('a', 'Rent', '2026-12-10'),
        waiting('b', 'Paint', '2026-12-10', { bookId: studio.id, currency: 'USD' }),
      ]),
    ]);
    const region = await strip();
    expect(await within(region).findByRole('button', { name: /Paint/ })).toHaveTextContent(
      /US\$|USD/,
    );
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: studio.id } });
    });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Rent/ })).toBeNull();
    });
    expect(await within(await strip()).findByRole('button', { name: /Paint/ })).toBeVisible();
  });

  it('shows its own error with Retry and blanks nothing else (story 65)', async () => {
    const controlled = controlledStart([
      ...ONBOARDED,
      ...entrySeed([waiting('a', 'Rent', '2026-12-10')]),
    ]);
    controlled.control.failReads = /e\.due_on, e\.occurred_on\) <= \?/;
    renderApp({ path: PATH, start: controlled.start });
    const alert = (await screen.findByText('Could not load your entries.')).closest(
      '[role="alert"]',
    );
    if (!(alert instanceof HTMLElement)) throw new Error('no alert');
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Balances' })).toBeVisible();
    expect(screen.queryByText('Could not load the Overview.')).toBeNull();
    controlled.control.failReads = null;
    await userEvent.setup().click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('region', { name: 'Due now' })).toBeVisible();
  });

  it('is one named region holding a list of rows, each button labelled (story 66)', async () => {
    openSchedule(PATH, entrySeed([waiting('a', 'Rent', '2026-12-10')]));
    const region = await strip();
    expect(region.tagName).toBe('SECTION');
    expect(within(region).getByRole('list')).toBeVisible();
    expect(within(region).getByRole('button', { name: 'Pay now' })).toBeVisible();
    expect(within(region).getByRole('button', { name: 'Skip' })).toBeVisible();
  });
});
