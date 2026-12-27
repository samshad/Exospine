import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import {
  type AccountId,
  type BookId,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type MinorUnits,
} from '@/domain';
import type { Statement } from '@/db';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const day = (value: string) => value as CivilDate;
const id = (value: string) => value as EntryId;
const BUSINESS: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz', 'Acme', 'business', 0, 0)`,
};
const BUSINESS_TWO: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz2', 'Beta', 'business', 0, 0)`,
};
const CHEQUING: Statement = accountStatement(
  testAccount({ id: 'chq' as AccountId, name: 'Chequing', last4: '1234' }),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const spend = (name: string, date: string, amount: number, over = {}) =>
  testEntry({
    id: id(name),
    title: name,
    occurredOn: day(date),
    amount: amount as MinorUnits,
    ...over,
  });

/** The cell button of a day, found by its long date. */
const dayButton = (name: RegExp) => screen.findByRole('button', { name });

function open(seed: readonly Statement[] = []) {
  renderApp({ path: '/entries/calendar', seed: [...ONBOARDED, ...seed] });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

describe('Calendar month grid', () => {
  it.each([
    { setting: '0', locale: 'en-GB', from: 'the First day of week preference' },
    { setting: '-1', locale: 'en-US', from: 'the locale under "System"' },
  ])('starts the weeks on Sunday from $from (story 76)', async ({ setting, locale }) => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue(locale);
    open([
      {
        sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, ?)',
        params: ['firstDayOfWeek', setting, 1],
      },
    ]);
    await dayButton(/December 1, 2026/);
    await waitFor(() => {
      expect(screen.getAllByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/)[0]).toHaveTextContent('Sun');
    });
    // Dec 1, 2026 is a Tuesday: with Sunday first it sits in the third column.
    const first = (await dayButton(/December 1, 2026/)).closest('li');
    expect(first).not.toBeNull();
    expect(Array.from(first?.parentElement?.children ?? []).indexOf(first as Element)).toBe(2);
  });

  it('shows each day with its Posted Income and Spending, today marked (stories 76, 88)', async () => {
    open(
      entrySeed([
        spend('lunch', '2026-12-03', 1200),
        spend('pay', '2026-12-03', 5000, {
          direction: 'inflow',
          categoryId: 'cat-salary' as CategoryId,
        }),
        spend('skipped', '2026-12-05', 777, { status: 'skipped' }),
      ]),
    );
    expect(await screen.findByRole('heading', { name: 'Calendar' })).toBeInTheDocument();
    const third = await dayButton(/Thursday, December 3, 2026/);
    expect(await within(third).findByText('Spending')).toBeInTheDocument();
    expect(within(third).getByText(/12\.00/)).toBeInTheDocument();
    expect(within(third).getByText('Income')).toBeInTheDocument();
    expect(within(third).getByText(/50\.00/)).toBeInTheDocument();
    expect(screen.queryByText(/7\.77/)).toBeNull();
    expect(await dayButton(/Saturday, December 12, 2026/)).toHaveAttribute('aria-current', 'date');
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(1);
  });

  it('marks waiting Entries Planned without counting them, and a Planned item opens its stored Entry (stories 77, 80)', async () => {
    const user = open(
      entrySeed([
        testEntry({
          id: id('bill'),
          title: 'Water bill',
          amount: 4000 as MinorUnits,
          status: 'scheduled',
          scheduleKind: 'upcoming',
          dueOn: day('2026-12-20'),
          occurredOn: day('2026-12-20'),
        }),
      ]),
    );
    const planned = await screen.findByRole('link', { name: 'Planned Water bill' });
    expect(planned).toHaveTextContent('Planned');
    const cell = (await dayButton(/December 20, 2026/)).closest('li');
    expect(cell).not.toBeNull();
    expect(within(cell as HTMLElement).queryByText('Spending')).toBeNull();
    await user.click(planned);
    expect(await screen.findByRole('dialog', { name: 'Edit entry' })).toBeInTheDocument();
    expect(
      await within(await screen.findByRole('dialog')).findByDisplayValue('Water bill'),
    ).toBeInTheDocument();
  });

  it('projects a Series into the month, pointing at its stored occurrence (stories 78, 80)', async () => {
    const user = open(
      entrySeed([
        testEntry({
          id: id('rent'),
          title: 'Rent',
          status: 'scheduled',
          scheduleKind: 'repeating',
          dueOn: day('2026-11-01'),
          occurredOn: day('2026-11-01'),
          repeatEvery: 1,
          repeatUnit: 'monthly',
          seriesId: 'rent',
          seriesDay: 1,
        }),
      ]),
    );
    const planned = await screen.findByRole('link', { name: 'Planned Rent' });
    const cell = (await dayButton(/December 1, 2026/)).closest('li');
    expect(cell).toContainElement(planned);
    await user.click(planned);
    expect(await screen.findByRole('dialog', { name: 'Edit entry' })).toBeInTheDocument();
    expect(
      await within(await screen.findByRole('dialog')).findByDisplayValue('Rent'),
    ).toBeInTheDocument();
  });

  it('steps months, picks one and jumps back to today (story 81)', async () => {
    const user = open();
    await screen.findByRole('button', { name: 'December 2026' });
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    expect(await screen.findByRole('button', { name: 'January 2027' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(await screen.findByRole('button', { name: 'November 2026' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'November 2026' }));
    fireEvent.change(screen.getByLabelText('November 2026'), { target: { value: '2027-03' } });
    expect(await screen.findByRole('button', { name: 'March 2027' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Today' }));
    expect(await screen.findByRole('button', { name: 'December 2026' })).toBeInTheDocument();
  });

  it('offers one chip per currency and keeps amounts apart (stories 82, 83)', async () => {
    const user = open([
      CHEQUING,
      ...entrySeed([
        spend('cad', '2026-12-04', 1200),
        spend('usd', '2026-12-04', 3300, { currency: 'USD', accountId: 'chq' as AccountId }),
      ]),
    ]);
    const cad = await screen.findByRole('button', { name: 'CAD', pressed: true });
    expect(cad).toBeInTheDocument();
    const fourth = await dayButton(/December 4, 2026/);
    expect(await within(fourth).findByText(/12\.00/)).toBeInTheDocument();
    expect(within(fourth).getByText('Foreign currency')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'USD' }));
    expect(within(await dayButton(/December 4, 2026/)).getByText(/33\.00/)).toBeInTheDocument();
  });

  it('shows no chips for a single currency and a Transfer once (story 83)', async () => {
    const [out, into] = testTransfer('tg', DEFAULT_ACCOUNT_ID, 'chq' as AccountId, {
      occurredOn: day('2026-12-09'),
    });
    open([CHEQUING, ...entrySeed([out, into])]);
    const ninth = await dayButton(/December 9, 2026/);
    await within(ninth).findByText('Transfer');
    expect(within(ninth).getAllByText('Transfer')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'CAD' })).toBeNull();
  });

  it('keeps the words of a day in its cell, and whole in the name of its button', async () => {
    const [out, into] = testTransfer('tg', DEFAULT_ACCOUNT_ID, 'chq' as AccountId, {
      occurredOn: day('2026-12-04'),
    });
    open([
      CHEQUING,
      ...entrySeed([
        out,
        into,
        spend('cad', '2026-12-04', 1200),
        spend('usd', '2026-12-04', 3300, { currency: 'USD', accountId: 'chq' as AccountId }),
      ]),
    ]);
    const fourth = await dayButton(/December 4, 2026.*Transfer.*Foreign currency/);
    for (const word of ['Transfer', 'Foreign currency']) {
      expect(within(fourth).getByText(word)).toHaveClass('w-full', 'truncate');
    }
  });

  it('adds an Entry on the selected day from the header (story 85)', async () => {
    const user = open();
    const header = await screen.findByRole('link', { name: 'New Entry' });
    expect(header).toHaveAttribute('href', '/entries/new?date=2026-12-12');
    await user.click(await dayButton(/December 20, 2026/));
    expect(screen.getByRole('link', { name: 'New Entry' })).toHaveAttribute(
      'href',
      '/entries/new?date=2026-12-20',
    );
    expect(screen.getByRole('button', { name: /December 20, 2026/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('keeps the picked month and day behind and after an editor (M3.1 follow-up)', async () => {
    const user = open();
    await screen.findByRole('button', { name: 'December 2026' });
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    await user.click(await dayButton(/January 20, 2027/));
    await user.click(screen.getByRole('link', { name: 'New Entry' }));
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    expect(screen.getByRole('button', { name: 'January 2027', hidden: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /January 20, 2027/, hidden: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await screen.findByRole('button', { name: 'January 2027' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /January 20, 2027/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('selects today on a fresh open (M3.1 follow-up)', async () => {
    open();
    expect(await dayButton(/December 12, 2026/)).toHaveAttribute('aria-pressed', 'true');
  });

  it('leaves on one Back after a fresh load gives it its own history key (M3.1 follow-up)', async () => {
    const { router } = renderApp({
      from: '/overview',
      path: '/entries/calendar',
      historyKey: 'default',
      seed: ONBOARDED,
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByRole('button', { name: 'December 2026' });
    await waitFor(() => {
      expect(router.state.location.key).not.toBe('default');
    });
    await user.click(await dayButton(/December 20, 2026/));
    await act(async () => {
      await router.navigate(-1);
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/overview');
    });
  });

  it('follows the Book switch (story 89)', async () => {
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'biz' as BookId } });
    });
    open([
      BUSINESS,
      BUSINESS_TWO,
      ...entrySeed([
        spend('home', '2026-12-03', 1100),
        spend('work', '2026-12-03', 2200, { bookId: 'biz' as BookId }),
      ]),
    ]);
    const third = await dayButton(/December 3, 2026/);
    await within(third).findByText(/22\.00/);
    expect(within(third).queryByText(/11\.00/)).toBeNull();
  });

  it('says the month could not load and shows it after Retry (story 90)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const controlled = controlledStart([
      ...ONBOARDED,
      ...entrySeed([spend('a', '2026-12-03', 1200)]),
    ]);
    controlled.control.failReads = /FROM entries/;
    renderApp({ path: '/entries/calendar', start: controlled.start });
    expect(await screen.findByText('Could not load your entries.')).toBeVisible();
    controlled.control.failReads = null;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await dayButton(/December 3, 2026/)).toBeInTheDocument();
    expect(screen.queryByText('Could not load your entries.')).toBeNull();
  });
});
