/** The app at `/entries` over a small ledger, for the Entries search tests. */
import { accountStatement, categorySeed, entrySeed, testAccount, testEntry } from '@/db/testing';
import { testCategory } from '@/db/testing';
import type { Statement } from '@/db';
import type {
  AccountId,
  BookId,
  CategoryId,
  CivilDate,
  EntryId,
  MinorUnits,
  TaxRate,
} from '@/domain';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, vi } from 'vitest';

import { useBookScopeStore } from '../../state/book-scope-store';
import { ONBOARDED, renderApp } from './render-app';
import { TAX_ON } from './tax-entry-seed';

export const SEARCH = 'Search by name, note, account, or category…';
export const ALL = ['Costco run', 'Salary pay', 'Lunch box', 'Lunch meeting'];
export const LUNCHES = ['Lunch box', 'Lunch meeting'];
const SNACKS = 'cat-snacks' as CategoryId;

const day = (value: string) => value as CivilDate;
const entry = (
  id: string,
  title: string,
  amount: number,
  date: string,
  rest: Parameters<typeof testEntry>[0] = {},
) =>
  testEntry({
    id: id as EntryId,
    title,
    amount: amount as MinorUnits,
    occurredOn: day(date),
    ...rest,
  });
const taxed = { taxRate: 13000 as TaxRate, taxAmount: 115 as MinorUnits };

export const ledger = (): Statement[] => [
  ...ONBOARDED,
  {
    sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
      VALUES ('biz', 'Acme', 'business', 0, 0), ('biz2', 'Side', 'business', 0, 0)`,
  },
  accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
  ...categorySeed([testCategory({ id: SNACKS, name: 'Snacks' })]),
  ...entrySeed([
    entry('a', 'Costco run', 1200, '2026-12-12'),
    entry('b', 'Salary pay', 90000, '2026-12-10', {
      direction: 'inflow',
      categoryId: 'cat-salary' as CategoryId,
    }),
    entry('c', 'Lunch box', 1500, '2026-12-11', {
      categoryId: SNACKS,
      accountId: 'chq' as AccountId,
    }),
    entry('d', 'Lunch meeting', 4400, '2026-12-09', {
      categoryId: SNACKS,
      bookId: 'biz' as BookId,
      ...taxed,
    }),
  ]),
  TAX_ON,
];

/** Call once at the top of a test file. */
export function setUpSearchClock() {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
    window.sessionStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'all' } });
    });
  });
}

export const row = (title: string) =>
  screen.queryByRole('button', { name: new RegExp(`^${title}`) });

/** Waits until exactly these rows of `known` are on the list. */
export async function rows(shown: readonly string[], known: readonly string[] = ALL) {
  // A list that is still loading has no rows either.
  if (shown.length === 0) await screen.findByText('No entries match your current filters.');
  await waitFor(() => {
    expect(known.filter((title) => row(title) !== null)).toEqual(shown);
  });
}

export const field = () => screen.getByRole('textbox', { name: SEARCH });

export async function openList(path = '/entries', historyKey?: string) {
  const app = renderApp({
    path,
    seed: ledger(),
    ...(historyKey === undefined ? {} : { historyKey }),
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await screen.findAllByRole('button', { name: /^(Costco|Salary|Lunch)/ });
  /** Types into the search as a person does, and checks at once that the field holds the text. */
  const search = async (text: string) => {
    await user.clear(field());
    await user.type(field(), text);
    expect(field()).toHaveValue(text);
  };
  const press = async (name: string | RegExp) => {
    await user.click(await screen.findByRole('button', { name }));
  };
  const go = async (to: string | number) => {
    await act(async () => {
      await (typeof to === 'number' ? app.router.navigate(to) : app.router.navigate(to));
    });
  };
  const tapTab = async () => {
    const tab = screen
      .getAllByRole('link', { name: 'Entries' })
      .find((link) => link.getAttribute('href') === '/entries');
    if (tab === undefined) throw new Error('the Entries tab is missing');
    await user.click(tab);
  };
  return { ...app, user, search, press, go, tapTab };
}

const realTimeout = globalThis.setTimeout;
const realInterval = globalThis.setInterval;
const clearRealInterval = globalThis.clearInterval;

/** Runs `steps` while the clock stands still, so the 250 ms search pause cannot end in between. */
export async function withinPause(steps: () => Promise<void>) {
  vi.setTimerTickMode('manual');
  // A click waits for a timer of 0 ms: only those run.
  const beat = realInterval(() => vi.advanceTimersByTime(0), 1);
  try {
    await steps();
  } finally {
    clearRealInterval(beat);
    vi.setTimerTickMode('interval');
  }
}

/** Within `withinPause`: moves the clock, then gives the list real time to follow. */
export async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    await new Promise((resolve) => realTimeout(resolve, 100));
  });
}

/** Lets the 250 ms search pause, and well more, go by. */
export async function pause() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(600);
  });
}
