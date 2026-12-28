// @vitest-environment jsdom
import { setTaxEnabledStatement } from '@/db/repositories/settings-repository';
import { entrySeed, testEntry } from '@/db/testing';
import { type AccountId, type CivilDate, type EntryId, utcMillis } from '@/domain';
import type { MinorUnits, TaxRate } from '@/domain';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { renderApp } from './helpers/render-app';
import { SHOP, taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SEED = taxSeed(
  ...entrySeed([
    testEntry({
      id: 'Sale' as EntryId,
      occurredOn: '2025-03-10' as CivilDate,
      accountId: 'biz' as AccountId,
      bookId: SHOP.id,
      direction: 'inflow',
      amount: 11300 as MinorUnits,
      taxRate: 13000 as TaxRate,
      taxAmount: 1300 as MinorUnits,
    }),
  ]),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const setup = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

function open(path: string, historyKey = 'k1') {
  const rendered = renderApp({ path, historyKey, seed: SEED });
  const query = () => new URLSearchParams(rendered.router.state.location.search);
  return { ...rendered, query, user: setup() };
}

const report = () => screen.findByRole('region', { name: 'Tax Report' });
const tile = async (name: string | RegExp) => within(await report()).findByRole('button', { name });
const panel = () => within(screen.getByRole('tabpanel'));
const tapTab = async (user: ReturnType<typeof setup>, name: string) => {
  await user.click(await screen.findByRole('tab', { name }));
};

/** The Tax tab, once its opening write is drawn, with February tapped. */
async function visitTax(app: ReturnType<typeof open>) {
  await tapTab(app.user, 'Tax');
  await waitFor(() => {
    expect(app.query().get('period')).not.toBeNull();
  });
  await app.user.click(await tile('Feb 2025'));
  await waitFor(() => {
    expect(app.query().get('period')).toBe('2025-02');
  });
}

describe('a visit to the Tax tab', () => {
  it("keeps the ledger's month, Book and Filters", async () => {
    const app = open('/reports/monthly-ledger?month=2026-11');
    await screen.findByRole('tab', { name: 'Tax' });
    await app.user.click(await panel().findByRole('radio', { name: 'Home' }));
    await app.user.click(panel().getByRole('button', { name: 'Filters' }));
    await app.user.click(await screen.findByRole('checkbox', { name: 'Groceries' }));
    await app.user.click(screen.getByRole('button', { name: 'Apply' }));
    await screen.findByRole('button', { name: 'Filters (1)' });

    await visitTax(app);
    await tapTab(app.user, 'Monthly Ledger');

    expect(await screen.findByRole('button', { name: 'Filters (1)' })).toBeInTheDocument();
    expect(app.query().get('month')).toBe('2026-11');
    expect(panel().getByRole('radio', { name: 'Home' })).toBeChecked();
  });

  it("keeps Account Year's Account, year and chart picks", async () => {
    const path = '/reports/account-year?account=biz&year=2025';
    const app = open(path);
    await app.user.click(await screen.findByRole('radio', { name: /trajectory/i }));

    await visitTax(app);
    await tapTab(app.user, 'Account Year');

    expect(app.router.state.location.search).toBe('?account=biz&year=2025');
    expect(await screen.findByRole('radio', { name: /trajectory/i })).toBeChecked();
  });

  it("keeps the Category report's month and look-back picks", async () => {
    const app = open('/reports/category?month=2026-11');
    await app.user.click(await screen.findByRole('radio', { name: '6 mo' }));

    await visitTax(app);
    await tapTab(app.user, 'Category');

    expect(app.router.state.location.search).toBe('?month=2026-11');
    expect(await screen.findByRole('radio', { name: '6 mo' })).toBeChecked();
  });

  it('keeps a stepped year through a Book pick and Reload', async () => {
    const app = open('/reports/monthly-ledger');
    await tapTab(app.user, 'Tax');
    await app.user.click(await tile('Pick custom date range'));
    const dialog = await screen.findByRole('dialog', { name: 'Date range' });
    fireEvent.change(within(dialog).getByLabelText('From'), { target: { value: '2025-11-15' } });
    fireEvent.change(within(dialog).getByLabelText('To'), { target: { value: '2026-02-14' } });
    await app.user.click(within(dialog).getByRole('button', { name: 'Apply' }));
    await tile('Full Year 2026');
    await app.user.click(await tile('Previous year'));
    await tile('Full Year 2025');
    await app.user.click(within(await report()).getByRole('radio', { name: 'Home' }));
    await waitFor(() => {
      expect(app.query().get('book')).toBe('home');
    });
    expect(await tile('Full Year 2025')).toBeInTheDocument();

    const { key, pathname, search } = app.router.state.location;
    cleanup();
    open(`${pathname}${search}`, key);
    expect(await tile('Full Year 2025')).toBeInTheDocument();
  });
});

describe('Tax turned off while the Tax tab is open', () => {
  it('goes to the ledger with its query, and a late opening read writes nothing', async () => {
    const controlled = controlledStart(SEED);
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    controlled.control.holdReads = { match: /COUNT\(\*\) AS entry_count/, until };
    const { router } = renderApp({ path: '/overview', start: controlled.start });
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    const state = { tabQueries: { 'monthly-ledger': '?month=2026-03' } };
    await act(async () => {
      await router.navigate('/reports/tax', { state });
    });
    await report();
    // The opening read is held, so the address has no period yet.
    expect(router.state.location.search).toBe('');

    await controlled.write([setTaxEnabledStatement(false, utcMillis(2))]);
    await act(async () => {
      window.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });
    await screen.findByRole('heading', { name: 'Monthly Notebook Ledger' });
    controlled.control.holdReads = null;
    await act(async () => {
      release();
      await new Promise<void>((resolve) => setTimeout(resolve, 100));
    });

    expect(router.state.location.pathname).toBe('/reports/monthly-ledger');
    expect(router.state.location.search).toBe('?month=2026-03');
    expect(router.state.location.state).toEqual(state);
  });
});
