import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import type { Statement } from '@/db';
import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReport,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const STATE: CustomReportState = {
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: EMPTY_REPORT_FILTER,
  view: DEFAULT_VIEW_SETTINGS,
};
const report = (id: string, name: string): SavedReport => ({
  id: id as SavedReportId,
  name,
  state: STATE,
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
});

/** Saves the reports so the first name ends up first (each Save goes to the front). */
function seedReports(names: readonly string[]): Statement[] {
  return names
    .map((name, i) => report(`id-${name}-${String(i)}`, name))
    .reverse()
    .flatMap((made) => createSavedReportStatements(made, utcMillis(1)));
}

/** Rows as a Backup restores them: no cap guard. */
function rawRows(count: number): Statement[] {
  return Array.from({ length: count }, (_, i) => ({
    sql: 'INSERT INTO saved_reports (id, name, filter, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 1)',
    params: [`raw-${String(i)}`, `Raw ${String(i)}`, customReportStateJson(STATE), i],
  }));
}

const hubChips = async () => {
  const title = await screen.findByRole('heading', { name: 'Reports' });
  const header = title.closest('header');
  if (header === null) throw new Error('The page header is missing');
  return within(header)
    .getAllByRole('link')
    .map((link) => link.textContent);
};
const handles = () =>
  screen
    .getAllByRole('button', { name: /^Reorder / })
    .map((handle) => handle.getAttribute('aria-label')?.replace('Reorder ', ''));
function moveDown(name: string) {
  const row = screen.getByRole('button', { name: `Reorder ${name}` }).closest('li');
  if (row === null) throw new Error('no row');
  return within(row).getByRole('button', { name: 'Move down' });
}

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  endSummaryDay();
});

describe('Saved Reports on the Reports hub (stories 98 to 100)', () => {
  it('shows only Summary and Custom Report with no Saved Report', async () => {
    renderApp({ path: '/reports', seed: ONBOARDED });
    expect(await hubChips()).toEqual(['Summary', 'Custom Report']);
  });

  it('shows one chip and no "All saved" with one Saved Report', async () => {
    renderApp({ path: '/reports', seed: [...ONBOARDED, ...seedReports(['Q4 Clinic'])] });
    await screen.findByRole('link', { name: 'Q4 Clinic' });
    expect(await hubChips()).toEqual(['Summary', 'Custom Report', 'Q4 Clinic']);
    expect(screen.getByRole('link', { name: 'Q4 Clinic' })).toHaveAttribute(
      'href',
      '/reports/custom/id-Q4 Clinic-0',
    );
  });

  it('shows "All saved (2)" with two, which opens the list', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { router } = renderApp({
      path: '/reports',
      seed: [...ONBOARDED, ...seedReports(['One', 'Two'])],
    });
    await user.click(await screen.findByRole('link', { name: 'All saved (2)' }));
    expect(await screen.findByRole('heading', { name: 'Saved Custom Reports' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/reports/saved');
  });

  it('shows the first 4 of 5 in order, then "All saved (5)"', async () => {
    renderApp({
      path: '/reports',
      seed: [...ONBOARDED, ...seedReports(['A', 'B', 'C', 'D', 'E'])],
    });
    await screen.findByRole('link', { name: 'All saved (5)' });
    expect(await hubChips()).toEqual([
      'Summary',
      'Custom Report',
      'A',
      'B',
      'C',
      'D',
      'All saved (5)',
    ]);
  });

  it('shows two equal names as two chips and two rows', async () => {
    renderApp({ path: '/reports', seed: [...ONBOARDED, ...seedReports(['Same', 'Same'])] });
    await screen.findByRole('link', { name: 'All saved (2)' });
    expect(screen.getAllByRole('link', { name: 'Same' })).toHaveLength(2);
  });

  it('wraps a 120-character unbroken name inside its chip at 320 px', async () => {
    mockMediaWidth(320);
    const long = 'W'.repeat(120);
    renderApp({ path: '/reports', seed: [...ONBOARDED, ...seedReports([long])] });
    const chip = await screen.findByRole('link', { name: long });
    // `shrink` and `max-w-full` undo the Button's `shrink-0`, so a long name wraps inside the row.
    expect(chip).toHaveClass(
      'max-w-full',
      'min-w-0',
      'shrink',
      'wrap-anywhere',
      'whitespace-normal',
    );
    expect(chip).not.toHaveClass('shrink-0');
    expect(chip.parentElement).toHaveClass('flex-wrap');
  });
});

describe('Saved Custom Reports (stories 100, 101)', () => {
  it('lists every Saved Report as a link with the title, hint and Back link', async () => {
    renderApp({ path: '/reports/saved', seed: [...ONBOARDED, ...seedReports(['A', 'B'])] });
    expect(await screen.findByRole('heading', { name: 'Saved Custom Reports' })).toBeVisible();
    expect(screen.getByText('Open any saved report.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/reports');
    expect(await screen.findByRole('link', { name: 'A' })).toHaveAttribute(
      'href',
      '/reports/custom/id-A-0',
    );
    expect(handles()).toEqual(['A', 'B']);
  });

  it('says "No saved reports yet." with none', async () => {
    renderApp({ path: '/reports/saved', seed: ONBOARDED });
    expect(await screen.findByText('No saved reports yet.')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Reorder / })).toBeNull();
  });

  it('lists both reports of two equal names', async () => {
    renderApp({ path: '/reports/saved', seed: [...ONBOARDED, ...seedReports(['Same', 'Same'])] });
    await screen.findByRole('heading', { name: 'Saved Custom Reports' });
    await waitFor(() => {
      expect(screen.getAllByRole('link', { name: 'Same' })).toHaveLength(2);
    });
    expect(handles()).toEqual(['Same', 'Same']);
  });

  it('lists all 201 from a Backup, and the hub says "All saved (201)"', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp({ path: '/reports/saved', seed: [...ONBOARDED, ...rawRows(201)] });
    await screen.findByRole('link', { name: 'Raw 200' });
    expect(handles()).toHaveLength(201);
    await user.click(screen.getByRole('link', { name: 'Back' }));
    expect(await screen.findByRole('link', { name: 'All saved (201)' })).toHaveAttribute(
      'href',
      '/reports/saved',
    );
  });

  it('reorders with the move buttons and the hub chips follow', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { router } = renderApp({
      path: '/reports/saved',
      seed: [...ONBOARDED, ...seedReports(['A', 'B', 'C'])],
    });
    await screen.findByRole('link', { name: 'A' });
    await user.click(moveDown('A'));
    await waitFor(() => {
      expect(handles()).toEqual(['B', 'A', 'C']);
    });
    await user.click(screen.getByRole('link', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'Reports' });
    await waitFor(async () => {
      expect(await hubChips()).toEqual([
        'Summary',
        'Custom Report',
        'B',
        'A',
        'C',
        'All saved (3)',
      ]);
    });
    expect(router.state.location.pathname).toBe('/reports/monthly-ledger');
  });

  it('toasts the failure and puts the saved order back when the order is not kept', async () => {
    const c = controlledStart([...ONBOARDED, ...seedReports(['A', 'B', 'C'])]);
    renderApp({ path: '/reports/saved', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByRole('link', { name: 'A' });
    c.stop();
    await user.click(moveDown('A'));
    expect(await screen.findByText("Couldn't save the new order. Try again.")).toBeVisible();
    await waitFor(() => {
      expect(handles()).toEqual(['A', 'B', 'C']);
    });
  });

  it('wraps a 120-character unbroken name in its row at 320 px', async () => {
    mockMediaWidth(320);
    const long = 'W'.repeat(120);
    renderApp({ path: '/reports/saved', seed: [...ONBOARDED, ...seedReports([long])] });
    const link = await screen.findByRole('link', { name: long });
    expect(link).toHaveClass('min-w-0', 'wrap-anywhere');
    expect(link.closest('li')).toHaveClass('flex-wrap');
  });
});
