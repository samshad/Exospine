import type { Statement } from '@/db';
import { accountStatement, testAccount } from '@/db/testing';
import { type AccountId, CSV_LIMITS } from '@/domain';
import { moneyText } from '@/test/money-text';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import { openSchedule, startClock } from './helpers/schedule-app';

function seedAccount(id: string, name: string, closed = false): Statement {
  return accountStatement(testAccount({ id: id as AccountId, name, isClosed: closed }));
}

const V1_CSV = [
  'id,account,account_last4,account_type,amount,currency,title,note,date,time,kind,direction,status,category name,subcategory name,category_kind,color,icon,emoji,book,tax_label,tax_rate,tax_amount,tax_manual,pre_tax_amount,equivalent_amount,equivalent_currency,pair_id,loan_id,goal_id,budget_id,excluded_budget_ids,schedule_kind,due_date,repeat_every,repeat_unit,repeat_end,next_created,series_id,series_date,series_day,attachments',
  'e1,Cash,,cash,12.50,CAD,Lunch,,2026-12-01,,expense,outflow,posted,Dining,,expense,,,,,No tax,,,,,,',
].join('\n');

const PRE_V1_CSV = [
  'date,title,amount,currency,type,category,account,paid',
  '2026-12-01,Coffee,4.50,CAD,expense,Dining,Cash,yes',
].join('\n');

const BANK_SINGLE_CSV = [
  'Date,Description,Amount,Direction,Category,Account',
  '12/01/2026,Coffee,4.50,Debit,Dining,Checking',
].join('\n');

const BANK_SPLIT_CSV = [
  'Date;Merchant;Debit;Credit;Account',
  '01/12/2026;Bakery;12,50;;Checking',
  '02/12/2026;Refund;;5,00;Checking',
].join('\n');

function makeCsvFile(name: string, content: string): File {
  return new File([content], name, { type: 'text/csv' });
}

/** The card of the named Account on the Accounts screen. */
async function accountCard(name: string): Promise<HTMLElement> {
  const card = (await screen.findByRole('heading', { name })).closest('li');
  if (card === null) throw new Error('card not found');
  return card;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('CSV import pick & bank mapping flows', () => {
  it('navigates from Data & Backup to /settings/data-backup/import', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/data-backup', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Data & Backup' });

    await user.click(screen.getByRole('link', { name: 'Import CSV' }));

    expect(await screen.findByRole('heading', { name: 'Import CSV' })).toBeInTheDocument();
    expect(screen.getByLabelText('Choose CSV file')).toBeInTheDocument();
  });

  it('refuses files larger than 50 MB before reading their contents', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/data-backup/import', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Import CSV' });

    const oversized = makeCsvFile('huge.csv', 'Date,Amount\n');
    Object.defineProperty(oversized, 'size', { value: CSV_LIMITS.maxFileBytes + 1 });
    const textSpy = vi.spyOn(oversized, 'text');

    const input = screen.getByLabelText('Choose CSV file');
    await user.upload(input, oversized);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'File is too large (maximum 50 MB).',
    );
    expect(textSpy).not.toHaveBeenCalled();
  });

  it('refuses files exceeding 200,000 rows', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/data-backup/import', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Import CSV' });

    const bigCsv =
      'Date,Description,Amount\n' + '2026-12-01,Item,1.00\n'.repeat(CSV_LIMITS.maxRows + 1);
    const input = screen.getByLabelText('Choose CSV file');
    await user.upload(input, makeCsvFile('rows.csv', bigCsv));

    expect(await screen.findByRole('alert')).toHaveTextContent('200,000');
  });

  it('skips column mapping for v1 and pre-v1 files straight to Import Check', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/data-backup/import', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Import CSV' });

    await user.upload(screen.getByLabelText('Choose CSV file'), makeCsvFile('v1.csv', V1_CSV));
    expect(await screen.findByRole('heading', { name: 'Import Check' })).toBeInTheDocument();
    expect(screen.getByText('Format: v1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Choose another file' }));
    expect(await screen.findByLabelText('Choose CSV file')).toBeInTheDocument();

    await user.upload(
      screen.getByLabelText('Choose CSV file'),
      makeCsvFile('pre-v1.csv', PRE_V1_CSV),
    );
    expect(await screen.findByRole('heading', { name: 'Import Check' })).toBeInTheDocument();
    expect(screen.getByText('Format: pre-v1')).toBeInTheDocument();
  });

  it('opens the Bank column mapper for bank CSVs (single Amount + Direction, Date Format, decimal comma) and advances to Import Check', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/data-backup/import', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Import CSV' });

    await user.upload(
      screen.getByLabelText('Choose CSV file'),
      makeCsvFile('bank.csv', BANK_SINGLE_CSV),
    );

    expect(await screen.findByRole('heading', { name: 'Map Bank Columns' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Date' })).toHaveTextContent('Date');
    expect(screen.getByRole('combobox', { name: 'Amount' })).toHaveTextContent('Amount');
    expect(screen.getByRole('combobox', { name: 'Direction (Debit / Credit)' })).toHaveTextContent(
      'Direction',
    );

    await user.click(screen.getByRole('combobox', { name: 'Date Format' }));
    await user.click(await screen.findByRole('option', { name: 'MM/DD/YYYY' }));

    const decimalSwitch = screen.getByRole('switch', { name: /Decimal comma/i });
    expect(decimalSwitch).toHaveAttribute('aria-checked', 'false');

    await user.click(screen.getByRole('button', { name: 'Continue to Import Check' }));
    expect(await screen.findByRole('heading', { name: 'Import Check' })).toBeInTheDocument();
  });

  it('supports split Debit/Credit columns and in-place toggle in Bank column mapper', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/data-backup/import', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Import CSV' });

    await user.upload(
      screen.getByLabelText('Choose CSV file'),
      makeCsvFile('eu.csv', BANK_SPLIT_CSV),
    );

    expect(await screen.findByRole('heading', { name: 'Map Bank Columns' })).toBeInTheDocument();
    const splitSwitch = screen.getByRole('switch', { name: /Separate Debit & Credit columns/i });
    expect(splitSwitch).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('combobox', { name: 'Debit' })).toHaveTextContent('Debit');
    expect(screen.getByRole('combobox', { name: 'Credit' })).toHaveTextContent('Credit');
    expect(screen.getByRole('switch', { name: /Decimal comma/i })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    // Toggle in place to single Amount and back to split
    await user.click(splitSwitch);
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Amount' })).toBeInTheDocument();
    });
    await user.click(splitSwitch);
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Debit' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('combobox', { name: 'Date Format' }));
    await user.click(await screen.findByRole('option', { name: 'DD/MM/YYYY' }));

    await user.click(screen.getByRole('button', { name: 'Continue to Import Check' }));
    expect(await screen.findByRole('heading', { name: 'Import Check' })).toBeInTheDocument();
  });

  it('reviews v1 Import Check with (Closed) account badge, remaps account, saves atomically, and updates Entries and Account Balances', async () => {
    startClock();
    const v1ClosedCsv = [
      'id,account,account_last4,account_type,amount,currency,title,note,date,time,kind,direction,status,category name,subcategory name,category_kind,color,icon,emoji,book,tax_label,tax_rate,tax_amount,tax_manual,pre_tax_amount,equivalent_amount,equivalent_currency,pair_id,loan_id,goal_id,budget_id,excluded_budget_ids,schedule_kind,due_date,repeat_every,repeat_unit,repeat_end,next_created,series_id,series_date,series_day,attachments',
      'v1-e1,Old Card,,checking,12.50,CAD,Lunch,,2026-12-01,,standard,outflow,posted,Dining,,expense,,,,,No tax,,,,,,,,,,,,,,,',
      'v1-e2,Old Card,,checking,25.00,CAD,Bonus,,2026-12-02,,standard,inflow,posted,Salary,,income,,,,,No tax,,,,,,,,,,,,,,,',
    ].join('\n');

    const { user, query } = openSchedule('/settings/data-backup/import', [
      seedAccount('acc-old', 'Old Card', true),
      seedAccount('acc-chq', 'Chequing'),
    ]);
    await screen.findByRole('heading', { name: 'Import CSV' });

    await user.upload(
      screen.getByLabelText('Choose CSV file'),
      makeCsvFile('v1-closed.csv', v1ClosedCsv),
    );
    expect(await screen.findByRole('heading', { name: 'Import Check' })).toBeInTheDocument();
    expect(await screen.findByText('(Closed)')).toBeInTheDocument();
    expect(screen.getByTestId('count-into-closed')).toHaveTextContent('2');

    await user.click(screen.getByRole('combobox', { name: /Account mapping for Old Card/i }));
    await user.click(await screen.findByRole('option', { name: /Chequing/i }));

    await waitFor(() => {
      expect(screen.getByTestId('count-into-closed')).toHaveTextContent('0');
    });

    await user.click(screen.getByRole('button', { name: 'Confirm Import' }));
    expect(await screen.findByRole('heading', { name: 'Import Complete' })).toBeInTheDocument();
    expect(screen.getByText(/Saved 2 entries \(0 skipped\)\./)).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'View Entries' }));
    expect(await screen.findByText('Lunch')).toBeInTheDocument();
    expect(screen.getByText('Bonus')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Accounts' }));
    expect(within(await accountCard('Chequing')).getByText('$12.50 CAD')).toBeInTheDocument();
    expect(within(await accountCard('Old Card')).getByText('$0.00 CAD')).toBeInTheDocument();

    expect(
      await query(
        "SELECT account_id, direction, amount FROM entries WHERE account_id IN ('acc-chq', 'acc-old') ORDER BY amount",
      ),
    ).toEqual([
      { account_id: 'acc-chq', direction: 'outflow', amount: 1250 },
      { account_id: 'acc-chq', direction: 'inflow', amount: 2500 },
    ]);
  });

  it('imports pre-v1 owner CSV, flips new Category Kind propagating to new Subcategories, creates Business Book, and persists balances', async () => {
    startClock();
    const preV1FullCsv = [
      'id,date,title,amount,currency,type,category_name,subcategory_name,account,book,hst_rate,hst_amount,cad_value,paid,pair_id',
      'o1,2026-12-03,Flight Ticket,-113.00,CAD,,Consulting,Equipment,Cash,business,13,13.00,113.00,yes,',
      // An old file links a Transfer from one side only: pair_id is the other row's id.
      'o2,2026-12-04,Move Funds,-50.00,CAD,,,,Cash,personal,,,,yes,o3',
      'o3,2026-12-04,Move Funds,50.00,CAD,,,,Savings,personal,,,,yes,',
    ].join('\n');

    const { user, query } = openSchedule('/settings/data-backup/import');
    await screen.findByRole('heading', { name: 'Import CSV' });

    await user.upload(
      screen.getByLabelText('Choose CSV file'),
      makeCsvFile('owner.csv', preV1FullCsv),
    );
    expect(await screen.findByRole('heading', { name: 'Import Check' })).toBeInTheDocument();
    expect(screen.getByText('Format: pre-v1')).toBeInTheDocument();
    expect(screen.getByTestId('count-entries-to-save')).toHaveTextContent('3');
    expect(screen.getByText('Business')).toBeInTheDocument();
    expect(screen.getByText(/Subcategories: Equipment \(expense\)/)).toBeInTheDocument();

    const catGroup = screen.getByRole('group', { name: 'Category kind for Consulting' });
    await user.click(within(catGroup).getByRole('button', { name: 'income' }));

    await waitFor(() => {
      expect(screen.getByText(/Subcategories: Equipment \(income\)/)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Confirm Import' }));
    expect(await screen.findByRole('heading', { name: 'Import Complete' })).toBeInTheDocument();
    expect(screen.getByText(/Saved 3 entries \(0 skipped\)\./)).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'View Entries' }));
    expect(await screen.findByText('Flight Ticket')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Accounts' }));
    expect(
      within(await accountCard('Cash')).getByText(moneyText('−$163.00 CAD')),
    ).toBeInTheDocument();
    expect(within(await accountCard('Savings')).getByText('$50.00 CAD')).toBeInTheDocument();

    expect(
      await query(
        `SELECT e.tax_amount, b.name AS book, b.id = 'home' AS is_home
          FROM entries e JOIN books b ON b.id = e.book_id WHERE e.amount = 11300`,
      ),
    ).toEqual([{ tax_amount: 1300, book: 'Business', is_home: 0 }]);
    expect(
      await query(
        `SELECT c.name, c.kind, p.name AS parent FROM categories c
          LEFT JOIN categories p ON p.id = c.parent_id
          WHERE c.name IN ('Consulting', 'Equipment') ORDER BY c.name`,
      ),
    ).toEqual([
      { name: 'Consulting', kind: 'income', parent: null },
      { name: 'Equipment', kind: 'income', parent: 'Consulting' },
    ]);
    const halves = await query(
      `SELECT a.name AS account, e.direction, e.amount, e.transfer_group
        FROM entries e JOIN accounts a ON a.id = e.account_id
        WHERE e.kind = 'transfer' ORDER BY e.direction DESC`,
    );
    expect(halves).toMatchObject([
      { account: 'Cash', direction: 'outflow', amount: 5000 },
      { account: 'Savings', direction: 'inflow', amount: 5000 },
    ]);
    expect(halves[0]?.transfer_group).toEqual(expect.any(String));
    expect(halves[1]?.transfer_group).toBe(halves[0]?.transfer_group);
  });

  it('shows bank default-category note, single target selector for unmapped rows, expandable skip list, and discards on Cancel', async () => {
    const user = userEvent.setup();
    const bankWithSkip = [
      'Date,Description,Amount,Direction,Category',
      '12/05/2026,Corner Store,14.25,Debit,',
      'not-a-date,Broken Row,10.00,Debit,',
    ].join('\n');

    renderApp({ path: '/settings/data-backup/import', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Import CSV' });

    await user.upload(
      screen.getByLabelText('Choose CSV file'),
      makeCsvFile('bank-unmapped.csv', bankWithSkip),
    );
    expect(await screen.findByRole('heading', { name: 'Map Bank Columns' })).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: 'Date Format' }));
    await user.click(await screen.findByRole('option', { name: 'MM/DD/YYYY' }));
    await user.click(screen.getByRole('button', { name: 'Continue to Import Check' }));

    expect(await screen.findByRole('heading', { name: 'Import Check' })).toBeInTheDocument();
    expect(screen.getByTestId('count-entries-to-save')).toHaveTextContent('1');
    expect(screen.getByTestId('count-rows-skipped')).toHaveTextContent('1');
    expect(
      screen.getByText('Uncategorized rows defaulted to Other Expense / Other Income'),
    ).toBeInTheDocument();

    // Single target selector for unmapped bank rows ("Imported Account")
    await user.click(
      screen.getByRole('combobox', { name: 'Account mapping for Imported Account' }),
    );
    await user.click(await screen.findByRole('option', { name: /Cash/i }));

    // Expandable skipped rows list
    const skipToggle = screen.getByRole('button', { name: /Show skipped rows \(1\)/ });
    expect(skipToggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(skipToggle);
    expect(skipToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Row 3:/)).toBeInTheDocument();

    // Cancel discards without writing
    await user.click(screen.getByRole('button', { name: 'Choose another file' }));
    expect(await screen.findByLabelText('Choose CSV file')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Entries' }));
    await screen.findByRole('heading', { name: 'Entries' });
    expect(screen.queryByText('Corner Store')).not.toBeInTheDocument();
  });

  it('notes attachments and dropped links, skips loan kinds, and confirms partial import summary', async () => {
    const user = userEvent.setup();
    const v1NotesCsv = [
      'id,account,account_last4,account_type,amount,currency,title,note,date,time,kind,direction,status,category name,subcategory name,category_kind,color,icon,emoji,book,tax_label,tax_rate,tax_amount,tax_manual,pre_tax_amount,equivalent_amount,equivalent_currency,pair_id,loan_id,goal_id,budget_id,excluded_budget_ids,schedule_kind,due_date,repeat_every,repeat_unit,repeat_end,next_created,series_id,series_date,series_day,attachments',
      'v1-att,Cash,,cash,9.00,CAD,Receipt Item,,2026-12-06,,standard,outflow,posted,Dining,,expense,,,,,No tax,,,,,,,,loan-1,,,,,,,,,,,,,receipt.pdf',
      'v1-loan,Cash,,cash,100.00,CAD,Loan Payment,,2026-12-07,,loan_payment,outflow,posted,,,expense,,,,,No tax,,,,,,,,loan-1,,,,,,,,,,,,,',
    ].join('\n');

    renderApp({ path: '/settings/data-backup/import', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Import CSV' });

    await user.upload(
      screen.getByLabelText('Choose CSV file'),
      makeCsvFile('notes.csv', v1NotesCsv),
    );
    expect(await screen.findByRole('heading', { name: 'Import Check' })).toBeInTheDocument();
    expect(
      screen.getByText('1 attachment in the file could not be read and was left out.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Dropped unsupported links: loan_id/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Show skipped rows \(1\)/ }));
    expect(screen.getByText('Row 3: Loan entries are not supported yet')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirm Import' }));
    expect(await screen.findByRole('heading', { name: 'Import Complete' })).toBeInTheDocument();
    expect(screen.getByText(/Saved 1 entry \(1 skipped\)\./)).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'View Entries' }));
    expect(await screen.findByText('Receipt Item')).toBeInTheDocument();
  });
});
