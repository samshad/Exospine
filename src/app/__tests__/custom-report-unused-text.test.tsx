import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { entrySeed } from '@/db/testing';
import {
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type ReportFilter,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { ONBOARDED } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const PANEL_CLOSED = {
  sql: "INSERT INTO device_preferences (key, value) VALUES ('customReportPanel', 'closed')",
  params: [],
};

/** The button called `name`, once the report has started and a press counts. */
async function ready(name: string) {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => {
    expect(button).toBeEnabled();
  });
  return button;
}

/** A Saved Report with `filter`, opened with the filter panel closed. */
const openSaved = (filter: Partial<ReportFilter>) =>
  openSummary('/reports/custom/r1', [
    ...ONBOARDED,
    ...entrySeed([dec('Coffee', '2026-12-03')]),
    PANEL_CLOSED,
    ...createSavedReportStatements(
      {
        id: 'r1' as SavedReportId,
        name: 'Q4 Clinic',
        state: {
          version: CUSTOM_REPORT_STATE_VERSION,
          filter: { ...EMPTY_REPORT_FILTER, ...filter },
          view: DEFAULT_VIEW_SETTINGS,
        },
        sortOrder: 0,
        createdAt: utcMillis(1),
        updatedAt: utcMillis(1),
      },
      utcMillis(1),
    ),
  ]);

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  endSummaryDay();
});

describe('Custom Report with typed text it cannot use', () => {
  it('says so in the chip row while the panel is closed, and each × clears only its own', async () => {
    const { user } = openSaved({ minAmount: '1.2.3', maxAmount: '5000' });
    expect(await screen.findByRole('button', { name: /Coffee/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Report Filters' })).toBeNull();
    expect(screen.getByText('Minimum not used: 1.2.3')).toBeInTheDocument();
    await user.click(await ready('Remove filter: Under 5000'));
    await waitFor(() => {
      expect(screen.queryByText('Under 5000')).toBeNull();
    });
    await user.click(await ready('Remove filter: Minimum not used: 1.2.3'));
    await waitFor(() => {
      expect(screen.queryByText(/not used/)).toBeNull();
    });
  });

  it('opens the panel at the amounts, where the message says how to type one', async () => {
    const { user } = openSaved({ maxAmount: '1.2.3' });
    await user.click(await ready('Filter: Maximum not used: 1.2.3. Open filters'));
    expect(await screen.findByText('Enter an amount like 12.50.')).toBeInTheDocument();
    expect(screen.getByLabelText('Maximum')).toHaveValue('1.2.3');
  });
});
