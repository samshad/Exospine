import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type App, FULL_PERSON, OLD_PERSON, openApp } from './helpers/category-picker';
import {
  addressIds,
  chip,
  chipsAre,
  pressedAre,
  showAll,
  spent,
} from './helpers/summary-category-chips';
import { endSummaryDay, openSummary, row, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  startSummaryDay();
});
afterEach(endSummaryDay);

/** Expense $60.50 in all: Health $13.50 ($11.00 and a Doctor $2.50), Pets $40.00, Groceries $7.00. */
const SEED = [
  ...FULL_PERSON,
  ...spent('cat-health', 1100),
  ...spent('cat-health', 250, { sub: 'cat-health-doctor' }),
  ...spent('cat-pets', 4000, { sub: 'cat-pets-vet' }),
  ...spent('cat-groceries', 700),
  ...spent('cat-salary', 50000),
];
const USED = ['All categories', 'Groceries', 'Health', 'Pets', 'Salary'];

const WITH_TRAVEL = ['All categories', 'Groceries', 'Health', 'Travel', 'Pets', 'Salary'];

/** Any of the amounts that the seeded Entries add up to. */
const OTHERS_MONEY = /\$(60\.50|500\.00|13\.50|40\.00|7\.00)/;

const amounts = (expense: string, income: string) =>
  waitFor(async () => {
    expect(await row('CAD', 'Expense')).toBe(`Expense${expense} CAD`);
    expect(await row('CAD', 'Income')).toBe(`Income${income} CAD`);
  });

const everything = () => amounts('$60.50', '$500.00');

const search = (app: ReturnType<typeof openSummary>) => app.router.state.location.search;

/** Leaves the report for the Entries page and returns with Back. */
async function awayAndBack(app: App) {
  await app.go('/entries');
  await waitFor(() => {
    expect(screen.queryByRole('group', { name: 'Categories' })).toBeNull();
  });
  await app.back();
}

describe('Picking a Category chip of the Summary report', () => {
  it('narrows to the Category with its Subcategories, and a second pick adds its sum (R21)', async () => {
    const app = openSummary('/reports/summary', SEED);
    await everything();
    await app.user.click(await chip('Health'));
    await amounts('$13.50', '$0.00');
    expect(addressIds(search(app))).toEqual(['cat-health']);
    await app.user.click(await chip('Salary'));
    await amounts('$13.50', '$500.00');
    expect(addressIds(search(app))).toEqual(['cat-health', 'cat-salary']);
    await pressedAre(['Health', 'Salary']);
  });

  it('can pick one without Entries after opening all, and shows no money of others (R21)', async () => {
    const app = openSummary('/reports/summary', SEED);
    await everything();
    expect(document.body.textContent).toMatch(OTHERS_MONEY);
    await app.user.click(await showAll(29));
    await app.user.click(await chip('Travel'));
    await waitFor(() => {
      expect(addressIds(search(app))).toEqual(['cat-travel']);
    });
    await waitFor(() => {
      const empty = screen.queryByText('Nothing to summarise') !== null;
      const zero = screen.queryByRole('region', { name: 'CAD' })?.textContent.includes('$0.00 CAD');
      expect(empty || zero).toBe(true);
    });
    expect(document.body.textContent).not.toMatch(OTHERS_MONEY);
    await pressedAre(['Travel']);
  });

  it('keeps the same chips pressed and the same amounts after Reload and after Back (R21)', async () => {
    const app = openApp('/reports/summary', SEED);
    await everything();
    await app.user.click(await chip('Pets'));
    await app.user.click(await showAll(29));
    await app.user.click(await chip('Travel'));
    await pressedAre(['Travel', 'Pets']);
    await amounts('$40.00', '$0.00');

    app.reload();
    await chipsAre(WITH_TRAVEL);
    await pressedAre(['Travel', 'Pets']);
    await amounts('$40.00', '$0.00');

    await awayAndBack(app);
    await pressedAre(['Travel', 'Pets']);
    await amounts('$40.00', '$0.00');
  });

  it('has only "All categories" pressed on an untouched report, also after Reload and Back (R21)', async () => {
    const app = openApp('/reports/summary', SEED);
    const untouched = async () => {
      await chipsAre(USED);
      await pressedAre(['All categories']);
      await everything();
    };
    await untouched();
    app.reload();
    await untouched();
    await awayAndBack(app);
    await untouched();
  });

  it('moves the focus to "All categories" when an unpicked chip goes away (R21)', async () => {
    const app = openSummary('/reports/summary?categories=cat-travel', SEED);
    await chipsAre(WITH_TRAVEL);
    await app.user.click(await chip('Travel'));
    await chipsAre(USED);
    await waitFor(async () => {
      expect(await chip('All categories')).toHaveFocus();
    });
    await everything();
  });

  it('keeps the focus on an unpicked chip that stays because it is used (R21)', async () => {
    const app = openSummary('/reports/summary?categories=cat-health', SEED);
    await amounts('$13.50', '$0.00');
    await app.user.click(await chip('Health'));
    await everything();
    await pressedAre(['All categories']);
    await chipsAre(USED);
    expect(await chip('Health')).toHaveFocus();
  });

  it('clears the picks with "All categories" (R21)', async () => {
    const app = openSummary('/reports/summary?categories=cat-health,cat-pets', SEED);
    await amounts('$53.50', '$0.00');
    await app.user.click(await chip('All categories'));
    await everything();
    await pressedAre(['All categories']);
    expect(addressIds(search(app))).toEqual([]);
  });

  it('picks, adds up and survives Reload with the old 12 Categories (R21)', async () => {
    const app = openApp('/reports/summary', [
      ...OLD_PERSON,
      ...spent('cat-groceries', 700),
      ...spent('cat-housing', 90000),
    ]);
    await amounts('$907.00', '$0.00');
    await app.user.click(await chip('Groceries'));
    await amounts('$7.00', '$0.00');
    app.reload();
    await pressedAre(['Groceries']);
    await amounts('$7.00', '$0.00');
  });
});
