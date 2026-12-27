import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { entrySeed } from '@/db/testing';
import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  SAVED_REPORTS_MAX,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { saveFailedText } from '@/shared/lib/manage-row-texts';
import { savedReportsFullText } from '@/shared/lib/name-texts';
import { mockMediaWidth } from '@/test/mock-media-width';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import {
  endSummaryDay,
  openSummary,
  startSummaryDay,
  startWritten,
} from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const STATE: CustomReportState = {
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: EMPTY_REPORT_FILTER,
  view: DEFAULT_VIEW_SETTINGS,
};
const row = (id: string, name: string, sortOrder = 0) =>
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
const ENTRIES = entrySeed([dec('Coffee', '2026-12-03'), dec('Paint', '2026-11-04')]);
const SEED = [...ONBOARDED, ...ENTRIES, ...row('r1', 'Q4 Clinic')];
const PATH = '/reports/custom/r1';

function first<T>(items: readonly T[]): T {
  const item = items[0];
  if (item === undefined) throw new Error('Nothing was found');
  return item;
}
const previousPeriod = async () =>
  first(await screen.findAllByRole('button', { name: /^Previous period/ }));
const periodButton = (name: string | RegExp) =>
  screen.findAllByRole('button', { name: typeof name === 'string' ? `Period: ${name}` : name });
const edited = () => screen.findByText('Edited');
const header = async () => {
  const found = (await screen.findByRole('heading', { level: 1 })).closest('header');
  if (found === null) throw new Error('The page header is missing');
  return found;
};

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

/** Opens the report and steps the period back one month, so it differs from the saved one. */
async function openEdited(seed = SEED) {
  const opened = openSummary(PATH, seed);
  await periodButton('This month');
  await startWritten(opened.router);
  await opened.user.click(await previousPeriod());
  await edited();
  return opened;
}

describe('editing a Saved Report (stories 104 to 109)', () => {
  it('shows "Edited" and the edit actions after a change, and clears them going back to the saved state', async () => {
    const opened = openSummary(PATH, SEED);
    await periodButton('This month');
    await startWritten(opened.router);
    const bar = within(await header());
    expect(screen.queryByText('Edited')).toBeNull();
    expect(bar.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'CSV',
      'Filters',
      'Rename',
      'Delete',
    ]);
    await opened.user.click(await previousPeriod());
    await edited();
    expect(bar.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'CSV',
      'Filters',
      'Rename',
      'Delete',
      'Save Changes',
      'Save as new…',
      'Revert',
    ]);
    // Picking the preset again is the saved (rolling) state, so the mark goes (B8).
    await opened.user.click(first(await periodButton(/^Period: Nov/)));
    await opened.user.click(await screen.findByRole('menuitemradio', { name: 'This month' }));
    await waitFor(() => {
      expect(screen.queryByText('Edited')).toBeNull();
    });
  });

  it('shows "Edited" for a typed search, and leaving asks nothing', async () => {
    const { router } = openSummary(PATH, SEED);
    await periodButton('This month');
    await startWritten(router);
    fireEvent.change(await screen.findByLabelText('Name or note contains'), {
      target: { value: 'Coffee' },
    });
    await edited();
    await act(() => router.navigate('/reports'));
    expect(await screen.findByRole('tablist', { name: 'Reports' })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Save Changes writes the edits, toasts and clears "Edited"', async () => {
    const { user, router } = await openEdited();
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('Updated "Q4 Clinic".')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByText('Edited')).toBeNull();
    });
    // The hub chip now opens the new saved version.
    await act(() => router.navigate('/reports'));
    await user.click(await screen.findByRole('link', { name: 'Q4 Clinic' }));
    await periodButton(/^Period: Nov/);
    expect(screen.queryByText('Edited')).toBeNull();
  });

  it('toasts a failed Save Changes and keeps "Edited"', async () => {
    const c = controlledStart(SEED);
    const { router } = renderApp({ path: PATH, historyKey: 'k1', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await periodButton('This month');
    await startWritten(router);
    await user.click(await previousPeriod());
    await edited();
    c.stop();
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText("Couldn't save Q4 Clinic. Nothing was changed.")).toBeVisible();
    expect(screen.getByText('Edited')).toBeVisible();
  });

  it('Save as new… opens empty, copies the edits and leaves the original as it was', async () => {
    const { user, router } = await openEdited();
    await user.click(screen.getByRole('button', { name: 'Save as new…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save report' });
    expect(within(dialog).getByLabelText('Report name')).toHaveValue('');
    await user.type(within(dialog).getByLabelText('Report name'), 'Q4 Clinic copy');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('heading', { name: 'Q4 Clinic copy' })).toBeVisible();
    expect(router.state.location.pathname).not.toBe(PATH);
    await periodButton(/^Period: Nov/);
    expect(screen.queryByText('Edited')).toBeNull();
    await act(() => router.navigate('/reports'));
    await user.click(await screen.findByRole('link', { name: 'Q4 Clinic' }));
    expect(await screen.findByRole('heading', { name: 'Q4 Clinic' })).toBeVisible();
    await periodButton('This month');
    expect(screen.queryByText('Edited')).toBeNull();
  });

  it('refuses a taken name in Save as new…', async () => {
    const seed = [...SEED, ...row('r2', 'Other', 1)];
    const { user } = await openEdited(seed);
    await user.click(screen.getByRole('button', { name: 'Save as new…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save report' });
    await user.type(within(dialog).getByLabelText('Report name'), ' other ');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('A saved report called "other" already exists.'),
    ).toBeVisible();
  });

  it('refuses Save as new… at 200 with the cap toast and keeps the dialog open (story 96)', async () => {
    const bulk = {
      sql: `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i + 1 < ?)
        INSERT INTO saved_reports SELECT 'bulk-' || i, 'Bulk ' || i, ?, i + 1, 1, 1 FROM n`,
      params: [199, customReportStateJson(STATE)],
    };
    const { user } = await openEdited([...SEED, bulk]);
    await user.click(screen.getByRole('button', { name: 'Save as new…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save report' });
    await user.type(within(dialog).getByLabelText('Report name'), 'One more');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(savedReportsFullText(SAVED_REPORTS_MAX))).toBeVisible();
    expect(screen.getByRole('dialog', { name: 'Save report' })).toBeVisible();
  });

  it('Revert puts the saved state back', async () => {
    const { user, router } = await openEdited();
    await user.click(screen.getByRole('button', { name: 'Revert' }));
    await waitFor(() => {
      expect(screen.queryByText('Edited')).toBeNull();
    });
    await periodButton('This month');
    expect(decodeURIComponent(router.state.location.search)).toContain('period=rp-this-month');
  });

  it('keeps the edits on Reload and on Back from the hub', async () => {
    const opened = await openEdited();
    const { pathname, search } = opened.router.state.location;
    await act(() => opened.router.navigate('/reports'));
    await screen.findByRole('tablist', { name: 'Reports' });
    await act(() => opened.router.navigate(-1));
    await edited();
    opened.unmount();
    renderApp({ path: pathname + search, historyKey: 'k1', seed: SEED });
    await edited();
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeVisible();
  });

  it('opens the saved version when the hub chip is tapped again', async () => {
    const { user, router } = await openEdited();
    await act(() => router.navigate('/reports'));
    await user.click(await screen.findByRole('link', { name: 'Q4 Clinic' }));
    await periodButton('This month');
    expect(screen.queryByText('Edited')).toBeNull();
  });
});

describe('Rename (story 110)', () => {
  const nameField = (dialog: HTMLElement) => within(dialog).getByLabelText('Report name');

  it('opens filled with the name and the period line, then toasts the update', async () => {
    const { user } = openSummary(PATH, SEED);
    await user.click(await screen.findByRole('button', { name: 'Rename' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename report' });
    expect(nameField(dialog)).toHaveValue('Q4 Clinic');
    expect(within(dialog).getByText('Period: This month. Moves with the calendar.')).toBeVisible();
    await user.clear(nameField(dialog));
    await user.type(nameField(dialog), 'Q1 Clinic');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Updated "Q1 Clinic".')).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Q1 Clinic' })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('refuses a name another report has, case and spaces ignored, and allows its own', async () => {
    const { user } = openSummary(PATH, [...SEED, ...row('r2', 'Other', 1)]);
    await user.click(await screen.findByRole('button', { name: 'Rename' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename report' });
    await user.clear(nameField(dialog));
    await user.type(nameField(dialog), '  OTHER');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('A saved report called "OTHER" already exists.'),
    ).toBeVisible();
    await user.clear(nameField(dialog));
    await user.type(nameField(dialog), 'q4 clinic');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Updated "q4 clinic".')).toBeVisible();
  });

  it('toasts a failed Rename and keeps the dialog open (D30)', async () => {
    const c = controlledStart(SEED);
    renderApp({ path: PATH, historyKey: 'k1', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Rename' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename report' });
    await user.clear(nameField(dialog));
    await user.type(nameField(dialog), 'Q1 Clinic');
    c.stop();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(saveFailedText('Q1 Clinic'))).toBeVisible();
    expect(screen.getByRole('dialog', { name: 'Rename report' })).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('keeps a Backup name over 100 characters when Save is pressed untouched (B10)', async () => {
    const long = `Backup ${'n'.repeat(120)}`;
    const { user } = openSummary(PATH, [...ONBOARDED, ...ENTRIES, ...row('r1', long)]);
    await user.click(await screen.findByRole('button', { name: 'Rename' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename report' });
    expect(nameField(dialog)).toHaveValue(long);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(`Updated "${long}".`)).toBeVisible();
  });

  it('wraps a 120-character name in the title, the field and the toast at 320 px (D36)', async () => {
    mockMediaWidth(320);
    const long = 'n'.repeat(120);
    const { user } = openSummary(PATH, [...ONBOARDED, ...ENTRIES, ...row('r1', long)]);
    const title = await screen.findByRole('heading', { name: long });
    expect(within(title).getByText(long)).toHaveClass('min-w-0', 'wrap-anywhere');
    await user.click(await screen.findByRole('button', { name: 'More' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename report' });
    expect(nameField(dialog).closest('.wrap-anywhere')).not.toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(`Updated "${long}".`)).toHaveClass('min-w-0', 'wrap-anywhere');
    // The dialog opened from "More" leaves the page usable once it closes.
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(document.body.style.pointerEvents).not.toBe('none');
  });

  it('shows "Edited" after a long name without overflowing: the badge sits in the title', async () => {
    mockMediaWidth(320);
    const long = 'n'.repeat(120);
    const opened = openSummary(PATH, [...ONBOARDED, ...ENTRIES, ...row('r1', long)]);
    await periodButton('This month');
    await startWritten(opened.router);
    await opened.user.click(await previousPeriod());
    const badge = await edited();
    expect(badge.closest('h1')).toHaveClass('flex-wrap', 'min-w-0');
  });
});
