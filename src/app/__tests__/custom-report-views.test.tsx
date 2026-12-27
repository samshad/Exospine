import type { Database } from '@/db';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { accountStatement, entrySeed, testAccount } from '@/db/testing';
import {
  type AccountId,
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  parseCustomReportStateText,
  type ReportViewSettings,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { mockMediaWidth } from '@/test/mock-media-width';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay, startWritten } from './helpers/summary-screen';
import { TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SAVINGS = 'acc-sav' as AccountId;
const BREAKDOWN: ReportViewSettings = { ...DEFAULT_VIEW_SETTINGS, view: 'breakdown' };
const stateOf = (view: ReportViewSettings, filter = EMPTY_REPORT_FILTER): CustomReportState => ({
  version: CUSTOM_REPORT_STATE_VERSION,
  filter,
  view,
});
const row = (view: ReportViewSettings, filter = EMPTY_REPORT_FILTER) =>
  createSavedReportStatements(
    {
      id: 'r1' as SavedReportId,
      name: 'Q4 Clinic',
      state: stateOf(view, filter),
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  );
const ENTRIES = entrySeed([
  dec('Coffee', '2026-12-03'),
  dec('Sandwich', '2026-12-04', { accountId: SAVINGS }),
]);
const BASE = [
  ...ONBOARDED,
  accountStatement(testAccount({ id: SAVINGS, name: 'Savings' })),
  ...ENTRIES,
];
const PATH = '/reports/custom/r1';

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

function open(path: string, seed = BASE) {
  const base = memoryStart(seed);
  let database: Database | undefined;
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') database = result.database;
    return result;
  };
  const rendered = renderApp({ path, historyKey: 'k1', start });
  const stored = async () => {
    const rows = await database?.client.query<{ filter: string }>(
      "SELECT filter FROM saved_reports WHERE id = 'r1'",
    );
    return parseCustomReportStateText(rows?.[0]?.filter);
  };
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  return {
    ...rendered,
    download,
    stored,
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
  };
}

const control = (name: string) => screen.findByRole('combobox', { name });
async function pick(user: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await user.click(await control(name));
  await user.click(await screen.findByRole('option', { name: option }));
}
const edited = () => screen.findByText('Edited');
const before = (a: Node, b: Node) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('the View switch', () => {
  it('lists List then Breakdown, describes the shown view and puts the view in the address', async () => {
    const { user, router } = open('/reports/custom?period=rp-this-month&view=list');
    const group = await screen.findByRole('radiogroup', { name: 'View' });
    expect(
      within(group)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual(['List', 'Breakdown', 'Compare', 'Trend']);
    const help = await screen.findByText('Every matching entry, newest day first.');
    expect(group).toHaveAttribute('aria-describedby', help.id);
    expect(before(group, help)).toBe(true);
    await user.click(screen.getByRole('radio', { name: 'Breakdown' }));
    expect(await screen.findByText('Totals grouped the way you choose.')).toBeVisible();
    await waitFor(() => {
      expect(router.state.location.search).toContain('view=breakdown');
    });
    expect(router.state.location.search).not.toContain('groupBy');
  });

  it('shows a stored Compare view as Compare and a stored Trend view as Trend', async () => {
    const compare = open('/reports/custom?period=rp-this-month&view=compare');
    expect(await screen.findByRole('radio', { name: 'Compare' })).toBeChecked();
    expect(screen.getByText('Two periods, or two Books, side by side.')).toBeVisible();
    compare.unmount();
    open('/reports/custom?period=rp-this-month&view=trend');
    expect(await screen.findByRole('radio', { name: 'Trend' })).toBeChecked();
    expect(screen.getByText('How the totals move over time.')).toBeVisible();
  });

  it('shows the switch, its help line, the period selector and Group by in that order', async () => {
    open('/reports/custom?period=rp-this-month&view=breakdown');
    const group = await screen.findByRole('radiogroup', { name: 'View' });
    const help = await screen.findByText('Totals grouped the way you choose.');
    const groupBy = await control('Group by');
    const bar = group.closest('fieldset');
    if (!bar) throw new Error('the view bar is missing');
    const period = within(bar).getByRole('button', { name: /^Period: / });
    expect(before(group, help)).toBe(true);
    expect(before(help, period)).toBe(true);
    expect(before(period, groupBy)).toBe(true);
  });

  it('keeps an unsaved Group by for the next new report (Device memory)', async () => {
    const { user, router } = open('/reports/custom?period=rp-this-month&view=list');
    await user.click(await screen.findByRole('radio', { name: 'Breakdown' }));
    await pick(user, 'Group by', 'Account');
    await waitFor(async () => {
      expect(await control('Group by')).toHaveTextContent('Account');
    });
    await act(() => router.navigate('/reports'));
    await screen.findByRole('tablist', { name: 'Reports' });
    await act(() => router.navigate('/reports/custom'));
    await waitFor(async () => {
      expect(await control('Group by')).toHaveTextContent('Account');
    });
    expect(screen.getByRole('radio', { name: 'Breakdown' })).toBeChecked();
  });

  it('sets Then by to None when Group by changes to the Then by key (D44)', async () => {
    const { user } = open('/reports/custom?period=rp-this-month&view=breakdown');
    await pick(user, 'Then by', 'Account');
    await pick(user, 'Group by', 'Account');
    await waitFor(async () => {
      expect(await control('Then by')).toHaveTextContent('None');
    });
    // The stored Then by is None, not an Account Then by merely hidden while it equals Group by.
    await pick(user, 'Group by', 'Book');
    await waitFor(async () => {
      expect(await control('Group by')).toHaveTextContent('Book');
    });
    expect(await control('Then by')).toHaveTextContent('None');
  });

  it('reads a Group by that is also Then by as None in the Then by choices', async () => {
    const { user } = open('/reports/custom?period=rp-this-month&view=breakdown');
    await user.click(await control('Then by'));
    expect(screen.queryByRole('option', { name: 'Main category' })).toBeNull();
    expect(await screen.findByRole('option', { name: 'None' })).toBeVisible();
  });
});

describe('view settings in a Saved Report', () => {
  it('shows Edited for a Group by change, keeps it on Reload and Back, and Revert restores it', async () => {
    const opened = open(PATH, [...BASE, ...row(BREAKDOWN)]);
    await control('Group by');
    await startWritten(opened.router);
    expect(await control('Group by')).toHaveTextContent('Main category');
    await pick(opened.user, 'Group by', 'Account');
    await edited();
    await act(() => opened.router.navigate('/reports'));
    await screen.findByRole('tablist', { name: 'Reports' });
    await act(() => opened.router.navigate(-1));
    await edited();
    // A reload keeps this history entry's tab session, so it reopens under the entry's own key.
    const { pathname, search, key } = opened.router.state.location;
    opened.unmount();
    const again = renderApp({
      path: pathname + search,
      historyKey: key,
      seed: [...BASE, ...row(BREAKDOWN)],
    });
    await edited();
    expect(await control('Group by')).toHaveTextContent('Account');
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole('button', { name: 'Revert' }));
    await waitFor(() => {
      expect(screen.queryByText('Edited')).toBeNull();
    });
    expect(await control('Group by')).toHaveTextContent('Main category');
    again.unmount();
  });

  it('Save Changes stores the Group by and the hub chip reopens the saved one', async () => {
    const { user, router, stored } = open(PATH, [...BASE, ...row(BREAKDOWN)]);
    await control('Group by');
    await startWritten(router);
    await pick(user, 'Group by', 'Account');
    await edited();
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => {
      expect(screen.queryByText('Edited')).toBeNull();
    });
    expect((await stored())?.view.groupBy).toBe('account');
    await act(() => router.navigate('/reports'));
    await user.click(await screen.findByRole('link', { name: 'Q4 Clinic' }));
    await waitFor(async () => {
      expect(await control('Group by')).toHaveTextContent('Account');
    });
    expect(screen.queryByText('Edited')).toBeNull();
  });

  it("never writes the unsaved report's last state from a Saved Report view change", async () => {
    const { user, router } = open(PATH, [...BASE, ...row(BREAKDOWN)]);
    await control('Group by');
    await startWritten(router);
    await pick(user, 'Group by', 'Account');
    await edited();
    await act(() => router.navigate('/reports/custom'));
    expect(await screen.findByRole('radio', { name: 'List' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Breakdown' }));
    expect(await control('Group by')).toHaveTextContent('Main category');
  });

  it('Clear all keeps the view settings', async () => {
    const { user, router } = open(
      '/reports/custom?period=rp-this-month&side=expense&view=breakdown',
    );
    await startWritten(router);
    await pick(user, 'Group by', 'Account');
    await waitFor(async () => {
      expect(await control('Group by')).toHaveTextContent('Account');
    });
    const [clearAll] = await screen.findAllByRole('button', { name: 'Clear all' });
    if (!clearAll) throw new Error('no Clear all button');
    await user.click(clearAll);
    await waitFor(() => {
      expect(router.state.location.search).not.toContain('side=expense');
    });
    expect(await control('Group by')).toHaveTextContent('Account');
    expect(screen.getByRole('radio', { name: 'Breakdown' })).toBeChecked();
  });

  it("Clear all keeps a Saved Report's edited view settings", async () => {
    const expense = { ...EMPTY_REPORT_FILTER, side: 'expense' as const };
    const { user, router } = open(PATH, [...BASE, ...row(BREAKDOWN, expense)]);
    await control('Group by');
    await startWritten(router);
    await pick(user, 'Group by', 'Account');
    await edited();
    const [clearAll] = await screen.findAllByRole('button', { name: 'Clear all' });
    if (!clearAll) throw new Error('no Clear all button');
    await user.click(clearAll);
    await waitFor(() => {
      expect(router.state.location.search).not.toContain('side=expense');
    });
    expect(await control('Group by')).toHaveTextContent('Account');
  });

  it('keeps a hidden Tax rate Then by when Group by changes with Tax off (B2)', async () => {
    const hidden: ReportViewSettings = { ...BREAKDOWN, groupBy: 'account', thenBy: 'tax-rate' };
    const { user, router, stored } = open(PATH, [...BASE, ...row(hidden)]);
    await control('Group by');
    await startWritten(router);
    expect(await control('Then by')).toHaveTextContent('Main category');
    await pick(user, 'Group by', 'Book');
    await edited();
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => {
      expect(screen.queryByText('Edited')).toBeNull();
    });
    const state = await stored();
    expect(state?.view.groupBy).toBe('book');
    expect(state?.view.thenBy).toBe('tax-rate');
  });
});

describe('what each view reads', () => {
  it('never shows a failed List read over Breakdown', async () => {
    // The List's Entry page read (the only keyset page read on this screen).
    const listRead = /FROM entries e [^]*ORDER BY [^]*LIMIT \?/;
    const failing = (view: string) => {
      const controlled = controlledStart([...BASE, TAX_ON]);
      controlled.control.failReads = listRead;
      return renderApp({
        path: `/reports/custom?period=rp-this-month&view=${view}`,
        historyKey: 'k1',
        start: controlled.start,
      });
    };
    const list = failing('list');
    expect(await screen.findByText('The report could not be loaded.')).toBeVisible();
    list.unmount();
    failing('breakdown');
    expect(await screen.findByText('Groceries', { selector: 'p' })).toBeVisible();
    expect(screen.queryByText('The report could not be loaded.')).toBeNull();
  });

  it('names the CSV file for the shown view', async () => {
    const { user, download } = open('/reports/custom?period=rp-this-month&view=breakdown');
    await screen.findByText('Savings');
    await user.click(await screen.findByRole('button', { name: 'CSV' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalledTimes(1);
    });
    expect(download.mock.calls[0]?.[0]).toBe('Custom-Report_2026-12_all-books_breakdown.csv');
  });

  it('keeps every control inside the body at 320 px', async () => {
    mockMediaWidth(320);
    open('/reports/custom?period=rp-this-month&view=breakdown');
    const groupBy = await control('Group by');
    const rows = groupBy.closest('div.grid');
    expect(rows?.className).toContain('grid-cols-1');
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  });
});
