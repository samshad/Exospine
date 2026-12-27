import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const STATE: CustomReportState = {
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: EMPTY_REPORT_FILTER,
  view: DEFAULT_VIEW_SETTINGS,
};
const row = (id: string, name: string, sortOrder: number) =>
  createSavedReportStatements(
    {
      id: id as SavedReportId,
      name,
      state: STATE,
      sortOrder,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  );
const SEED = [
  ...ONBOARDED,
  // Each save goes first, so the stored order is Cabin, Bravo, Alpha: not name order, so the
  // chip order shows the stored place (story 113).
  ...row('r1', 'Alpha', 0),
  ...row('r2', 'Bravo', 1),
  ...row('r3', 'Cabin', 2),
];
const PATH = '/reports/custom/r2';
const chips = async () => {
  const hub = (await screen.findByRole('heading', { name: 'Reports' })).closest('header');
  if (hub === null) throw new Error('The hub header is missing');
  return within(hub)
    .getAllByRole('link')
    .map((link) => link.textContent);
};

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

describe('Delete a Saved Report (stories 112, 113, 117)', () => {
  it('removes it at once with no dialog, goes to the hub and Undo puts the chip back in its place', async () => {
    const { user, router } = openSummary(PATH, SEED);
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('Moved "Bravo" to Recently Deleted')).toBeVisible();
    expect(await screen.findByRole('tablist', { name: 'Reports' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/reports/monthly-ledger');
    await waitFor(async () => {
      expect(await chips()).toEqual([
        'Summary',
        'Custom Report',
        'Cabin',
        'Alpha',
        'All saved (2)',
      ]);
    });
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await chips()).toEqual([
        'Summary',
        'Custom Report',
        'Cabin',
        'Bravo',
        'Alpha',
        'All saved (3)',
      ]);
    });
  });

  it('replaces the report in the history, so Back does not return to a deleted report', async () => {
    const { user, router } = openSummary(PATH, SEED);
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await screen.findByRole('tablist', { name: 'Reports' });
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).not.toBe(PATH);
  });

  it('toasts "Could not delete saved report" when the write fails, and stays on the report', async () => {
    const c = controlledStart(SEED);
    const { router } = renderApp({ path: PATH, historyKey: 'k1', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const button = await screen.findByRole('button', { name: 'Delete' });
    c.stop();
    await user.click(button);
    expect(await screen.findByText('Could not delete saved report')).toBeVisible();
    expect(router.state.location.pathname).toBe(PATH);
  });

  it('toasts that Undo failed when the name was taken meanwhile (B1)', async () => {
    const c = controlledStart(SEED);
    renderApp({ path: PATH, historyKey: 'k1', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    await c.write(row('r9', 'bravo', 3));
    await user.click(undo);
    expect(
      await screen.findByText("Couldn't undo. The saved report is in Recently Deleted."),
    ).toBeVisible();
  });

  it('wraps a 120-character name in the moved-to-Recently-Deleted toast at 320 px (D36)', async () => {
    mockMediaWidth(320);
    const long = 'n'.repeat(120);
    const { user } = openSummary('/reports/custom/r1', [...ONBOARDED, ...row('r1', long, 0)]);
    await user.click(await screen.findByRole('button', { name: 'More' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const toast = await screen.findByText(`Moved "${long}" to Recently Deleted`);
    expect(toast).toHaveClass('min-w-0', 'wrap-anywhere');
  });
});
