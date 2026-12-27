import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import {
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay, startWritten } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SEED = [
  ...ONBOARDED,
  ...createSavedReportStatements(
    {
      id: 'r1' as SavedReportId,
      name: 'Q4 Clinic',
      state: {
        version: CUSTOM_REPORT_STATE_VERSION,
        filter: EMPTY_REPORT_FILTER,
        view: { ...DEFAULT_VIEW_SETTINGS, view: 'breakdown' },
      },
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  ),
];
const PATH = '/reports/custom/r1';

const periodPicker = async () => {
  const [previous] = await screen.findAllByRole('button', { name: /^Previous period/ });
  if (previous === undefined) throw new Error('No period stepper');
  return previous;
};

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  endSummaryDay();
});

/** Holds every Saved Report read until the returned function is called (a real pending read). */
function holdSavedReportReads(c: ReturnType<typeof controlledStart>): () => void {
  let release = (): void => undefined;
  c.control.holdReads = {
    match: /saved_reports/,
    until: new Promise((resolve) => {
      release = () => {
        resolve(undefined);
      };
    }),
  };
  return () => {
    c.control.holdReads = null;
    release();
  };
}

// Save Changes invalidates the cached row; with its re-read held the controls stay shut until the
// fresh row lands (B6).
describe('an open Saved Report whose row is invalidated (rule 8, B6)', () => {
  it('disables the report controls while the row is re-read, keeps the header live, then applies a change', async () => {
    const c = controlledStart(SEED);
    const { router } = renderApp({ path: PATH, historyKey: 'k1', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await startWritten(router);
    await screen.findByText('Q4 Clinic');
    await user.click(await periodPicker());
    const release = holdSavedReportReads(c);
    await user.click(await screen.findByRole('button', { name: 'Save Changes' }));

    // The page's period picker and the aside's: both groups are shut.
    await waitFor(() => {
      const steppers = screen.getAllByRole('button', { name: /^Previous period/ });
      expect(steppers.length).toBeGreaterThan(1);
      for (const stepper of steppers) expect(stepper).toBeDisabled();
    });
    expect(screen.getByRole('button', { name: 'Clear all' })).toBeDisabled();
    // The View switch and the view's own controls sit in the same shut group (F9).
    expect(screen.getByRole('radio', { name: 'List' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Group by' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'CSV' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Filters' })).toBeEnabled();

    release();
    await waitFor(async () => {
      expect(await periodPicker()).toBeEnabled();
    });
    expect(screen.getByRole('button', { name: 'Clear all' })).toBeEnabled();
    expect(screen.getByRole('combobox', { name: 'Group by' })).toBeEnabled();
    expect(screen.queryByText('Edited')).toBeNull();
    await user.click(await periodPicker());
    expect(await screen.findByText('Edited')).toBeVisible();
  });

  it('disables the phone sheet groups while the row is re-read', async () => {
    mockMediaWidth(360);
    const c = controlledStart(SEED);
    const { router } = renderApp({ path: PATH, historyKey: 'k1', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await startWritten(router);
    await screen.findByText('Q4 Clinic');
    await user.click(await periodPicker());
    const release = holdSavedReportReads(c);
    await user.click(await screen.findByRole('button', { name: 'Save Changes' }));
    await user.click(await screen.findByRole('button', { name: 'Filters' }));
    const sheet = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(within(sheet).getByRole('button', { name: 'Clear all' })).toBeDisabled();
    });

    release();
    await waitFor(() => {
      expect(within(sheet).getByRole('button', { name: 'Clear all' })).toBeEnabled();
    });
    expect(screen.queryByText('Edited')).toBeNull();
    await user.click(within(sheet).getByRole('radio', { name: 'Income' }));
    expect(within(sheet).getByRole('radio', { name: 'Income' })).toBeChecked();
    expect(await screen.findByText('Edited')).toBeInTheDocument();
  });
});
