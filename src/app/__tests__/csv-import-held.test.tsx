import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openFiled } from './helpers/filed-app';
import { BANK_FILE, ID_FILE, openImport, SECOND_FILE } from './helpers/import-twice';
import { ONBOARDED } from './helpers/render-app';
import { taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';
import { GONE } from './helpers/refused-import';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const ONCE = ['Fuel', 'Rent'];
/** Deletes the Cash Account behind the screen, so an import into it is refused. */
const DELETE_CASH = [
  {
    sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
      SELECT 'm-cash', 'accounts', id, 0, 0, 0 FROM accounts WHERE name = 'Cash'`,
  },
  { sql: "DELETE FROM accounts WHERE name = 'Cash'" },
];

/** The second file is shown while the first is still being sent. */
async function secondWhileSending(app: Awaited<ReturnType<typeof openImport>>) {
  await app.pick(ID_FILE);
  const open = app.hold();
  await app.confirm();
  await app.user.click(await app.button('Choose another file'));
  await app.pick(SECOND_FILE, 'second.csv');
  expect(app.confirmButton()).toBeDisabled();
  return open;
}

/** The second file stands on its own step, with no text of the first and Confirm on again. */
async function expectSecondStands(app: Awaited<ReturnType<typeof openImport>>) {
  await waitFor(() => {
    expect(app.confirmButton()).toBeEnabled();
  });
  expect(screen.getByRole('heading', { name: 'Import Check' })).toBeVisible();
  expect(screen.getByText(/second\.csv/)).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Import Complete' })).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
}

describe('The hold of a CSV import (#700)', () => {
  it('lands on the column mapping step: "Import Complete" with the counts of Confirm', async () => {
    const app = await openImport();
    await app.pick(BANK_FILE);
    app.refuse();
    await app.confirm();
    await app.user.click(await app.button('Back to column mapping'));
    app.work();
    await app.wait30s();
    await app.done(2);
    expect(await app.titles()).toEqual(ONCE);
  }, 30_000);

  it('is freed by "Go back" on the filed-return question, with no error', async () => {
    const app = openFiled('/settings/data-backup/import', taxSeed(taxFiling('q3')));
    await app.user.upload(
      await screen.findByLabelText('Choose CSV file'),
      new File(
        [
          'date,title,amount,currency,type,category_name,account,book,paid\n',
          '2026-08-10,b,113.00,CAD,,Salary,Business Chequing,Shop,yes',
        ],
        'bank.csv',
        { type: 'text/csv' },
      ),
    );
    const confirm = await screen.findByRole('button', { name: 'Confirm Import' });
    await waitFor(() => {
      expect(confirm).toBeEnabled();
    });
    await app.user.click(confirm);
    const asked = await screen.findByRole('dialog', { name: 'Change a filed return?' });
    await app.user.click(within(asked).getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(confirm).toBeEnabled();
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await app.user.click(confirm);
    await app.user.click(await screen.findByRole('button', { name: 'Import anyway' }));
    await screen.findByRole('heading', { name: 'Import Complete' });
    expect(await app.rows('SELECT title FROM entries')).toEqual([{ title: 'b' }]);
  }, 30_000);

  it('keeps the focus: on the kept line, then on "Import Complete"', async () => {
    const app = await openImport();
    await app.pick(BANK_FILE);
    app.refuse();
    await app.confirm();
    await app.expectHeld();
    expect(app.keptLine()?.parentElement).toHaveFocus();
    app.work();
    await app.wait30s();
    await app.done(2);
    expect(screen.getByRole('heading', { name: 'Import Complete' })).toHaveFocus();
  }, 30_000);

  it('leaves the focus where the person is when the import lands', async () => {
    const app = await openImport();
    await app.pick(BANK_FILE);
    app.refuse();
    await app.confirm();
    await app.expectHeld();
    const elsewhere = screen.getByRole('link', { name: 'Back to Data & Backup' });
    act(() => {
      elsewhere.focus();
    });
    app.work();
    await app.wait30s();
    await app.done(2);
    expect(elsewhere).toHaveFocus();
  }, 30_000);

  it('refused at a later try: Confirm is on again, the plan is new, no "retrying"', async () => {
    const app = await openImport();
    await app.pick(ID_FILE);
    app.refuse();
    await app.confirm();
    await app.expectHeld();
    await app.meanwhile(DELETE_CASH);
    app.work();
    await app.wait30s();
    await waitFor(() => {
      expect(app.confirmButton()).toBeEnabled();
    });
    expect(app.confirmButton()).toHaveFocus();
    expect(app.keptLine()).not.toBeInTheDocument();
    expect(screen.queryByText('Not saved yet; retrying.')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Account mapping for Cash' })).toHaveTextContent(
      'Create new Account: Cash',
    );
    expect(await app.titles()).toEqual([]);
    await app.confirm();
    await app.done(2);
    expect(await app.titles()).toEqual(ONCE);
  }, 30_000);

  it('given up by "Clear This Device": a new import can be confirmed', async () => {
    const app = await openImport();
    await app.pick(BANK_FILE);
    app.refuse();
    await app.confirm();
    app.work();
    await app.go('/settings');
    await app.user.click(await app.button('Clear This Device'));
    await app.user.type(await screen.findByLabelText('Type CLEAR to confirm'), 'CLEAR');
    await app.user.click(screen.getByRole('button', { name: 'Clear This Device' }));
    await screen.findByRole('heading', { name: /Welcome to Exospine/i });
    expect(app.unsaved()).toBe(0);
    await app.meanwhile(ONBOARDED);
    await app.lookAgain();
    await app.go('/settings/data-backup/import');
    await app.pick(BANK_FILE);
    expect(app.keptLine()).not.toBeInTheDocument();
    await app.confirm();
    await app.done(2);
    expect(await app.titles()).toEqual(ONCE);
  }, 30_000);

  it('the first file is saved while the second is shown: the second stays', async () => {
    const app = await openImport();
    const open = await secondWhileSending(app);
    open();
    await app.settle();
    await expectSecondStands(app);
    expect(await app.titles()).toEqual(ONCE);
  }, 30_000);

  it('the first file is refused while the second is shown: no text on the second', async () => {
    const app = await openImport();
    const open = await secondWhileSending(app);
    await app.meanwhile(DELETE_CASH);
    open();
    await app.settle();
    await expectSecondStands(app);
    expect(screen.queryByText(GONE)).not.toBeInTheDocument();
    expect(await app.titles()).toEqual([]);
  }, 30_000);
});
