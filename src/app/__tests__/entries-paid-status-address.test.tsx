// @vitest-environment jsdom
import { parseCsvText } from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  chips,
  choose,
  listed,
  NOT_PAID,
  openPaid,
  openPanel,
  PAID,
  press,
  startClock,
  type Opened,
} from './helpers/paid-status';

beforeEach(startClock);
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const CHIP = 'Remove filter: Status: Not paid';
const back = async ({ router }: Opened) => {
  await act(async () => {
    await router.navigate(-1);
  });
};

describe('Entries paid status: chip and clearing', () => {
  it('puts the Status chip right before the Type chip', async () => {
    openPaid('/entries?status=unpaid&type=upcoming&direction=outflow');
    await listed(NOT_PAID);
    const names = chips();
    const status = names.findIndex((name) => name.includes('Status: Not paid'));
    const type = names.findIndex((name) => name.includes('Upcoming'));
    expect(status).toBeGreaterThanOrEqual(0);
    expect(type).toBe(status + 1);
  });

  it.each([
    ['the chip', (app: Opened) => press(app, CHIP)],
    [
      "the panel's Reset then Apply",
      async (app: Opened) => {
        const panel = await openPanel(app);
        await app.user.click(panel.getByRole('button', { name: 'Reset' }));
        await app.user.click(panel.getByRole('button', { name: 'Apply' }));
      },
    ],
    [
      '"Reset Filters"',
      async (app: Opened) => {
        const search = 'Search by name, note, account, or category\u2026';
        await app.user.type(screen.getByRole('textbox', { name: search }), 'zzz');
        await press(app, 'Reset Filters');
      },
    ],
  ])('clears the status with %s', async (_name, clear) => {
    const app = openPaid();
    await choose(app, 'Not paid');
    await listed(NOT_PAID);
    await clear(app);
    await listed(PAID);
    expect(screen.queryByRole('button', { name: CHIP })).toBeNull();
    expect(app.router.state.location.search).toBe('');
  });

  it('keeps the applied status when the panel is cancelled', async () => {
    const app = openPaid('/entries?status=unpaid');
    await listed(NOT_PAID);
    const panel = await openPanel(app);
    await app.user.click(panel.getByRole('checkbox', { name: 'Not paid' }));
    await app.user.click(panel.getByRole('checkbox', { name: 'Skipped' }));
    await app.user.click(panel.getByRole('button', { name: 'Cancel' }));
    await listed(NOT_PAID);
    expect(app.router.state.location.search).toBe('?status=unpaid');
  });
});

describe('Entries paid status: the address', () => {
  it('writes each status as a repeatable word', async () => {
    const app = openPaid();
    await choose(app, 'Paid', 'Not paid', 'Skipped', 'Upcoming');
    await waitFor(() => {
      const search = new URLSearchParams(app.router.state.location.search);
      expect(search.getAll('status')).toEqual(['paid', 'unpaid', 'skipped']);
      expect(search.getAll('type')).toEqual(['upcoming']);
    });
  });

  it.each([
    ['an unknown word', '/entries?status=bogus&type=nothing'],
    ['an old link with no status', '/entries?side=all&sort=oldest'],
  ])('opens %s on the paid rows with no chip', async (_name, path) => {
    openPaid(path);
    await listed(PAID);
    expect(chips()).toEqual([]);
  });

  it('keeps the known word beside an unknown one', async () => {
    openPaid('/entries?status=bogus&status=skipped');
    await listed(['Gym']);
  });

  it('keeps the choice after a reload, after Back from a row, and after Back on an untouched list', async () => {
    const first = openPaid();
    await choose(first, 'Not paid');
    await listed(NOT_PAID);
    const { search } = first.router.state.location;
    expect(search).toBe('?status=unpaid');
    first.unmount();

    const again = openPaid(`/entries${search}`);
    await listed(NOT_PAID);
    await press(again, /Rent/);
    await screen.findByRole('dialog', { name: 'Edit entry' });
    await back(again);
    await waitFor(() => {
      expect(again.router.state.location.pathname).toBe('/entries');
    });
    await listed(NOT_PAID);
    expect(screen.getByRole('button', { name: CHIP })).toBeInTheDocument();
    again.unmount();

    const untouched = openPaid(`/entries${search}`);
    await listed(NOT_PAID);
    await act(async () => {
      await untouched.router.navigate('/settings');
    });
    await back(untouched);
    await listed(NOT_PAID);
    expect(untouched.router.state.location.search).toBe('?status=unpaid');
  });
});

describe('Entries paid status: CSV', () => {
  it.each([
    ['Not paid', '/entries?status=unpaid', NOT_PAID, ['Instalment', 'Move', 'Move', 'Rent']],
    ['no status', '/entries', PAID, ['Coffee', 'Netflix', 'Salary']],
  ])('holds exactly the listed rows under %s', async (_name, path, shown, titles) => {
    const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
    const app = openPaid(path);
    await listed(shown);
    await press(app, 'Download CSV');
    await waitFor(() => {
      expect(download).toHaveBeenCalled();
    });
    const csv = parseCsvText(download.mock.calls[0]?.[1] ?? '');
    if (!csv.ok) throw new Error('the CSV did not parse');
    const column = csv.value.headers.indexOf('title');
    const written = csv.value.rows.map((row) => row.cells[column] ?? '').sort();
    // A Transfer is one line or one per half, as the list is exported.
    expect([...new Set(written)]).toEqual([...new Set(titles)]);
  });
});
