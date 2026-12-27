// @vitest-environment jsdom
import { entrySeed, testEntry } from '@/db/testing';
import { listFilteredPage } from '@/db/repositories/filtered-entries';
import type * as FilteredEntries from '@/db/repositories/filtered-entries';
import { getTaxEnabled } from '@/db/repositories/settings-repository';
import type * as SettingsRepository from '@/db/repositories/settings-repository';
import type { EntryId, MinorUnits, TaxRate } from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import { TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/db/repositories/settings-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof SettingsRepository>();
  return { ...actual, getTaxEnabled: vi.fn(actual.getTaxEnabled) };
});
vi.mock('@/db/repositories/filtered-entries', async (importOriginal) => {
  const actual = await importOriginal<typeof FilteredEntries>();
  return { ...actual, listFilteredPage: vi.fn(actual.listFilteredPage) };
});

const read = vi.mocked(getTaxEnabled);
const realRead = read.getMockImplementation();
const listRead = vi.mocked(listFilteredPage);

const entry = (title: string, rate: number | null, tax: number | null) =>
  testEntry({
    id: title as EntryId,
    title,
    taxRate: rate as TaxRate | null,
    taxAmount: tax as MinorUnits | null,
  });
const SEED = [
  ...ONBOARDED,
  ...entrySeed([entry('Hotel', 13000, 115), entry('Stamps', 0, 0), entry('Bread', null, null)]),
];
const TAXED = ['Hotel', 'Stamps'];
const ALL = [...TAXED, 'Bread'];

beforeEach(() => {
  window.sessionStorage.clear();
  listRead.mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
  if (realRead !== undefined) read.mockImplementation(realRead);
});

function open(path: string, taxOn = true) {
  const rendered = renderApp({ path, historyKey: 'k1', seed: taxOn ? [...SEED, TAX_ON] : SEED });
  return { ...rendered, user: userEvent.setup() };
}
type Opened = ReturnType<typeof open>;

const row = (title: string) => screen.queryByRole('button', { name: new RegExp(title) });
async function rows(shown: readonly string[]) {
  await waitFor(() => {
    expect(ALL.filter((title) => row(title) !== null)).toEqual(shown);
  });
}
const chip = () => screen.queryByRole('button', { name: 'Remove filter: Taxed only' });
const press = async (user: Opened['user'], name: string | RegExp) => {
  await user.click(await screen.findByRole('button', { name }));
};
const openPanel = (user: Opened['user']) => press(user, /^More filters/);
const taxedSwitch = () => screen.findByRole('switch', { name: 'Taxed only' });

async function csvOf(user: Opened['user']) {
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  await press(user, 'Download CSV');
  await waitFor(() => {
    expect(download).toHaveBeenCalled();
  });
  const csv = download.mock.calls[0]?.[1] ?? '';
  return ALL.filter((title) => csv.includes(title));
}

/** Turns Tax on in Settings and comes Back to the list. */
async function turnTaxOn({ user, router }: Opened) {
  await act(async () => {
    await router.navigate('/settings');
  });
  const toggle = await screen.findByRole('switch', { name: 'Tax' });
  await waitFor(() => {
    expect(toggle).toBeEnabled();
  });
  await user.click(toggle);
  await waitFor(() => {
    expect(toggle).toBeChecked();
  });
  await act(async () => {
    await router.navigate(-1);
  });
}

describe('Entries "Taxed only" with Tax on', () => {
  it('narrows by the switch, shows a chip and the count, totals and CSV, and the chip removes it', async () => {
    const { user, router } = open('/entries');
    await rows(ALL);
    await openPanel(user);
    await user.click(await taxedSwitch());
    await press(user, 'Apply');
    await rows(TAXED);
    expect(chip()).not.toBeNull();
    expect(screen.getByRole('button', { name: 'More filters (1)' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?taxed=1');
    // Two expenses of 12.00; the untaxed third is not added.
    const summary = await screen.findByRole('group', { name: 'Summary' });
    await waitFor(() => {
      expect(summary).toHaveTextContent('Expense $24.00');
    });
    expect(await csvOf(user)).toEqual(TAXED);
    await press(user, 'Remove filter: Taxed only');
    await rows(ALL);
  });

  it('leaves the untaxed Entries alone on "Select all" and a bulk Delete', async () => {
    const { user } = open('/entries?taxed=1');
    await user.click(await screen.findByRole('checkbox', { name: 'Select Hotel' }));
    await press(user, 'Select all');
    await screen.findByText(/^2 selected/);
    await press(user, 'Delete');
    await screen.findByText('Deleted 2 entries.');
    await press(user, 'Remove filter: Taxed only');
    await rows(['Bread']);
  });

  it('keeps the choice after Back and after a reload', async () => {
    const first = open('/entries?taxed=1');
    await rows(TAXED);
    await act(async () => {
      await first.router.navigate('/settings');
    });
    await act(async () => {
      await first.router.navigate(-1);
    });
    await rows(TAXED);
    const search = first.router.state.location.search;
    first.unmount();
    open(`/entries${search}`);
    await rows(TAXED);
    expect(chip()).not.toBeNull();
  });

  it('clears it with "Reset" on the toolbar', async () => {
    const { user, router } = open('/entries?taxed=1');
    await rows(TAXED);
    await press(user, 'Reset');
    await rows(ALL);
    expect(router.state.location.search).toBe('');
  });
});

describe('Entries "Taxed only" while Tax is off', () => {
  it('shows no switch and no chip, and the whole list and CSV', async () => {
    const { user } = open('/entries?taxed=1', false);
    await rows(ALL);
    expect(chip()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
    expect(await csvOf(user)).toEqual(ALL);
    await openPanel(user);
    await screen.findByRole('dialog', { name: 'Filters' });
    expect(screen.queryByRole('switch', { name: 'Taxed only' })).toBeNull();
  });

  const SEARCHED = '/entries?taxed=1';
  it.each([
    [
      'another filter',
      async ({ user }: Opened) => {
        await user.click(await screen.findByRole('radio', { name: 'Expense' }));
      },
    ],
    [
      'a removed chip',
      async ({ user }: Opened) => {
        await press(user, /^Remove filter: Dates/);
      },
    ],
    [
      'Apply',
      async ({ user }: Opened) => {
        await openPanel(user);
        await press(user, 'Apply');
      },
    ],
    [
      "the panel's Reset then Apply",
      async ({ user }: Opened) => {
        await openPanel(user);
        const dialog = await screen.findByRole('dialog', { name: 'Filters' });
        await user.click(within(dialog).getByRole('button', { name: 'Reset' }));
        await press(user, 'Apply');
      },
    ],
    [
      "the toolbar's Reset",
      async ({ user }: Opened) => {
        await press(user, 'Reset');
      },
    ],
    [
      'the empty state\'s "Reset Filters"',
      async ({ user }: Opened) => {
        const search = 'Search by name, note, account, or category\u2026';
        await user.type(screen.getByRole('textbox', { name: search }), 'zzz');
        await press(user, 'Reset Filters');
      },
    ],
  ])('keeps the choice through %s, and shows it when Tax is on again', async (_case, act_) => {
    const app = open(`${SEARCHED}&from=2000-01-01`, false);
    await rows(ALL);
    await act_(app);
    await rows(ALL);
    expect(app.router.state.location.search).toContain('taxed=1');
    await turnTaxOn(app);
    await rows(TAXED);
    expect(chip()).not.toBeNull();
  });
});

describe('Entries reads the Tax setting first', () => {
  const PATH = '/entries?side=expense&taxed=1';
  const nothingShown = () => {
    expect(ALL.filter((title) => row(title) !== null)).toEqual([]);
    expect(screen.queryByRole('group', { name: 'Summary' })?.textContent ?? '').not.toMatch(/\d/);
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeDisabled();
  };

  it('reads no list and shows no totals while it loads, and a panel pressed early keeps the choice', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    read.mockImplementation(async (...args) => {
      await gate;
      if (realRead === undefined) throw new Error('no read');
      return realRead(...args);
    });
    const { user, router } = open(PATH);
    await openPanel(user);
    // Long enough for the other reads to land, so anything drawn early would be on screen.
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    nothingShown();
    expect(listRead).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    release();
    const dialog = await screen.findByRole('dialog', { name: 'Filters' });
    await user.click(await within(dialog).findByRole('checkbox', { name: 'Cash' }));
    await press(user, 'Apply');
    await rows(TAXED);
    expect(router.state.location.search).toContain('taxed=1');
    expect(router.state.location.search).toContain('account=');
    expect(listRead.mock.calls.every(([, filter]) => filter.taxedOnly)).toBe(true);
  });

  it('shows the load error when it cannot be read, and Retry brings the narrowed list', async () => {
    read.mockRejectedValue(new Error('disk read failed'));
    const { user } = open(PATH);
    const retry = await screen.findByRole('button', { name: 'Retry' });
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    nothingShown();
    if (realRead !== undefined) read.mockImplementation(realRead);
    await user.click(retry);
    await rows(TAXED);
  });
});
