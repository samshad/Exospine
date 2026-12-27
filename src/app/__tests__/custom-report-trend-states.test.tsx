import { entrySeed } from '@/db/testing';
import * as downloadMod from '@/shared/lib/download-csv';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay } from './helpers/summary-screen';
import { TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const BASE = [
  ...ONBOARDED,
  ...entrySeed([
    dec('Coffee', '2026-12-14'),
    dec('Pay', '2026-12-15', { direction: 'inflow', amount: 50000 as never }),
  ]),
];
const path = (period: string, extra = '') => `/reports/custom?period=${period}&view=trend${extra}`;

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

function open(to: string, seed: Parameters<typeof controlledStart>[0] = BASE) {
  const started = controlledStart(seed);
  const rendered = renderApp({ path: to, historyKey: 'k1', start: started.start });
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  return {
    ...rendered,
    ...started,
    download,
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
  };
}

describe('Trend states', () => {
  it('says "No entries match." with its reason lines when nothing is Posted in the range', async () => {
    open(path('rp-last-month', '&accounts=default&currencies=USD'));
    expect(await screen.findByText('No entries match.')).toBeVisible();
    expect(screen.getByText('None of the chosen accounts use USD.')).toBeVisible();
    expect(screen.queryByRole('group', { name: /\(CAD\)$/ })).toBeNull();
  });

  it('says "No entries match." for a quiet period', async () => {
    open(path('rp-last-month'));
    expect(await screen.findByText('No entries match.')).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Trend' })).toBeChecked();
  });

  it('says "No entries match." on All time with no Posted Entry (story 84)', async () => {
    open(path('rp-all-time'), [...ONBOARDED]);
    expect(await screen.findByText('No entries match.')).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows an error with Retry and draws once the read works again', async () => {
    const { control } = open(path('rp-this-week'));
    await screen.findByRole('group', { name: 'Income & expenses (CAD)' });
    control.failReads = /FROM entries/;
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    // Month reads by month, a different read from the day one already drawn.
    await user.click(screen.getByRole('combobox', { name: 'Show by' }));
    await user.click(await screen.findByRole('option', { name: 'Month' }));
    const retry = await screen.findByRole('button', { name: 'Retry' });
    control.failReads = null;
    await user.click(retry);
    expect(await screen.findByRole('group', { name: 'Income & expenses (CAD)' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('downloads the Trend as a CSV named for the view and period', async () => {
    const { user, download } = open(path('rp-this-week'));
    await screen.findByRole('group', { name: 'Income & expenses (CAD)' });
    await user.click(screen.getByRole('button', { name: 'CSV' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalled();
    });
    const [name, text] = download.mock.calls[0] ?? [];
    expect(String(name)).toMatch(/_trend\.csv$/);
    const lines = String(text).split(/\r?\n/);
    expect(lines[0]).toBe('﻿bucket_from,bucket_to,currency,income,expense');
    expect(lines).toHaveLength(9);
  });

  it('writes the Tax columns while Tax is on and the mode is Tax', async () => {
    const { user, download } = open(path('rp-this-week'), [...BASE, TAX_ON]);
    await user.click(await screen.findByRole('radio', { name: 'Tax' }));
    await screen.findByRole('group', { name: 'Tax (CAD)' });
    await user.click(screen.getByRole('button', { name: 'CSV' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalled();
    });
    const [, text] = download.mock.calls[0] ?? [];
    expect(String(text).split(/\r?\n/)[0]).toBe(
      '﻿bucket_from,bucket_to,currency,tax_collected,tax_paid,net_tax',
    );
  });

  it('stacks the controls below 640 px and puts them side by side from it (D47)', async () => {
    open(path('rp-this-week'));
    const mode = await screen.findByRole('radiogroup', { name: 'Trend mode' });
    const row = mode.parentElement;
    expect(row?.className).toContain('flex-col');
    expect(row?.className).toContain('min-[640px]:flex-row');
    expect(row?.contains(screen.getByRole('combobox', { name: 'Show by' }))).toBe(true);
  });

  it('keeps all four mode and size controls usable at 320 px', async () => {
    mockMediaWidth(320);
    open(path('rp-this-week'), [...BASE, TAX_ON]);
    const mode = await screen.findByRole('radiogroup', { name: 'Trend mode' });
    expect(within(mode).getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radiogroup', { name: 'View' })).toBeVisible();
    const view = within(screen.getByRole('radiogroup', { name: 'View' })).getAllByRole('radio');
    expect(view).toHaveLength(4);
    expect(view[0]?.parentElement?.className).toContain('flex-wrap');
  });
});
