// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type ChipApp,
  endChipTest,
  openChip,
  Q3_SALE,
  shopOnly,
  startChipTest,
} from './helpers/tax-chip-seed';
import { report } from './helpers/tax-filing-screen';
import { renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(startChipTest);
afterEach(endChipTest);

/** #791, plan 6.2, A3 to A5: the address of a report opened with no period. */
const SEED = shopOnly([], [Q3_SALE]);
const YEAR_PAGE = '/reports/tax?period=2026&book=all';

const address = (app: Pick<ChipApp, 'router'>) => {
  const { pathname, search } = app.router.state.location;
  return `${pathname}${search}`;
};
const tile = async (name: string | RegExp) => within(await report()).findByRole('button', { name });
const netTax = async () => {
  const section = await within(await report()).findByRole('region', { name: 'CAD' });
  return within(section).getByText('Net tax', { selector: 'p' }).nextElementSibling?.textContent;
};
const isPressed = async (name: RegExp) => {
  await waitFor(async () => {
    expect(await tile(name)).toHaveAttribute('aria-pressed', 'true');
  });
};

/** From Overview to the bare address, so that there is somewhere to go Back to. */
async function openBare() {
  const app = openChip(SEED);
  await screen.findByRole('heading', { name: 'Your Money Overview' });
  await act(async () => {
    await app.router.navigate('/reports/tax');
  });
  await waitFor(() => {
    expect(address(app)).toBe(YEAR_PAGE);
  });
  return app;
}

/** The same history entry and tab storage, mounted anew. */
function reload(app: Pick<ChipApp, 'router'>) {
  const { key } = app.router.state.location;
  const path = address(app);
  cleanup();
  return renderApp({ path, historyKey: key, seed: SEED });
}

const back = async (app: Pick<ChipApp, 'router'>) => {
  await act(async () => {
    await app.router.navigate(-1);
  });
};

describe('the Tax Report opened with no period and no filing', () => {
  it('A3: writes the year in place, so Back leaves the report', async () => {
    const app = await openBare();
    await back(app);
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    expect(address(app)).toBe('/overview');
  });

  it('A4: keeps the period and the figures through Reload, untouched', async () => {
    const app = await openBare();
    expect(await netTax()).toBe('$300.00 CAD');
    const again = reload(app);
    await isPressed(/^Full Year 2026/);
    expect(await netTax()).toBe('$300.00 CAD');
    expect(address(again)).toBe(YEAR_PAGE);
  });

  it.each([
    ['a quarter', /^Q3 2026/, '2026-Q3'],
    ['a month', /^Aug 2026/, '2026-08'],
  ])('A5: keeps %s through Reload', async (_name, name, period) => {
    const app = await openBare();
    await app.user.click(await tile(name));
    await isPressed(name);
    expect(address(app)).toBe(`/reports/tax?period=${period}&book=all`);
    expect(app.router.state.historyAction).toBe('REPLACE');
    const again = reload(app);
    await isPressed(name);
    expect(address(again)).toBe(`/reports/tax?period=${period}&book=all`);
  });

  it('A5: keeps custom dates through Reload, and Back leaves the report', async () => {
    const app = await openBare();
    await app.user.click(await tile(/^Pick custom date range/));
    const dialog = await screen.findByRole('dialog', { name: 'Date range' });
    fireEvent.change(within(dialog).getByLabelText('From'), { target: { value: '2026-08-01' } });
    fireEvent.change(within(dialog).getByLabelText('To'), { target: { value: '2026-09-15' } });
    await app.user.click(within(dialog).getByRole('button', { name: 'Apply' }));
    const custom = '/reports/tax?period=2026-08-01_2026-09-15&book=all';
    await waitFor(() => {
      expect(address(app)).toBe(custom);
    });
    await isPressed(/^Pick custom date range, /);
    // Back still goes to Overview, as each pick replaces the address.
    await back(app);
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    expect(address(app)).toBe('/overview');
    await act(async () => {
      await app.router.navigate(1);
    });
    await isPressed(/^Pick custom date range, /);
    const again = reload(app);
    await isPressed(/^Pick custom date range, /);
    expect(address(again)).toBe(custom);
  });
});
