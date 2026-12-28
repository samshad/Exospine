// @vitest-environment jsdom
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type ChipApp,
  chipReads,
  collected,
  endChipTest,
  openChip,
  Q3_SALE,
  shopOnly,
  startChipTest,
} from './helpers/tax-chip-seed';
import { closed, MARK, report, settle } from './helpers/tax-filing-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(startChipTest);
afterEach(endChipTest);

/** #791, plan 6.2: a shop that never filed. Today is 2026-10-10. */
const AUGUST = Q3_SALE;
const OCTOBER = collected('fourth', '2026-10-05', 4_000);
const YEAR_CHIP = '2026 · To pay $340.00 CAD so far';

const address = (app: ChipApp) => {
  const { pathname, search } = app.router.state.location;
  return `${pathname}${search}`;
};
const go = async (app: ChipApp, path: string) => {
  await act(async () => {
    await app.router.navigate(path);
  });
};
const netTax = async () => {
  const section = await within(await report()).findByRole('region', { name: 'CAD' });
  return within(section).getByText('Net tax', { selector: 'p' }).nextElementSibling?.textContent;
};
/** The period tiles that are pressed, by name. */
const pressed = async () =>
  (await within(await report()).findAllByRole('button', { pressed: true }))
    .map((button) => button.getAttribute('aria-label') ?? button.textContent)
    .filter((name) => /\b20\d\d\b/.test(name));
const markFiled = async (app: ChipApp, name: string | RegExp) => {
  await app.user.click(await within(await report()).findByRole('button', { name }));
  const form = await screen.findByRole('dialog');
  await app.user.click(within(form).getByRole('button', { name: 'Mark Filed' }));
  await closed();
  await settle();
};
/** From the bare address: chooses Q3 and marks it as filed. */
const fileQ3 = async () => {
  const app = openChip(shopOnly([], [AUGUST, OCTOBER]), '/reports/tax');
  await waitFor(() => {
    expect(address(app)).toBe('/reports/tax?period=2026&book=all');
  });
  await app.user.click(await within(await report()).findByRole('button', { name: /^Q3 2026/ }));
  await markFiled(app, MARK);
  return app;
};

describe('the Tax Chip with no filing', () => {
  it('A1: names the year, and opens the year', async () => {
    const app = openChip(shopOnly([], [AUGUST, OCTOBER]));
    const chip = await chipReads(YEAR_CHIP);
    expect(chip).toHaveAttribute('href', '/reports/tax?period=2026&book=all');
    await app.user.click(chip);
    expect(await netTax()).toBe('$340.00 CAD');
    expect(address(app)).toBe('/reports/tax?period=2026&book=all');
    await waitFor(async () => {
      expect(await pressed()).toEqual([expect.stringMatching(/^Full Year 2026/)]);
    });
  });

  it('A2: names last year when it holds tax', async () => {
    const lastYear = collected('old', '2025-08-10', 30_000);
    const app = openChip(shopOnly([], [lastYear]));
    const chip = await chipReads('2025 · Not filed · To pay $300.00 CAD');
    await app.user.click(chip);
    expect(await netTax()).toBe('$300.00 CAD');
    expect(address(app)).toBe('/reports/tax?period=2025&book=all');
    await waitFor(async () => {
      expect(await pressed()).toEqual([expect.stringMatching(/^Full Year 2025/)]);
    });
  });

  it('A6 and A7: follows a filed quarter, and returns to the year once it is deleted', async () => {
    const app = await fileQ3();
    await go(app, '/overview');
    await chipReads('Q4 2026 · To pay $40.00 CAD so far');
    await go(app, '/reports/tax');
    await waitFor(() => {
      expect(address(app)).toBe('/reports/tax?period=2026-Q4&book=all');
    });

    await go(app, '/reports/tax?period=2026-Q3&book=all');
    await app.user.click(
      await within(await report()).findByRole('button', { name: /^Unmark, Q3 2026/ }),
    );
    expect(await screen.findByText('Filing unmarked.')).toBeInTheDocument();
    await go(app, '/overview');
    await chipReads(YEAR_CHIP);
    await go(app, '/reports/tax');
    await waitFor(() => {
      expect(address(app)).toBe('/reports/tax?period=2026&book=all');
    });
  });

  it('A8: reads "Filed" once the full year is marked', async () => {
    const app = openChip(shopOnly([], [AUGUST, OCTOBER]), '/reports/tax');
    await markFiled(app, /^Mark (Full Year )?2026 as Filed$/);
    await go(app, '/overview');
    await chipReads('2026 · Filed');
  });

  it('A10: says "Not filed" once the year has ended', async () => {
    vi.setSystemTime(new Date('2026-12-31T23:59:00-04:00'));
    openChip(shopOnly([], [AUGUST, OCTOBER]));
    await chipReads(YEAR_CHIP);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * 60_000);
    });
    await chipReads('2026 · Not filed · To pay $340.00 CAD');
  });
});
