import { entrySeed } from '@/db/testing';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { mockMediaWidth } from '@/test/mock-media-width';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';
import userEvent from '@testing-library/user-event';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const STATE: CustomReportState = {
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: EMPTY_REPORT_FILTER,
  view: DEFAULT_VIEW_SETTINGS,
};
const existing = (id: string, name: string) =>
  createSavedReportStatements(
    {
      id: id as SavedReportId,
      name,
      state: STATE,
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  );
/** `count` rows straight into the table, as a restored Backup can hold more than the cap. */
const many = (count: number) => ({
  sql: `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i + 1 < ?)
    INSERT INTO saved_reports SELECT 'bulk-' || i, 'Bulk ' || i, ?, i, 1, 1 FROM n`,
  params: [count, customReportStateJson(STATE)],
});
function first<T>(items: readonly T[]): T {
  const item = items[0];
  if (item === undefined) throw new Error('Nothing was found');
  return item;
}
const START = '/reports/custom?period=rp-this-month&view=list';
const NAME_ERROR = 'A saved report called "Q4 Clinic Expenses" already exists.';

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

async function openDialog(path = START, seed = ONBOARDED) {
  const opened = openSummary(path, seed);
  await opened.user.click(await screen.findByRole('button', { name: 'Save Report' }));
  const dialog = await screen.findByRole('dialog', { name: 'Save report' });
  return { ...opened, dialog };
}
const nameField = (dialog: HTMLElement) => within(dialog).getByLabelText('Report name');
const saveButton = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Save' });

describe('Save Report (stories 4, 88 to 93)', () => {
  it('adds "Save Report" beside "CSV" and "Filters"', async () => {
    openSummary(START, ONBOARDED);
    const title = await screen.findByRole('heading', { name: 'Custom Report' });
    const header = title.closest('header');
    if (header === null) throw new Error('The page header is missing');
    const buttons = within(header)
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(buttons).toEqual(['CSV', 'Filters', 'Save Report']);
  });

  it('opens the dialog with its field, hint and buttons; Save waits for a name', async () => {
    const { user, dialog } = await openDialog();
    const field = nameField(dialog);
    expect(field).toHaveAttribute('placeholder', 'e.g. Q4 Clinic Expenses');
    expect(field).toHaveAttribute('maxLength', '100');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(saveButton(dialog)).toBeDisabled();
    await user.type(field, '   ');
    expect(saveButton(dialog)).toBeDisabled();
    await user.type(field, 'Q4');
    expect(saveButton(dialog)).toBeEnabled();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says a preset moves with the calendar', async () => {
    const { dialog } = await openDialog();
    expect(
      within(dialog).getByText('Period: This month. Moves with the calendar.'),
    ).toBeInTheDocument();
  });

  it('says a stepped period stays fixed', async () => {
    const opened = openSummary('/reports/custom?period=rp-this-quarter&view=list', ONBOARDED);
    const previous = await screen.findAllByRole('button', { name: 'Previous period' });
    await opened.user.click(first(previous));
    await screen.findAllByRole('button', { name: 'Period: Q3 2026' });
    await opened.user.click(
      first(await screen.findAllByRole('button', { name: 'Previous period' })),
    );
    await screen.findAllByRole('button', { name: 'Period: Q2 2026' });
    await opened.user.click(screen.getByRole('button', { name: 'Save Report' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save report' });
    expect(within(dialog).getByText('Period: Q2 2026. Stays fixed.')).toBeInTheDocument();
  });

  it('saves, toasts, closes and moves to the Saved Report with its name as the title', async () => {
    const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
    const { user, router, dialog } = await openDialog(START, [
      ...ONBOARDED,
      ...entrySeed([dec('Coffee', '2026-12-03')]),
    ]);
    await user.type(nameField(dialog), '  Q4 Clinic Expenses ');
    await user.click(saveButton(dialog));
    expect(await screen.findByText('Saved report "Q4 Clinic Expenses".')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => {
      expect(router.state.location.pathname).toMatch(/^\/reports\/custom\/.+/);
    });
    expect(await screen.findByRole('heading', { name: 'Q4 Clinic Expenses' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Save Report' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'CSV' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalledTimes(1);
    });
    expect(download.mock.calls[0]?.[0]).toBe(
      'Custom-Report_q4-clinic-expenses_2026-12_all-books_list.csv',
    );
  });

  it('shows a taken name under the field, case and spaces ignored, and keeps the dialog open', async () => {
    const { user, dialog } = await openDialog(START, [
      ...ONBOARDED,
      ...existing('r1', 'Q4 Clinic Expenses'),
    ]);
    await user.type(nameField(dialog), ' q4 clinic expenses');
    await user.click(saveButton(dialog));
    expect(
      await within(dialog).findByText(NAME_ERROR.replace('Q4 C', 'q4 c').replace('E', 'e')),
    ).toBeVisible();
    expect(screen.getByRole('dialog', { name: 'Save report' })).toBeVisible();
    await user.type(nameField(dialog), 'x');
    expect(within(dialog).queryByText(/already exists/)).toBeNull();
  });

  it('refuses at the cap with a toast and keeps the dialog open, also with 201 from a Backup', async () => {
    const { user, dialog } = await openDialog(START, [...ONBOARDED, many(201)]);
    await user.type(nameField(dialog), 'One more');
    await user.click(saveButton(dialog));
    expect(await screen.findByText('Limit of 200 saved reports reached.')).toBeVisible();
    expect(screen.getByRole('dialog', { name: 'Save report' })).toBeVisible();
  });

  it('toasts a failed write and keeps the dialog open', async () => {
    const c = controlledStart([...ONBOARDED]);
    renderApp({ path: START, historyKey: 'k1', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Save Report' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save report' });
    await user.type(nameField(dialog), 'Fuel');
    c.stop();
    await user.click(saveButton(dialog));
    expect(await screen.findByText("Couldn't save Fuel. Nothing was changed.")).toBeVisible();
    expect(screen.getByRole('dialog', { name: 'Save report' })).toBeVisible();
  });

  it('wraps a 120-character unbroken name in the field and the toast at 320 px', async () => {
    mockMediaWidth(320);
    const long = 'n'.repeat(120);
    const c = controlledStart([...ONBOARDED]);
    renderApp({ path: START, historyKey: 'k1', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Save Report' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save report' });
    fireEvent.change(nameField(dialog), { target: { value: long } });
    expect(nameField(dialog).closest('.wrap-anywhere')).not.toBeNull();
    c.stop();
    await user.click(saveButton(dialog));
    const toast = await screen.findByText(`Couldn't save ${long}. Nothing was changed.`);
    expect(toast).toHaveClass('min-w-0', 'wrap-anywhere');
  });
});
