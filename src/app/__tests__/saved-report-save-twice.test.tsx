import type { Statement } from '@/db';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import {
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { pressBeside } from './helpers/press-beside';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay, startWritten } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  endSummaryDay();
});

const START = '/reports/custom?period=rp-this-month&view=list';

function open(path: string, seed: readonly Statement[] = ONBOARDED) {
  const { start, control, holdWrites } = controlledStart(seed);
  const { router } = renderApp({ path, historyKey: 'k1', start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  /** Every later write fails, and the Save Tracker keeps it. */
  const breakDisk = () => {
    const broken = Promise.reject(new Error('disk busy'));
    broken.catch(() => undefined);
    control.holdWrites = broken;
  };
  /** The disk works again, and the Save Tracker's next try runs. */
  const mendDisk = async () => {
    control.holdWrites = null;
    await act(() => vi.advanceTimersByTimeAsync(30_000));
  };
  return { router, user, holdWrites, breakDisk, mendDisk };
}

const dialog = () => screen.findByRole('dialog', { name: 'Save report' });
const saveButton = async () => within(await dialog()).getByRole('button', { name: 'Save' });
async function openDialog(user: UserEvent) {
  await user.click(await screen.findByRole('button', { name: 'Save Report' }));
  await dialog();
}
async function saveAs(user: UserEvent, name: string) {
  const field = within(await dialog()).getByLabelText('Report name');
  fireEvent.change(field, { target: { value: name } });
  await user.click(await saveButton());
}
/** Saves under `name` on a broken disk and waits until Save can be pressed again. */
async function saveInVain(user: UserEvent, name: string) {
  await saveAs(user, name);
  await waitFor(async () => {
    expect(await saveButton()).toBeEnabled();
  });
}
/** The "Tax…" reports on the Reports hub, in list order. */
async function taxReports(router: ReturnType<typeof open>['router']) {
  await act(() => router.navigate('/reports'));
  const links = await screen.findAllByRole('link', { name: /^Tax / });
  return links.map((link) => link.textContent);
}

const CLOSES: readonly (readonly [string, (user: UserEvent) => Promise<void>])[] = [
  ['X', async (user) => user.click(within(await dialog()).getByRole('button', { name: 'Close' }))],
  ['Escape', (user) => user.keyboard('{Escape}')],
  ['a press beside it', pressBeside],
];

describe('the Save Report dialog while storage is slow or fails', () => {
  it('makes one report, with the last name, however often Save is pressed', async () => {
    const { router, user, breakDisk, mendDisk } = open(START);
    await openDialog(user);
    breakDisk();
    await saveInVain(user, 'Tax one');
    await saveInVain(user, 'Tax two');
    await mendDisk();
    await user.click(await saveButton());
    expect(await screen.findByRole('heading', { name: 'Tax two' })).toBeVisible();
    expect(await taxReports(router)).toEqual(['Tax two']);
  });

  it('makes a second report in a dialog opened again', async () => {
    const { router, user, breakDisk, mendDisk } = open(START);
    await openDialog(user);
    breakDisk();
    await saveInVain(user, 'Tax one');
    await user.keyboard('{Escape}');
    await mendDisk();
    await openDialog(user);
    await saveAs(user, 'Tax two');
    expect(await screen.findByRole('heading', { name: 'Tax two' })).toBeVisible();
    expect(await taxReports(router)).toEqual(['Tax two', 'Tax one']);
  });

  it.each(CLOSES)('stays open on %s during a save, then opens the report', async (_name, close) => {
    const { user, holdWrites } = open(START);
    await openDialog(user);
    const release = holdWrites();
    await saveAs(user, 'Tax one');
    expect(await saveButton()).toBeDisabled();
    await close(user);
    expect(screen.getByRole('dialog', { name: 'Save report' })).toBeVisible();
    release();
    expect(await screen.findByRole('heading', { name: 'Tax one' })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each(CLOSES)('closes on %s after a failed save', async (_name, close) => {
    const { user, breakDisk } = open(START);
    await openDialog(user);
    breakDisk();
    await saveInVain(user, 'Tax one');
    await close(user);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});

describe('Save Changes that storage took late', () => {
  const report = (id: string, name: string) =>
    createSavedReportStatements(
      {
        id: id as SavedReportId,
        name,
        state: {
          version: CUSTOM_REPORT_STATE_VERSION,
          filter: EMPTY_REPORT_FILTER,
          view: DEFAULT_VIEW_SETTINGS,
        },
        sortOrder: 0,
        createdAt: utcMillis(1),
        updatedAt: utcMillis(1),
      },
      utcMillis(1),
    );
  const SEED = [...ONBOARDED, ...report('r1', 'Clinic'), ...report('r2', 'Rent')];
  const search = () => screen.findByLabelText('Name or note contains');
  const type = async (value: string) => {
    fireEvent.change(await search(), { target: { value } });
  };

  const saveChangesButton = () => screen.findByRole('button', { name: 'Save Changes' });
  /** Presses Save Changes on a broken disk and waits until it can be pressed again. */
  const saveChangesInVain = async (user: UserEvent) => {
    await user.click(await saveChangesButton());
    await waitFor(async () => {
      expect(await saveChangesButton()).toBeEnabled();
    });
  };

  it('keeps the edits made after it on Back', async () => {
    const { router, user, breakDisk, mendDisk } = open('/reports/custom/r1', SEED);
    await search();
    await startWritten(router);
    await type('milk');
    breakDisk();
    await user.click(await saveChangesButton());
    await mendDisk();
    await waitFor(() => {
      expect(screen.queryByText('Edited')).toBeNull();
    });
    await type('bread');
    await screen.findByText('Edited');
    await act(() => router.navigate('/reports'));
    await screen.findByRole('tablist', { name: 'Reports' });
    await act(() => router.navigate(-1));
    expect(await search()).toHaveValue('bread');
    expect(screen.queryByText(/changed since you last opened it/)).toBeNull();
  });

  it('leaves the edits of another report, opened meanwhile, alone', async () => {
    const { router, user, breakDisk, mendDisk } = open('/reports/custom/r2', SEED);
    await screen.findByRole('heading', { name: 'Rent' });
    await startWritten(router);
    await act(() => router.navigate('/reports'));
    await screen.findByRole('tablist', { name: 'Reports' });
    await act(() => router.navigate('/reports/custom/r1'));
    await screen.findByRole('heading', { name: 'Clinic' });
    await startWritten(router);
    await type('milk');
    breakDisk();
    await saveChangesInVain(user);
    // Two steps back at once, from the browser's list: Clinic to Rent with no page between.
    await act(() => router.navigate(-2));
    await screen.findByRole('heading', { name: 'Rent' });
    await startWritten(router);
    await type('bread');
    await mendDisk();
    await act(() => router.navigate('/reports'));
    await screen.findByRole('tablist', { name: 'Reports' });
    await act(() => router.navigate(-1));
    await screen.findByRole('heading', { name: /^Rent/ });
    expect(await search()).toHaveValue('bread');
    expect(screen.queryByText(/changed since you last opened it/)).toBeNull();
  });

  it('does not take a replaced Save Changes for the stored one', async () => {
    const { router, user, breakDisk } = open('/reports/custom/r1', SEED);
    await search();
    await startWritten(router);
    await type('milk');
    breakDisk();
    await saveChangesInVain(user);
    await type('bread');
    await saveChangesInVain(user);
    // Storage holds neither, so the edits still start from the old report.
    await act(() => router.navigate('/reports'));
    await screen.findByRole('tablist', { name: 'Reports' });
    await act(() => router.navigate(-1));
    expect(await search()).toHaveValue('bread');
    expect(screen.queryByText(/changed since you last opened it/)).toBeNull();
  });
});
