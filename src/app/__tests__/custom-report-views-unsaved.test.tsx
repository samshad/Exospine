import {
  CUSTOM_REPORT_STATE_VERSION,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay, startWritten } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

// The Device's last report: Breakdown grouped by Book.
const REMEMBERED = {
  sql: "INSERT INTO device_preferences (key, value) VALUES ('customReportLast', ?)",
  params: [
    customReportStateJson({
      version: CUSTOM_REPORT_STATE_VERSION,
      filter: EMPTY_REPORT_FILTER,
      view: { ...DEFAULT_VIEW_SETTINGS, view: 'breakdown', groupBy: 'book' },
    }),
  ],
};

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  endSummaryDay();
});

const control = (name: string) => screen.findByRole('combobox', { name });

describe('view settings of an unsaved report', () => {
  it('keeps an untouched report its own Group by when a later report changes it, on Back', async () => {
    const { router } = renderApp({
      path: '/reports/custom',
      historyKey: 'k1',
      seed: [...ONBOARDED, REMEMBERED],
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await startWritten(router);
    expect(await control('Group by')).toHaveTextContent('Book');
    await act(() => router.navigate('/reports'));
    await screen.findByRole('tablist', { name: 'Reports' });
    await act(() => router.navigate('/reports/custom'));
    await startWritten(router);
    await user.click(await control('Group by'));
    await user.click(await screen.findByRole('option', { name: 'Account' }));
    await waitFor(async () => {
      expect(await control('Group by')).toHaveTextContent('Account');
    });
    await act(() => router.navigate(-1));
    await screen.findByRole('tablist', { name: 'Reports' });
    await act(() => router.navigate(-1));
    await waitFor(async () => {
      expect(await control('Group by')).toHaveTextContent('Book');
    });
  });
});
