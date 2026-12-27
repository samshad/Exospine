import { entrySeed } from '@/db/testing';
import { DOWNLOAD_FAILED_TEXT, EXPORTING_CSV_TEXT } from '@/shared/lib/common-texts';
import * as downloadMod from '@/shared/lib/download-csv';
import { dropDisabledFocus } from '@/test/drop-disabled-focus';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SEED = [...ONBOARDED, ...entrySeed([dec('Coffee', '2026-12-03')])];

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  toast.dismiss();
  vi.restoreAllMocks();
  endSummaryDay();
});

const PLACES = [
  { place: 'Entries', path: '/entries', name: 'Download CSV', ready: 'Coffee' },
  {
    place: 'Monthly Ledger',
    path: '/reports?month=2026-12',
    name: 'Download CSV',
    ready: 'Coffee',
  },
  {
    place: 'Custom Report',
    path: '/reports/custom?period=rp-this-month&view=list',
    name: 'CSV',
    ready: 'Coffee',
  },
  {
    place: 'Full Ledger',
    path: '/settings/data-backup',
    name: 'Export Full Ledger CSV',
    ready: 'Export Full Ledger',
  },
];

/** Opens the page, focuses its CSV button and holds the read of the file. */
async function openHeld({ path, name, ready }: (typeof PLACES)[number]) {
  dropDisabledFocus();
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  const { start, control } = controlledStart(SEED);
  renderApp({ path, historyKey: 'k1', start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await screen.findAllByText(ready);
  const button = await screen.findByRole('button', { name });
  await waitFor(() => {
    expect(button).toBeEnabled();
  });
  let release = (): void => undefined;
  let fail = (): void => undefined;
  control.holdReads = {
    match: /occurred_on ASC/,
    until: new Promise((resolve, reject) => {
      release = () => {
        resolve(undefined);
      };
      fail = () => {
        reject(new Error('disk read failed'));
      };
    }),
  };
  button.focus();
  return { button, control, download, user, release, fail };
}

describe('a CSV button used with the keyboard', () => {
  it.each(PLACES)('$place: keeps the focus and makes one file', async (place) => {
    const { button, download, user, release } = await openHeld(place);
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('button', { name: EXPORTING_CSV_TEXT })).toBe(button);
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    await user.click(button);

    release();
    expect(await screen.findByRole('button', { name: place.name })).toBe(button);
    expect(button).toHaveFocus();
    expect(button).not.toHaveAttribute('aria-disabled');
    expect(download).toHaveBeenCalledOnce();
  });

  it.each(PLACES)('$place: has the focus and works after a failed download', async (place) => {
    const { button, control, download, user, fail } = await openHeld(place);
    await user.keyboard('{Enter}');
    await screen.findByRole('button', { name: EXPORTING_CSV_TEXT });
    fail();

    expect(await screen.findByText(DOWNLOAD_FAILED_TEXT)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: place.name })).toBe(button);
    expect(button).toHaveFocus();
    expect(download).not.toHaveBeenCalled();

    control.holdReads = null;
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(download).toHaveBeenCalledOnce();
    });
    expect(button).toHaveFocus();
  });
});
