import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import {
  type AccountId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type MinorUnits,
} from '@/domain';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const row = (id: string, on: string, over = {}) =>
  testEntry({ id: id as EntryId, title: id, occurredOn: on as CivilDate, ...over });
const PAY = row('Pay', '2026-12-01', { direction: 'inflow', amount: 100000 as MinorUnits });
const TRIP = row('Trip', '2027-01-05', { amount: 10000 as MinorUnits });
const SEED = [...ONBOARDED, ...entrySeed([PAY, TRIP])];

const OTHER = 'acc-1' as AccountId;
const OTHER_SEED = [...ONBOARDED, accountStatement(testAccount({ id: OTHER }))];

const NOTE = /Entries dated after/;
const DECEMBER_NOTE = 'Entries dated after December are in the account balance, but not here.';

/** Account Year of Cash, once its table is drawn. */
async function openYear(seed = SEED, year = 2026) {
  renderApp({ path: `/reports/account-year?year=${String(year)}`, seed });
  return screen.findByRole('table');
}

beforeEach(() => {
  startSummaryDay();
});
afterEach(endSummaryDay);

describe('A paid Entry dated next month', () => {
  it('is in the Account Balance, which counts every Posted Entry (02 §4.3.1)', async () => {
    renderApp({ path: '/accounts', seed: SEED });
    expect((await screen.findAllByText('$900.00 CAD')).length).toBeGreaterThan(0);
  });

  it('is told on Account Year, whose newest closing leaves it out', async () => {
    const table = await openYear();
    expect(within(table).getAllByText(moneyText('$1,000.00 CAD')).length).toBeGreaterThan(0);
    expect(screen.getByText(DECEMBER_NOTE)).toBeVisible();
  });

  it('names the last month shown, not December', async () => {
    vi.setSystemTime(new Date('2026-06-15T15:00:00Z'));
    await openYear();
    expect(
      screen.getByText('Entries dated after June are in the account balance, but not here.'),
    ).toBeVisible();
  });

  it('shows the note only once the figures are there', async () => {
    renderApp({ path: '/reports/account-year?year=2026', seed: SEED });
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(await screen.findByText(DECEMBER_NOTE)).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('changes no figure of any month', async () => {
    const figures = async (seed: typeof SEED) => {
      const table = await openYear(seed);
      return table.textContent;
    };
    const without = await figures([...ONBOARDED, ...entrySeed([PAY])]);
    expect(screen.queryByText(NOTE)).toBeNull();
    endSummaryDay();
    document.body.replaceChildren();
    startSummaryDay();
    expect(await figures(SEED)).toBe(without);
  });
});

describe('When Account Year says nothing of later Entries', () => {
  it('a past year, though later years hold Entries', async () => {
    const old = row('Old', '2025-03-01', { direction: 'inflow' });
    await openYear([...ONBOARDED, ...entrySeed([old, PAY, TRIP])], 2025);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('a later day of this month, which both figures hold', async () => {
    const soon = row('Soon', '2026-12-31', { amount: 10000 as MinorUnits });
    await openYear([...ONBOARDED, ...entrySeed([PAY, soon])]);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('a later Entry that is not paid yet, or is paid in another Account', async () => {
    const planned = row('Planned', '2027-01-05', {
      status: 'scheduled',
      dueOn: '2027-01-05' as CivilDate,
    });
    const elsewhere = row('Elsewhere', '2027-01-06', { accountId: OTHER });
    await openYear([...OTHER_SEED, ...entrySeed([PAY, planned, elsewhere])]);
    expect(screen.queryByText(NOTE)).toBeNull();
  });
});

describe('While Account Year stays open past midnight', () => {
  /** Opens `path` two minutes before midnight in Halifax, and gives the step over it. */
  async function openLate(at: string, path: string, later: string) {
    vi.setSystemTime(new Date(at));
    const pay = row('Pay', '2026-02-01', { direction: 'inflow' });
    renderApp({ path, seed: [...ONBOARDED, ...entrySeed([pay, row('Later', later)])] });
    await screen.findByRole('table');
    return () => {
      act(() => {
        vi.advanceTimersByTime(2 * 60 * 1000);
      });
    };
  }

  it('drops the note when the month of the later Entry begins', async () => {
    const pass = await openLate('2026-04-01T02:58:00Z', '/reports/account-year', '2026-04-20');
    expect(screen.getByText(/dated after March/)).toBeInTheDocument();
    pass();
    await waitFor(() => {
      expect(screen.queryByText(NOTE)).toBeNull();
    });
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('names January once the new year begins', async () => {
    const pass = await openLate('2027-01-01T03:58:00Z', '/reports/account-year', '2027-02-20');
    expect(screen.getByText(DECEMBER_NOTE)).toBeInTheDocument();
    pass();
    expect(await screen.findByText(/dated after January/)).toBeInTheDocument();
  });

  it('drops the note of a picked year once that year is past', async () => {
    const path = '/reports/account-year?year=2026';
    const pass = await openLate('2027-01-01T03:58:00Z', path, '2027-02-20');
    expect(screen.getByText(DECEMBER_NOTE)).toBeInTheDocument();
    pass();
    await waitFor(() => {
      expect(screen.queryByText(NOTE)).toBeNull();
    });
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});

describe('A Transfer dated next month', () => {
  it('brings the note out, because the balance holds it', async () => {
    const halves = testTransfer('move', DEFAULT_ACCOUNT_ID, OTHER, {
      occurredOn: '2027-01-05' as CivilDate,
    });
    await openYear([...OTHER_SEED, ...entrySeed([PAY, ...halves])]);
    expect(screen.getByText(DECEMBER_NOTE)).toBeVisible();
  });
});
