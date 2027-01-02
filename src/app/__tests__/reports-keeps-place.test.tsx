import type { Statement } from '@/db';
import { bookSeed, entrySeed, testBook } from '@/db/testing';
import type { BookId, MinorUnits } from '@/domain';
import { clearMediaWidth, mockMediaWidth } from '@/test/mock-media-width';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CATEGORY_SEED } from './helpers/category-seed';
import { controlledStart } from './helpers/controlled-start';
import { dec, LEDGER_SEED } from './helpers/ledger-seed';
import { renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', kind: 'business', sortOrder: 1 });
const TWO_BOOKS = [
  ...LEDGER_SEED,
  ...bookSeed([SHOP]),
  ...entrySeed([dec('Paint', '2026-12-04', { bookId: SHOP.id, amount: 4500 as MinorUnits })]),
];
/** Not the count of the used Categories, which the Filters panel waits for (#982). */
const ENTRY_READS = /^(?![\s\S]*GROUP BY category_id)[\s\S]*FROM entries/;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  mockMediaWidth(1280);
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  clearMediaWidth();
});

function open(path: string, seed: readonly Statement[]) {
  const { control, start } = controlledStart(seed);
  renderApp({ path, start });
  return { control, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

type Control = ReturnType<typeof open>['control'];

/** Holds every later read of Entries for the report; call the returned function to let them run. */
function holdReads(control: Control): () => Promise<void> {
  let letGo = (): void => undefined;
  const until = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  control.holdReads = { match: ENTRY_READS, until };
  return async () => {
    control.holdReads = null;
    await act(async () => {
      letGo();
      await until;
    });
  };
}

const panel = () => screen.getByRole('tabpanel');
const busy = () => panel().querySelectorAll('[aria-busy="true"]');

/** No rows, no totals and no amount anywhere in the report. */
function expectNoNumbers() {
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.queryByRole('group', { name: 'Summary' })).toBeNull();
  expect(panel()).not.toHaveTextContent('$');
}

/** The space under the toolbar says it is busy, and holds no words or numbers at all. */
async function expectBlankAndBusy() {
  await waitFor(() => {
    expect(busy()).toHaveLength(1);
  });
  expect(busy()[0]).toHaveTextContent(/^$/);
  expect(screen.queryByRole('alert')).toBeNull();
  expectNoNumbers();
}

describe('Monthly Ledger while another period loads', () => {
  const heading = (name: string) => screen.findByRole('heading', { name });
  const DECEMBER = 'December 2026 Monthly Spending List (7 entries)';
  const NOVEMBER = 'November 2026 Monthly Spending List (1 entry)';

  /** The totals under the list are this Expense alone: December of all Books also has corrections and USD. */
  async function expectTotals(expense: string) {
    const totals = await screen.findByRole('group', { name: 'Summary' });
    await waitFor(() => {
      expect(totals).toHaveTextContent(expense);
    });
    expect(totals).not.toHaveTextContent(/Corrections|USD/);
  }

  it('shows the new month in the stepper, a usable toolbar and a blank busy space', async () => {
    const { control, user } = open('/reports?month=2026-12', LEDGER_SEED);
    await heading(DECEMBER);
    expect(screen.getByText('Coffee')).toBeInTheDocument();
    const release = holdReads(control);

    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    await expectBlankAndBusy();
    expect(screen.getByRole('button', { name: 'November 2026' })).toBeInTheDocument();
    expect(panel()).not.toHaveTextContent(/December 2026|Coffee|Monthly Spending List|No entries/);
    expect(screen.getByRole('button', { name: 'Next month' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Download CSV/ })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    expect(await screen.findByRole('checkbox', { name: 'Groceries' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await release();
    await heading(NOVEMBER);
    expect(screen.getByText('Old')).toBeInTheDocument();
    await expectTotals('$12.00 CAD');
    expect(screen.queryByText('Coffee')).toBeNull();
    expect(busy()).toHaveLength(0);
  });

  it('shows the error card and no old numbers when the new month cannot be read', async () => {
    const { control, user } = open('/reports?month=2026-12', LEDGER_SEED);
    await heading(DECEMBER);
    control.failReads = ENTRY_READS;

    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(await screen.findByText('Ledger unavailable')).toBeInTheDocument();
    const card = screen.getByRole('alert');
    expect(within(card).getByText('The monthly ledger could not be loaded.')).toBeInTheDocument();
    expect(panel()).not.toHaveTextContent(/December 2026|Coffee|Monthly Spending List/);
    expectNoNumbers();
    expect(busy()).toHaveLength(0);

    control.failReads = null;
    await user.click(within(card).getByRole('button', { name: 'Retry' }));
    await heading(NOVEMBER);
    expect(screen.getByText('Old')).toBeInTheDocument();
    await expectTotals('$12.00 CAD');
  });

  it('shows no numbers of the old Book after a switch of the Book', async () => {
    const { control, user } = open('/reports?month=2026-12', TWO_BOOKS);
    await heading('December 2026 Monthly Spending List (8 entries)');
    expect(screen.getByText('Coffee')).toBeInTheDocument();
    const release = holdReads(control);

    await user.click(within(panel()).getByRole('radio', { name: /Beta Shop|Business/ }));
    await expectBlankAndBusy();
    expect(within(panel()).getByRole('radio', { name: /Beta Shop|Business/ })).toBeChecked();
    expect(panel()).not.toHaveTextContent(/Coffee|Paint|Monthly Spending List/);

    await release();
    await heading('December 2026 Monthly Spending List (1 entry)');
    expect(screen.getByText('Paint')).toBeInTheDocument();
    await expectTotals('$45.00 CAD');
    expect(screen.queryByText('Coffee')).toBeNull();
    expect(busy()).toHaveLength(0);
  });
});

describe('Category report while another period loads', () => {
  it('is blank and busy, then shows the new month', async () => {
    const { control, user } = open('/reports/category', CATEGORY_SEED);
    await screen.findByText('Spent in December');
    const release = holdReads(control);

    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    await expectBlankAndBusy();
    expect(screen.getByRole('button', { name: 'November 2026' })).toBeInTheDocument();
    expect(panel()).not.toHaveTextContent(/Spent in|\$|Groceries/);

    await release();
    expect(await screen.findByText('Spent in November')).toBeInTheDocument();
    // November: Groceries 300.00, Dining Out 60.00 and Utilities 90.00.
    expect(panel()).toHaveTextContent('$450.00 CAD');
    expect(screen.queryByText('Spent in December')).toBeNull();
    expect(busy()).toHaveLength(0);
  });

  it('shows the error card and no old numbers when the new month cannot be read', async () => {
    const { control, user } = open('/reports/category', CATEGORY_SEED);
    await screen.findByText('Spent in December');
    control.failReads = ENTRY_READS;

    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(await screen.findByText('Report unavailable')).toBeInTheDocument();
    expect(
      within(screen.getByRole('alert')).getByRole('button', { name: 'Retry' }),
    ).toBeInTheDocument();
    expect(panel()).not.toHaveTextContent(/Spent in|\$|Groceries/);
    expect(busy()).toHaveLength(0);
  });
});
