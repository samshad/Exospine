import type * as db from '@/db';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
const failing = vi.hoisted(() => ({ allTime: false }));
vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof db>();
  return {
    ...actual,
    // A totals read over the all-time filter (no dates) fails while the flag is set.
    useReportTotals: vi.fn((...args: Parameters<typeof actual.useReportTotals>) => {
      const read = actual.useReportTotals(...args);
      return failing.allTime && args[0].from === null
        ? { ...read, isError: true, isSuccess: false }
        : read;
    }),
  };
});

const PATH = '/reports/custom?period=rp-all-time&view=compare';

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  failing.allTime = false;
  endSummaryDay();
});

describe('Compare reads', () => {
  it('does not read the filter period totals while Compare is shown', async () => {
    const mocked = await import('@/db');
    renderApp({ path: PATH, seed: [...ONBOARDED] });
    await screen.findByText('No entries match.');
    const enabled = vi.mocked(mocked.useReportTotals).mock.calls.filter(([, , on]) => on === true);
    expect(enabled.length).toBeGreaterThan(0);
    expect(enabled.every(([filter]) => filter.from !== null)).toBe(true);
  });

  it('does not show an error for a failed filter period totals read', async () => {
    failing.allTime = true;
    renderApp({ path: PATH, seed: [...ONBOARDED] });
    expect(await screen.findByText('No entries match.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});
