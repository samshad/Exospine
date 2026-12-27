import { deleteSavedReportStatements } from '@/db/repositories/saved-report-delete-repository';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { bookSeed, entrySeed, testBook } from '@/db/testing';
import {
  type BookId,
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  quarterOf,
  civilDate,
  customPeriod,
  type ReportFilter,
  type SavedReport,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import {
  endSummaryDay,
  openSummary,
  startSummaryDay,
  startWritten,
} from './helpers/summary-screen';
import userEvent from '@testing-library/user-event';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', kind: 'business', sortOrder: 1 });
const ENTRIES = entrySeed([
  dec('Coffee', '2026-12-03'),
  dec('Paint', '2026-11-04', { bookId: SHOP.id }),
  dec('Spring', '2026-05-04'),
  dec('Late May', '2026-05-20'),
]);
const BASE = [...ONBOARDED, ...bookSeed([SHOP]), ...ENTRIES];

const stateOf = (filter: Partial<ReportFilter>): CustomReportState => ({
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: { ...EMPTY_REPORT_FILTER, ...filter },
  view: DEFAULT_VIEW_SETTINGS,
});
const reportRow = (id: string, filter: Partial<ReportFilter> = {}): SavedReport => ({
  id: id as SavedReportId,
  name: `Report ${id}`,
  state: stateOf(filter),
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
});
const saved = (id: string, filter: Partial<ReportFilter> = {}) =>
  createSavedReportStatements(reportRow(id, filter), utcMillis(1));
const day = (y: number, m: number, d: number) => {
  const made = civilDate(y, m, d);
  if (!made.ok) throw new Error('bad date');
  return made.value;
};
const q2 = quarterOf(day(2026, 5, 15));
const mayRange = (() => {
  const made = customPeriod(day(2026, 5, 1), day(2026, 5, 10));
  if (made === null) throw new Error('bad range');
  return made;
})();
const remember = (filter: Partial<ReportFilter>) => ({
  sql: "INSERT INTO device_preferences (key, value) VALUES ('customReportLast', ?)",
  params: [customReportStateJson(stateOf(filter))],
});
function first<T>(items: readonly T[]): T {
  const item = items[0];
  if (item === undefined) throw new Error('Nothing was found');
  return item;
}
const periodButton = (name: string) => screen.findAllByRole('button', { name: `Period: ${name}` });

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  endSummaryDay();
});

describe('opening a Saved Report (stories 94 to 100)', () => {
  it('opens the saved version, named by its title, with no "Edited" mark', async () => {
    openSummary('/reports/custom/r1', [...BASE, ...saved('r1')]);
    expect(await screen.findByRole('heading', { name: 'Report r1' })).toBeVisible();
    await periodButton('This month');
    expect(await screen.findByText('Coffee')).toBeVisible();
    expect(screen.queryByText('Paint')).toBeNull();
    expect(screen.queryByText(/Edited/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save Report' })).toBeNull();
  });

  it('resolves a rolling period from today', async () => {
    startSummaryDay('2026-11-20T15:00:00Z');
    openSummary('/reports/custom/r1', [...BASE, ...saved('r1')]);
    await periodButton('This month');
    expect(await screen.findByText('Paint')).toBeVisible();
    expect(screen.queryByText('Coffee')).toBeNull();
  });

  it('reopens a stepped quarter as the same quarter a quarter later', async () => {
    startSummaryDay('2027-03-15T15:00:00Z');
    openSummary('/reports/custom/r1', [
      ...BASE,
      ...saved('r1', { period: { kind: 'fixed', period: q2 } }),
    ]);
    await periodButton('Q2 2026');
    expect(await screen.findByText('Spring')).toBeVisible();
    expect(screen.queryByText('Coffee')).toBeNull();
  });

  it('reopens a Custom range unchanged (story 92)', async () => {
    startSummaryDay('2027-03-15T15:00:00Z');
    openSummary('/reports/custom/r1', [
      ...BASE,
      ...saved('r1', { period: { kind: 'fixed', period: mayRange } }),
    ]);
    expect(await screen.findByText('Spring')).toBeVisible();
    expect(screen.queryByText('Late May')).toBeNull();
    expect(screen.queryByText('Coffee')).toBeNull();
  });

  it('saves a preset picked again after stepping as rolling (story 91)', async () => {
    const opened = openSummary('/reports/custom?period=rp-this-month&view=list', BASE);
    await opened.user.click(
      first(await screen.findAllByRole('button', { name: 'Previous period' })),
    );
    await opened.user.click(first(await screen.findAllByRole('button', { name: /^Period: Nov/ })));
    await opened.user.click(await screen.findByRole('menuitemradio', { name: 'This month' }));
    await periodButton('This month');
    await opened.user.click(screen.getByRole('button', { name: 'Save Report' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save report' });
    expect(
      within(dialog).getByText('Period: This month. Moves with the calendar.'),
    ).toBeInTheDocument();
    await opened.user.type(within(dialog).getByLabelText('Report name'), 'Monthly');
    await opened.user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByRole('heading', { name: 'Monthly' });
    await waitFor(() => {
      expect(opened.router.state.location.search).toContain('period=rp-this-month');
    });
  });

  it('keeps its own Books when the top-bar Book changes', async () => {
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: SHOP.id } });
    });
    openSummary('/reports/custom/r1', [...BASE, ...saved('r1')]);
    expect(await screen.findByText('Coffee')).toBeVisible();
  });

  it("never reads or writes the unsaved report's last state", async () => {
    const opened = openSummary('/reports/custom/r1', [
      ...BASE,
      ...saved('r1'),
      remember({ period: { kind: 'rolling', preset: 'last-month' } }),
    ]);
    await periodButton('This month');
    await startWritten(opened.router);
    await opened.user.click(
      first(await screen.findAllByRole('button', { name: 'Previous period' })),
    );
    await screen.findAllByRole('button', { name: /^Period: .*(Nov|Oct)/ });
    await act(() => opened.router.navigate('/reports/custom'));
    await periodButton('Last month');
  });

  it('shows the read error with Retry', async () => {
    const c = controlledStart([...BASE, ...saved('r1')]);
    c.control.failReads = /saved_reports/;
    renderApp({ path: '/reports/custom/r1', historyKey: 'k1', start: c.start });
    expect(await screen.findByText('The report could not be loaded.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
    c.control.failReads = null;
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: 'Report r1' })).toBeVisible();
  });

  it.each(['/reports/custom/unknown', '/reports/custom/%20'])(
    'says an unknown or malformed id no longer exists (%s)',
    async (path) => {
      openSummary(path, BASE);
      expect(await screen.findByText('This saved report no longer exists.')).toBeVisible();
      const back = screen.getByRole('link', { name: 'Back to Reports' });
      expect(back).toHaveAttribute('href', '/reports');
    },
  );

  it('says a deleted Saved Report no longer exists', async () => {
    openSummary('/reports/custom/r1', [
      ...BASE,
      ...saved('r1'),
      ...deleteSavedReportStatements(reportRow('r1'), utcMillis(2), 'g1'),
    ]);
    expect(await screen.findByText('This saved report no longer exists.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to Reports' })).toHaveAttribute(
      'href',
      '/reports',
    );
  });

  it('stays readable behind an Entry editor', async () => {
    const { router } = openSummary('/reports/custom/r1', [...BASE, ...saved('r1')]);
    await screen.findByRole('heading', { name: 'Report r1' });
    const { modalState } = await import('@/shared/lib/modal-route');
    await act(() => router.navigate('/entries/new', { state: modalState(router.state.location) }));
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    expect(within(dialog).getByRole('textbox', { name: /title|description/i })).toBeVisible();
    expect(screen.getAllByRole('heading', { name: 'Report r1', hidden: true })).not.toHaveLength(0);
  });
});
