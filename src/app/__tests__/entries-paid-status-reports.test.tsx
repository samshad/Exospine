// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { paidSeed, press, openPaid, startClock } from './helpers/paid-status';
import { TAX_ON } from './helpers/tax-entry-seed';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const LEDGER = '/reports/monthly-ledger?month=2026-12';
const heading = (count: number) =>
  screen.findByRole('heading', {
    name: new RegExp(`December 2026 Monthly Spending List \\(${String(count)} entr`),
  });
const rowShown = (title: string) =>
  screen.queryByRole('button', { name: new RegExp(title) }) !== null;
const inject = (panel: string) => {
  window.sessionStorage.setItem(
    'reports-ledger:k1',
    JSON.stringify({ scope: null, panel, minAmount: '', maxAmount: '' }),
  );
};
const onlyPosted = async () => {
  await heading(3);
  for (const title of ['Coffee', 'Netflix', 'Salary']) expect(rowShown(title)).toBe(true);
  for (const title of ['Rent', 'Instalment', 'Move', 'Gym']) expect(rowShown(title)).toBe(false);
};

describe('Reports and paid status', () => {
  it('offers the schedule types in the Monthly Ledger over paid rows, and no Paid status', async () => {
    const app = openPaid(LEDGER);
    await onlyPosted();
    await press(app, /^Filters/);
    const panel = within(await screen.findByRole('dialog', { name: 'Filters' }));
    expect(panel.queryByRole('heading', { name: 'Paid status' })).toBeNull();
    expect(panel.queryByRole('checkbox', { name: 'Not paid' })).toBeNull();
    expect(panel.getByRole('checkbox', { name: 'Upcoming' })).toBeVisible();
    expect(panel.getByRole('checkbox', { name: 'Repeating' })).toBeVisible();
    for (const name of ['Upcoming', 'Repeating', 'Subscription']) {
      await app.user.click(panel.getByRole('checkbox', { name }));
    }
    await app.user.click(panel.getByRole('button', { name: 'Apply' }));
    await heading(1);
    expect(rowShown('Netflix')).toBe(true);
  });

  it('reads an injected panel state (a valid type narrows the ledger)', async () => {
    inject('type=subscription');
    openPaid(LEDGER);
    await heading(1);
    expect(rowShown('Netflix')).toBe(true);
  });

  it('gives paid rows only for status=unpaid injected into the panel state', async () => {
    inject('status=unpaid');
    openPaid(LEDGER);
    await onlyPosted();
  });

  // The Ledger takes no filter from its address (nor a type), only from its stored panel state.
  it('gives paid rows only for status=unpaid in the address', async () => {
    openPaid(`${LEDGER}&status=unpaid`);
    await onlyPosted();
  });

  it('offers neither types nor Paid status in the Tax Report', async () => {
    const app = openPaid('/reports/tax', 'k1', [...paidSeed(), TAX_ON]);
    await press(app, /^Filters/);
    const panel = within(await screen.findByRole('dialog', { name: 'Filters' }));
    expect(panel.queryByRole('heading', { name: 'Entry type' })).toBeNull();
    expect(panel.queryByRole('checkbox', { name: 'Upcoming' })).toBeNull();
    expect(panel.queryByRole('heading', { name: 'Paid status' })).toBeNull();
  });
});
