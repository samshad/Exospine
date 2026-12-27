import { type Database, saveKeys } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { bookSeed, entrySeed, testBook } from '@/db/testing';
import {
  type AccountId,
  type Book,
  type BookId,
  buildDeleteBundle,
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  parseCustomReportStateText,
  type ReportFilter,
  type ReportViewSettings,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay, startWritten } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', sortOrder: 1 });
const SALON = testBook({ id: 'salon' as BookId, name: 'Gamma Salon', sortOrder: 2 });
const ENTRIES = entrySeed([
  dec('Coffee', '2026-12-03'),
  dec('Shop buy', '2026-12-06', { bookId: SHOP.id, amount: 3000 as never }),
]);
const ONE = [...ONBOARDED, ...bookSeed([SHOP]), ...ENTRIES];
const MANY = [...ONE, ...bookSeed([SALON])];
const NONE = [...ONBOARDED, ...ENTRIES];
const PATH = '/reports/custom?period=rp-this-month&view=compare';
const SAVED = '/reports/custom/r1';
const compareView = (over: Partial<ReportViewSettings> = {}): ReportViewSettings => ({
  ...DEFAULT_VIEW_SETTINGS,
  view: 'compare',
  ...over,
});
const saved = (view: ReportViewSettings, filter = EMPTY_REPORT_FILTER) =>
  createSavedReportStatements(
    {
      id: 'r1' as SavedReportId,
      name: 'Q4 Clinic',
      state: { version: CUSTOM_REPORT_STATE_VERSION, filter, view },
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  );

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  endSummaryDay();
});

/** The app at `path`; the `binned` Books sit in Recently Deleted. */
function open(path: string, seed: Parameters<typeof memoryStart>[0], binned: readonly Book[] = []) {
  const base = memoryStart(seed);
  let database: Database | undefined;
  const start = async () => {
    const result = await base();
    if (result.kind !== 'ready') return result;
    database = result.database;
    if (binned.length > 0) {
      const targets = binned.map((book) => ({ type: 'book' as const, book }));
      const bundle = buildDeleteBundle(targets, utcMillis(Date.now()), 'gone-books');
      await database.tracker.write(
        saveKeys.preference('del-books'),
        deleteBundleStatements(bundle),
      );
    }
    return result;
  };
  const rendered = renderApp({ path, historyKey: 'k1', start });
  const stored = async () => {
    const rows = await database?.client.query<{ filter: string }>(
      "SELECT filter FROM saved_reports WHERE id = 'r1'",
    );
    return parseCustomReportStateText(rows?.[0]?.filter);
  };
  return { ...rendered, stored, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const side = (name: string) => screen.findByRole('combobox', { name });
async function pick(user: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await user.click(await side(name));
  await user.click(await screen.findByRole('option', { name: option }));
}
async function toBooks(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('radio', { name: 'Book vs Book' }));
}
const differences = async () => {
  const cad = await screen.findByRole('region', { name: 'CAD' });
  return within(cad)
    .getAllByText('Difference')
    .map((dt) => dt.nextElementSibling?.textContent);
};

describe('Compare Book sides', () => {
  it('names the Business Book on a side when there is exactly one', async () => {
    const { user } = open(PATH, ONE);
    await toBooks(user);
    expect(await side('A')).toHaveTextContent('Beta Shop');
    expect(await side('B')).toHaveTextContent('Home');
  });

  it('says "Business" for many Business Books, each one offered by name', async () => {
    const { user } = open(PATH, MANY);
    await toBooks(user);
    expect(await side('A')).toHaveTextContent('Business');
    await user.click(await side('A'));
    const names = (await screen.findAllByRole('option')).map((option) => option.textContent);
    expect(names).toEqual(['Home', 'Business', 'Beta Shop', 'Gamma Salon']);
  });

  it('notes the same Book on both sides and shows a zero Difference', async () => {
    const { user } = open(PATH, MANY);
    await toBooks(user);
    await pick(user, 'B', 'Business');
    expect(await screen.findByText('Both sides show the same books.')).toBeTruthy();
    await waitFor(async () => {
      expect((await differences()).every((text) => /^\+?\$0\.00 CAD$/.test(text ?? ''))).toBe(true);
    });
  });

  it('counts "Business" and the one Business Book as the same', async () => {
    const { user } = open(PATH, ONE);
    await toBooks(user);
    await pick(user, 'B', 'Beta Shop');
    expect(await screen.findByText('Both sides show the same books.')).toBeTruthy();
  });

  it('shows "Deleted book" with zero for a stored Book that is gone', async () => {
    open(SAVED, [...ONE, ...saved(compareView({ compareKind: 'books', bookA: 'gone' as BookId }))]);
    expect(await side('A')).toHaveTextContent('Deleted book');
    expect(await side('B')).toHaveTextContent('Home');
    await waitFor(async () => {
      const cad = await screen.findByRole('region', { name: 'CAD' });
      const expense = (await within(cad).findByText('Expense', { selector: 'p' }))
        .nextElementSibling;
      const [a] = [...(expense?.querySelectorAll('dd') ?? [])];
      expect(a?.textContent).toBe('$0.00 CAD');
    });
  });
});

describe('Compare with a deleted Book', () => {
  const GONE = 'gone' as BookId;
  const BOOKS = { compareKind: 'books' } as const;
  const picked = (over: Partial<ReportFilter>) => ({ ...EMPTY_REPORT_FILTER, ...over });
  const CHIP_LINE = 'The chosen book was deleted. Remove its chip to see entries.';
  const ONE_NO_ENTRIES = [...ONBOARDED, ...bookSeed([SHOP])];

  it('does not blame the ignored Book chip, and still names a deleted Account', async () => {
    const filter = picked({ books: [GONE], accountIds: ['lost' as AccountId] });
    open(SAVED, [...ONE, ...saved(compareView(BOOKS), filter)]);
    expect(await screen.findByText('No entries match.')).toBeInTheDocument();
    expect(
      screen.getByText('The chosen account was deleted. Remove its chip to see entries.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/The chosen book was deleted/)).toBeNull();
  });

  it('says that a side has no entries, with entries on the other side', async () => {
    open(SAVED, [...ONE, ...saved(compareView({ ...BOOKS, bookA: GONE }))]);
    expect(await screen.findByRole('region', { name: 'CAD' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'The book on side A was deleted, so side A has no entries. Choose another book.',
      ),
    ).toBeInTheDocument();
  });

  it('offers a restore while the Book is in Recently Deleted, until another Book is chosen', async () => {
    const view = compareView({ ...BOOKS, bookB: SALON.id });
    const { user } = open(SAVED, [...MANY, ...saved(view)], [SALON]);
    const line =
      'The book on side B was deleted, so side B has no entries. Restore it from Recently Deleted, or choose another book.';
    expect(await screen.findByText(line)).toBeInTheDocument();
    await pick(user, 'B', 'Home');
    await waitFor(() => {
      expect(screen.queryByText(/was deleted, so side/)).toBeNull();
    });
  });

  it('gives each deleted side its own line', async () => {
    const view = compareView({ ...BOOKS, bookA: SALON.id, bookB: GONE });
    open(SAVED, [...MANY, ...saved(view)], [SALON]);
    expect(await screen.findByText('No entries match.')).toBeInTheDocument();
    expect(screen.getAllByText(/was deleted, so side/).map((line) => line.textContent)).toEqual([
      'The book on side A was deleted, so side A has no entries. Restore it from Recently Deleted, or choose another book.',
      'The book on side B was deleted, so side B has no entries. Choose another book.',
    ]);
  });

  it.each([
    ['Period vs period', ONE_NO_ENTRIES, compareView()],
    ['a stored Books kind with no Business Book left', ONBOARDED, compareView(BOOKS)],
  ])('keeps the line about the Book chip for %s', async (_name, seed, view) => {
    open(SAVED, [...seed, ...saved(view, picked({ books: [GONE] }))]);
    expect(await screen.findByText('No entries match.')).toBeInTheDocument();
    expect(screen.getByText(CHIP_LINE)).toBeInTheDocument();
    expect(screen.queryByText(/was deleted, so side/)).toBeNull();
  });
});

describe('Compare in a Saved Report', () => {
  it('keeps a stored Books kind with no Business Book through Swap periods and Save Changes (B2)', async () => {
    const { user, router, stored } = open(SAVED, [
      ...NONE,
      ...saved(compareView({ compareKind: 'books' })),
    ]);
    await screen.findByRole('button', { name: 'Swap periods' });
    expect(screen.queryByRole('radiogroup', { name: 'Compare kind' })).toBeNull();
    await startWritten(router);
    await user.click(screen.getByRole('button', { name: 'Swap periods' }));
    await screen.findByText('Edited');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => {
      expect(screen.queryByText('Edited')).toBeNull();
    });
    const state = await stored();
    expect(state?.view.compareKind).toBe('books');
    expect(state?.view.periodA).not.toBeNull();
  });

  it('shows Edited on a Compare change, keeps it through Clear all and Revert restores it', async () => {
    const expense = { ...EMPTY_REPORT_FILTER, side: 'expense' as const };
    const { user, router } = open(SAVED, [...NONE, ...saved(compareView(), expense)]);
    const periodA = async () =>
      within(await screen.findByRole('group', { name: 'A' })).findByRole('button', {
        name: /^Period: /,
      });
    const before = (await periodA()).getAttribute('aria-label');
    await startWritten(router);
    await user.click(screen.getByRole('button', { name: 'Swap periods' }));
    await screen.findByText('Edited');
    const swapped = (await periodA()).getAttribute('aria-label');
    expect(swapped).not.toBe(before);
    const [clearAll] = await screen.findAllByRole('button', { name: 'Clear all' });
    if (!clearAll) throw new Error('no Clear all button');
    await user.click(clearAll);
    await waitFor(() => {
      expect(router.state.location.search).not.toContain('side=expense');
    });
    expect((await periodA()).getAttribute('aria-label')).toBe(swapped);
    await user.click(screen.getByRole('button', { name: 'Revert' }));
    await waitFor(() => {
      expect(screen.queryByText('Edited')).toBeNull();
    });
    expect((await periodA()).getAttribute('aria-label')).toBe(before);
  });

  it('keeps the first Swap once the controls open after the bare path start', async () => {
    const { user, router } = open(SAVED, [...NONE, ...saved(compareView())]);
    await startWritten(router);
    const swap = await screen.findByRole('button', { name: 'Swap periods' });
    await waitFor(() => {
      expect(swap.matches(':disabled')).toBe(false);
    });
    await user.click(swap);
    expect(await screen.findByText('Edited')).toBeTruthy();
  });

  it('shuts the Compare controls while the start gate holds (F8b rule 8)', async () => {
    const c = controlledStart([...ONE, ...saved(compareView())]);
    const { router } = renderApp({ path: SAVED, historyKey: 'k1', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByRole('region', { name: 'CAD' });
    await startWritten(router);
    await user.click(screen.getByRole('button', { name: 'Swap periods' }));
    await screen.findByText('Edited');
    let release = (): void => undefined;
    c.control.holdReads = {
      match: /saved_reports/,
      until: new Promise((resolve) => {
        release = () => {
          resolve(undefined);
        };
      }),
    };
    await user.click(await screen.findByRole('button', { name: 'Save Changes' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Swap periods' })).toBeDisabled();
    });
    expect(screen.getByRole('radio', { name: 'Book vs Book' })).toBeDisabled();
    const a = screen.getByRole('group', { name: 'A' });
    expect(within(a).getByRole('button', { name: /^Period: / })).toBeDisabled();
    c.control.holdReads = null;
    release();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Swap periods' })).toBeEnabled();
    });
  });
});
