// @vitest-environment jsdom
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type ChipApp,
  chipReads,
  endChipTest,
  openChip,
  PERSONS,
  startChipTest,
} from './helpers/tax-chip-seed';
import { report } from './helpers/tax-filing-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(startChipTest);
afterEach(endChipTest);

/** The amount line of the Net tax tile. */
const netTax = async () => {
  const section = await within(await report()).findByRole('region', { name: 'CAD' });
  return within(section).getByText('Net tax', { selector: 'p' }).nextElementSibling?.textContent;
};
const pressedTile = async () =>
  (await within(await report()).findAllByRole('button', { pressed: true }))
    .map((button) => button.getAttribute('aria-label') ?? '')
    .find((name) => /^Q[1-4] 2026/.test(name));
const address = (app: ChipApp) => {
  const { pathname, search } = app.router.state.location;
  return `${pathname}${search}`;
};
const amountIn = (chip: HTMLElement) => /\$[\d,.]+ CAD/.exec(chip.textContent)?.[0];

describe('the press on the Tax Chip', () => {
  it.each([
    [
      'P2: an ended period',
      'P2',
      'Q3 2026 · Not filed · To pay $300.00 CAD',
      '/reports/tax?period=2026-Q3&book=all',
      '$300.00 CAD',
      /^Q3 2026, Net [^,]+$/,
    ],
    [
      'P1: a running period',
      'P1',
      'Q4 2026 · To pay $40.00 CAD so far',
      '/reports/tax?period=2026-Q4&book=all',
      '$40.00 CAD',
      /^Q4 2026, Net [^,]+$/,
    ],
    [
      'P4: a partly filed period',
      'P4',
      'Q3 2026 · Partly filed · To pay $300.00 CAD',
      '/reports/tax?period=2026-Q3&book=all',
      '$300.00 CAD',
      /^Q3 2026, Net [^,]+, Partly filed$/,
    ],
    [
      'P8: the named Book',
      'P8',
      'Consulting · Q3 2026 · Not filed · To pay $310.00 CAD',
      '/reports/tax?period=2026-Q3&book=consulting',
      '$310.00 CAD',
      /^Q3 2026, Net [^,]+$/,
    ],
  ] as const)('%s opens with the same amount and word', async (_, person, text, to, net, tile) => {
    const app = openChip(PERSONS[person]);
    const chip = await chipReads(text);
    expect(chip).toHaveAccessibleName(text);
    const shown = amountIn(chip);
    await app.user.click(chip);
    expect(await netTax()).toBe(net);
    expect(shown).toBe(net);
    expect(address(app)).toBe(to);
    await waitFor(async () => {
      expect(await pressedTile()).toMatch(tile);
    });
  });

  it('P5: opens a filed period on its "Filed" tile', async () => {
    vi.setSystemTime(new Date('2026-09-25T15:00:00Z'));
    const app = openChip(PERSONS.P5);
    await app.user.click(await chipReads('Q3 2026 · Filed'));
    expect(await netTax()).toBe('$300.00 CAD');
    expect(address(app)).toBe('/reports/tax?period=2026-Q3&book=all');
    await waitFor(async () => {
      expect(await pressedTile()).toMatch(/^Q3 2026, Net [^,]+, Filed$/);
    });
  });

  it('opens with no extra filter after the report was left with one, and Back returns', async () => {
    const app = openChip(PERSONS.P2, '/reports/tax?period=2026-Q3&book=all');
    await report();
    await app.user.click(await within(await report()).findByRole('button', { name: 'Filters' }));
    const panel = await screen.findByRole('dialog', { name: 'Filters' });
    await app.user.click(await within(panel).findByRole('checkbox', { name: 'Cash' }));
    await app.user.click(within(panel).getByRole('button', { name: 'Apply' }));
    expect(await within(await report()).findByText('1 extra filter on')).toBeInTheDocument();
    await act(async () => {
      await app.router.navigate('/overview');
    });
    await app.user.click(await chipReads('Q3 2026 · Not filed · To pay $300.00 CAD'));
    expect(await netTax()).toBe('$300.00 CAD');
    expect(await report()).not.toHaveTextContent(/extra filter/);
    await act(async () => {
      await app.router.navigate(-1);
    });
    await chipReads('Q3 2026 · Not filed · To pay $300.00 CAD');
    expect(app.router.state.location.pathname).toBe('/overview');
  });

  it('opens the same address with Enter', async () => {
    const app = openChip(PERSONS.P2);
    const chip = await chipReads('Q3 2026 · Not filed · To pay $300.00 CAD');
    chip.focus();
    await app.user.keyboard('{Enter}');
    expect(await netTax()).toBe('$300.00 CAD');
    expect(address(app)).toBe('/reports/tax?period=2026-Q3&book=all');
  });

  it('P8: the report opened with no period starts where the chip does, with all Books', async () => {
    const app = openChip(PERSONS.P8, '/reports/tax');
    expect(await netTax()).toBe('$610.00 CAD');
    expect(address(app)).toBe('/reports/tax?period=2026-Q3&book=all');
    await waitFor(async () => {
      expect(await pressedTile()).toMatch(/^Q3 2026, Net [^,]+, Partly filed$/);
    });
  });
});
