import type { Statement } from '@/db';
import { entrySeed } from '@/db/testing';
import type { MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { ONBOARDED } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';
import { purchase, taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const NAMES = ['Low', 'Middle', 'High'];
const SEED = [
  ...ONBOARDED,
  ...entrySeed([
    dec('Low', '2026-12-03', { amount: 4900 as MinorUnits }),
    dec('Middle', '2026-12-04', { amount: 120_000 as MinorUnits }),
    dec('High', '2026-12-05', { amount: 600_000 as MinorUnits }),
  ]),
];

interface List {
  readonly name: string;
  readonly path: string;
  readonly opener: string;
  readonly seed: readonly Statement[];
  /** Whether the page draws a chip for each filter that is on. */
  readonly chips: boolean;
}
const ENTRIES: List = {
  name: 'Entries',
  path: '/entries',
  opener: 'More filters',
  seed: SEED,
  chips: true,
};
const taxed = (name: string, amount: number) =>
  purchase(name, { amount: amount as MinorUnits, taxAmount: (amount / 10) as MinorUnits });
const LISTS: readonly List[] = [
  ENTRIES,
  {
    name: 'the Monthly Ledger',
    path: '/reports/monthly-ledger?month=2026-12',
    opener: 'Filters',
    seed: SEED,
    chips: false,
  },
  {
    name: 'the Tax Report',
    path: '/reports/tax?period=2026-Q3&book=all',
    opener: 'Filters',
    seed: taxSeed(
      ...entrySeed([taxed('Low', 4900), taxed('Middle', 120_000), taxed('High', 600_000)]),
    ),
    chips: false,
  },
];

type App = ReturnType<typeof openSummary>;

async function go(app: App, to: string | -1) {
  await act(async () => {
    await (to === -1 ? app.router.navigate(-1) : app.router.navigate(to));
  });
}

/** Settings, Formatting: presses the chip of one number format. */
async function pickFormat(app: App, name: string) {
  await go(app, '/settings/formatting');
  await app.user.click(await screen.findByRole('button', { name }));
  await waitFor(() => {
    expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
  });
}

async function rowsAre(names: readonly string[]) {
  await waitFor(() => {
    const shown = NAMES.filter(
      (name) => screen.queryAllByRole('button', { name: new RegExp(name) }).length > 0,
    );
    expect(shown).toEqual(names);
  });
}

async function openPanel(app: App, list: List) {
  const opener = await screen.findByRole('button', { name: new RegExp(`^${list.opener}`) });
  await waitFor(() => {
    expect(opener).toBeEnabled();
  });
  await app.user.click(opener);
  return screen.findByRole('dialog', { name: 'Filters' });
}

const minimumOf = (panel: HTMLElement) => within(panel).findByLabelText('Minimum');

async function applyMinimum(app: App, list: List, text: string) {
  const panel = await openPanel(app, list);
  await app.user.type(await minimumOf(panel), text);
  await app.user.click(within(panel).getByRole('button', { name: 'Apply' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

function chipIs(list: List, amount: string) {
  if (!list.chips) return;
  expect(screen.getByRole('button', { name: /^Remove filter: / })).toHaveAccessibleName(
    `Remove filter: Amount: from ${amount}`,
  );
}

beforeEach(() => {
  startSummaryDay();
});
afterEach(() => {
  endSummaryDay();
});

describe.each(LISTS)('a bound typed in $name', (list) => {
  it.each([
    ['50,00', '1.234,56', '1,234.56', ['Middle', 'High'], '50.00'],
    ['1.234,50', '1.234,56', '1,234.56', ['High'], '1,234.50'],
  ])('%s typed under %s keeps its amount under %s', async (typed, then, now, rows, amount) => {
    const app = openSummary('/settings/formatting', list.seed);
    await pickFormat(app, then);
    await go(app, list.path);
    await rowsAre(NAMES);
    await applyMinimum(app, list, typed);
    await rowsAre(rows);

    await pickFormat(app, now);
    await go(app, -1);
    await rowsAre(rows);
    chipIs(list, amount);
    expect(await minimumOf(await openPanel(app, list))).toHaveValue(amount);
  });

  it('is never read in the marks from before the first format change', async () => {
    const app = openSummary('/settings/formatting', list.seed);
    await pickFormat(app, '1,234.56');
    await pickFormat(app, '1.234,56');
    await go(app, list.path);
    await rowsAre(NAMES);
    await applyMinimum(app, list, '50,00');
    await rowsAre(['Middle', 'High']);

    await go(app, '/settings/formatting');
    await screen.findByRole('button', { name: '1.234,56' });
    await go(app, -1);
    await rowsAre(['Middle', 'High']);
    chipIs(list, '50,00');
    expect(await minimumOf(await openPanel(app, list))).toHaveValue('50,00');
  });
});

it('Clear in the Tax Report drops the marks with the bound', async () => {
  const tax = LISTS.find((list) => list.name === 'the Tax Report');
  if (tax === undefined) throw new Error('no Tax Report');
  const app = openSummary(tax.path, tax.seed);
  await rowsAre(NAMES);
  await applyMinimum(app, tax, '50.00');
  const stored = () => JSON.stringify(Object.entries(window.sessionStorage));
  expect(stored()).toContain('typedMarks');
  await app.user.click(screen.getByRole('button', { name: 'Clear extra filters' }));
  await rowsAre(NAMES);
  expect(stored()).not.toContain('typedMarks');
});

it('stored marks that nobody can choose do not cost the session', async () => {
  window.sessionStorage.setItem(
    'entries-filter:k1',
    JSON.stringify({
      search: '',
      minAmount: '1,234.50',
      maxAmount: '',
      typedMarks: { thousands: 'x', decimal: 'x' },
    }),
  );
  openSummary(ENTRIES.path, SEED);
  await rowsAre(['High']);
  chipIs(ENTRIES, '1,234.50');
});

describe('a tab session from before the update', () => {
  it('is read in the marks from before the first format change', async () => {
    window.sessionStorage.setItem(
      'entries-filter:k1',
      JSON.stringify({ search: '', minAmount: '1,234.50', maxAmount: '' }),
    );
    const app = openSummary(ENTRIES.path, SEED);
    await rowsAre(['High']);
    await pickFormat(app, '1.234,56');
    await go(app, -1);
    await rowsAre(['High']);
    chipIs(ENTRIES, '1.234,50');
    expect(await minimumOf(await openPanel(app, ENTRIES))).toHaveValue('1.234,50');
  });
});
