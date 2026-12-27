// @vitest-environment jsdom
import { entrySeed } from '@/db/testing';
import type { AccountId, CategoryId, MinorUnits, TaxRate } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  balances,
  type ChipApp,
  chipReads,
  chips,
  endChipTest,
  EVER_READ,
  FILINGS_READ,
  oneBook,
  openChip,
  PERIOD_READ,
  PERSONS,
  Q3_SALE,
  shopOnly,
  showBook,
  startChipTest,
  SWITCH_READ,
} from './helpers/tax-chip-seed';
import { waitingDue } from './helpers/overview-seed';
import { closed, CONSULTING, filed, markButton, settle } from './helpers/tax-filing-screen';
import { SHOP } from './helpers/tax-entry-seed';
import { editor } from './helpers/schedule-app';
import { useBookScopeStore } from '../state/book-scope-store';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(startChipTest);
afterEach(endChipTest);

const ERROR = 'Could not load your tax status.';
const passMidnight = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(2 * 60_000);
  });
const nothing = () => {
  expect(chips()).toEqual([]);
  expect(screen.queryByText(/Q[1-4] 2026|tax status/)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
};
/** Waits until a read that matches is asked for and still waiting. */
const waiting = async (app: ChipApp, match: RegExp, before = 0) => {
  await waitFor(() => {
    expect(app.asked(match)).toBeGreaterThan(before);
  });
  await settle();
  expect(app.answered(match)).toBe(before);
  if (match !== PERIOD_READ) return;
  // The read of all time has the same SQL and no first day: it is not the one held.
  expect(app.answered(EVER_READ)).toBeGreaterThan(0);
  expect(app.answered(EVER_READ)).toBe(app.asked(EVER_READ));
};

const P1_CHIP = 'Q4 2026 · To pay $40.00 CAD so far';
const READS = [
  ['the Tax switch', SWITCH_READ],
  ['the filings', FILINGS_READ],
  ['the tax of all time', EVER_READ],
  ["the period's read", PERIOD_READ],
] as const;

describe('the Tax Chip while it loads and fails', () => {
  it.each(READS)('shows nothing while %s is held back', async (_, match) => {
    const app = openChip(PERSONS.P1);
    const release = app.hold(match);
    expect(await balances()).toBeInTheDocument();
    await waiting(app, match);
    if (match !== PERIOD_READ) expect(app.asked(PERIOD_READ)).toBe(0);
    nothing();
    await release();
    await chipReads(P1_CHIP);
  });

  const oneError = async () => {
    expect(await screen.findByText(ERROR)).toBeInTheDocument();
    await settle();
    expect(screen.getAllByText(ERROR)).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Retry' })).toHaveLength(1);
    expect(chips()).toEqual([]);
    expect(screen.getByRole('heading', { name: 'Balances' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Recent Activity' })).toBeInTheDocument();
  };
  const retry = async (app: ChipApp) => {
    app.fail(null);
    const alert = screen.getByText(ERROR).closest<HTMLElement>('[role="alert"]');
    if (alert === null) throw new Error('the error is not in an alert');
    await app.user.click(within(alert).getByRole('button', { name: 'Retry' }));
    await chipReads(P1_CHIP);
    expect(screen.queryByText(ERROR)).toBeNull();
  };

  it.each(READS)('shows one error when %s fails, and Retry brings it', async (_, match) => {
    const app = openChip(PERSONS.P1);
    app.fail(match);
    await oneError();
    expect(app.failed(match)).toBeGreaterThan(0);
    if (match === PERIOD_READ) expect(app.failed(EVER_READ)).toBe(0);
    else expect(app.failed(PERIOD_READ)).toBe(0);
    await retry(app);
  });

  it('shows one error and reads both again when two reads fail', async () => {
    const app = openChip(PERSONS.P1);
    app.fail(new RegExp(`${FILINGS_READ.source}|${EVER_READ.source}`));
    await oneError();
    expect(app.failed(FILINGS_READ)).toBeGreaterThan(0);
    expect(app.failed(EVER_READ)).toBeGreaterThan(0);
    expect(app.failed(PERIOD_READ)).toBe(0);
    await retry(app);
  });

  it("shows nothing when the Books cannot be read, beside Overview's own error", async () => {
    const app = openChip(PERSONS.P1);
    app.fail(/FROM books/);
    expect(await screen.findByText('Could not load the Overview.')).toBeInTheDocument();
    await settle();
    expect(chips()).toEqual([]);
    expect(screen.queryByText(/Q[1-4] 2026|tax status/)).toBeNull();
  });
});

describe('the Tax Chip as things change', () => {
  const lastOfSeptember = () => {
    vi.setSystemTime(new Date('2026-09-30T23:59:00-03:00'));
  };

  it('says "Not filed" from the day after the period ends', async () => {
    lastOfSeptember();
    openChip(shopOnly([filed('q2', '2026-04-01', '2026-06-30', { bookId: SHOP.id })], [Q3_SALE]));
    await chipReads('Q3 2026 · To pay $300.00 CAD so far');
    await passMidnight();
    await chipReads('Q3 2026 · Not filed · To pay $300.00 CAD');
  });

  it('shows nothing at midnight until the new period is read', async () => {
    lastOfSeptember();
    const app = openChip(PERSONS.P5);
    await chipReads('Q3 2026 · Filed');
    const before = app.answered(PERIOD_READ);
    const release = app.hold(PERIOD_READ);
    await passMidnight();
    await waiting(app, PERIOD_READ, before);
    nothing();
    await release();
    await chipReads('Q4 2026 · Nothing to pay so far');
  });

  it('shows nothing for another Book until its own amount is read', async () => {
    useBookScopeStore.setState({ scope: oneBook(SHOP.id) });
    const app = openChip(PERSONS.P7);
    await chipReads(P1_CHIP);
    const before = app.answered(PERIOD_READ);
    const release = app.hold(PERIOD_READ);
    showBook(CONSULTING.id);
    await waiting(app, PERIOD_READ, before);
    nothing();
    await release();
    await chipReads('Q4 2026 · To pay $10.00 CAD so far');
  });

  it('shows nothing of the old period once it is marked as filed', async () => {
    const app = openChip(PERSONS.P2);
    await app.user.click(await chipReads('Q3 2026 · Not filed · To pay $300.00 CAD'));
    await app.user.click(await markButton());
    const form = await screen.findByRole('dialog');
    await app.user.click(within(form).getByRole('button', { name: 'Mark Filed' }));
    await closed();
    await settle();
    const before = app.answered(PERIOD_READ);
    const release = app.hold(PERIOD_READ);
    await act(async () => {
      await app.router.navigate(-1);
    });
    expect(await balances()).toBeInTheDocument();
    await waiting(app, PERIOD_READ, before);
    nothing();
    await release();
    await chipReads(P1_CHIP);
  });

  it('keeps its amount, on the same element, while an Entry paid on Overview is counted', async () => {
    const due = waitingDue('due', 'Paint', '2026-10-10', {
      accountId: 'biz' as AccountId,
      bookId: SHOP.id,
      direction: 'outflow',
      categoryId: 'cat-groceries' as CategoryId,
      amount: 11300 as MinorUnits,
      taxRate: 13000 as TaxRate,
      taxAmount: 1300 as MinorUnits,
    });
    const app = openChip([...PERSONS.P1, ...entrySeed([due])]);
    const chip = await chipReads(P1_CHIP);
    const pay = await screen.findByRole('button', { name: 'Pay now' });
    const before = app.answered(PERIOD_READ);
    const release = app.hold(PERIOD_READ);
    await app.user.click(pay);
    await waiting(app, PERIOD_READ, before);
    expect(chips()).toEqual([chip]);
    expect(chip.textContent).toBe(P1_CHIP);
    await release();
    // 40.00 collected less the 13.00 paid in the expense: 27.00.
    expect(await chipReads('Q4 2026 · To pay $27.00 CAD so far')).toBe(chip);
  });

  it('is there with its old amount on the way back from the editor', async () => {
    const app = openChip(PERSONS.P1);
    await chipReads(P1_CHIP);
    await app.user.click(await screen.findByRole('button', { name: /fourth/ }));
    const dialog = await editor('Edit entry');
    const amount = within(dialog).getByLabelText('Amount');
    await app.user.clear(amount);
    await app.user.type(amount, '113');
    await app.user.click(within(dialog).getByRole('button', { name: 'Use calculated' }));
    const before = app.answered(PERIOD_READ);
    const release = app.hold(PERIOD_READ);
    await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waiting(app, PERIOD_READ, before);
    // Overview is behind the editor, which closes once the read answers. Looked at once, with no
    // wait: a chip that comes late is seen.
    expect(dialog).toBeInTheDocument();
    expect(chips({ hidden: true }).map((link) => link.textContent)).toEqual([P1_CHIP]);
    await release();
    // The only Q4 sale is edited, none is added: now 113.00 with 13% included, so 13.00 to pay.
    // Overview is mounted anew as the editor closes: the chip is read in that same step, once.
    let shown: (string | null)[] = [];
    await waitFor(() => {
      expect(dialog).not.toBeInTheDocument();
      shown = chips().map((link) => link.textContent);
    });
    expect(shown).toEqual(['Q4 2026 · To pay $13.00 CAD so far']);
  });
});
