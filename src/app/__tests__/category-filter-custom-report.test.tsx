// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { expectExpense, opened, PAGE, panelOf, SEED } from './helpers/custom-report-search';
import {
  box,
  boxNames,
  field,
  onPhone,
  onReportDay,
  openReport,
  type Report,
  search,
  status,
  tickedNames,
} from './helpers/report-category-filter';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

onReportDay();

async function pickTwo(report: Report, panel: HTMLElement) {
  await search(report, panel, 'dentist');
  await report.user.click(box(panel, 'Health'));
  await search(report, panel, 'groceries');
  await report.user.click(box(panel, 'Groceries'));
}

describe('the category search in the Filters of the Custom report', () => {
  it('counts what is ticked, also while the search hides it or the other rows (R19)', async () => {
    const { report, panel } = await opened();
    await expectExpense('630.00');
    await pickTwo(report, panel);
    await expectExpense('150.00');
    await search(report, panel, 'pets');
    expect(boxNames(panel)).toEqual(['Groceries', 'Health', 'Pets']);
    expect(tickedNames(panel)).toEqual(['Groceries', 'Health']);
    expect(status(panel)).toBe('1 category found');
    await expectExpense('150.00');
    await report.user.click(box(panel, 'Pets'));
    await expectExpense('470.00');
    await report.leaveAndBack();
    await expectExpense('470.00');
    const again = await panelOf();
    expect(tickedNames(again)).toEqual(['Groceries', 'Health', 'Pets']);
    expect(field(again)).toHaveValue('');
  });

  it('keeps the Subcategories, "No subcategory" and "Not these categories" (R19)', async () => {
    const { report, panel } = await opened();
    await pickTwo(report, panel);
    await search(report, panel, 'pets');
    await report.user.click(within(panel).getByRole('switch', { name: 'Not these categories' }));
    await expectExpense('480.00');
    await report.user.click(within(panel).getByRole('switch', { name: 'Not these categories' }));
    await report.user.click(box(panel, 'Health'));
    await expectExpense('70.00');
    await report.user.click(box(panel, 'Supermarket'));
    await expectExpense('20.00');
    await report.user.click(within(panel).getByRole('switch', { name: 'No subcategory' }));
    await expectExpense('30.00');
    await report.user.click(box(panel, 'Supermarket'));
    await expectExpense('10.00');
    expect(field(panel)).toHaveValue('pets');
  });

  it('keeps an unticked row with the focus until the text changes (R19)', async () => {
    const { report, panel } = await opened();
    await pickTwo(report, panel);
    await search(report, panel, 'pets');
    await report.user.click(box(panel, 'Health'));
    expect(box(panel, 'Health')).not.toBeChecked();
    expect(box(panel, 'Health')).toHaveFocus();
    await expectExpense('70.00');
    expect(report.address()).toContain('categories=cat-groceries');
    expect(report.address()).not.toContain('cat-health');
    await search(report, panel, 'salary');
    expect(boxNames(panel)).toEqual(['Groceries', 'Salary']);
  });

  it('keeps the unticked row and the text after "Clear all" (R19)', async () => {
    const { report, panel } = await opened();
    await pickTwo(report, panel);
    await search(report, panel, 'pets');
    await report.user.click(box(panel, 'Health'));
    await report.user.click(within(panel).getByRole('button', { name: 'Clear all' }));
    await expectExpense('630.00');
    expect(field(panel)).toHaveValue('pets');
    expect(tickedNames(panel)).toEqual([]);
    expect(boxNames(panel)).toEqual(['Groceries', 'Health', 'Pets']);
    await search(report, panel, 'salary');
    expect(boxNames(panel)).toEqual(['Salary']);
  });

  it('opens a saved report with the same ticks and figures and an empty field (R19)', async () => {
    const { report, panel } = await opened();
    await pickTwo(report, panel);
    await expectExpense('150.00');
    await report.user.click(screen.getByRole('button', { name: 'Save Report' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save report' });
    await report.user.type(within(dialog).getByLabelText('Report name'), 'Two');
    await report.user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByRole('heading', { name: 'Two' });
    report.reload();
    await screen.findByRole('heading', { name: 'Two' });
    const again = await panelOf();
    await expectExpense('150.00');
    expect(tickedNames(again)).toEqual(['Groceries', 'Health']);
    expect(field(again)).toHaveValue('');
    await waitFor(() => {
      expect(box(again, 'Pets')).toBeEnabled();
    });
    await search(report, again, 'pets');
    expect(screen.queryByText(/Edited/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save Report' })).toBeNull();
    await report.user.click(box(again, 'Pets')); // a tick does change it
    expect(await screen.findByText(/Edited/)).toBeInTheDocument();
  });

  it('finds an archived Category by name, under "Archived", and counts it (R19)', async () => {
    const archive = { sql: "UPDATE categories SET is_archived = 1 WHERE id = 'cat-pets'" };
    const { report, panel } = await opened([...SEED, { ...archive, params: [] }]);
    await search(report, panel, 'pets');
    expect(boxNames(panel)).toEqual(['Pets']);
    expect(status(panel)).toBe('1 category found');
    const heading = within(panel).getByText('Archived');
    expect(heading.compareDocumentPosition(box(panel, 'Pets'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    await report.user.click(box(panel, 'Pets'));
    await expectExpense('320.00');
    expect(within(panel).getByText('Archived')).toBeInTheDocument();
  });

  it('applies nothing on Enter and empties the field on Escape (R19)', async () => {
    const { report, panel } = await opened();
    await pickTwo(report, panel);
    await search(report, panel, 'pets');
    const address = report.address();
    await report.user.keyboard('{Enter}');
    expect(report.address()).toBe(address);
    expect(tickedNames(panel)).toEqual(['Groceries', 'Health']);
    expect(field(panel)).toHaveValue('pets');
    await report.user.keyboard('{Escape}');
    expect(field(panel)).toHaveValue('');
    expect(tickedNames(panel)).toEqual(['Groceries', 'Health']);
    await expectExpense('150.00');
  });

  it('leaves the phone sheet open on the first Escape and closes it on the next (R19)', async () => {
    onPhone();
    const report = openReport(PAGE, SEED);
    await report.user.click(await screen.findByRole('button', { name: 'Filters' }));
    const sheet = await screen.findByRole('dialog', { name: 'Report Filters' });
    await waitFor(() => {
      expect(box(sheet, 'Pets')).toBeEnabled();
    });
    await search(report, sheet, 'pets');
    await report.user.keyboard('{Escape}');
    expect(field(sheet)).toHaveValue('');
    expect(sheet).toBeInTheDocument();
    await report.user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Report Filters' })).toBeNull();
    });
  });
});
