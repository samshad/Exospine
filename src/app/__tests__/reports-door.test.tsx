// @vitest-environment jsdom
import type { Statement } from '@/db';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { getTaxEnabled } from '@/db/repositories/settings-repository';
import type * as SettingsRepository from '@/db/repositories/settings-repository';
import {
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import { TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/db/repositories/settings-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof SettingsRepository>();
  return { ...actual, getTaxEnabled: vi.fn(actual.getTaxEnabled) };
});

const read = vi.mocked(getTaxEnabled);
const realRead = read.getMockImplementation();

const SAVED = createSavedReportStatements(
  {
    id: 'r1' as SavedReportId,
    name: 'Cabin',
    state: {
      version: CUSTOM_REPORT_STATE_VERSION,
      filter: EMPTY_REPORT_FILTER,
      view: DEFAULT_VIEW_SETTINGS,
    },
    sortOrder: 0,
    createdAt: utcMillis(1),
    updatedAt: utcMillis(1),
  },
  utcMillis(1),
);

const LEDGER = '/reports/monthly-ledger';
const NOVEMBER = 'November 2026 Monthly Spending List (0 entries)';
const NOVEMBER_TAX_ON = 'November 2026 Monthly Spending List (0 entries, with tax)';

beforeEach(() => {
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  if (realRead !== undefined) read.mockImplementation(realRead);
});

/** Comes to `path` from Overview, so one Back shows how many steps Reports took. */
async function openFromOverview(
  path: string,
  state?: unknown,
  seed: readonly Statement[] = ONBOARDED,
) {
  const { router } = renderApp({ path: '/overview', seed });
  await screen.findByRole('heading', { name: 'Your Money Overview' });
  await act(async () => {
    await router.navigate(path, { state });
  });
  return router;
}

async function back(router: Awaited<ReturnType<typeof openFromOverview>>) {
  await act(async () => {
    await router.navigate(-1);
  });
}

describe('the Reports door', () => {
  it('sends /reports to the Monthly Ledger, and Back leaves Reports in one step', async () => {
    const router = await openFromOverview('/reports');
    expect(
      await screen.findByRole('heading', { name: 'Monthly Notebook Ledger' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(LEDGER);
    expect(router.state.location.search).toBe('');
    await back(router);
    expect(router.state.location.pathname).toBe('/overview');
  });

  it('keeps the month and the page state of an old address', async () => {
    const router = await openFromOverview('/reports?month=2026-11', { marker: 'kept' });
    expect(await screen.findByRole('heading', { name: NOVEMBER })).toBeInTheDocument();
    expect(router.state.location).toMatchObject({
      pathname: LEDGER,
      search: '?month=2026-11',
      state: { marker: 'kept' },
    });
    await back(router);
    expect(router.state.location.pathname).toBe('/overview');
  });

  it('is where the Reports menu link and Back from a Custom Report go', async () => {
    await openFromOverview('/reports/custom');
    expect(await screen.findByRole('link', { name: 'Back' })).toHaveAttribute('href', '/reports');
    expect(screen.getByRole('link', { name: 'Reports' })).toHaveAttribute('href', '/reports');
  });

  it.each([LEDGER, '/reports'])(
    'draws the ledger behind an Entry editor opened over %s',
    async (pathname) => {
      const router = await openFromOverview('/overview');
      const background = { pathname, search: '?month=2026-11', key: 'bg1' };
      await act(async () => {
        await router.navigate('/entries/new', { state: modalState(background) });
      });
      await screen.findByRole('dialog', { name: 'New entry' });
      expect(
        await screen.findByRole('heading', { name: NOVEMBER, hidden: true }),
      ).toBeInTheDocument();
    },
  );

  it.each([
    ['on', [...ONBOARDED, TAX_ON], NOVEMBER_TAX_ON],
    ['off', ONBOARDED, NOVEMBER],
  ])('opens that month of the ledger with Tax %s', async (_tax, seed, heading) => {
    const router = await openFromOverview('/reports?month=2026-11', undefined, seed);
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
    expect(router.state.location).toMatchObject({ pathname: LEDGER, search: '?month=2026-11' });
  });

  it('opens that month of the ledger on its load error with Tax unreadable', async () => {
    read.mockRejectedValue(new Error('disk read failed'));
    const seed = [...ONBOARDED, TAX_ON];
    const router = await openFromOverview('/reports?month=2026-11', undefined, seed);
    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(router.state.location).toMatchObject({ pathname: LEDGER, search: '?month=2026-11' });
    expect(screen.queryByRole('heading', { name: /Monthly Spending List/ })).toBeNull();
    if (realRead !== undefined) read.mockImplementation(realRead);
    await userEvent.setup().click(retry);
    expect(await screen.findByRole('heading', { name: NOVEMBER_TAX_ON })).toBeInTheDocument();
  });

  it.each([
    ['on', '/reports/tax'],
    ['off', LEDGER],
    ['unreadable', LEDGER],
  ])('with no month and Tax %s opens %s, keeping the page state', async (tax, path) => {
    if (tax === 'unreadable') read.mockRejectedValue(new Error('disk read failed'));
    const seed = tax === 'off' ? ONBOARDED : [...ONBOARDED, TAX_ON];
    const router = await openFromOverview('/reports', { marker: 'kept' }, seed);
    await screen.findByRole('tablist', { name: 'Reports' });
    expect(router.state.location).toMatchObject({ pathname: path, state: { marker: 'kept' } });
    await back(router);
    expect(router.state.location.pathname).toBe('/overview');
  });

  it('brings a deleted Saved Report to the Tax tab while Tax is on', async () => {
    const seed = [...ONBOARDED, TAX_ON, ...SAVED];
    const router = await openFromOverview('/reports/custom/r1', undefined, seed);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('heading', { name: 'Tax Report' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/reports/tax');
    expect(screen.getByRole('tab', { name: 'Tax' })).toHaveAttribute('aria-selected', 'true');
  });
});
